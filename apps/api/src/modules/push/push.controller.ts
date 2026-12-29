import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PUSH_AUDIENCES, PUSH_LIMITS, PUSH_TARGETS, type PushAudience, type PushInput, type PushList, type PushRow } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from '../admin/staff.guard';
import { StaffAuditService } from '../admin/staff-audit.service';
import { PushService } from './push.service';

const Input = z.object({
  title: z.string().trim().min(2, 'Напишите заголовок').max(PUSH_LIMITS.title, `Заголовок — до ${PUSH_LIMITS.title} символов`),
  body: z.string().trim().min(2, 'Напишите текст').max(PUSH_LIMITS.body, `Текст — до ${PUSH_LIMITS.body} символов`),
  audience: z.enum(PUSH_AUDIENCES),
  level: z.number().int().min(1).max(100_000).nullable(),
  target: z.enum(PUSH_TARGETS),
  scheduledAt: z.string().datetime({ offset: true }).nullable(),
});

/** «Рассылки»: смотрят все, создают и отменяют суперадмин и поддержка */
@Controller('admin/push')
@UseGuards(StaffGuard)
export class AdminPushController {
  constructor(
    private readonly push: PushService,
    private readonly audit: StaffAuditService,
  ) {}

  @Get()
  list(): Promise<PushList> {
    return this.push.list();
  }

  @Get('reach')
  async reach(@Query(new ZodPipe(z.object({ audience: z.enum(PUSH_AUDIENCES), level: z.coerce.number().int().min(1).optional() }))) q: { audience: PushAudience; level?: number }): Promise<{ n: number }> {
    return { n: await this.push.reach(q.audience, q.level ?? null) };
  }

  @Post()
  @StaffRoles('superadmin', 'support')
  async create(@CurrentStaff() staff: StaffPrincipal, @Body(new ZodPipe(Input)) b: PushInput): Promise<PushRow> {
    const r = await this.push.create(staff.id, b);
    await this.audit.log(staff, r.status === 'planned' ? 'push.plan' : 'push.draft', { type: 'push', id: r.id }, { title: r.title, audience: r.audienceLabel });
    return r;
  }

  /** Тест себе: пуш-сервис подключим вместе с приложением */
  @Post('test')
  @HttpCode(200)
  @StaffRoles('superadmin', 'support')
  test(@Body(new ZodPipe(Input)) _b: PushInput): { ok: true; stub: true } {
    return { ok: true, stub: true };
  }

  @Delete(':id')
  @StaffRoles('superadmin', 'support')
  async cancel(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<{ ok: true }> {
    await this.push.cancel(id);
    await this.audit.log(staff, 'push.cancel', { type: 'push', id });
    return { ok: true };
  }
}
