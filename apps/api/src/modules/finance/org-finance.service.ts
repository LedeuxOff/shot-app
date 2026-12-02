import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { FinanceDocument, FinanceMonth, FinancePayout, FinanceRequisites, FinanceSummary, Page } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { addDays, dayStart, isoDow, LedgerService, sum, today } from './ledger.service';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const PAGE = 20;
const date = (d: Date) => d.toISOString().slice(0, 10);
const shiftMonth = (key: string, n: number) => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthBounds = (key: string) => ({ from: `${key}-01`, to: addDays(`${shiftMonth(key, 1)}-01`, -1) });
const monthLabel = (key: string) => MONTHS[Number(key.slice(5)) - 1]!;

export type RequisitesInput = { legalName: string; inn: string; ogrn: string; bik: string; account: string };

/** «Финансы» в кабинете: продажи, комиссия, выплаты, реквизиты. Деньги делит провайдер — тут только учёт */
@Injectable()
export class OrgFinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async summary(venueId: string, month?: string): Promise<FinanceSummary> {
    const v = await this.venue(venueId);
    const now = today(v.timezone);
    const current = now.slice(0, 7);
    const months: FinanceMonth[] = [-2, -1, 0].map((n) => shiftMonth(current, n)).map((key) => ({ key, label: monthLabel(key) }));
    const key = month && months.some((m) => m.key === month) ? month : current;
    const { from, to } = monthBounds(key);

    const days = await this.ledger.days(venueId, v.timezone, from, to < now ? to : now);
    const t = sum(days);
    const s = await this.settings.forVenue(venueId);
    const pro = v.plan === 'pro';
    const pct = pro ? s.commissionProPercent : s.commissionBasePercent;
    const other = pro ? s.commissionBasePercent : s.commissionProPercent;

    const byDate = new Map(days.map((d) => [d.date, d]));
    const chart: FinanceSummary['days'] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const x = byDate.get(d);
      chart.push({ date: d, net: x ? x.gross - x.commission : 0, commission: x?.commission ?? 0 });
    }

    return {
      months,
      month: key,
      schedule: pro ? 'daily' : 'weekly',
      next: await this.next(venueId, v.timezone, pro),
      gross: t.gross,
      count: t.count,
      commission: t.commission,
      commissionPercent: pct,
      commissionOtherPlan: Math.round((t.gross * other) / 100),
      otherPlanPercent: other,
      refunds: t.refundsFull,
      refundsCount: t.refundsCount,
      days: chart,
    };
  }

  private async next(venueId: string, tz: string, daily: boolean): Promise<FinanceSummary['next']> {
    const n = await this.ledger.nextPayout(venueId, tz, daily);
    return n && { date: n.date, amount: n.amount };
  }

  async payouts(venueId: string, cursor?: string): Promise<Page<FinancePayout>> {
    const rows = await this.prisma.payout.findMany({
      where: { venueId },
      orderBy: [{ payoutDate: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    const items: FinancePayout[] = rows.slice(0, PAGE).map((p) => ({
      id: p.id,
      date: date(p.payoutDate),
      periodFrom: date(p.periodFrom),
      periodTo: date(p.periodTo),
      gross: p.gross,
      commission: p.commission,
      refunds: p.refunds,
      net: p.net,
      status: p.status,
    }));
    if (!cursor) {
      // Будущая выплата — строкой «Запланировано» сверху
      const v = await this.venue(venueId);
      const n = await this.ledger.nextPayout(venueId, v.timezone, v.plan === 'pro');
      if (n) {
        items.unshift({
          id: 'next',
          date: n.date,
          periodFrom: n.from,
          periodTo: n.to,
          gross: n.totals.gross,
          commission: n.totals.commission,
          refunds: n.totals.refunds,
          net: n.amount,
          status: 'planned',
        });
      }
    }
    return { items, nextCursor: rows.length > PAGE ? rows[PAGE - 1]!.id : null };
  }

  /** Выплаты за год — CSV для бухгалтерии */
  async payoutsCsv(venueId: string): Promise<string> {
    const rows = await this.prisma.payout.findMany({ where: { venueId, payoutDate: { gte: new Date(Date.now() - 366 * 86_400_000) } }, orderBy: { payoutDate: 'desc' } });
    return csv(
      ['Дата выплаты', 'Период с', 'Период по', 'Угощений', 'Продажи, ₽', 'Комиссия Shot, ₽', 'Возвраты, ₽', 'К выплате, ₽', 'Статус'],
      rows.map((p) => [date(p.payoutDate), date(p.periodFrom), date(p.periodTo), p.giftsCount, rub(p.gross), rub(p.commission), rub(p.refunds), rub(p.net), { processing: 'В обработке', paid: 'Выплачено', failed: 'Ошибка' }[p.status]]),
    );
  }

  /** Детализация месяца по каждому угощению */
  async statementCsv(venueId: string, month: string): Promise<string> {
    const v = await this.venue(venueId);
    const { from, to } = monthBounds(month);
    const where: Prisma.GiftWhereInput = {
      venueId,
      OR: [
        { paidAt: { gte: dayStart(from, v.timezone), lt: dayStart(addDays(to, 1), v.timezone) } },
        { refundedAt: { gte: dayStart(from, v.timezone), lt: dayStart(addDays(to, 1), v.timezone) } },
      ],
    };
    const gifts = await this.prisma.gift.findMany({ where, orderBy: { paidAt: 'asc' }, include: { menuItem: { select: { title: true } } }, take: 100_000 });
    const at = (d: Date | null) => (d ? new Intl.DateTimeFormat('ru-RU', { timeZone: v.timezone, dateStyle: 'short', timeStyle: 'short' }).format(d) : '');
    const state = { pending_payment: 'Не оплачен', paid: 'Ждёт', redeemed: 'Погашен', expired: 'Сгорел', refunded: 'Возврат' };
    return csv(
      ['Оплачен', 'Позиция', 'Кол-во', 'Гость заплатил, ₽', 'Комиссия Shot, ₽', 'Вам, ₽', 'Статус', 'Возврат', 'Причина возврата'],
      gifts.map((g) => [at(g.paidAt), g.menuItem.title, g.quantity, rub(g.amount), rub(g.commission), rub(g.amount - g.commission), state[g.status], at(g.refundedAt), g.refundReason ?? '']),
    );
  }

  async documents(venueId: string): Promise<FinanceDocument[]> {
    const v = await this.venue(venueId);
    const docs: FinanceDocument[] = [];
    const current = today(v.timezone).slice(0, 7);
    for (const n of [0, -1, -2]) {
      const key = shiftMonth(current, n);
      const { from, to } = monthBounds(key);
      const has = await this.prisma.gift.count({ where: { venueId, paidAt: { gte: dayStart(from, v.timezone), lt: dayStart(addDays(to, 1), v.timezone) } }, take: 1 });
      if (has) docs.push({ kind: 'statement', title: `Детализация за ${MONTHS_GEN[Number(key.slice(5)) - 1]}`, meta: n === 0 ? 'CSV · месяц ещё идёт' : 'CSV · по каждому угощению', month: key });
    }
    const r = await this.prisma.venueRequisites.findUnique({ where: { venueId }, select: { offerAcceptedAt: true } });
    if (r) docs.push({ kind: 'offer', title: 'Договор-оферта', meta: `Принята ${r.offerAcceptedAt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: v.timezone })}` });
    return docs;
  }

  async requisites(org: OrgPrincipal): Promise<FinanceRequisites | null> {
    const r = await this.prisma.venueRequisites.findUnique({ where: { venueId: org.venueId } });
    if (!r) return null;
    const owner = org.role === 'owner';
    return {
      legalName: r.legalName,
      inn: r.inn,
      ogrn: r.ogrn,
      bik: r.bik,
      account: owner ? r.account : `•••• ${r.account.slice(-4)}`,
      verified: Boolean(r.verifiedAt),
      offerAcceptedAt: r.offerAcceptedAt.toISOString(),
      canEdit: owner,
    };
  }

  async updateRequisites(org: OrgPrincipal, input: RequisitesInput): Promise<FinanceRequisites> {
    if (org.role !== 'owner') throw new ForbiddenException('Реквизиты меняет только владелец');
    const verified = await this.provider.verifyAccount(input);
    await this.prisma.venueRequisites.upsert({
      where: { venueId: org.venueId },
      create: { venueId: org.venueId, ...input, offerAcceptedAt: new Date(), verifiedAt: verified ? new Date() : null },
      update: { ...input, verifiedAt: verified ? new Date() : null },
    });
    await this.audit.log(org, 'finance.requisites', org.venueId, { inn: input.inn, bik: input.bik, account: `••${input.account.slice(-4)}` });
    return (await this.requisites(org))!;
  }

  private async venue(id: string) {
    const v = await this.prisma.venue.findUnique({ where: { id }, select: { timezone: true, plan: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    return v;
  }
}

const rub = (k: number) => (k / 100).toFixed(2).replace('.', ',');
/** Excel в русской локали: «;» и BOM, чтобы не поехала кириллица */
const csv = (head: string[], rows: (string | number)[][]) =>
  '﻿' + [head, ...rows].map((r) => r.map((c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(';')).join('\r\n');
