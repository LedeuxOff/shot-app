import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../../redis/redis.module';
import { SmsService } from '../../common/sms.service';
import { venueStatusKey } from '../org-auth/org-auth.guard';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';
import { SubscriptionService } from '../subscription/subscription.service';
import { Prisma } from '@prisma/client';
import type { AdminVenue, AdminVenueList, AdminVenueRow, AdminVenueState, AdminVenueTab, AdminFloorFilter } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { SettingsService } from '../settings/settings.service';
import { LedgerService } from '../finance/ledger.service';
import { venueRating } from '../reviews/org-reviews.service';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

const DAY = 86_400_000;
const short = (name: string | null) => {
  if (!name) return '—';
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first!;
};
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
const fmtDate = (d: Date) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).replace('.', '');

type Row = {
  id: string;
  name: string;
  formats: string[];
  logoKey: string | null;
  plan: 'basic' | 'pro';
  capacity: number;
  status: 'pending' | 'active' | 'blocked';
  sales: bigint | null;
  present: bigint;
  rating: number | null;
  reports: bigint;
  owner: string | null;
  verified: boolean | null;
  has_menu: boolean;
  floorSeats: number;
  has_floor: boolean;
};

/** «Заведения» в админке: список с продажами за 30 дней и карточка с управлением */
@Injectable()
export class AdminVenuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly ledger: LedgerService,
    private readonly audit: StaffAuditService,
    private readonly sms: SmsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly subs: SubscriptionService,
  ) {}
  private readonly log = new Logger('AdminVenues');

  async list(tab: AdminVenueTab, q: string | undefined, page: number, size: number, floor: AdminFloorFilter = 'all'): Promise<AdminVenueList> {
    const now = new Date();
    const since = new Date(now.getTime() - 30 * DAY);
    const where: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (tab === 'active') where.push(Prisma.sql`v.status = 'active'`);
    if (tab === 'blocked') where.push(Prisma.sql`v.status = 'blocked'`);
    if (tab === 'banned') where.push(Prisma.sql`v.status = 'banned'`);
    if (tab === 'pro') where.push(Prisma.sql`v.plan = 'pro'`);
    if (floor === 'yes') where.push(Prisma.sql`v."floorSeats" > 0`);
    if (floor === 'no') where.push(Prisma.sql`v."floorSeats" = 0`);
    const query = q?.trim();
    if (query) {
      const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      where.push(Prisma.sql`(v.name ILIKE ${like} OR v.address ILIKE ${like} OR EXISTS (SELECT 1 FROM "VenueRequisites" r WHERE r."venueId" = v.id AND (r.inn = ${query.replace(/\D/g, '') || '-'} OR r."legalName" ILIKE ${like})))`);
    }

    const [rows, counts, { hotThreshold }, found] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        SELECT v.id, v.name, v.formats, v."logoKey", v.plan::text plan, v.capacity, v.status::text status, v."floorSeats", EXISTS (SELECT 1 FROM "VenueFloor" f WHERE f."venueId" = v.id) has_floor,
          s.sales,
          (SELECT count(*) FROM "CheckIn" c WHERE c."venueId" = v.id AND c."endedAt" IS NULL AND c."startedAt" <= ${now} AND c."expiresAt" > ${now}) present,
          (SELECT avg(score)::float FROM "Review" r WHERE r."venueId" = v.id AND r."hiddenAt" IS NULL) rating,
          (SELECT count(*) FROM "Review" r WHERE r."venueId" = v.id AND r."reportedAt" >= ${since}) reports,
          (SELECT a.name FROM "VenueMember" m JOIN "OrgAccount" a ON a.id = m."accountId" WHERE m."venueId" = v.id AND m.role = 'owner' AND m."disabledAt" IS NULL ORDER BY m."createdAt" LIMIT 1) owner,
          (SELECT r."verifiedAt" IS NOT NULL FROM "VenueRequisites" r WHERE r."venueId" = v.id) verified,
          EXISTS (SELECT 1 FROM "MenuItem" mi WHERE mi."venueId" = v.id) has_menu
        FROM "Venue" v
        LEFT JOIN (SELECT "venueId", SUM(amount) sales FROM "Gift" WHERE "paidAt" >= ${since} GROUP BY "venueId") s ON s."venueId" = v.id
        WHERE ${Prisma.join(where, ' AND ')}
        ORDER BY s.sales DESC NULLS LAST, v."createdAt" DESC
        LIMIT ${size} OFFSET ${(page - 1) * size}`,
      Promise.all([
        this.prisma.venue.count(),
        this.prisma.venue.count({ where: { status: 'active' } }),
        this.prisma.venue.count({ where: { status: 'blocked' } }),
        this.prisma.venue.count({ where: { status: 'banned' } }),
        this.prisma.venue.count({ where: { plan: 'pro' } }),
      ]),
      this.settings.platform(),
      this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) n FROM "Venue" v WHERE ${Prisma.join(where, ' AND ')}`.then((r) => Number(r[0]?.n ?? 0)),
    ]);

    const items: AdminVenueRow[] = rows.map((r) => {
      const present = Number(r.present);
      return {
        id: r.id,
        name: r.name,
        kind: r.formats[0] ?? 'Заведение',
        owner: short(r.owner),
        logoUrl: this.storage.url(r.logoKey),
        plan: r.plan,
        present,
        capacity: r.capacity,
        hot: r.capacity > 0 && present >= Math.ceil(r.capacity * hotThreshold),
        sales30: Number(r.sales ?? 0),
        rating: r.rating === null ? null : Math.round(r.rating * 10) / 10,
        reports: Number(r.reports),
        state: this.state(r.status, r.verified, r.has_menu),
        floorSeats: r.floorSeats,
        hasFloor: r.has_floor,
      };
    });
    const [all, active, blocked, banned, pro] = counts;
    return { counts: { all, active, blocked, banned, pro }, items, found };
  }

  private state(status: string, verified: boolean | null, hasMenu: boolean): AdminVenueState {
    if (status === 'banned') return { label: 'Заблокировано', tone: 'bad' };
    if (status === 'blocked') return { label: 'Приостановлено', tone: 'bad' };
    if (!verified) return { label: 'Выплаты стоят', tone: 'warn' };
    if (!hasMenu) return { label: 'Заполняет меню', tone: 'acc' };
    return { label: 'Активно', tone: 'ok' };
  }

  async get(id: string): Promise<AdminVenue> {
    const v = await this.prisma.venue.findUnique({
      where: { id },
      include: {
        requisites: true,
        override: true,
        members: { include: { account: true }, orderBy: { createdAt: 'asc' } },
        notes: { include: { staff: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 20 },
        _count: { select: { menu: true, floors: true, posts: { where: { deletedAt: null, userId: null } }, events: { where: { status: 'published' } } } },
      },
    });
    if (!v) throw new NotFoundException('Заведение не найдено');
    const now = Date.now();
    const since = new Date(now - 30 * DAY);
    const prev = new Date(now - 60 * DAY);

    const [waiting, cur, before, refunds, checkIns, guests, rating, s, next, app] = await Promise.all([
      this.prisma.gift.aggregate({ where: { venueId: id, status: 'paid' }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.gift.aggregate({ where: { venueId: id, paidAt: { gte: since } }, _sum: { amount: true, commission: true }, _count: { _all: true } }),
      this.prisma.gift.aggregate({ where: { venueId: id, paidAt: { gte: prev, lt: since } }, _sum: { amount: true } }),
      this.prisma.gift.count({ where: { venueId: id, refundedAt: { gte: since } } }),
      this.prisma.checkIn.count({ where: { venueId: id, startedAt: { gte: since } } }),
      this.prisma.checkIn.groupBy({ by: ['userId'], where: { venueId: id, startedAt: { gte: since } } }).then((r) => r.length),
      venueRating(this.prisma, id),
      this.settings.forVenue(id),
      this.ledger.nextPayout(id, v.timezone, v.plan === 'pro'),
      this.prisma.venueApplication.findFirst({ where: { venueId: id }, select: { id: true } }),
    ]);

    const logs = await this.prisma.staffActionLog.findMany({
      where: { OR: [{ targetType: 'venue', targetId: id }, ...(app ? [{ targetType: 'application', targetId: app.id }] : [])], action: { not: 'venue.note' } },
      include: { staff: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const sales30 = cur._sum.amount ?? 0;
    const gifts30 = cur._count._all;
    const overrideActive = v.override && (!v.override.until || v.override.until.getTime() > now);
    const ov = (overrideActive ? v.override!.values : {}) as Record<string, number>;
    const custom = v.plan === 'pro' ? 'commissionProPercent' in ov : 'commissionBasePercent' in ov;

    return {
      id: v.id,
      name: v.name,
      logoUrl: this.storage.url(v.logoKey),
      coverUrl: this.storage.url(v.coverKey),
      status: v.status,
      block: v.status === 'blocked' ? { reason: v.blockReason ?? '', until: v.blockedUntil?.toISOString() ?? null } : null,
      waiting: { count: waiting._count._all, amount: waiting._sum.amount ?? 0 },
      ban: v.status === 'banned' ? this.banInfo(v, logs) : null,
      plan: v.plan,
      planUntil: v.planUntil?.toISOString() ?? null,
      legalName: v.requisites?.legalName ?? null,
      inn: v.requisites?.inn ?? null,
      createdAt: v.createdAt.toISOString(),
      kpis: {
        sales30,
        salesDelta: pct(sales30, before._sum.amount ?? 0),
        commission30: cur._sum.commission ?? 0,
        refundRate: gifts30 ? Math.round((refunds / gifts30) * 1000) / 10 : 0,
        refunds30: refunds,
        gifts30,
        checkIns30: checkIns,
        guests30: guests,
      },
      profile: {
        formats: v.formats,
        address: v.address,
        capacity: v.capacity,
        hotFrom: Math.ceil(v.capacity * s.hotThreshold),
        rating: rating.rating,
        reviews: rating.count,
        posts: v._count.posts,
        events: v._count.events,
        floorSeats: v.floorSeats,
        floors: v._count.floors,
      },
      staff: v.members.map((m) => ({
        id: m.id,
        name: m.account.name,
        login: m.account.login,
        role: m.role,
        state:
          m.disabledAt || m.account.disabledAt
            ? { label: 'Отключён', tone: 'bad' }
            : !m.account.lastSeenAt
              ? { label: 'Не входил', tone: 'warn' }
              : now - m.account.lastSeenAt.getTime() < 15 * 60_000
                ? { label: 'В сети', tone: 'ok' }
                : { label: 'Активен', tone: 'ok' },
      })),
      tariff: {
        commissionPercent: v.plan === 'pro' ? s.commissionProPercent : s.commissionBasePercent,
        custom,
        schedule: v.plan === 'pro' ? 'daily' : 'weekly',
        next: next && { date: next.date, amount: next.amount },
        payoutsStopped: !v.requisites?.verifiedAt,
      },
      notes: v.notes.map((n) => ({ id: n.id, author: n.staff.name, text: n.text, at: n.createdAt.toISOString() })),
      history: [
        ...logs.map((l) => ({ who: l.staff.name, what: this.describe(l.action, l.meta as Record<string, unknown> | null), at: l.createdAt.toISOString() })),
        ...(app ? [] : [{ who: 'Система', what: 'заведение создано', at: v.createdAt.toISOString() }]),
      ],
    };
  }

  /** Кто и сколько вернул — из записи журнала о бане */
  private banInfo(
    v: { banReason: string | null; bannedUntil: Date | null; bannedAt: Date | null; createdAt: Date },
    logs: { action: string; meta: unknown; staff: { name: string } }[],
  ): NonNullable<AdminVenue['ban']> {
    const log = logs.find((l) => l.action === 'venue.ban');
    const meta = (log?.meta ?? {}) as { refunded?: number; refundedAmount?: number };
    return {
      reason: v.banReason ?? '',
      until: v.bannedUntil?.toISOString() ?? null,
      at: (v.bannedAt ?? v.createdAt).toISOString(),
      by: log?.staff.name ?? null,
      refunded: meta.refunded ?? 0,
      refundedAmount: meta.refundedAmount ?? 0,
    };
  }

  private describe(action: string, meta: Record<string, unknown> | null): string {
    switch (action) {
      case 'application.approve':
        return 'одобрил(а) заявку и создал(а) аккаунт';
      case 'venue.block':
        return `приостановил(а): ${String(meta?.reason ?? '')}`;
      case 'venue.unblock':
        return 'вернул(а) заведение на карту';
      case 'venue.ban':
        return `заблокировал(а) ${meta?.until ? `до ${fmtDate(new Date(String(meta.until)))}` : 'навсегда'}: ${String(meta?.reason ?? '')} · возвращено угощений: ${Number(meta?.refunded ?? 0)}`;
      case 'venue.unban':
        return 'снял(а) блокировку';
      case 'venue.plan':
        return meta?.plan === 'pro' ? `включил(а) Shot Pro до ${fmtDate(new Date(String(meta.until)))}` : 'перевёл(а) на базовый тариф';
      case 'override.set':
        return 'изменил(а) индивидуальные условия';
      case 'override.remove':
        return 'вернул(а) общие условия';
      default:
        return action;
    }
  }

  async block(staff: StaffPrincipal, id: string, reason: string, until: string | null): Promise<AdminVenue> {
    const v = await this.venue(id);
    if (v.status !== 'active') throw new BadRequestException(v.status === 'blocked' ? 'Заведение уже приостановлено' : 'Заведение заблокировано — сначала снимите блокировку');
    await this.prisma.venue.update({ where: { id }, data: { status: 'blocked', blockReason: reason, blockedUntil: until ? new Date(until) : null } });
    await this.audit.log(staff, 'venue.block', { type: 'venue', id }, { reason, until });
    return this.get(id);
  }

  async unblock(staff: StaffPrincipal, id: string): Promise<AdminVenue> {
    const v = await this.venue(id);
    if (v.status !== 'blocked') throw new BadRequestException('Заведение не приостановлено');
    await this.prisma.venue.update({ where: { id }, data: { status: 'active', blockReason: null, blockedUntil: null } });
    await this.audit.log(staff, 'venue.unblock', { type: 'venue', id });
    return this.get(id);
  }

  /**
   * Бан: заведение пропадает, кабинет закрыт для любых действий, выплаты заморожены.
   * Все непогашенные угощения сразу возвращаются гостям — QR перестают работать.
   */
  async ban(staff: StaffPrincipal, id: string, reason: string, until: string | null): Promise<AdminVenue> {
    const v = await this.prisma.venue.findUnique({ where: { id }, select: { status: true, name: true, members: { where: { role: 'owner', disabledAt: null }, select: { account: { select: { phone: true } } } } } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    if (v.status === 'banned') throw new BadRequestException('Заведение уже заблокировано');
    if (until && new Date(until).getTime() <= Date.now()) throw new BadRequestException('Дата окончания блокировки должна быть в будущем');

    // Сначала статус — с этого момента новые угощения не продаются и QR не гасятся
    await this.prisma.venue.update({ where: { id }, data: { status: 'banned', banReason: reason, bannedUntil: until ? new Date(until) : null, bannedAt: new Date() } });
    await this.redis.del(venueStatusKey(id));

    let refunded = 0;
    let refundedAmount = 0;
    for (;;) {
      const gifts = await this.prisma.gift.findMany({ where: { venueId: id, status: 'paid' }, select: { id: true, amount: true }, take: 200 });
      if (!gifts.length) break;
      for (const g of gifts) {
        try {
          await this.provider.refund({ giftId: g.id, amount: g.amount, reason: 'Заведение заблокировано' });
        } catch (e) {
          // Возврат не прошёл — угощение остаётся «paid», фоновая задача вернёт его после срока
          this.log.error(`возврат ${g.id}: ${e instanceof Error ? e.message : e}`);
          continue;
        }
        const r = await this.prisma.gift.updateMany({
          where: { id: g.id, status: 'paid' },
          data: { status: 'refunded', refundedAt: new Date(), refundReason: 'Заведение заблокировано' },
        });
        refunded += r.count;
        refundedAmount += r.count * g.amount;
      }
      if (gifts.length < 200) break;
    }

    await this.audit.log(staff, 'venue.ban', { type: 'venue', id }, { reason, until, refunded, refundedAmount });
    for (const m of v.members) {
      if (m.account.phone)
        await this.sms.send(m.account.phone, `Shot: «${v.name}» заблокировано${until ? ` до ${fmtDate(new Date(until))}` : ''}. Причина: ${reason}. Поддержка: support@shot-app.ru`);
    }
    return this.get(id);
  }

  async unban(staff: StaffPrincipal, id: string): Promise<AdminVenue> {
    const v = await this.venue(id);
    if (v.status !== 'banned') throw new BadRequestException('Заведение не заблокировано');
    await this.prisma.venue.update({ where: { id }, data: { status: 'active', banReason: null, bannedUntil: null, bannedAt: null } });
    await this.redis.del(venueStatusKey(id));
    await this.audit.log(staff, 'venue.unban', { type: 'venue', id });
    return this.get(id);
  }

  async plan(staff: StaffPrincipal, id: string, plan: 'basic' | 'pro', until: string | null): Promise<AdminVenue> {
    await this.venue(id);
    if (plan === 'pro' && (!until || new Date(until).getTime() <= Date.now())) throw new BadRequestException('Укажите дату окончания Pro в будущем');
    await this.prisma.venue.update({ where: { id }, data: { plan, planUntil: plan === 'pro' ? new Date(until!) : null } });
    if (plan === 'pro') await this.subs.grantManual(id, new Date(until!));
    else await this.subs.revokeManual(id);
    await this.audit.log(staff, 'venue.plan', { type: 'venue', id }, { plan, until });
    return this.get(id);
  }

  async addNote(staff: StaffPrincipal, id: string, text: string): Promise<AdminVenue> {
    await this.venue(id);
    await this.prisma.venueNote.create({ data: { venueId: id, staffId: staff.id, text } });
    await this.audit.log(staff, 'venue.note', { type: 'venue', id });
    return this.get(id);
  }

  private async venue(id: string) {
    const v = await this.prisma.venue.findUnique({ where: { id }, select: { status: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    return v;
  }
}
