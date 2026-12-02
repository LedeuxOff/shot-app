import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { TEAM_LOG_KINDS, type AdminLogEntry, type AdminTeamMember, type Page } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminTeamService } from './admin-team.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const ROLES = ['superadmin', 'moderator', 'support', 'finance'] as const;
const CreateSchema = z.object({
  name: z.string().trim().min(2, 'Введите имя').max(80),
  email: z.string().trim().toLowerCase().email('Проверьте почту'),
  role: z.enum(ROLES),
});
const UpdateSchema = z.object({ name: z.string().trim().min(2).max(80).optional(), role: z.enum(ROLES).optional() });

/** «Команда Shot»: список и журнал видят все, управляет только суперадмин */
@Controller('admin/team')
@UseGuards(StaffGuard)
export class AdminTeamController {
  constructor(private readonly team: AdminTeamService) {}

  @Get()
  list(@CurrentStaff() me: StaffPrincipal): Promise<AdminTeamMember[]> {
    return this.team.list(me);
  }

  @Get('log')
  log(@Query(new ZodPipe(z.object({ kind: z.enum(TEAM_LOG_KINDS).default('all'), cursor: z.string().max(100).optional() }))) q: { kind: (typeof TEAM_LOG_KINDS)[number]; cursor?: string }): Promise<Page<AdminLogEntry>> {
    return this.team.log(q.kind, q.cursor);
  }

  @Post()
  @StaffRoles('superadmin')
  create(@CurrentStaff() me: StaffPrincipal, @Body(new ZodPipe(CreateSchema)) body: z.infer<typeof CreateSchema>) {
    return this.team.create(me, body);
  }

  @Patch(':id')
  @StaffRoles('superadmin')
  update(@CurrentStaff() me: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(UpdateSchema)) body: z.infer<typeof UpdateSchema>) {
    return this.team.update(me, id, body);
  }

  @Post(':id/reset-2fa')
  @HttpCode(200)
  @StaffRoles('superadmin')
  reset2fa(@CurrentStaff() me: StaffPrincipal, @Param('id') id: string) {
    return this.team.reset2fa(me, id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @StaffRoles('superadmin')
  resetPassword(@CurrentStaff() me: StaffPrincipal, @Param('id') id: string) {
    return this.team.resetPassword(me, id);
  }

  @Post(':id/disable')
  @HttpCode(200)
  @StaffRoles('superadmin')
  disable(@CurrentStaff() me: StaffPrincipal, @Param('id') id: string) {
    return this.team.setDisabled(me, id, true);
  }

  @Post(':id/enable')
  @HttpCode(200)
  @StaffRoles('superadmin')
  enable(@CurrentStaff() me: StaffPrincipal, @Param('id') id: string) {
    return this.team.setDisabled(me, id, false);
  }
}
