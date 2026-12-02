import {
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { VENUE_BANNED, VENUE_ROLE_PERMISSIONS, type VenuePermission } from '@shot/shared';
import type { Request } from 'express';
import Redis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import type { OrgJwtPayload, OrgPrincipal } from './org-auth.types';

const PERMISSIONS_KEY = 'org:permissions';
const STATUS_TTL = 30;
export const venueStatusKey = (venueId: string) => `venue:status:${venueId}`;

/** Требуемые права роли в текущем заведении: @RequirePermission('qr.redeem') */
export const RequirePermission = (...permissions: VenuePermission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

export const CurrentOrg = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): OrgPrincipal => ctx.switchToHttp().getRequest<Request & { org: OrgPrincipal }>().org,
);

@Injectable()
export class OrgAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Статус заведения — из кэша на 30 секунд: проверяется на каждом запросе кабинета */
  private async status(venueId: string): Promise<string> {
    const key = venueStatusKey(venueId);
    const cached = await this.redis.get(key);
    if (cached) return cached;
    const v = await this.prisma.venue.findUnique({ where: { id: venueId }, select: { status: true } });
    const status = v?.status ?? 'missing';
    await this.redis.set(key, status, 'EX', STATUS_TTL);
    return status;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { org?: OrgPrincipal }>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException();

    let payload: OrgJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<OrgJwtPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException();
    }
    if (payload.typ !== 'org') throw new UnauthorizedException();

    req.org = { accountId: payload.sub, venueId: payload.vid, memberId: payload.mid, role: payload.role };

    // Бан: доступны только вход, выход, смена заведения и «кто я» — чтобы показать экран блокировки
    const path = req.path;
    if (!path.includes('/org/auth/') && !path.endsWith('/org/me') && (await this.status(payload.vid)) === 'banned') {
      throw new ForbiddenException({ statusCode: 403, code: VENUE_BANNED, message: 'Заведение заблокировано. Свяжитесь с поддержкой Shot' });
    }

    const required = this.reflector.getAllAndOverride<VenuePermission[] | undefined>(PERMISSIONS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (required?.some((p) => !VENUE_ROLE_PERMISSIONS[payload.role].includes(p))) {
      throw new ForbiddenException('Недостаточно прав');
    }
    return true;
  }
}
