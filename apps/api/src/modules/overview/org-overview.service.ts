import { Injectable, NotFoundException } from '@nestjs/common';
import { VENUE_ROLE_PERMISSIONS, type DayHours, type OrgOverview, type OverviewRange } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay, formatTime, localToUtc, utcToLocal } from '../../common/business-day';
import { SettingsService } from '../settings/settings.service';
import { venueRating } from '../reviews/org-reviews.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const DAY = 86_400_000;
const WEEKDAY_TO = ['к прошлому воскресенью', 'к прошлому понедельнику', 'к прошлому вторнику', 'к прошлой среде', 'к прошлому четвергу', 'к прошлой пятнице', 'к прошлой субботе'];
const WEEKDAY_AS = ['как в прошлое воскресенье', 'как в прошлый понедельник', 'как в прошлый вторник', 'как в прошлую среду', 'как в прошлый четверг', 'как в прошлую пятницу', 'как в прошлую субботу'];
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** «Обзор» кабинета: всё, что важно в эту ночь, одним запросом */
@Injectable()
export class OrgOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async get(org: OrgPrincipal, range: OverviewRange): Promise<OrgOverview> {
    const venueId = org.venueId;
    const v = await this.prisma.venue.findUnique({ where: { id: venueId }, select: { capacity: true, timezone: true, plan: true, hours: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    const tz = v.timezone;
    const now = new Date();
    const { start: dayStart } = businessDay(now, tz);
    const date = utcToLocal(dayStart, tz).date;
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();

    // Период и такой же прошлый: сегодня ↔ тот же день неделю назад (до того же часа), 7 ↔ 7, 30 ↔ 30
    const span = range === 'today' ? 1 : range === 'week' ? 7 : 30;
    const from = new Date(dayStart.getTime() - (span - 1) * DAY);
    const shift = range === 'today' ? 7 * DAY : span * DAY;
    const prevFrom = new Date(from.getTime() - shift);
    const prevTo = new Date(now.getTime() - shift);
    const compareLabel = range === 'today' ? WEEKDAY_TO[dow]! : range === 'week' ? 'к прошлой неделе' : 'к прошлым 30 дням';
    const canMoney = VENUE_ROLE_PERMISSIONS[org.role].includes('finance.manage');

    const [present, cur, prev, waiting, rating, unanswered, recent, top, event, review, hours, s] = await Promise.all([
      this.prisma.checkIn.count({ where: { venueId, endedAt: null, startedAt: { lte: now }, expiresAt: { gt: now } } }),
      this.prisma.gift.aggregate({ where: { venueId, paidAt: { gte: from, lte: now } }, _count: { _all: true }, _sum: { amount: true, commission: true } }),
      this.prisma.gift.count({ where: { venueId, paidAt: { gte: prevFrom, lte: prevTo } } }),
      this.prisma.gift.count({ where: { venueId, status: 'paid', expiresAt: { gt: now } } }),
      venueRating(this.prisma, venueId),
      this.prisma.review.count({ where: { venueId, hiddenAt: null, repliedAt: null, text: { not: null } } }),
      this.prisma.gift.findMany({
        where: { venueId, status: { in: ['paid', 'redeemed', 'expired', 'refunded'] } },
        orderBy: { paidAt: 'desc' },
        take: 5,
        include: { menuItem: { select: { title: true } }, sender: { select: { name: true } }, recipient: { select: { name: true } } },
      }),
      this.prisma.gift.groupBy({
        by: ['menuItemId'],
        where: { venueId, paidAt: { gte: new Date(dayStart.getTime() - 6 * DAY) } },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 4,
      }),
      this.prisma.event.findFirst({
        where: { venueId, status: 'published', endsAt: { gt: now } },
        orderBy: { startsAt: 'asc' },
        select: { id: true, title: true, startsAt: true, entry: true, entryPrice: true, _count: { select: { going: true } } },
      }),
      this.prisma.review.findFirst({ where: { venueId, hiddenAt: null, text: { not: null } }, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } } } }),
      this.hours(venueId, tz, date, v.hours as DayHours[] | null, now),
      this.settings.forVenue(venueId),
    ]);

    const titles = new Map(
      (await this.prisma.menuItem.findMany({ where: { id: { in: top.map((t) => t.menuItemId) } }, select: { id: true, title: true } })).map((m) => [m.id, m.title]),
    );
    const gross = cur._sum.amount ?? 0;
    const commission = cur._sum.commission ?? 0;

    return {
      now: { present, capacity: v.capacity },
      sold: cur._count._all,
      soldDelta: prev ? Math.round(((cur._count._all - prev) / prev) * 100) : null,
      compareLabel,
      money: canMoney ? { gross, net: gross - commission, commissionPercent: v.plan === 'pro' ? s.commissionProPercent : s.commissionBasePercent } : null,
      waiting,
      rating: rating.rating,
      reviews: rating.count,
      unanswered,
      ...hours,
      refLabel: WEEKDAY_AS[dow]!,
      recent: recent.map((g) => ({
        id: g.id,
        time: formatTime(g.paidAt ?? g.createdAt, tz),
        item: g.quantity > 1 ? `${g.menuItem.title} × ${g.quantity}` : g.menuItem.title,
        from: g.sender.name,
        to: g.recipient.name,
        amount: g.amount,
        status: g.status === 'paid' && g.expiresAt <= now ? 'expired' : (g.status as 'paid' | 'redeemed' | 'expired' | 'refunded'),
      })),
      top: top.map((t) => ({ name: titles.get(t.menuItemId) ?? '—', count: t._sum.quantity ?? 0 })),
      nextEvent: event && { id: event.id, title: event.title, when: this.when(event.startsAt, event.entry, event.entryPrice, tz, now), going: event._count.going },
      lastReview: review && { author: review.user.name, score: review.score, text: review.text! },
    };
  }

  /** Сколько гостей было в каждый час рабочего времени — сегодня и в тот же день неделю назад */
  private async hours(venueId: string, tz: string, date: string, schedule: DayHours[] | null, now: Date) {
    const dayIdx = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const h = schedule?.[dayIdx];
    let open = 18, close = 4;
    if (h?.open) {
      open = Number(h.from.slice(0, 2));
      const [ch, cm] = h.to.split(':').map(Number) as [number, number];
      close = cm > 0 ? ch + 1 : ch;
    }
    const slots: number[] = [];
    for (let x = open, guard = 0; guard < 24 && (slots.length === 0 || x % 24 !== close % 24); x = (x + 1) % 24, guard++) slots.push(x);
    // Рабочие сутки с 06:00: часы до 6 утра — уже следующая календарная дата
    const at = (d: string, hour: number, min: number) => localToUtc(hour < 6 ? addDays(d, 1) : d, `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`, tz);
    const today = slots.map((x) => at(date, x, 30));
    const ref = slots.map((x) => at(addDays(date, -7), x, 30));
    const current = slots.findIndex((x) => at(date, x, 0) <= now && now < at(date, (x + 1) % 24, 0));
    // Текущий час — «сейчас», прошедшие — середина часа
    if (current >= 0) today[current] = now;
    const [a, b] = await Promise.all([this.present(venueId, today), this.present(venueId, ref)]);
    return {
      hours: slots.map((x, i) => ({ hour: String(x).padStart(2, '0'), fact: today[i]! <= now ? a[i]! : null, ref: b[i]! })),
      currentHour: current >= 0 ? String(slots[current]).padStart(2, '0') : null,
    };
  }

  private async present(venueId: string, times: Date[]): Promise<number[]> {
    const iso = times.map((t) => t.toISOString());
    const rows = await this.prisma.$queryRaw<{ i: bigint; n: bigint }[]>`
      SELECT t.i, (SELECT count(*) FROM "CheckIn" c WHERE c."venueId" = ${venueId} AND c."startedAt" <= t.at AND COALESCE(c."endedAt", c."expiresAt") > t.at) n
      FROM unnest(${iso}::timestamp[]) WITH ORDINALITY AS t(at, i)`;
    const out = new Array<number>(times.length).fill(0);
    for (const r of rows) out[Number(r.i) - 1] = Number(r.n);
    return out;
  }

  private when(startsAt: Date, entry: string, price: number | null, tz: string, now: Date) {
    const d = utcToLocal(startsAt, tz).date;
    const today = utcToLocal(businessDay(now, tz).start, tz).date;
    const day =
      d === today ? 'Сегодня' : d === addDays(today, 1) ? 'Завтра' : new Intl.DateTimeFormat('ru-RU', { timeZone: tz, day: 'numeric', month: 'long', weekday: 'short' }).format(startsAt);
    const fee = entry === 'free' ? 'вход свободный' : `${entry === 'deposit' ? 'депозит' : 'вход'} ${price ? `${Math.round(price / 100).toLocaleString('ru-RU')} ₽` : 'платный'}`;
    return `${day}, ${formatTime(startsAt, tz)} · ${fee}`;
  }
}
