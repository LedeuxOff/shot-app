import { Injectable, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { sha256 } from '../../common/crypto';

export const REFRESH_TTL_DAYS = 30;
/** Параллельные refresh из нескольких вкладок: старый токен ещё 30 с не считается кражей */
const REUSE_GRACE_MS = 30_000;

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

/**
 * Refresh-сессии с ротацией: каждый refresh выдаёт новый токен, старый гасится.
 * Повторное использование погашенного токена = утечка → гасим все сессии учётки.
 */
@Injectable()
export class OrgSessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(accountId: string, venueId: string | null, meta: SessionMeta): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.orgSession.create({
      data: {
        accountId,
        venueId,
        tokenHash: sha256(token),
        userAgent: meta.userAgent?.slice(0, 300),
        ip: meta.ip,
        expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
      },
    });
    return token;
  }

  /** token: null — сессия обновлена другой вкладкой, новый cookie уже у браузера */
  async rotate(token: string, meta: SessionMeta): Promise<{ accountId: string; venueId: string | null; token: string | null }> {
    const session = await this.prisma.orgSession.findUnique({ where: { tokenHash: sha256(token) } });
    if (!session || session.expiresAt < new Date()) throw new UnauthorizedException('Сессия истекла');

    if (session.revokedAt) {
      if (Date.now() - session.revokedAt.getTime() < REUSE_GRACE_MS) {
        return { accountId: session.accountId, venueId: session.venueId, token: null };
      }
      await this.revokeAll(session.accountId);
      throw new UnauthorizedException('Сессия истекла');
    }

    await this.prisma.orgSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    const next = await this.create(session.accountId, session.venueId, meta);
    return { accountId: session.accountId, venueId: session.venueId, token: next };
  }

  async setVenue(token: string | undefined, venueId: string) {
    if (!token) return;
    await this.prisma.orgSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { venueId } });
  }

  async revoke(token: string | undefined) {
    if (!token) return;
    await this.prisma.orgSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAll(accountId: string, exceptToken?: string) {
    await this.prisma.orgSession.updateMany({
      where: { accountId, revokedAt: null, ...(exceptToken ? { tokenHash: { not: sha256(exceptToken) } } : {}) },
      data: { revokedAt: new Date() },
    });
  }
}
