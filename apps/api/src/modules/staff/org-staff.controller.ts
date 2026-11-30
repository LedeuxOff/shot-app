import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { STAFF_NAME_MAX, type OrgStaffDetail, type OrgStaffMember, type OrgStaffWithPassword } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgStaffService } from './org-staff.service';

const StaffSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Введите имя')
    .max(STAFF_NAME_MAX)
    .regex(/[a-zа-яё]/i, 'Имя должно содержать буквы'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{10,20}$/, 'Проверьте номер телефона')
    .nullish()
    .or(z.literal('')),
  role: z.enum(['owner', 'admin', 'bartender']),
});
const PatchSchema = StaffSchema.partial();

/** «Сотрудники»: только для владельца (право team.manage) */
@Controller('org/staff')
@UseGuards(OrgAuthGuard)
@RequirePermission('team.manage')
export class OrgStaffController {
  constructor(private readonly staff: OrgStaffService) {}

  @Get()
  list(@CurrentOrg() org: OrgPrincipal): Promise<OrgStaffMember[]> {
    return this.staff.list(org);
  }

  @Get(':id')
  detail(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgStaffDetail> {
    return this.staff.detail(org, id);
  }

  @Post()
  create(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(StaffSchema)) body: z.infer<typeof StaffSchema>): Promise<OrgStaffWithPassword> {
    return this.staff.create(org, body);
  }

  @Patch(':id')
  update(
    @CurrentOrg() org: OrgPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(PatchSchema)) body: z.infer<typeof PatchSchema>,
  ): Promise<OrgStaffMember> {
    return this.staff.update(org, id, body);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  reset(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgStaffWithPassword> {
    return this.staff.resetPassword(org, id);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgStaffMember> {
    return this.staff.setDisabled(org, id, true);
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgStaffMember> {
    return this.staff.setDisabled(org, id, false);
  }
}
