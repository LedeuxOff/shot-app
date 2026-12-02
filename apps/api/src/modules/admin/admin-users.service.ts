import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import Redis from 'ioredis';
import { REPORT_REASON_LABEL, type AdminUser, type AdminUserList, type AdminUserRow, type AdminUserState, type AdminUserTab, type ReportReason } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

const DAY = 86_400_000;
const COUNTS_KEY = 'admin:users:counts';
const TARGET_TITLE: Record<string, string> = {
  profile: 'Фото и описание профиля',
  post: 'Публикация',
  comment: 'Комментарий',
  chat: 'Переписка',
  review: 'Отзыв о заведении',
  venue: 'Заведение',
};
const TARGET_KIND: Record<string, string> = { profile: 'Профиль', post: 'Пост', comment: 'Коммент', chat: 'Чат', review: 'Отзыв', venue: 'Место' };
const AUTH: Record<string, string> = { phone: 'Телефон', apple: 'Apple ID', google: 'Google' };
const VISIBILITY = { everyone: 'всем', followers: 'подписчикам', nobody: 'никому' } as const;
const reasonLabel = (r: string) => REPORT_REASON_LABEL[r as ReportReason] ?? r;
const shortDate = (d: Date) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).replace('.', '');

/** «+7 9•• ••• 12 40» — полностью номер видят только суперадмин и поддержка */
export const maskPhone = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  return `+${d.slice(0, d.length - 10)} ${d.slice(-10, -9)}•• ••• ${d.slice(-4, -2)} ${d.slice(-2)}`;
};
const ageOf = (birth: Date) => {
  const now = new Date();
  let a = now.getUTCFullYear() - birth.getUTCFullYear();
  if (now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate())) a--;
  return a;
};
const activeBan = (u: { bannedAt: Date | null; bannedUntil: Date | null }) => Boolean(u.bannedAt && (!u.bannedUntil || u.bannedUntil.getTime() > Date.now()));

/** «Пользователи» в админке: поиск, жалобы, предупреждения и блокировки */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: StaffAuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private bannedWhere(): Prisma.UserWhereInput {
    return { bannedAt: { not: null }, OR: [{ bannedUntil: null }, { bannedUntil: { gt: new Date() } }] };
  }

  async list(tab: AdminUserTab, q: string | undefined, page: number, size: number): Promise<AdminUserList> {
    const since = new Date(Date.now() - 30 * DAY);
    const where: Prisma.UserWhereInput[] = [{ deletedAt: null }];
    if (tab === 'flag') where.push({ reportsAbout: { some: { createdAt: { gte: since } } } });
    if (tab === 'age') where.push({ ageStatus: 'pending' });
    if (tab === 'ban') where.push(this.bannedWhere());
    const query = q?.trim();
    if (query) {
      const digits = query.replace(/\D/g, '');
      where.push({
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { nick: { contains: query.replace(/^@/, '').toLowerCase() } },
          ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : []),
          { id: query },
        ],
      });
    }

    const users = await this.prisma.user.findMany({
      where: { AND: where },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * size,
      take: size,
    });
    const ids = users.map((u) => u.id);
    const [checkIns, reports, counts, filtered] = await Promise.all([
      this.prisma.checkIn.groupBy({ by: ['userId'], where: { userId: { in: ids }, startedAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.report.groupBy({ by: ['targetUserId'], where: { targetUserId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
      this.counts(since),
      // Без поиска число уже есть в счётчиках вкладок
      query ? this.prisma.user.count({ where: { AND: where } }) : null,
    ]);
    const ci = new Map(checkIns.map((c) => [c.userId, c._count._all]));
    const rp = new Map(reports.map((r) => [r.targetUserId, r._count._all]));

    const items: AdminUserRow[] = users.map((u) => ({
      id: u.id,
      name: u.name,
      age: ageOf(u.birthDate),
      nick: u.nick,
      registeredAt: u.createdAt.toISOString(),
      phoneMasked: maskPhone(u.phone),
      level: u.level,
      checkIns30: ci.get(u.id) ?? 0,
      reports30: rp.get(u.id) ?? 0,
      state: this.state(u),
    }));
    return { ...counts, items, found: filtered ?? counts.counts[tab] };
  }

  /** Счётчики по всей базе — дорогие на миллионах строк, поэтому кэш на минуту */
  private async counts(since: Date): Promise<Pick<AdminUserList, 'counts' | 'total' | 'ageVerified'>> {
    const cached = await this.redis.get(COUNTS_KEY);
    if (cached) return JSON.parse(cached) as Pick<AdminUserList, 'counts' | 'total' | 'ageVerified'>;
    const [all, flag, age, ban, ageVerified] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({ where: { deletedAt: null, reportsAbout: { some: { createdAt: { gte: since } } } } }),
      this.prisma.user.count({ where: { deletedAt: null, ageStatus: 'pending' } }),
      this.prisma.user.count({ where: { deletedAt: null, ...this.bannedWhere() } }),
      this.prisma.user.count({ where: { deletedAt: null, ageStatus: 'verified' } }),
    ]);
    const result = { counts: { all, flag, age, ban }, total: all, ageVerified };
    await this.redis.set(COUNTS_KEY, JSON.stringify(result), 'EX', 60);
    return result;
  }

  private state(u: { bannedAt: Date | null; bannedUntil: Date | null; ageStatus: string }): AdminUserState {
    if (activeBan(u)) return { label: u.bannedUntil ? `Заблокирован до ${shortDate(u.bannedUntil)}` : 'Заблокирован навсегда', tone: 'bad' };
    if (u.ageStatus === 'pending') return { label: 'Ждёт проверки возраста', tone: 'warn' };
    return { label: 'Активен', tone: 'ok' };
  }

  async get(id: string): Promise<AdminUser> {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.deletedAt) throw new NotFoundException('Пользователь не найден');
    const since = new Date(Date.now() - 30 * DAY);

    const [checkIns30, venues30, sent, received, redeemed, reports, recent, sanctions] = await Promise.all([
      this.prisma.checkIn.count({ where: { userId: id, startedAt: { gte: since } } }),
      this.prisma.checkIn.groupBy({ by: ['venueId'], where: { userId: id, startedAt: { gte: since } } }).then((r) => r.length),
      this.prisma.gift.aggregate({ where: { senderId: id, paidAt: { not: null } }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.gift.count({ where: { recipientId: id, paidAt: { not: null } } }),
      this.prisma.gift.count({ where: { recipientId: id, status: 'redeemed' } }),
      this.prisma.report.findMany({ where: { targetUserId: id }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.checkIn.findMany({ where: { userId: id }, orderBy: { startedAt: 'desc' }, take: 6, include: { venue: { select: { name: true } } } }),
      this.prisma.userSanction.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20, include: { staff: { select: { name: true } } } }),
    ]);

    // Жалобы на одно и то же — одной строкой
    const groups = new Map<string, AdminUser['reports'][number] & { reasonSet: Set<string> }>();
    for (const r of reports) {
      const key = `${r.targetType}:${r.targetId}`;
      const g = groups.get(key);
      if (g) {
        g.count++;
        g.reasonSet.add(reasonLabel(r.reason));
        if (r.status === 'open') g.status = 'open';
        continue;
      }
      groups.set(key, {
        key,
        type: TARGET_KIND[r.targetType] ?? r.targetType,
        title: r.comment?.slice(0, 80) || TARGET_TITLE[r.targetType] || 'Контент',
        count: 1,
        reasons: [],
        reasonSet: new Set([reasonLabel(r.reason)]),
        status: r.status,
        at: r.createdAt.toISOString(),
      });
    }

    return {
      id: u.id,
      name: u.name,
      age: ageOf(u.birthDate),
      nick: u.nick,
      level: u.level,
      registeredAt: u.createdAt.toISOString(),
      ageStatus: u.ageStatus,
      state: this.state(u),
      ban: activeBan(u) ? { reason: u.banReason ?? '', until: u.bannedUntil?.toISOString() ?? null, at: u.bannedAt!.toISOString() } : null,
      kpis: {
        checkIns30,
        venues30,
        giftsSent: sent._count._all,
        giftsSentAmount: sent._sum.amount ?? 0,
        giftsReceived: received,
        giftsRedeemed: redeemed,
        reports: reports.length,
        reporters: new Set(reports.map((r) => r.authorId)).size,
      },
      reports: [...groups.values()].slice(0, 10).map(({ reasonSet, ...g }) => ({ ...g, reasons: [...reasonSet] })),
      checkIns: recent.map((c) => ({ venue: c.venue.name, at: c.startedAt.toISOString() })),
      info: {
        phoneMasked: maskPhone(u.phone),
        birthDate: u.birthDate.toISOString().slice(0, 10),
        auth: [AUTH[u.authProvider] ?? u.authProvider, u.device].filter(Boolean).join(' · '),
        city: u.city,
        lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
        visibility: VISIBILITY[u.checkInVisibility],
      },
      sanctions: sanctions.map((s) => ({
        kind: s.kind,
        what:
          s.kind === 'warning'
            ? `Предупреждение · ${s.reason}`
            : s.kind === 'ban'
              ? `Блокировка ${s.until ? `до ${shortDate(s.until)}` : 'навсегда'} · ${s.reason}`
              : 'Блокировка снята',
        who: s.staff?.name ?? 'Система',
        at: s.createdAt.toISOString(),
      })),
    };
  }

  async phone(staff: StaffPrincipal, id: string): Promise<{ phone: string }> {
    const u = await this.prisma.user.findUnique({ where: { id }, select: { phone: true } });
    if (!u) throw new NotFoundException('Пользователь не найден');
    await this.audit.log(staff, 'user.phone_view', { type: 'user', id });
    return { phone: u.phone };
  }

  async warn(staff: StaffPrincipal, id: string, reason: ReportReason): Promise<AdminUser> {
    await this.exists(id);
    const text = reasonLabel(reason).toLowerCase();
    await this.prisma.userSanction.create({ data: { userId: id, staffId: staff.id, kind: 'warning', reason: text } });
    await this.audit.log(staff, 'user.warn', { type: 'user', id }, { reason });
    return this.get(id);
  }

  /**
   * Блокировка: человек видит причину и срок, его чек-ины скрываются, переписки замораживаются.
   * Неиспользованные подарки остаются у получателей — деньги не трогаем.
   */
  async ban(staff: StaffPrincipal, id: string, reason: ReportReason, days: number | null): Promise<AdminUser> {
    const u = await this.exists(id);
    if (activeBan(u)) throw new BadRequestException('Пользователь уже заблокирован');
    const until = days ? new Date(Date.now() + days * DAY) : null;
    const text = reasonLabel(reason).toLowerCase();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { bannedAt: new Date(), bannedUntil: until, banReason: text } }),
      this.prisma.userSanction.create({ data: { userId: id, staffId: staff.id, kind: 'ban', reason: text, until } }),
      // Чек-ины сразу снимаем — заблокированного не видно в «Сейчас здесь»
      this.prisma.checkIn.updateMany({ where: { userId: id, endedAt: null }, data: { endedAt: new Date() } }),
    ]);
    await this.redis.del(COUNTS_KEY);
    await this.audit.log(staff, 'user.ban', { type: 'user', id }, { reason, days });
    return this.get(id);
  }

  async unban(staff: StaffPrincipal, id: string): Promise<AdminUser> {
    const u = await this.exists(id);
    if (!activeBan(u)) throw new BadRequestException('Пользователь не заблокирован');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { bannedAt: null, bannedUntil: null, banReason: null } }),
      this.prisma.userSanction.create({ data: { userId: id, staffId: staff.id, kind: 'unban', reason: '' } }),
    ]);
    await this.redis.del(COUNTS_KEY);
    await this.audit.log(staff, 'user.unban', { type: 'user', id });
    return this.get(id);
  }

  private async exists(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, select: { id: true, bannedAt: true, bannedUntil: true } });
    if (!u) throw new NotFoundException('Пользователь не найден');
    return u;
  }
}
