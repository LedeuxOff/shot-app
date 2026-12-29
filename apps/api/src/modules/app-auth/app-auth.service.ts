import { BadRequestException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import type { User } from '@prisma/client';
import { APP_CODE_LENGTH, APP_MIN_AGE, APP_RESEND_SEC, ageOf, type AppAppleResponse, type AppMe, type AppPhoneResponse, type AppRegisterInput, type AppTokens, type AppVerifyResponse } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { SmsService } from '../../common/sms.service';
import { RateLimitService } from '../../common/rate-limit.service';
import { sha256 } from '../../common/crypto';
import { StorageService } from '../storage/storage.service';
import { env } from '../../config/env';
import { verifyAppleToken } from './apple';

const CODE_TTL = 300;
const MAX_ATTEMPTS = 5;
const ACCESS_TTL = 15 * 60;
const REFRESH_DAYS = 60;
const REUSE_GRACE_MS = 30_000;

interface Challenge {
  phone: string;
  codeHash: string;
  attempts: number;
  appleSub?: string;
  appleName?: string | null;
  sentAt: number;
}

export interface AppJwt {
  sub: string;
  typ: 'app';
}

export interface DeviceMeta {
  device?: string;
  ip?: string;
}

const mask = (phone: string) => `+7 ${phone.slice(2, 5)} •••-••-${phone.slice(-2)}`;

/** Вход гостя: телефон + код из SMS, Apple ID (с подтверждением телефона), регистрация 18+ */
@Injectable()
export class AppAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly sms: SmsService,
    private readonly limits: RateLimitService,
    private readonly storage: StorageService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  me(u: User): AppMe {
    return { id: u.id, name: u.name, nick: u.nick, avatarUrl: this.storage.url(u.avatarKey), birthDate: u.birthDate.toISOString().slice(0, 10), age: ageOf(u.birthDate), level: u.level, city: u.city };
  }

  private async tokens(userId: string, meta: DeviceMeta): Promise<AppTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.appSession.create({ data: { userId, tokenHash: sha256(refreshToken), device: meta.device?.slice(0, 200), ip: meta.ip, expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000) } });
    const accessToken = await this.jwt.signAsync({ sub: userId, typ: 'app' } satisfies AppJwt, { expiresIn: ACCESS_TTL });
    await this.prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date(), device: meta.device?.slice(0, 200) } });
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL };
  }

  private guard(u: User) {
    if (u.deletedAt) throw new ForbiddenException('Аккаунт удалён');
    if (u.bannedAt && (!u.bannedUntil || u.bannedUntil > new Date())) throw new ForbiddenException(u.bannedUntil ? `Аккаунт заблокирован до ${u.bannedUntil.toLocaleDateString('ru-RU')}` : 'Аккаунт заблокирован');
  }

  async sendCode(phone: string, appleToken: string | undefined, ip: string | undefined): Promise<AppPhoneResponse> {
    await this.limits.hit(`app:sms:${phone}`, 5, 3600);
    if (ip) await this.limits.hit(`app:sms:ip:${ip}`, 30, 3600);
    let apple: { sub: string; name: string | null } | undefined;
    if (appleToken) {
      try {
        apple = (await this.jwt.verifyAsync<{ typ: string; sub: string; name: string | null }>(appleToken)) as { sub: string; name: string | null };
      } catch {
        throw new UnauthorizedException('Войдите через Apple заново');
      }
    }
    const challengeId = randomUUID();
    const code = randomInt(0, 10 ** APP_CODE_LENGTH).toString().padStart(APP_CODE_LENGTH, '0');
    const data: Challenge = { phone, codeHash: sha256(code), attempts: 0, appleSub: apple?.sub, appleName: apple?.name, sentAt: Date.now() };
    await this.redis.set(`app:code:${challengeId}`, JSON.stringify(data), 'EX', CODE_TTL);
    await this.sms.send(phone, `Shot: код ${code}. Никому его не сообщайте.`);
    return { challengeId, phoneMask: mask(phone), resendIn: APP_RESEND_SEC };
  }

  async verify(challengeId: string, code: string, meta: DeviceMeta): Promise<AppVerifyResponse> {
    const key = `app:code:${challengeId}`;
    const raw = await this.redis.get(key);
    if (!raw) throw new UnauthorizedException('Код истёк — запросите новый');
    const c = JSON.parse(raw) as Challenge;
    if (c.codeHash !== sha256(code)) {
      c.attempts += 1;
      if (c.attempts >= MAX_ATTEMPTS) {
        await this.redis.del(key);
        throw new UnauthorizedException('Слишком много попыток — запросите новый код');
      }
      await this.redis.set(key, JSON.stringify(c), 'KEEPTTL');
      throw new UnauthorizedException('Неверный код');
    }
    await this.redis.del(key);

    const user = await this.prisma.user.findUnique({ where: { phone: c.phone } });
    if (user) {
      this.guard(user);
      if (c.appleSub && !user.appleSub) await this.prisma.user.update({ where: { id: user.id }, data: { appleSub: c.appleSub } });
      return { status: 'ok', tokens: await this.tokens(user.id, meta), me: this.me(user) };
    }
    const registerToken = await this.jwt.signAsync({ typ: 'app_register', phone: c.phone, appleSub: c.appleSub ?? null }, { expiresIn: 30 * 60 });
    return { status: 'register', registerToken, phone: c.phone, name: c.appleName ?? null };
  }

  async apple(identityToken: string, name: string | null, meta: DeviceMeta): Promise<AppAppleResponse> {
    let sub: string;
    try {
      sub = (await verifyAppleToken(identityToken, env.APPLE_BUNDLE_ID)).sub;
    } catch {
      throw new UnauthorizedException('Не удалось войти через Apple');
    }
    const user = await this.prisma.user.findUnique({ where: { appleSub: sub } });
    if (user) {
      this.guard(user);
      return { status: 'ok', tokens: await this.tokens(user.id, meta), me: this.me(user) };
    }
    // телефон обязателен всем: защита от фейков и вход без Apple
    const appleToken = await this.jwt.signAsync({ typ: 'app_apple', sub, name }, { expiresIn: 30 * 60 });
    return { status: 'phone_required', appleToken, name };
  }

  async register(b: AppRegisterInput, meta: DeviceMeta): Promise<{ tokens: AppTokens; me: AppMe }> {
    let t: { typ: string; phone: string; appleSub: string | null };
    try {
      t = await this.jwt.verifyAsync(b.registerToken);
    } catch {
      throw new UnauthorizedException('Подтвердите телефон заново');
    }
    if (t.typ !== 'app_register') throw new UnauthorizedException('Подтвердите телефон заново');
    if (ageOf(b.birthDate) < APP_MIN_AGE) throw new ForbiddenException('Shot — только для тех, кому есть 18');
    if (ageOf(b.birthDate) > 100) throw new BadRequestException('Проверьте дату рождения');
    const nick = b.nick?.toLowerCase() || null;
    if (nick && (await this.prisma.user.findUnique({ where: { nick } }))) throw new BadRequestException('Этот @ник уже занят');
    if (await this.prisma.user.findUnique({ where: { phone: t.phone } })) throw new BadRequestException('Аккаунт с этим телефоном уже есть — войдите');
    const user = await this.prisma.user.create({
      data: { phone: t.phone, name: b.name, birthDate: new Date(`${b.birthDate}T00:00:00Z`), nick, appleSub: t.appleSub, authProvider: t.appleSub ? 'apple' : 'phone' },
    });
    return { tokens: await this.tokens(user.id, meta), me: this.me(user) };
  }

  async refresh(token: string, meta: DeviceMeta): Promise<AppTokens> {
    const s = await this.prisma.appSession.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!s || s.expiresAt < new Date()) throw new UnauthorizedException('Сессия истекла');
    if (s.revokedAt) {
      if (Date.now() - s.revokedAt.getTime() > REUSE_GRACE_MS) await this.prisma.appSession.updateMany({ where: { userId: s.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Сессия истекла');
    }
    this.guard(s.user);
    await this.prisma.appSession.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    return this.tokens(s.userId, meta);
  }

  async logout(token: string | undefined) {
    if (token) await this.prisma.appSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async nickFree(nick: string): Promise<boolean> {
    return !(await this.prisma.user.findUnique({ where: { nick: nick.toLowerCase() }, select: { id: true } }));
  }
}
