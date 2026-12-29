import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ADMIN_FLOOR_FILTERS, ADMIN_VENUE_TABS, PAGE_SIZES, type AdminFloorFilter, type AdminVenue, type AdminVenueList, type AdminVenueTab } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminVenuesService } from './admin-venues.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const ListSchema = z.object({
  tab: z.enum(ADMIN_VENUE_TABS).default('all'),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().refine((n) => (PAGE_SIZES as readonly number[]).includes(n)).default(30),
  floor: z.enum(ADMIN_FLOOR_FILTERS).default('all'),
});
const BlockSchema = z.object({
  reason: z.string().trim().min(5, 'Опишите причину — её увидит владелец').max(300),
  until: z.string().datetime({ offset: true }).nullable().default(null),
});
const PlanSchema = z.object({ plan: z.enum(['basic', 'pro']), until: z.string().datetime({ offset: true }).nullable().default(null) });

/** «Заведения»: смотрит вся команда; приостановка — модерация, тариф — финансы */
@Controller('admin/venues')
@UseGuards(StaffGuard)
export class AdminVenuesController {
  constructor(private readonly venues: AdminVenuesService) {}

  @Get()
  list(@Query(new ZodPipe(ListSchema)) q: { tab: AdminVenueTab; q?: string; page: number; size: number; floor: AdminFloorFilter }): Promise<AdminVenueList> {
    return this.venues.list(q.tab, q.q, q.page, q.size, q.floor);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminVenue> {
    return this.venues.get(id);
  }

  @Post(':id/block')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  block(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(BlockSchema)) b: z.infer<typeof BlockSchema>): Promise<AdminVenue> {
    return this.venues.block(staff, id, b.reason, b.until);
  }

  @Post(':id/unblock')
  @HttpCode(200)
  @StaffRoles('superadmin', 'moderator')
  unblock(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<AdminVenue> {
    return this.venues.unblock(staff, id);
  }

  @Post(':id/ban')
  @HttpCode(200)
  @StaffRoles('superadmin')
  ban(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(BlockSchema)) b: z.infer<typeof BlockSchema>): Promise<AdminVenue> {
    return this.venues.ban(staff, id, b.reason, b.until);
  }

  @Post(':id/unban')
  @HttpCode(200)
  @StaffRoles('superadmin')
  unban(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<AdminVenue> {
    return this.venues.unban(staff, id);
  }

  @Post(':id/plan')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  plan(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(PlanSchema)) b: z.infer<typeof PlanSchema>): Promise<AdminVenue> {
    return this.venues.plan(staff, id, b.plan, b.until);
  }

  @Post(':id/notes')
  @HttpCode(200)
  note(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(z.object({ text: z.string().trim().min(2, 'Напишите заметку').max(1000) }))) b: { text: string }): Promise<AdminVenue> {
    return this.venues.addNote(staff, id, b.text);
  }
}
