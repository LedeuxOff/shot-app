import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay, localToUtc, utcToLocal } from '../../common/business-day';

/** «2026-11-30» ± дни */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 1 — понедельник … 7 — воскресенье */
export const isoDow = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
/** Текущие рабочие сутки заведения (с 06:00) как дата */
export const today = (tz: string, now = new Date()) => utcToLocal(businessDay(now, tz).start, tz).date;
/** Начало рабочих суток date в UTC */
export const dayStart = (date: string, tz: string) => localToUtc(date, '06:00', tz);

export interface DayTotals {
  date: string;
  /** Продажи: что заплатили гости */
  gross: number;
  commission: number;
  count: number;
  /** Доля заведения в возвратах (без комиссии) — вычитается из выплаты */
  refunds: number;
  /** Возвраты гостям целиком */
  refundsFull: number;
  refundsCount: number;
}

/** Суммы по угощениям в разрезе рабочих суток заведения — одна выборка на период */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async days(venueId: string, tz: string, from: string, to: string): Promise<DayTotals[]> {
    if (from > to) return [];
    const a = dayStart(from, tz);
    const b = dayStart(addDays(to, 1), tz);
    const bd = (col: string) => Prisma.raw(`(("${col}" AT TIME ZONE 'UTC') AT TIME ZONE '${tz.replace(/'/g, '')}' - interval '6 hours')::date`);
    const rows = await this.prisma.$queryRaw<{ d: Date; gross: bigint; commission: bigint; count: bigint; refunds: bigint; refunds_full: bigint; refunds_count: bigint }[]>`
      SELECT d, SUM(gross) gross, SUM(commission) commission, SUM(cnt) count, SUM(refunds) refunds, SUM(refunds_full) refunds_full, SUM(rcnt) refunds_count FROM (
        SELECT ${bd('paidAt')} d, amount gross, commission, 1 cnt, 0 refunds, 0 refunds_full, 0 rcnt
          FROM "Gift" WHERE "venueId" = ${venueId} AND "paidAt" >= ${a} AND "paidAt" < ${b}
        UNION ALL
        SELECT ${bd('refundedAt')} d, 0, 0, 0,
          -- частичный возврат: доля заведения пропорционально сумме возврата
          ROUND(COALESCE("refundAmount", amount)::numeric * (amount - commission) / NULLIF(amount, 0))::int,
          COALESCE("refundAmount", amount), 1
          FROM "Gift" WHERE "venueId" = ${venueId} AND "refundedAt" >= ${a} AND "refundedAt" < ${b}
      ) x GROUP BY d ORDER BY d`;
    return rows.map((r) => ({
      date: r.d.toISOString().slice(0, 10),
      gross: Number(r.gross),
      commission: Number(r.commission),
      count: Number(r.count),
      refunds: Number(r.refunds),
      refundsFull: Number(r.refunds_full),
      refundsCount: Number(r.refunds_count),
    }));
  }

  /** Ближайшая выплата: накопленное с последней выплаты, включая сегодняшние сутки */
  async nextPayout(venueId: string, tz: string, daily: boolean): Promise<{ date: string; amount: number; from: string; to: string; totals: ReturnType<typeof sum> } | null> {
    const last = await this.prisma.payout.findFirst({ where: { venueId }, orderBy: { periodTo: 'desc' }, select: { periodTo: true } });
    const now = today(tz);
    const from = last ? addDays(last.periodTo.toISOString().slice(0, 10), 1) : await this.firstDay(venueId, tz);
    if (!from || from > now) return null;
    const t = sum(await this.days(venueId, tz, from, now));
    if (!t.gross && !t.refunds) return null;
    return { date: daily ? addDays(now, 1) : addDays(now, 8 - isoDow(now)), amount: t.gross - t.commission - t.refunds, from, to: now, totals: t };
  }

  /** Первые рабочие сутки с оплаченным угощением — откуда начинать выплаты */
  async firstDay(venueId: string, tz: string): Promise<string | null> {
    const g = await this.prisma.gift.findFirst({ where: { venueId, paidAt: { not: null } }, orderBy: { paidAt: 'asc' }, select: { paidAt: true } });
    return g?.paidAt ? today(tz, g.paidAt) : null;
  }
}

export const sum = (days: DayTotals[]) =>
  days.reduce(
    (s, d) => ({
      gross: s.gross + d.gross,
      commission: s.commission + d.commission,
      count: s.count + d.count,
      refunds: s.refunds + d.refunds,
      refundsFull: s.refundsFull + d.refundsFull,
      refundsCount: s.refundsCount + d.refundsCount,
    }),
    { gross: 0, commission: 0, count: 0, refunds: 0, refundsFull: 0, refundsCount: 0 },
  );
