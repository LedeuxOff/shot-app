import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { StaffPrincipal } from './staff.guard';

/** Журнал действий команды Shot */
@Injectable()
export class StaffAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(staff: Pick<StaffPrincipal, 'id' | 'ip'>, action: string, target?: { type: string; id: string }, meta?: Prisma.InputJsonValue) {
    await this.prisma.staffActionLog.create({
      data: { staffId: staff.id, action, targetType: target?.type, targetId: target?.id, meta, ip: staff.ip || null },
    });
  }
}
