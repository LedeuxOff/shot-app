import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ADMIN_USER_TABS, PAGE_SIZES, REPORT_REASONS, type AdminUser, type AdminUserList, type AdminUserTab, type ReportReason } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminUsersService } from './admin-users.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const ListSchema = z.object({
  tab: z.enum(ADMIN_USER_TABS).default('all'),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().refine((n) => (PAGE_SIZES as readonly number[]).includes(n)).default(30),
});
const Reason = z.object({ reason: z.enum(REPORT_REASONS) });
const BanSchema = Reason.extend({ days: z.union([z.literal(1), z.literal(7), z.literal(30)]).nullable() });

/** «Пользователи»: смотрит вся команда; предупреждения — с поддержкой, блокировки — модерация */
@Controller('admin/users')
@UseGuards(StaffGuard)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list(@Query(new ZodPipe(ListSchema)) q: { tab: AdminUserTab; q?: string; page: number; size: number }): Promise<AdminUserList> {
    return this.users.list(q.tab, q.q, q.page, q.size);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminUser> {
    return this.users.get(id);
  }

  /** Номер целиком — только суперадмин и поддержка, каждый просмотр в журнале */
  @Post(':id/phone')
  @HttpCode(200)
  @StaffRoles('superadmin', 'support')
  phone(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<{ phone: string }> {
    return this.users.phone(staff, id);
  }

  @Post(':id/warn')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator', 'support')
  warn(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(Reason)) b: { reason: ReportReason }): Promise<AdminUser> {
    return this.users.warn(staff, id, b.reason);
  }

  @Post(':id/ban')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  ban(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(BanSchema)) b: z.infer<typeof BanSchema>): Promise<AdminUser> {
    return this.users.ban(staff, id, b.reason, b.days);
  }

  @Post(':id/unban')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  unban(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<AdminUser> {
    return this.users.unban(staff, id);
  }
}
