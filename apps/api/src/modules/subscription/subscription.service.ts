import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { SubscriptionCharge, VenueSubscription } from '@prisma/client';
import { PRO_FOREVER, PRO_GRACE_DAYS, type ProMethod, type SubMethod, type ProPeriod, type SubscriptionChargeRow, type SubscriptionStatus, type TariffView } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const DAY = 86_400_000;
const addPeriod = (from: Date, p: ProPeriod) => {
  const d = new Date(from);
  if (p === 'year') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
};

/** Подписка Shot Pro: оформление, продление, отмена. Venue.plan / planUntil — что действует сейчас */
@Injectable()
export class SubscriptionService {
  private readonly log = new Logger('Subscription');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async prices(venueId: string): Promise<Record<ProPeriod, number>> {
    const s = await this.settings.forVenue(venueId);
    return { month: s.proPriceMonthly * 100, year: s.proPriceYearly * 100 };
  }

  async view(venueId: string): Promise<TariffView> {
    const since = new Date(Date.now() - 30 * DAY);
    const [v, sub, charges, s, sales] = await Promise.all([
      this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { plan: true, planUntil: true, requisites: { select: { legalName: true } } } }),
      this.prisma.venueSubscription.findUnique({ where: { venueId } }),
      this.prisma.subscriptionCharge.findMany({ where: { venueId }, orderBy: { createdAt: 'desc' }, take: 24 }),
      this.settings.forVenue(venueId),
      this.prisma.gift.aggregate({ where: { venueId, paidAt: { gte: since }, refundedAt: null }, _sum: { amount: true } }),
    ]);
    const prices = { month: s.proPriceMonthly * 100, year: s.proPriceYearly * 100 };
    const sales30 = sales._sum.amount ?? 0;
    const live = sub && sub.status !== 'canceled' && sub.method !== 'manual';
    return {
      plan: v.plan,
      planUntil: v.planUntil?.toISOString() ?? null,
      prices,
      trialDays: s.proTrialDays,
      trialAvailable: s.proTrialDays > 0 && !sub?.trialUsed,
      commission: { base: s.commissionBasePercent, pro: s.commissionProPercent },
      savings: { sales30, saved: Math.round((sales30 * (s.commissionBasePercent - s.commissionProPercent)) / 100) },
      subscription: live
        ? {
            period: sub.period as ProPeriod,
            nextPeriod: (sub.nextPeriod as ProPeriod | null) ?? null,
            method: sub.method as ProMethod,
            status: sub.status as SubscriptionStatus,
            autoRenew: sub.autoRenew,
            periodEnd: sub.periodEnd.toISOString(),
            card: sub.cardLast4 ? { brand: sub.cardBrand ?? 'Карта', last4: sub.cardLast4 } : null,
            nextCharge: sub.autoRenew && sub.status !== 'awaiting_invoice' ? { date: sub.periodEnd.toISOString(), amount: prices[(sub.nextPeriod ?? sub.period) as ProPeriod] } : null,
          }
        : null,
      manual: v.plan === 'pro' && !live,
      legalName: v.requisites?.legalName ?? null,
      charges: charges.map(toRow),
    };
  }

  /** Подключить Pro: карта (с пробным периодом, если он есть) или счёт на юрлицо */
  async start(actor: OrgPrincipal, period: ProPeriod, method: ProMethod): Promise<TariffView> {
    const venueId = actor.venueId;
    const [sub, s, v] = await Promise.all([
      this.prisma.venueSubscription.findUnique({ where: { venueId } }),
      this.settings.forVenue(venueId),
      this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { plan: true, planUntil: true, requisites: { select: { legalName: true } } } }),
    ]);
    if (sub && sub.status !== 'canceled' && sub.method !== 'manual') throw new BadRequestException('Подписка уже оформлена');
    const amount = (period === 'year' ? s.proPriceYearly : s.proPriceMonthly) * 100;
    const now = new Date();
    // если Pro уже действует (выдан вручную или не истёк) — новый период начнётся после него
    const from = v.plan === 'pro' && v.planUntil && v.planUntil > now ? v.planUntil : now;

    if (method === 'invoice') {
      if (!v.requisites) throw new BadRequestException('Сначала заполните реквизиты в «Финансах» — на них выставим счёт');
      const number = `SP-${now.getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      await this.prisma.$transaction([
        this.prisma.venueSubscription.upsert({
          where: { venueId },
          create: { venueId, period, method, status: 'awaiting_invoice', periodEnd: from, autoRenew: false },
          update: { period, nextPeriod: null, method, status: 'awaiting_invoice', periodEnd: from, autoRenew: false, failedAt: null },
        }),
        this.prisma.subscriptionCharge.create({ data: { venueId, amount, period, method, status: 'pending', invoiceNumber: number, note: `Счёт на ${v.requisites.legalName}` } }),
      ]);
      await this.audit.log(actor, 'subscription.invoice', venueId, { period, amount, number });
      return this.view(venueId);
    }

    const card = await this.provider.bindCard({ venueId });
    const trial = s.proTrialDays > 0 && !sub?.trialUsed;
    const cardData = { cardToken: card.token, cardBrand: card.brand, cardLast4: card.last4 };
    if (trial) {
      const end = new Date(from.getTime() + s.proTrialDays * DAY);
      await this.prisma.$transaction([
        this.prisma.venueSubscription.upsert({
          where: { venueId },
          create: { venueId, period, method, status: 'trial', periodEnd: end, trialUsed: true, ...cardData },
          update: { period, nextPeriod: null, method, status: 'trial', periodEnd: end, trialUsed: true, autoRenew: true, failedAt: null, ...cardData },
        }),
        this.prisma.venue.update({ where: { id: venueId }, data: { plan: 'pro', planUntil: end } }),
      ]);
      await this.audit.log(actor, 'subscription.trial', venueId, { period, until: end.toISOString() });
      return this.view(venueId);
    }

    const r = await this.provider.chargeCard({ token: card.token, amount, reference: `Shot Pro · ${period} · ${venueId}` });
    if (!r.ok) {
      await this.prisma.subscriptionCharge.create({ data: { venueId, amount, period, method, status: 'failed', note: r.reason } });
      throw new BadRequestException(`Оплата не прошла: ${r.reason}`);
    }
    const end = addPeriod(from, period);
    await this.prisma.$transaction([
      this.prisma.venueSubscription.upsert({
        where: { venueId },
        create: { venueId, period, method, status: 'active', periodEnd: end, ...cardData },
        update: { period, nextPeriod: null, method, status: 'active', periodEnd: end, autoRenew: true, failedAt: null, ...cardData },
      }),
      this.prisma.subscriptionCharge.create({ data: { venueId, amount, period, method, status: 'paid', externalId: r.externalId, paidAt: new Date() } }),
      this.prisma.venue.update({ where: { id: venueId }, data: { plan: 'pro', planUntil: end } }),
    ]);
    await this.audit.log(actor, 'subscription.start', venueId, { period, amount });
    return this.view(venueId);
  }

  /** Pro, выданный командой Shot: подписка без оплаты, не продлевается */
  async grantManual(venueId: string, until: Date | null): Promise<void> {
    const sub = await this.prisma.venueSubscription.findUnique({ where: { venueId } });
    // платная подписка главнее — меняется только срок Pro
    if (sub && sub.status !== 'canceled' && sub.method !== 'manual') return;
    const periodEnd = until ?? new Date(PRO_FOREVER);
    await this.prisma.venueSubscription.upsert({
      where: { venueId },
      create: { venueId, period: 'month', method: 'manual', status: 'active', autoRenew: false, periodEnd },
      update: { method: 'manual', status: 'active', autoRenew: false, nextPeriod: null, periodEnd, failedAt: null },
    });
  }

  /** Бесплатно продлить Pro на N дней (команда Shot или промокод) */
  async extendFree(venueId: string, days: number, note: string): Promise<Date> {
    const [s, v] = await Promise.all([
      this.prisma.venueSubscription.findUnique({ where: { venueId } }),
      this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { plan: true, planUntil: true } }),
    ]);
    const live = s && s.status !== 'canceled';
    const base = Math.max(Date.now(), live ? s.periodEnd.getTime() : 0, v.plan === 'pro' ? (v.planUntil?.getTime() ?? 0) : 0);
    const end = new Date(base + days * DAY);
    await this.prisma.$transaction([
      live
        ? this.prisma.venueSubscription.update({ where: { venueId }, data: { periodEnd: end, status: s.status === 'past_due' ? 'active' : s.status, failedAt: null } })
        : this.prisma.venueSubscription.upsert({
            where: { venueId },
            create: { venueId, period: 'month', method: 'manual', status: 'active', autoRenew: false, periodEnd: end },
            update: { method: 'manual', status: 'active', autoRenew: false, nextPeriod: null, periodEnd: end, failedAt: null },
          }),
      this.prisma.venue.update({ where: { id: venueId }, data: { plan: 'pro', planUntil: end } }),
      this.prisma.subscriptionCharge.create({ data: { venueId, amount: 0, period: s?.period ?? 'month', method: live ? s.method : 'manual', status: 'paid', paidAt: new Date(), note } }),
    ]);
    return end;
  }

  /** Команда Shot выключила Pro */
  async revokeManual(venueId: string): Promise<void> {
    await this.prisma.venueSubscription.updateMany({ where: { venueId, method: 'manual', status: { not: 'canceled' } }, data: { status: 'canceled' } });
  }

  private async live(venueId: string): Promise<VenueSubscription> {
    const sub = await this.prisma.venueSubscription.findUnique({ where: { venueId } });
    if (!sub || sub.status === 'canceled' || sub.method === 'manual') throw new BadRequestException('Подписки нет');
    return sub;
  }

  async setAutoRenew(actor: OrgPrincipal, on: boolean): Promise<TariffView> {
    const sub = await this.live(actor.venueId);
    if (sub.method !== 'card') throw new BadRequestException('Подписка по счёту не продлевается автоматически');
    await this.prisma.venueSubscription.update({ where: { venueId: actor.venueId }, data: { autoRenew: on } });
    await this.audit.log(actor, on ? 'subscription.resume' : 'subscription.cancel', actor.venueId);
    return this.view(actor.venueId);
  }

  /** Сменить срок — со следующего продления */
  async setNextPeriod(actor: OrgPrincipal, period: ProPeriod): Promise<TariffView> {
    const sub = await this.live(actor.venueId);
    await this.prisma.venueSubscription.update({ where: { venueId: actor.venueId }, data: { nextPeriod: period === sub.period ? null : period } });
    await this.audit.log(actor, 'subscription.period', actor.venueId, { period });
    return this.view(actor.venueId);
  }

  async changeCard(actor: OrgPrincipal): Promise<TariffView> {
    await this.live(actor.venueId);
    const card = await this.provider.bindCard({ venueId: actor.venueId });
    await this.prisma.venueSubscription.update({ where: { venueId: actor.venueId }, data: { cardToken: card.token, cardBrand: card.brand, cardLast4: card.last4 } });
    await this.audit.log(actor, 'subscription.card', actor.venueId, { last4: card.last4 });
    // карта сменилась после неудачного списания — пробуем сразу
    const sub = await this.prisma.venueSubscription.findUniqueOrThrow({ where: { venueId: actor.venueId } });
    if (sub.status === 'past_due') await this.renew(sub);
    return this.view(actor.venueId);
  }

  /** Продление по карте; вызывается задачей, когда период закончился */
  async renew(sub: VenueSubscription): Promise<void> {
    const period = (sub.nextPeriod ?? sub.period) as ProPeriod;
    const amount = (await this.prices(sub.venueId))[period];
    const r = sub.cardToken ? await this.provider.chargeCard({ token: sub.cardToken, amount, reference: `Shot Pro · ${period} · ${sub.venueId}` }) : ({ ok: false, reason: 'Карта не привязана' } as const);
    if (!r.ok) {
      await this.prisma.$transaction([
        this.prisma.subscriptionCharge.create({ data: { venueId: sub.venueId, amount, period, method: 'card', status: 'failed', note: `${r.reason} — повторим через день` } }),
        this.prisma.venueSubscription.update({ where: { venueId: sub.venueId }, data: { status: 'past_due', failedAt: new Date() } }),
        // Pro держим ещё несколько дней, пока пытаемся списать
        this.prisma.venue.update({ where: { id: sub.venueId }, data: { planUntil: new Date(sub.periodEnd.getTime() + PRO_GRACE_DAYS * DAY) } }),
      ]);
      this.log.warn(`продление не прошло ${sub.venueId}: ${r.reason}`);
      return;
    }
    const end = addPeriod(sub.periodEnd > new Date() ? sub.periodEnd : new Date(), period);
    await this.prisma.$transaction([
      this.prisma.subscriptionCharge.create({ data: { venueId: sub.venueId, amount, period, method: 'card', status: 'paid', externalId: r.externalId, paidAt: new Date() } }),
      this.prisma.venueSubscription.update({ where: { venueId: sub.venueId }, data: { status: 'active', period, nextPeriod: null, periodEnd: end, failedAt: null } }),
      this.prisma.venue.update({ where: { id: sub.venueId }, data: { plan: 'pro', planUntil: end } }),
    ]);
  }

  /** Подписка закончилась: Pro выключаем, брони по схеме — тоже */
  async end(venueId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.venueSubscription.update({ where: { venueId }, data: { status: 'canceled' } }),
      this.prisma.venue.update({ where: { id: venueId }, data: { plan: 'basic', planUntil: null } }),
      this.prisma.venueBookingSettings.updateMany({ where: { venueId, source: 'plan', enabled: true }, data: { enabled: false } }),
    ]);
    this.log.log(`Pro закончился: ${venueId}`);
  }

  /** Счёт оплачен — включаем Pro на период */
  async invoicePaid(charge: SubscriptionCharge): Promise<void> {
    const sub = await this.prisma.venueSubscription.findUnique({ where: { venueId: charge.venueId } });
    const v = await this.prisma.venue.findUniqueOrThrow({ where: { id: charge.venueId }, select: { plan: true, planUntil: true } });
    const now = new Date();
    const from = v.plan === 'pro' && v.planUntil && v.planUntil > now ? v.planUntil : now;
    const end = addPeriod(from, charge.period as ProPeriod);
    await this.prisma.$transaction([
      this.prisma.subscriptionCharge.update({ where: { id: charge.id }, data: { status: 'paid', paidAt: now } }),
      this.prisma.venueSubscription.update({ where: { venueId: charge.venueId }, data: { status: 'active', periodEnd: end, autoRenew: false, period: charge.period } }),
      this.prisma.venue.update({ where: { id: charge.venueId }, data: { plan: 'pro', planUntil: end } }),
    ]);
    if (!sub) this.log.warn(`оплачен счёт без подписки ${charge.venueId}`);
  }
}

function toRow(c: SubscriptionCharge): SubscriptionChargeRow {
  return {
    id: c.id,
    at: c.createdAt.toISOString(),
    period: c.period as ProPeriod,
    method: c.method as SubMethod,
    amount: c.amount,
    status: c.status as SubscriptionChargeRow['status'],
    note: c.note,
    invoiceNumber: c.invoiceNumber,
  };
}
