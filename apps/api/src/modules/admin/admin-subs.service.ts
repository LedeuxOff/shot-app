import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MoneySub, MoneySubRow, MoneySubs, SubMethod, ProPeriod, SubStatusFilter, SubscriptionChargeRow, SubscriptionStatus } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { SubscriptionService } from '../subscription/subscription.service';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

const DAY = 86_400_000;
const include = { venue: { select: { name: true, logoKey: true, planUntil: true, requisites: { select: { legalName: true } } } } } satisfies Prisma.VenueSubscriptionInclude;
type Sub = Prisma.VenueSubscriptionGetPayload<{ include: typeof include }>;

/** «Деньги → Подписки»: Shot Pro заведений */
@Injectable()
export class AdminSubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly subs: SubscriptionService,
    private readonly audit: StaffAuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  private async row(s: Sub, prices?: Record<ProPeriod, number>): Promise<MoneySubRow> {
    const p = prices ?? (await this.subs.prices(s.venueId));
    const period = (s.nextPeriod ?? s.period) as ProPeriod;
    return {
      venueId: s.venueId,
      kind: 'pro',
      name: s.venue.name,
      logoUrl: this.storage.url(s.venue.logoKey),
      period: s.period as ProPeriod,
      amount: s.method === 'manual' ? 0 : p[period],
      method: s.method as SubMethod,
      card: s.cardLast4 ? `${s.cardBrand ?? 'Карта'} •••• ${s.cardLast4}` : null,
      status: s.status as SubscriptionStatus,
      autoRenew: s.autoRenew,
      periodEnd: s.periodEnd.toISOString(),
      since: s.createdAt.toISOString(),
    };
  }

  async list(status: SubStatusFilter, q: string | undefined, page: number, size: number): Promise<MoneySubs> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const where: Prisma.VenueSubscriptionWhereInput = {};
    if (status !== 'all') where.status = status;
    const query = q?.trim();
    if (query) where.venue = { name: { contains: query, mode: 'insensitive' } };

    const [rows, found, active, trial, manual, revenue, paid, failed, canceled] = await Promise.all([
      this.prisma.venueSubscription.findMany({ where, include, orderBy: [{ periodEnd: 'asc' }], skip: (page - 1) * size, take: size }),
      this.prisma.venueSubscription.count({ where }),
      this.prisma.venueSubscription.count({ where: { status: { in: ['active', 'past_due'] }, method: { not: 'manual' } } }),
      this.prisma.venueSubscription.count({ where: { status: 'trial' } }),
      this.prisma.venueSubscription.count({ where: { status: 'active', method: 'manual' } }),
      this.prisma.subscriptionCharge.aggregate({ where: { status: 'paid', paidAt: { gte: monthStart } }, _sum: { amount: true } }),
      this.prisma.subscriptionCharge.count({ where: { status: 'paid', paidAt: { gte: monthStart } } }),
      this.prisma.subscriptionCharge.count({ where: { status: 'failed', createdAt: { gte: monthStart } } }),
      this.prisma.venueSubscription.count({ where: { status: 'canceled', updatedAt: { gte: monthStart } } }),
    ]);
    const items = await Promise.all(rows.map((r) => this.row(r)));
    return { kpis: { active, trial, manual, revenueMonth: revenue._sum.amount ?? 0, paidMonth: paid, failedMonth: failed, canceledMonth: canceled }, items, found };
  }

  async get(venueId: string): Promise<MoneySub> {
    const s = await this.prisma.venueSubscription.findUnique({ where: { venueId }, include });
    if (!s) throw new NotFoundException('Подписки нет');
    const charges = await this.prisma.subscriptionCharge.findMany({ where: { venueId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return {
      ...(await this.row(s)),
      legalName: s.venue.requisites?.legalName ?? null,
      planUntil: s.venue.planUntil?.toISOString() ?? null,
      charges: charges.map(
        (c): SubscriptionChargeRow => ({
          id: c.id,
          at: c.createdAt.toISOString(),
          period: c.period as ProPeriod,
          method: c.method as SubMethod,
          amount: c.amount,
          status: c.status as SubscriptionChargeRow['status'],
          note: c.note,
          invoiceNumber: c.invoiceNumber,
        }),
      ),
    };
  }

  /** Продлить бесплатно — компенсация, жест доброй воли */
  async extend(staff: StaffPrincipal, venueId: string, days: number): Promise<MoneySub> {
    const s = await this.prisma.venueSubscription.findUnique({ where: { venueId }, select: { venueId: true } });
    if (!s) throw new NotFoundException('Подписки нет');
    await this.subs.extendFree(venueId, days, `Продлено командой Shot на ${days} дн.`);
    await this.audit.log(staff, 'subscription.extend', { type: 'venue', id: venueId }, { days });
    return this.get(venueId);
  }

  /** Вернуть последнее списание — Pro выключается сразу */
  async refundLast(staff: StaffPrincipal, venueId: string): Promise<MoneySub> {
    const c = await this.prisma.subscriptionCharge.findFirst({ where: { venueId, status: 'paid', amount: { gt: 0 } }, orderBy: { paidAt: 'desc' } });
    if (!c) throw new BadRequestException('Нет оплаченных списаний');
    if (c.method === 'card') await this.provider.refund({ giftId: `sub_${c.id}`, amount: c.amount, reason: 'Возврат за Shot Pro' });
    await this.prisma.subscriptionCharge.update({ where: { id: c.id }, data: { status: 'refunded', note: c.method === 'invoice' ? 'Возврат на расчётный счёт' : 'Возвращено на карту' } });
    await this.subs.end(venueId);
    await this.audit.log(staff, 'subscription.refund', { type: 'venue', id: venueId }, { chargeId: c.id, amount: c.amount });
    return this.get(venueId);
  }

  /** Отменить автопродление — Pro доработает оплаченный срок */
  async cancel(staff: StaffPrincipal, venueId: string): Promise<MoneySub> {
    const s = await this.prisma.venueSubscription.findUnique({ where: { venueId } });
    if (!s || s.status === 'canceled') throw new BadRequestException('Подписка уже отменена');
    await this.prisma.venueSubscription.update({ where: { venueId }, data: { autoRenew: false } });
    await this.audit.log(staff, 'subscription.cancel', { type: 'venue', id: venueId });
    return this.get(venueId);
  }
}
