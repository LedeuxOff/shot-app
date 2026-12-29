import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { randomBytes, randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import type { AdminLoginResponse, AdminMe } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { RateLimitService } from '../../common/rate-limit.service';
import { sha256 } from '../../common/crypto';
import { newTotpSecret, otpauthUrl, verifyTotp } from '../../common/totp';
import { StaffAuditService } from './staff-audit.service';
import type { StaffJwt } from './staff.guard';
import { env } from '../../config/env';

const CHALLENGE_TTL = 300;
export const STAFF_REFRESH_DAYS = 7;
const INVALID = 'Неверная почта или пароль';

interface Challenge {
  staffId: string;
  /** при первой привязке 2FA — секрет, который подтверждаем кодом */
  enrollSecret?: string;
  attempts: number;
}

@Injectable()
export class AdminAuthService {
  private readonly dummyHash = hash('timing-safe-dummy');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly limits: RateLimitService,
    private readonly audit: StaffAuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async login(email: string, password: string, ip: string): Promise<AdminLoginResponse> {
    await this.limits.hit(`admin:login:${email}`, 5, 15 * 60);
    await this.limits.hit(`admin:login-ip:${ip}`, 20, 15 * 60);
    const staff = await this.prisma.staffAccount.findUnique({ where: { email } });
    const ok = await verify(staff?.passwordHash ?? (await this.dummyHash), password);
    if (!staff || !ok || staff.disabledAt) throw new UnauthorizedException(INVALID);

    // Локально можно без аутентификатора (ADMIN_2FA=off); в production такой env не пропускает конфиг
    if (env.ADMIN_2FA === 'off') return { status: 'skip', staffId: staff.id } as unknown as AdminLoginResponse;

    const challengeId = randomUUID();
    const enrollSecret = staff.totpSecret ? undefined : newTotpSecret();
    const data: Challenge = { staffId: staff.id, enrollSecret, attempts: 0 };
    await this.redis.set(this.key(challengeId), JSON.stringify(data), 'EX', CHALLENGE_TTL);
    return enrollSecret
      ? { status: 'enroll', challengeId, secret: enrollSecret, otpauthUrl: otpauthUrl(enrollSecret, staff.email) }
      : { status: 'totp', challengeId };
  }

  /** Вход без второго фактора — только при ADMIN_2FA=off */
  async loginWithout2fa(staffId: string, meta: { ip: string; userAgent?: string }) {
    if (env.ADMIN_2FA !== 'off') throw new UnauthorizedException();
    await this.audit.log({ id: staffId, ip: meta.ip }, 'auth.login', undefined, { ua: meta.userAgent?.slice(0, 200) ?? null, twoFactor: 'off' });
    return this.issue(staffId, meta);
  }

  /** Код из аутентификатора → сессия. При первой привязке сохраняем секрет */
  async totp(challengeId: string, code: string, meta: { ip: string; userAgent?: string }) {
    const key = this.key(challengeId);
    const raw = await this.redis.get(key);
    if (!raw) throw new UnauthorizedException('Время вышло, войдите заново');
    const c = JSON.parse(raw) as Challenge;
    const staff = await this.prisma.staffAccount.findUniqueOrThrow({ where: { id: c.staffId } });
    const secret = c.enrollSecret ?? staff.totpSecret;
    if (!secret || !verifyTotp(secret, code)) {
      if (++c.attempts >= 5) {
        await this.redis.del(key);
        throw new UnauthorizedException('Слишком много неверных кодов, войдите заново');
      }
      await this.redis.set(key, JSON.stringify(c), 'PX', Math.max(await this.redis.pttl(key), 1));
      throw new UnauthorizedException('Неверный код');
    }
    await this.redis.del(key);
    if (c.enrollSecret) await this.prisma.staffAccount.update({ where: { id: staff.id }, data: { totpSecret: c.enrollSecret } });

    await this.audit.log({ id: staff.id, ip: meta.ip }, c.enrollSecret ? 'auth.enroll' : 'auth.login', undefined, { ua: meta.userAgent?.slice(0, 200) ?? null });
    return this.issue(staff.id, meta);
  }

  /** Ротация refresh. Повтор старого токена позже 30 с = утечка → гасим все сессии сотрудника */
  async refresh(token: string, meta: { ip: string; userAgent?: string }): Promise<{ accessToken: string; refreshToken: string | null }> {
    const s = await this.prisma.staffSession.findUnique({ where: { tokenHash: sha256(token) } });
    if (!s || s.expiresAt < new Date()) throw new UnauthorizedException('Сессия истекла');
    if (s.revokedAt) {
      if (Date.now() - s.revokedAt.getTime() < 30_000) return { accessToken: await this.access(s.staffId), refreshToken: null };
      await this.prisma.staffSession.updateMany({ where: { staffId: s.staffId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Сессия истекла');
    }
    await this.prisma.staffSession.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return this.issue(s.staffId, meta);
  }

  async logout(token: string | undefined) {
    if (token) await this.prisma.staffSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(id: string): Promise<AdminMe> {
    const s = await this.prisma.staffAccount.findUniqueOrThrow({ where: { id } });
    return { id: s.id, name: s.name, email: s.email, role: s.role, mustChangePassword: s.mustChangePassword };
  }

  /** Новый пароль: обязателен после временного, минимум 12 символов */
  async changePassword(staffId: string, ip: string, current: string, next: string) {
    const s = await this.prisma.staffAccount.findUniqueOrThrow({ where: { id: staffId } });
    if (!(await verify(s.passwordHash, current))) throw new UnauthorizedException('Текущий пароль неверный');
    if (current === next) throw new UnauthorizedException('Новый пароль должен отличаться от текущего');
    await this.prisma.staffAccount.update({ where: { id: staffId }, data: { passwordHash: await hash(next), mustChangePassword: false } });
    await this.audit.log({ id: staffId, ip }, 'auth.password');
  }

  private async access(staffId: string): Promise<string> {
    const staff = await this.prisma.staffAccount.findUniqueOrThrow({ where: { id: staffId } });
    if (staff.disabledAt) throw new ForbiddenException('Доступ отключён');
    const payload: StaffJwt = { typ: 'staff', sub: staff.id, role: staff.role };
    return this.jwt.signAsync(payload, { expiresIn: '30m' });
  }

  private async issue(staffId: string, meta: { ip: string; userAgent?: string }) {
    const accessToken = await this.access(staffId);
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.staffSession.create({
      data: {
        staffId,
        tokenHash: sha256(refreshToken),
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
        expiresAt: new Date(Date.now() + STAFF_REFRESH_DAYS * 86_400_000),
      },
    });
    await this.prisma.staffAccount.update({ where: { id: staffId }, data: { lastSeenAt: new Date() } });
    return { accessToken, refreshToken };
  }

  private key(id: string) {
    return `admin:2fa:${id}`;
  }
}
