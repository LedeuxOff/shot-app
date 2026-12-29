import { createParamDecorator, ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { AppJwt } from './app-auth.service';

export interface AppPrincipal {
  userId: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AppPrincipal => ctx.switchToHttp().getRequest<Request & { user: AppPrincipal }>().user);

/** Access-токен гостя: Authorization: Bearer …, typ app */
@Injectable()
export class AppAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AppPrincipal }>();
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) throw new UnauthorizedException('Войдите в приложение');
    let p: AppJwt;
    try {
      p = await this.jwt.verifyAsync<AppJwt>(h.slice(7));
    } catch {
      throw new UnauthorizedException('Сессия истекла');
    }
    if (p.typ !== 'app') throw new ForbiddenException('Недоступно');
    req.user = { userId: p.sub };
    return true;
  }
}
