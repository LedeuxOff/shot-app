import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminLoginResponse, AdminMe } from '@shot/shared';
import { z } from 'zod';
import { env } from '../../config/env';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminAuthService, STAFF_REFRESH_DAYS } from './admin-auth.service';
import { CurrentStaff, StaffGuard, type StaffPrincipal } from './staff.guard';

const COOKIE = 'shot_staff_rt';
const PATH = '/api/v1/admin/auth';

const setCookie = (res: Response, token: string) =>
  res.cookie(COOKIE, token, { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: PATH, maxAge: STAFF_REFRESH_DAYS * 86_400_000 });
const readCookie = (req: Request) => (req.cookies as Record<string, string> | undefined)?.[COOKIE];
const meta = (req: Request) => ({ ip: req.ip ?? '', userAgent: req.headers['user-agent'] });

/** Вход команды Shot: почта + пароль → код из приложения-аутентификатора */
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(z.object({ email: z.string().trim().toLowerCase().email('Проверьте почту'), password: z.string().min(1).max(200) })))
    body: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminLoginResponse> {
    const r = (await this.auth.login(body.email, body.password, req.ip ?? '')) as AdminLoginResponse | { status: 'skip'; staffId: string };
    if (r.status !== 'skip') return r;
    const { accessToken, refreshToken } = await this.auth.loginWithout2fa(r.staffId, meta(req));
    setCookie(res, refreshToken);
    return { status: 'ok', accessToken };
  }

  @Post('totp')
  @HttpCode(200)
  async totp(
    @Body(new ZodPipe(z.object({ challengeId: z.string().uuid('Войдите заново'), code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр') })))
    body: { challengeId: string; code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken } = await this.auth.totp(body.challengeId, body.code, meta(req));
    setCookie(res, refreshToken);
    return { accessToken };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req);
    if (!token) throw new UnauthorizedException('Сессия истекла');
    const { accessToken, refreshToken } = await this.auth.refresh(token, meta(req));
    if (refreshToken) setCookie(res, refreshToken);
    return { accessToken };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readCookie(req));
    res.clearCookie(COOKIE, { path: PATH });
  }

  @Post('password')
  @HttpCode(204)
  @UseGuards(StaffGuard)
  password(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(12, 'Пароль — минимум 12 символов').max(200) })))
    body: { currentPassword: string; newPassword: string },
  ): Promise<void> {
    return this.auth.changePassword(staff.id, staff.ip, body.currentPassword, body.newPassword);
  }

  @Get('me')
  @UseGuards(StaffGuard)
  me(@CurrentStaff() staff: StaffPrincipal): Promise<AdminMe> {
    return this.auth.me(staff.id);
  }
}
