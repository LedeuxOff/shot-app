import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { VENUE_ROLE_PERMISSIONS, type VenuePermission } from '@shot/shared';
import type { Request } from 'express';
import type { OrgJwtPayload, OrgPrincipal } from './org-auth.types';

const PERMISSIONS_KEY = 'org:permissions';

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
  ) {}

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
