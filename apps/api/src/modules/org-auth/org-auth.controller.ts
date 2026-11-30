import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { OrgLoginResponse, OrgMe, OrgTokenResponse } from '@shot/shared';
import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard } from './org-auth.guard';
import { OrgAuthService } from './org-auth.service';
import { OrgSessionService, REFRESH_TTL_DAYS, type SessionMeta } from './org-session.service';
import {
  ChangePasswordSchema,
  LoginSchema,
  SwitchVenueSchema,
  VerifySchema,
  type LoginDto,
  type OrgPrincipal,
} from './org-auth.types';
import type { z } from 'zod';

const COOKIE = 'shot_org_rt';
const COOKIE_PATH = '/api/v1/org/auth';

const meta = (req: Request): SessionMeta => ({ userAgent: req.headers['user-agent'], ip: req.ip });
const readCookie = (req: Request): string | undefined => (req.cookies as Record<string, string> | undefined)?.[COOKIE];

function setCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: COOKIE_PATH,
    maxAge: REFRESH_TTL_DAYS * 86_400_000,
  });
}

/** Вход сотрудников заведений в кабинет. Access-токен — в памяти фронта, refresh — httpOnly cookie. */
@Controller('org/auth')
export class OrgAuthController {
  constructor(
    private readonly auth: OrgAuthService,
    private readonly sessions: OrgSessionService,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(LoginSchema)) dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrgLoginResponse> {
    const result = await this.auth.login(dto, req.ip ?? 'unknown');
    if (result.status === 'code_required') return result;
    const { accessToken, refreshToken } = await this.auth.issue(result.accountId, dto.venueId, meta(req));
    setCookie(res, refreshToken);
    return { status: 'ok', accessToken };
  }

  /** Код из SMS для владельца */
  @Post('verify')
  @HttpCode(200)
  async verify(
    @Body(new ZodPipe(VerifySchema)) dto: z.infer<typeof VerifySchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrgTokenResponse> {
    const { accountId, venueId } = await this.auth.verifyCode(dto.challengeId, dto.code);
    const { accessToken, refreshToken } = await this.auth.issue(accountId, venueId, meta(req));
    setCookie(res, refreshToken);
    return { accessToken };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<OrgTokenResponse> {
    const token = readCookie(req);
    if (!token) throw new UnauthorizedException('Сессия истекла');
    const session = await this.sessions.rotate(token, meta(req));
    if (session.token) setCookie(res, session.token);
    await this.auth.touch(session.accountId);
    return { accessToken: await this.auth.accessFor(session.accountId, session.venueId) };
  }

  /** Переключение заведения в сайдбаре — новый access-токен с другим venueId и ролью */
  @Post('venue')
  @HttpCode(200)
  @UseGuards(OrgAuthGuard)
  async switchVenue(
    @CurrentOrg() org: OrgPrincipal,
    @Body(new ZodPipe(SwitchVenueSchema)) dto: z.infer<typeof SwitchVenueSchema>,
    @Req() req: Request,
  ): Promise<OrgTokenResponse> {
    const accessToken = await this.auth.switchVenue(org, dto.venueId);
    await this.sessions.setVenue(readCookie(req), dto.venueId);
    return { accessToken };
  }

  @Post('password')
  @HttpCode(204)
  @UseGuards(OrgAuthGuard)
  async changePassword(
    @CurrentOrg() org: OrgPrincipal,
    @Body(new ZodPipe(ChangePasswordSchema)) dto: z.infer<typeof ChangePasswordSchema>,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.changePassword(org, dto.currentPassword, dto.newPassword, readCookie(req));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.sessions.revoke(readCookie(req));
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
  }
}

@Controller('org')
@UseGuards(OrgAuthGuard)
export class OrgMeController {
  constructor(private readonly auth: OrgAuthService) {}

  @Get('me')
  me(@CurrentOrg() org: OrgPrincipal): Promise<OrgMe> {
    return this.auth.me(org);
  }
}
