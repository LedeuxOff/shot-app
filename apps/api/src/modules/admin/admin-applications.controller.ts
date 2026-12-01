import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ADMIN_APPLICATION_TABS, MANUAL_CHECKS, type AdminApplicationDetail, type AdminApplicationList, type AdminApproveResult } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminApplicationsService } from './admin-applications.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const ListSchema = z.object({ tab: z.enum(ADMIN_APPLICATION_TABS).default('new'), mine: z.enum(['1']).optional() });
const ReasonSchema = z.object({ reason: z.string().trim().min(5, 'Опишите причину — её увидит владелец').max(1000) });
const ApproveSchema = z.object({ location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional() });
const ChecksSchema = z.object({ checks: z.array(z.enum(MANUAL_CHECKS.map(([k]) => k) as [string, ...string[]])).max(10) });

/** Заявки заведений: смотреть может вся команда, решать — модераторы и суперадмины */
@Controller('admin/applications')
@UseGuards(StaffGuard)
export class AdminApplicationsController {
  constructor(private readonly apps: AdminApplicationsService) {}

  @Get()
  list(@CurrentStaff() staff: StaffPrincipal, @Query(new ZodPipe(ListSchema)) q: z.infer<typeof ListSchema>): Promise<AdminApplicationList> {
    return this.apps.list(q.tab, q.mine ? staff.id : null);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<AdminApplicationDetail> {
    return this.apps.detail(id);
  }

  @Post(':id/take')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  take(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string) {
    return this.apps.take(staff, id);
  }

  @Patch(':id/checks')
  @StaffRoles('superadmin', 'moderator')
  checks(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(ChecksSchema)) body: z.infer<typeof ChecksSchema>) {
    return this.apps.setChecks(staff, id, body.checks as never);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  approve(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(ApproveSchema)) body: z.infer<typeof ApproveSchema>,
  ): Promise<AdminApproveResult> {
    return this.apps.approve(staff, id, body.location);
  }

  @Post(':id/rework')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  rework(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(ReasonSchema)) body: { reason: string }) {
    return this.apps.rework(staff, id, body.reason);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  reject(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(ReasonSchema)) body: { reason: string }) {
    return this.apps.reject(staff, id, body.reason);
  }
}
