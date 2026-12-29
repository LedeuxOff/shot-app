import { Body, Controller, Get, HttpCode, NotFoundException, Post, Query, Req, UseGuards } from '@nestjs/common';
import { APP_CODE_LENGTH, NICK_RE, UPLOAD_MAX_BYTES, UPLOAD_TYPES, type UploadTicket, type AppAppleResponse, type AppMe, type AppPhoneResponse, type AppRegisterInput, type AppTokens, type AppVerifyResponse } from '@shot/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { RateLimitService } from '../../common/rate-limit.service';
import { StorageService } from '../storage/storage.service';
import { AppAuthService, type DeviceMeta } from './app-auth.service';
import { AppAuthGuard, CurrentUser, type AppPrincipal } from './app-auth.guard';

const Phone = z.string().transform((s) => s.replace(/\D/g, '')).transform((d) => (d.length === 11 && (d[0] === '8' || d[0] === '7') ? `+7${d.slice(1)}` : d.length === 10 ? `+7${d}` : d)).refine((p) => /^\+79\d{9}$/.test(p), 'Проверьте номер телефона');
const meta = (req: Request): DeviceMeta => ({ device: String(req.headers['x-device'] ?? req.headers['user-agent'] ?? ''), ip: req.ip });

/** Вход в гостевое приложение */
@Controller('app/auth')
export class AppAuthController {
  constructor(private readonly auth: AppAuthService) {}

  @Post('phone')
  @HttpCode(200)
  phone(@Req() req: Request, @Body(new ZodPipe(z.object({ phone: Phone, appleToken: z.string().max(2000).optional() }))) b: { phone: string; appleToken?: string }): Promise<AppPhoneResponse> {
    return this.auth.sendCode(b.phone, b.appleToken, req.ip);
  }

  @Post('verify')
  @HttpCode(200)
  verify(@Req() req: Request, @Body(new ZodPipe(z.object({ challengeId: z.string().uuid(), code: z.string().regex(new RegExp(`^\\d{${APP_CODE_LENGTH}}$`), 'Введите код из SMS') }))) b: { challengeId: string; code: string }): Promise<AppVerifyResponse> {
    return this.auth.verify(b.challengeId, b.code, meta(req));
  }

  @Post('apple')
  @HttpCode(200)
  apple(@Req() req: Request, @Body(new ZodPipe(z.object({ identityToken: z.string().min(20).max(5000), name: z.string().trim().max(60).nullish() }))) b: { identityToken: string; name?: string | null }): Promise<AppAppleResponse> {
    return this.auth.apple(b.identityToken, b.name ?? null, meta(req));
  }

  @Post('register')
  @HttpCode(200)
  register(
    @Req() req: Request,
    @Body(
      new ZodPipe(
        z.object({
          registerToken: z.string().min(10),
          name: z.string().trim().min(2, 'Как к тебе обращаться?').max(40),
          birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Проверьте дату рождения'),
          nick: z.string().trim().toLowerCase().regex(NICK_RE, '@ник — 3–24 символа: латиница, цифры, точка и _').nullish(),
        }),
      ),
    )
    b: AppRegisterInput,
  ): Promise<{ tokens: AppTokens; me: AppMe }> {
    return this.auth.register(b, meta(req));
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Req() req: Request, @Body(new ZodPipe(z.object({ refreshToken: z.string().min(10) }))) b: { refreshToken: string }): Promise<AppTokens> {
    return this.auth.refresh(b.refreshToken, meta(req));
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Body(new ZodPipe(z.object({ refreshToken: z.string().optional() }))) b: { refreshToken?: string }): Promise<{ ok: true }> {
    await this.auth.logout(b.refreshToken);
    return { ok: true };
  }

  @Get('nick')
  async nick(@Query(new ZodPipe(z.object({ nick: z.string().toLowerCase().regex(NICK_RE) }))) q: { nick: string }): Promise<{ free: boolean }> {
    return { free: await this.auth.nickFree(q.nick) };
  }
}

@Controller('app/me')
@UseGuards(AppAuthGuard)
export class AppMeController {
  constructor(
    private readonly auth: AppAuthService,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly limits: RateLimitService,
  ) {}

  /** Ссылка для загрузки аватара прямо в хранилище */
  @Post('avatar/upload')
  @HttpCode(200)
  async avatarUpload(@CurrentUser() u: AppPrincipal, @Body(new ZodPipe(z.object({ contentType: z.enum(UPLOAD_TYPES), size: z.number().int().min(1).max(UPLOAD_MAX_BYTES) }))) b: { contentType: (typeof UPLOAD_TYPES)[number]; size: number }): Promise<UploadTicket> {
    await this.limits.hit(`app:upload:${u.userId}`, 30, 3600);
    return this.storage.presign(`users/${u.userId}`, 'avatar', b.contentType, b.size);
  }

  @Post('avatar')
  @HttpCode(200)
  async avatar(@CurrentUser() u: AppPrincipal, @Body(new ZodPipe(z.object({ key: z.string().min(5).max(300) }))) b: { key: string }): Promise<AppMe> {
    await this.storage.assertUploaded(`users/${u.userId}`, 'avatar', b.key);
    const user = await this.prisma.user.update({ where: { id: u.userId }, data: { avatarKey: b.key } });
    return this.auth.me(user);
  }

  @Get()
  async me(@CurrentUser() u: AppPrincipal): Promise<AppMe> {
    const user = await this.prisma.user.findUnique({ where: { id: u.userId } });
    if (!user || user.deletedAt) throw new NotFoundException('Аккаунт не найден');
    await this.prisma.user.update({ where: { id: u.userId }, data: { lastSeenAt: new Date() } });
    return this.auth.me(user);
  }
}
