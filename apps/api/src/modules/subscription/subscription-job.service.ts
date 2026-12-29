import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { PRO_GRACE_DAYS } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { SubscriptionService } from './subscription.service';

const TICK_MS = 5 * 60_000;
const LOCK = 'jobs:subscriptions';
const BATCH = 100;
const DAY = 86_400_000;

/** Каждые 5 минут: продления, окончания, повторные списания, оплаченные счета */
@Injectable()
export class SubscriptionJobService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('SubscriptionJob');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly subs: SubscriptionService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => void this.tick(), 7_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (!(await this.redis.set(LOCK, '1', 'PX', TICK_MS - 10_000, 'NX'))) return;
    try {
      await this.renewals();
      await this.retries();
      await this.invoices();
      await this.manualExpired();
      await this.syncManual();
    } catch (e) {
      this.log.error(e instanceof Error ? e.stack : e);
    } finally {
      await this.redis.del(LOCK);
    }
  }

  private async renewals() {
    const now = new Date();
    const due = await this.prisma.venueSubscription.findMany({ where: { status: { in: ['trial', 'active'] }, periodEnd: { lte: now } }, take: BATCH });
    for (const sub of due) {
      if (sub.autoRenew && sub.method === 'card') await this.subs.renew(sub);
      else await this.subs.end(sub.venueId);
    }
  }

  /** Не прошло списание: пробуем раз в сутки, после льготных дней — выключаем Pro */
  private async retries() {
    const now = Date.now();
    const subs = await this.prisma.venueSubscription.findMany({ where: { status: 'past_due' }, take: BATCH });
    for (const sub of subs) {
      if (now >= sub.periodEnd.getTime() + PRO_GRACE_DAYS * DAY || !sub.autoRenew) await this.subs.end(sub.venueId);
      else if (!sub.failedAt || now - sub.failedAt.getTime() >= DAY) await this.subs.renew(sub);
    }
  }

  private async invoices() {
    const pending = await this.prisma.subscriptionCharge.findMany({ where: { status: 'pending', method: 'invoice' }, take: BATCH });
    for (const c of pending) {
      if ((await this.provider.invoiceStatus({ number: c.invoiceNumber ?? c.id, createdAt: c.createdAt })) === 'paid') await this.subs.invoicePaid(c);
    }
  }

  /** Pro, выданный до появления подписок (или в базе руками), — оформляем как ручную подписку, чтобы он был виден в админке */
  private async syncManual() {
    const venues = await this.prisma.venue.findMany({ where: { plan: 'pro', subscription: null }, select: { id: true, planUntil: true }, take: BATCH });
    for (const v of venues) await this.subs.grantManual(v.id, v.planUntil);
  }

  /** Pro, выданный вручную с датой окончания, тоже заканчивается */
  private async manualExpired() {
    const venues = await this.prisma.venue.findMany({
      where: { plan: 'pro', planUntil: { lte: new Date() }, OR: [{ subscription: null }, { subscription: { status: 'canceled' } }] },
      select: { id: true },
      take: BATCH,
    });
    for (const v of venues) {
      await this.prisma.$transaction([
        this.prisma.venue.update({ where: { id: v.id }, data: { plan: 'basic', planUntil: null } }),
        this.prisma.venueBookingSettings.updateMany({ where: { venueId: v.id, source: 'plan', enabled: true }, data: { enabled: false } }),
      ]);
    }
  }
}
