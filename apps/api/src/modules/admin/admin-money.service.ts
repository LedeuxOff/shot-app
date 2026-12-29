import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CAN_MOVE_MONEY,
  REFUND_REASON_LABEL,
  type MoneyPayment,
  type MoneyPaymentRow,
  type MoneyPayments,
  type MoneyPayouts,
  type MoneyPeriod,
  type MoneySummary,
  type PaymentState,
  type PaymentStateFilter,
  type RefundReason,
  type StaffRole,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay } from '../../common/business-day';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

const DAY = 86_400_000;
const TZ = 'Europe/Moscow';
const WEEKDAY_TO = ['к прошлому вс', 'к прошлому пн', 'к прошлому вт', 'к прошлой ср', 'к прошлому чт', 'к прошлой пт', 'к прошлой сб'];
const number = (id: string) => `P-${id.slice(-6).toUpperCase()}`;
const handle = (u: { nick: string | null; name: string }) => (u.nick ? `@${u.nick}` : u.name);
const include = {
  sender: { select: { id: true, name: true, nick: true } },
  recipient: { select: { id: true, name: true, nick: true } },
  venue: { select: { id: true, name: true } },
  menuItem: { select: { title: true } },
  payments: { select: { provider: true }, take: 1 },
} satisfies Prisma.GiftInclude;
type Row = Prisma.GiftGetPayload<{ include: typeof include }>;

/** «Деньги»: платежи гостей, возвраты и выплаты заведениям по всей платформе */
@Injectable()
export class AdminMoneyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: StaffAuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  private state(g: { status: string; expiresAt: Date }): PaymentState {
    if (g.status === 'pending_payment') return 'pending';
    if (g.status === 'paid') return g.expiresAt <= new Date() ? 'expired' : 'paid';
    return g.status as PaymentState;
  }

  async summary(): Promise<MoneySummary> {
    const now = new Date();
    const { start } = businessDay(now, TZ);
    const prevStart = new Date(start.getTime() - 7 * DAY);
    const prevNow = new Date(now.getTime() - 7 * DAY);
    const [cur, prev, refunds, queued, failed, refundCount, subsLive] = await Promise.all([
      this.prisma.gift.aggregate({ where: { paidAt: { gte: start, lte: now } }, _sum: { amount: true, commission: true }, _count: { _all: true } }),
      this.prisma.gift.aggregate({ where: { paidAt: { gte: prevStart, lte: prevNow } }, _sum: { amount: true } }),
      this.prisma.$queryRaw<{ s: bigint | null }[]>`SELECT SUM(COALESCE("refundAmount", amount)) s FROM "Gift" WHERE "refundedAt" >= ${start}`,
      this.prisma.payout.count({ where: { status: 'processing' } }),
      this.prisma.payout.count({ where: { status: 'failed' } }),
      this.prisma.gift.count({ where: { refundedAt: { gte: start } } }),
      this.prisma.venueSubscription.count({ where: { status: { not: 'canceled' } } }),
    ]);
    const turnover = cur._sum.amount ?? 0;
    const before = prev._sum.amount ?? 0;
    const refunded = Number(refunds[0]?.s ?? 0);
    const dow = new Date(start.getTime() + 3 * 3600_000).getUTCDay();
    return {
      provider: this.provider.name === 'stub' ? 'Заглушка платежей' : this.provider.name,
      counts: { pay: cur._count._all, subs: subsLive, payout: queued + failed, refund: refundCount, dispute: 0 },
      kpis: {
        turnoverToday: turnover,
        turnoverDelta: before ? Math.round(((turnover - before) / before) * 100) : null,
        compareLabel: WEEKDAY_TO[dow]!,
        commissionToday: cur._sum.commission ?? 0,
        commissionAvgPercent: turnover ? Math.round(((cur._sum.commission ?? 0) / turnover) * 1000) / 10 : null,
        refundsToday: refunded,
        refundsShare: turnover ? Math.round((refunded / turnover) * 1000) / 10 : null,
        payoutsQueued: queued + failed,
        payoutsFailed: failed,
      },
    };
  }

  async payments(opts: { q?: string; period: MoneyPeriod; state: PaymentStateFilter; refundsOnly: boolean; page: number; size: number }): Promise<MoneyPayments> {
    const now = new Date();
    const { start } = businessDay(now, TZ);
    const since = opts.period === 'today' ? start : new Date(start.getTime() - (opts.period === 'week' ? 6 : 29) * DAY);
    const and: Prisma.GiftWhereInput[] = [opts.refundsOnly ? { refundedAt: { gte: since } } : { paidAt: { gte: since } }];
    if (opts.state === 'paid') and.push({ status: 'paid', expiresAt: { gt: now } });
    if (opts.state === 'expired') and.push({ OR: [{ status: 'expired' }, { status: 'paid', expiresAt: { lte: now } }] });
    if (opts.state === 'redeemed') and.push({ status: 'redeemed' });
    if (opts.state === 'refunded') and.push({ status: 'refunded' });
    const q = opts.q?.trim();
    if (q) {
      const digits = q.replace(/\D/g, '');
      const tail = q.replace(/^p-/i, '').toLowerCase();
      and.push({
        OR: [
          { id: { endsWith: tail } },
          { venue: { name: { contains: q, mode: 'insensitive' } } },
          ...(digits.length >= 4 ? [{ sender: { phone: { contains: digits } } }, { recipient: { phone: { contains: digits } } }] : []),
        ],
      });
    }
    const where: Prisma.GiftWhereInput = { AND: and };
    const [rows, found] = await Promise.all([
      this.prisma.gift.findMany({
        where,
        include,
        orderBy: opts.refundsOnly ? { refundedAt: 'desc' } : { paidAt: 'desc' },
        skip: (opts.page - 1) * opts.size,
        take: opts.size,
      }),
      this.prisma.gift.count({ where }),
    ]);
    return { items: rows.map((g) => this.row(g)), found };
  }

  private row(g: Row): MoneyPaymentRow {
    return {
      id: g.id,
      number: number(g.id),
      at: (g.paidAt ?? g.createdAt).toISOString(),
      who: `${g.sender.name} → ${g.recipient.name}`,
      venue: g.venue,
      amount: g.amount,
      method: g.payments[0]?.provider === 'stub' || !g.payments[0] ? 'Тестовая оплата' : g.payments[0].provider,
      state: this.state(g),
    };
  }

  async payment(role: StaffRole, id: string): Promise<MoneyPayment> {
    const g = await this.prisma.gift.findUnique({ where: { id }, include });
    if (!g) throw new NotFoundException('Платёж не найден');
    const state = this.state(g);
    const staff = g.refundedBy ? await this.prisma.staffAccount.findUnique({ where: { id: g.refundedBy }, select: { name: true } }) : null;
    const min = (a: Date, b: Date) => Math.max(1, Math.round((b.getTime() - a.getTime()) / 60_000));
    const timeline: MoneyPayment['timeline'] = [];
    if (g.paidAt) {
      timeline.push({ what: 'Оплачен, деньги разделены у провайдера', at: g.paidAt.toISOString() });
      timeline.push({ what: 'QR выдан получателю', at: g.paidAt.toISOString() });
    }
    if (g.redeemedAt) timeline.push({ what: `QR погашен через ${min(g.paidAt ?? g.createdAt, g.redeemedAt)} мин`, at: g.redeemedAt.toISOString() });
    if (state === 'paid') timeline.push({ what: 'Ждёт погашения — сгорит в срок', at: g.expiresAt.toISOString() });
    if (state === 'expired') timeline.push({ what: 'QR не погашен вовремя', at: g.expiresAt.toISOString() });
    if (g.refundedAt) timeline.push({ what: `Возврат${g.refundAmount ? ' частичный' : ''}: ${g.refundReason ?? 'без причины'}${staff ? ` · ${staff.name}` : ''}`, at: g.refundedAt.toISOString() });
    return {
      ...this.row(g),
      item: g.quantity > 1 ? `${g.menuItem.title} × ${g.quantity}` : g.menuItem.title,
      sender: { id: g.sender.id, handle: handle(g.sender) },
      recipient: { id: g.recipient.id, handle: handle(g.recipient) },
      commission: g.commission,
      commissionPercent: g.amount ? Math.round((g.commission / g.amount) * 100) : 0,
      refund: g.refundedAt ? { amount: g.refundAmount ?? g.amount, reason: g.refundReason, at: g.refundedAt.toISOString(), by: staff?.name ?? null } : null,
      timeline,
      canRefund: CAN_MOVE_MONEY.includes(role) && ['paid', 'expired', 'redeemed'].includes(state),
    };
  }

  /**
   * Возврат гостю: комиссия Shot возвращается полностью, доля заведения спишется из ближайшей выплаты.
   * QR-подарок аннулируется, даже при частичном возврате.
   */
  async refund(staff: StaffPrincipal, id: string, amount: number | null, reason: RefundReason): Promise<MoneyPayment> {
    const g = await this.prisma.gift.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Платёж не найден');
    if (!['paid', 'redeemed', 'expired'].includes(g.status)) throw new BadRequestException('По этому платежу возврат уже оформлен или оплаты не было');
    if (amount !== null && (amount <= 0 || amount > g.amount)) throw new BadRequestException('Сумма возврата — от 1 ₽ до суммы платежа');
    const sum = amount ?? g.amount;
    const label = REFUND_REASON_LABEL[reason];
    await this.provider.refund({ giftId: id, amount: sum, reason: label });
    const r = await this.prisma.gift.updateMany({
      where: { id, status: { in: ['paid', 'redeemed', 'expired'] } },
      data: { status: 'refunded', refundedAt: new Date(), refundAmount: amount !== null && amount < g.amount ? amount : null, refundReason: label, refundedBy: staff.id },
    });
    if (!r.count) throw new BadRequestException('Платёж изменился — обновите страницу');
    await this.audit.log(staff, 'money.refund', { type: 'gift', id }, { amount: sum, full: sum === g.amount, reason });
    return this.payment(staff.role, id);
  }

  async payouts(status: 'all' | 'processing' | 'paid' | 'failed', page: number, size: number): Promise<MoneyPayouts> {
    const where: Prisma.PayoutWhereInput = status === 'all' ? {} : { status };
    const [rows, found] = await Promise.all([
      this.prisma.payout.findMany({
        where,
        orderBy: [{ payoutDate: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        include: { venue: { select: { id: true, name: true, plan: true, status: true } } },
      }),
      this.prisma.payout.count({ where }),
    ]);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    return {
      found,
      items: rows.map((p) => ({
        id: p.id,
        venue: { id: p.venue.id, name: p.venue.name },
        schedule: p.venue.status === 'banned' ? 'заморожено' : p.venue.status === 'blocked' ? 'приостановлено' : p.venue.plan === 'pro' ? 'ежедневно' : 'еженедельно',
        periodFrom: day(p.periodFrom),
        periodTo: day(p.periodTo),
        gross: p.gross,
        net: p.net,
        status: p.status,
        failReason: p.failReason,
      })),
    };
  }

  /** Выплата не прошла — повторяем на текущие реквизиты заведения */
  async retryPayout(staff: StaffPrincipal, id: string): Promise<{ ok: true }> {
    const p = await this.prisma.payout.findUnique({ where: { id }, include: { venue: { select: { requisites: true } } } });
    if (!p) throw new NotFoundException('Выплата не найдена');
    if (p.status !== 'failed') throw new BadRequestException('Повторить можно только выплату с ошибкой');
    const req = p.venue.requisites;
    if (!req?.verifiedAt) throw new BadRequestException('У заведения не проверен счёт — сначала обновите реквизиты');
    const { externalId } = await this.provider.payout({ venueId: p.venueId, amount: p.net, bik: req.bik, account: req.account, reference: `Shot, повтор выплаты ${p.id}` });
    await this.prisma.payout.update({ where: { id }, data: { status: 'processing', externalId, failReason: null } });
    await this.audit.log(staff, 'money.payout_retry', { type: 'payout', id }, { amount: p.net });
    return { ok: true };
  }
}
