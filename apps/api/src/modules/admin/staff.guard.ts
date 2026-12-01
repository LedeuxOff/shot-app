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
import type { StaffRole } from '@shot/shared';
import type { Request } from 'express';

export interface StaffJwt {
  typ: 'staff';
  sub: string;
  role: StaffRole;
}

export interface StaffPrincipal {
  id: string;
  role: StaffRole;
  ip: string;
}

const ROLES_KEY = 'staff:roles';
/** Доступ только этим ролям команды Shot */
export const StaffRoles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffPrincipal => ctx.switchToHttp().getRequest<Request & { staff: StaffPrincipal }>().staff,
);

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { staff?: StaffPrincipal }>();
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) throw new UnauthorizedException();
    let p: StaffJwt;
    try {
      p = await this.jwt.verifyAsync<StaffJwt>(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (p.typ !== 'staff') throw new UnauthorizedException();
    req.staff = { id: p.sub, role: p.role, ip: req.ip ?? '' };
    const roles = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles && !roles.includes(p.role)) throw new ForbiddenException('Недостаточно прав');
    return true;
  }
}
