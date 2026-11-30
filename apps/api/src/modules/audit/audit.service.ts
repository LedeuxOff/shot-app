import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

/** Журнал действий в аккаунте заведения: кто (сотрудник), что и над чем сделал */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(actor: OrgPrincipal, action: string, targetId?: string, meta?: Prisma.InputJsonValue): Promise<void> {
    await this.prisma.actionLog.create({
      data: { venueId: actor.venueId, memberId: actor.memberId, action, targetId, meta },
    });
  }
}
