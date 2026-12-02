import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import type { OrgMe } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RateLimitService } from '../../common/rate-limit.service';
import { OrgSessionService, type SessionMeta } from './org-session.service';
import { TwoFactorService } from './two-factor.service';
import { StorageService } from '../storage/storage.service';
import type { LoginDto, OrgJwtPayload, OrgPrincipal } from './org-auth.types';

const INVALID = 'Неверный логин или пароль';

export type LoginResult =
  | { status: 'ok'; accountId: string }
  | { status: 'code_required'; challengeId: string; phoneMask: string };

/** Заведения, в кабинет которых можно войти: приостановленные — работают, забаненные — только экран блокировки */
const VISIBLE_STATUSES: ('active' | 'blocked' | 'banned')[] = ['active', 'blocked', 'banned'];

@Injectable()
export class OrgAuthService {
  /** Сверяем пароль даже для несуществующего логина — чтобы по времени ответа нельзя было подбирать логины */
  private readonly dummyHash = hash('timing-safe-dummy-password');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly sessions: OrgSessionService,
    private readonly twoFactor: TwoFactorService,
    private readonly limits: RateLimitService,
    private readonly storage: StorageService,
  ) {}

  async login(dto: LoginDto, ip: string): Promise<LoginResult> {
    await this.limits.hit(`org:login:${dto.login}`, 10, 15 * 60);
    await this.limits.hit(`org:login-ip:${ip}`, 50, 15 * 60);

    const account = await this.prisma.orgAccount.findUnique({
      where: { login: dto.login },
      include: { memberships: { where: { disabledAt: null, venue: { status: { in: VISIBLE_STATUSES } } } } },
    });
    const passwordOk = await verify(account?.passwordHash ?? (await this.dummyHash), dto.password);
    if (!account || !passwordOk || account.disabledAt || account.memberships.length === 0) {
      throw new UnauthorizedException(INVALID);
    }

    if (account.memberships.some((m) => m.role === 'owner')) {
      if (!account.phone) throw new ForbiddenException('У владельца не указан телефон — напишите в поддержку Shot');
      const challenge = await this.twoFactor.start(account.id, account.phone, dto.venueId);
      return { status: 'code_required', ...challenge };
    }
    return { status: 'ok', accountId: account.id };
  }

  async verifyCode(challengeId: string, code: string) {
    const challenge = await this.twoFactor.verify(challengeId, code);
    return { accountId: challenge.accountId, venueId: challenge.venueId };
  }

  /** Выдаёт access-токен на выбранное заведение (или первое доступное) и refresh-сессию */
  async issue(accountId: string, venueId: string | undefined, meta: SessionMeta) {
    const accessToken = await this.accessFor(accountId, venueId);
    const payload = this.jwt.decode<OrgJwtPayload>(accessToken);
    const refreshToken = await this.sessions.create(accountId, payload.vid, meta);
    await Promise.all([
      this.touch(accountId),
      this.prisma.actionLog.create({ data: { venueId: payload.vid, memberId: payload.mid, action: 'auth.login', meta: { ua: meta.userAgent?.slice(0, 200) ?? null } } }),
    ]);
    return { accessToken, refreshToken };
  }

  /** Последняя активность — для списка сотрудников */
  async touch(accountId: string) {
    await this.prisma.orgAccount.update({ where: { id: accountId }, data: { lastSeenAt: new Date() } });
  }

  async accessFor(accountId: string, venueId?: string | null): Promise<string> {
    const memberships = await this.prisma.venueMember.findMany({
      where: { accountId, disabledAt: null, venue: { status: { in: VISIBLE_STATUSES } }, account: { disabledAt: null } },
      orderBy: { createdAt: 'asc' },
      include: { venue: { select: { status: true } } },
    });
    const banned = new Set(memberships.filter((m) => m.venue.status === 'banned').map((m) => m.venueId));
    // Без явного выбора — первое заведение без бана, чтобы владелец сети не упирался в заблокированное
    const member = memberships.find((m) => m.venueId === venueId) ?? memberships.find((m) => !banned.has(m.venueId)) ?? memberships[0];
    if (!member) throw new UnauthorizedException('Нет доступа ни к одному заведению');
    const payload: OrgJwtPayload = { typ: 'org', sub: accountId, vid: member.venueId, mid: member.id, role: member.role };
    return this.jwt.signAsync(payload);
  }

  async switchVenue(principal: OrgPrincipal, venueId: string): Promise<string> {
    const token = await this.accessFor(principal.accountId, venueId);
    if (this.jwt.decode<OrgJwtPayload>(token).vid !== venueId) throw new ForbiddenException('Нет доступа к этому заведению');
    return token;
  }

  async changePassword(principal: OrgPrincipal, current: string, next: string, refreshToken?: string) {
    const account = await this.prisma.orgAccount.findUniqueOrThrow({ where: { id: principal.accountId } });
    if (!(await verify(account.passwordHash, current))) throw new ForbiddenException('Текущий пароль неверный');
    if (current === next) throw new ForbiddenException('Новый пароль должен отличаться от текущего');
    if (next.toLowerCase().includes(account.login)) throw new ForbiddenException('Пароль не должен содержать логин');

    await this.prisma.orgAccount.update({
      where: { id: account.id },
      data: { passwordHash: await hash(next), mustChangePassword: false },
    });
    await this.sessions.revokeAll(account.id, refreshToken);
  }

  async me(principal: OrgPrincipal): Promise<OrgMe> {
    const account = await this.prisma.orgAccount.findUniqueOrThrow({
      where: { id: principal.accountId },
      include: {
        memberships: {
          where: { disabledAt: null, venue: { status: { in: VISIBLE_STATUSES } } },
          include: { venue: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const venueIds = account.memberships.map((m) => m.venueId);
    const now = new Date();
    const guests = await this.prisma.checkIn.groupBy({
      by: ['venueId'],
      where: { venueId: { in: venueIds }, endedAt: null, expiresAt: { gt: now } },
      _count: { _all: true },
    });
    const guestsBy = new Map(guests.map((g) => [g.venueId, g._count._all]));

    return {
      account: { id: account.id, name: account.name, login: account.login, mustChangePassword: account.mustChangePassword },
      venueId: principal.venueId,
      venues: account.memberships.map((m) => ({
        id: m.venue.id,
        name: m.venue.name,
        logoUrl: this.storage.url(m.venue.logoKey),
        role: m.role,
        plan: m.venue.plan,
        memberId: m.id,
        guestsNow: guestsBy.get(m.venueId) ?? 0,
        loginSuffix: m.venue.slug,
        restriction:
          m.venue.status === 'banned'
            ? { kind: 'banned' as const, reason: m.venue.banReason ?? '', until: m.venue.bannedUntil?.toISOString() ?? null }
            : m.venue.status === 'blocked'
              ? { kind: 'blocked' as const, reason: m.venue.blockReason ?? '', until: m.venue.blockedUntil?.toISOString() ?? null }
              : null,
      })),
    };
  }
}
