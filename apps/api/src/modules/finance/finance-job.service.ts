import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { SettingsService } from '../settings/settings.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { addDays, isoDow, LedgerService, sum, today, type DayTotals } from './ledger.service';

const TICK_MS = 5 * 60_000;
const LOCK = 'jobs:finance';
const BATCH = 200;

/**
 * Фоновые денежные задачи. Раз в 5 минут, на одном инстансе (блокировка в Redis):
 * 1) неиспользованные угощения после срока — возврат гостю или «сгорел»;
 * 2) статусы выплат у провайдера;
 * 3) новые выплаты за закрытые рабочие сутки.
 */
@Injectable()
export class FinanceJobService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('FinanceJob');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => void this.tick(), 5_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (!(await this.redis.set(LOCK, '1', 'PX', TICK_MS - 10_000, 'NX'))) return;
    try {
      await this.liftBans();
      await this.expireGifts();
      await this.settle();
      await this.createPayouts();
    } catch (e) {
      this.log.error(e instanceof Error ? e.stack : e);
    } finally {
      await this.redis.del(LOCK);
    }
  }

  /** Срочная блокировка закончилась — заведение возвращается само */
  private async liftBans() {
    const done = await this.prisma.venue.findMany({ where: { status: 'banned', bannedUntil: { lte: new Date() } }, select: { id: true } });
    for (const v of done) {
      await this.prisma.venue.update({ where: { id: v.id }, data: { status: 'active', banReason: null, bannedUntil: null, bannedAt: null } });
      await this.redis.del(`venue:status:${v.id}`);
      this.log.log(`блокировка снята по сроку: ${v.id}`);
    }
  }

  private async expireGifts() {
    const { giftAutoRefund } = await this.settings.platform();
    for (;;) {
      const gifts = await this.prisma.gift.findMany({ where: { status: 'paid', expiresAt: { lte: new Date() } }, take: BATCH, select: { id: true, amount: true } });
      if (!gifts.length) return;
      if (!giftAutoRefund) {
        await this.prisma.gift.updateMany({ where: { id: { in: gifts.map((g) => g.id) }, status: 'paid' }, data: { status: 'expired' } });
        continue;
      }
      for (const g of gifts) {
        const reason = 'Не забрали вовремя';
        await this.provider.refund({ giftId: g.id, amount: g.amount, reason });
        await this.prisma.gift.updateMany({ where: { id: g.id, status: 'paid' }, data: { status: 'refunded', refundedAt: new Date(), refundReason: reason } });
      }
    }
  }

  private async settle() {
    const open = await this.prisma.payout.findMany({ where: { status: 'processing', externalId: { not: null } }, take: 1000, select: { id: true, externalId: true } });
    for (const p of open) {
      const status = await this.provider.payoutStatus(p.externalId!);
      if (status !== 'processing') await this.prisma.payout.update({ where: { id: p.id }, data: { status, paidAt: status === 'paid' ? new Date() : null } });
    }
  }

  private async createPayouts() {
    let cursor: string | undefined;
    for (;;) {
      const venues = await this.prisma.venue.findMany({
        // Приостановленным платим как обычно, забаненным — выплаты заморожены до снятия блокировки
        where: { status: { in: ['active', 'blocked'] }, requisites: { verifiedAt: { not: null } } },
        select: { id: true, timezone: true, plan: true, requisites: true },
        orderBy: { id: 'asc' },
        take: BATCH,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      for (const v of venues) await this.venuePayouts(v.id, v.timezone, v.plan === 'pro', v.requisites!);
      if (venues.length < BATCH) return;
      cursor = venues.at(-1)!.id;
    }
  }

  private async venuePayouts(venueId: string, tz: string, daily: boolean, req: { bik: string; account: string }) {
    const last = await this.prisma.payout.findFirst({ where: { venueId }, orderBy: { periodTo: 'desc' }, select: { periodTo: true } });
    const from = last ? addDays(last.periodTo.toISOString().slice(0, 10), 1) : await this.ledger.firstDay(venueId, tz);
    const yesterday = addDays(today(tz), -1);
    if (!from || from > yesterday) return;

    const days = await this.ledger.days(venueId, tz, from, yesterday);
    const periods = new Map<string, { from: string; to: string; payoutDate: string; days: DayTotals[] }>();
    for (const d of days) {
      // Неделя — с понедельника по воскресенье, деньги в понедельник; незакрытую неделю не трогаем
      const monday = addDays(d.date, 1 - isoDow(d.date));
      const sunday = addDays(monday, 6);
      if (!daily && sunday > yesterday) continue;
      const key = daily ? d.date : monday;
      const p = periods.get(key) ?? { from: daily ? d.date : monday < from ? from : monday, to: daily ? d.date : sunday, payoutDate: daily ? addDays(d.date, 1) : addDays(sunday, 1), days: [] };
      p.days.push(d);
      periods.set(key, p);
    }

    for (const p of periods.values()) {
      const t = sum(p.days);
      const net = t.gross - t.commission - t.refunds;
      const payout = await this.prisma.payout.create({
        data: {
          venueId,
          periodFrom: new Date(`${p.from}T00:00:00Z`),
          periodTo: new Date(`${p.to}T00:00:00Z`),
          payoutDate: new Date(`${p.payoutDate}T00:00:00Z`),
          gross: t.gross,
          commission: t.commission,
          refunds: t.refunds,
          net,
          giftsCount: t.count,
          provider: this.provider.name,
          // Нечего переводить (всё ушло на возвраты) — закрываем сразу
          ...(net <= 0 ? { status: 'paid', paidAt: new Date() } : {}),
        },
      });
      if (net > 0) {
        const { externalId } = await this.provider.payout({ venueId, amount: net, bik: req.bik, account: req.account, reference: `Shot, выплата ${p.from}–${p.to}` });
        await this.prisma.payout.update({ where: { id: payout.id }, data: { externalId } });
      }
    }
  }
}
