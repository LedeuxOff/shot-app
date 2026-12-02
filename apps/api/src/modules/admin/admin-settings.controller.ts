import { Body, Controller, Delete, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { DEFAULT_PLATFORM_SETTINGS, OVERRIDABLE_SETTINGS, SETTINGS_LIMITS, type AdminOverride, type AdminSettings } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminSettingsService } from './admin-settings.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

/** Числовые настройки — в своих пределах; флаги — boolean */
const shape = Object.fromEntries(
  (Object.keys(DEFAULT_PLATFORM_SETTINGS) as (keyof typeof DEFAULT_PLATFORM_SETTINGS)[]).map((k) => {
    if (k === 'giftAutoRefund') return [k, z.boolean()];
    const [min, max] = SETTINGS_LIMITS[k];
    return [k, z.number().min(min, `Слишком маленькое значение: ${k}`).max(max, `Слишком большое значение: ${k}`)];
  }),
);
const SettingsSchema = z.object(shape).partial();
const OverrideSchema = z.object({
  values: z.object(Object.fromEntries(OVERRIDABLE_SETTINGS.map((k) => [k, (shape[k] as z.ZodNumber).optional()]))),
  until: z.string().datetime({ offset: true }).nullable(),
  note: z.string().max(200).nullable(),
});

/** «Настройки»: смотрит вся команда, меняют суперадмин и финансы */
@Controller('admin/settings')
@UseGuards(StaffGuard)
export class AdminSettingsController {
  constructor(private readonly settings: AdminSettingsService) {}

  @Get()
  get(): Promise<AdminSettings> {
    return this.settings.get();
  }

  @Put()
  @StaffRoles('superadmin', 'finance')
  save(@CurrentStaff() staff: StaffPrincipal, @Body(new ZodPipe(SettingsSchema)) body: z.infer<typeof SettingsSchema>): Promise<AdminSettings> {
    return this.settings.save(staff, body as never);
  }

  @Get('overrides')
  overrides(): Promise<AdminOverride[]> {
    return this.settings.overrides();
  }

  @Put('overrides/:venueId')
  @StaffRoles('superadmin', 'finance')
  setOverride(@CurrentStaff() staff: StaffPrincipal, @Param('venueId') venueId: string, @Body(new ZodPipe(OverrideSchema)) body: z.infer<typeof OverrideSchema>) {
    return this.settings.setOverride(staff, venueId, body as never);
  }

  @Delete('overrides/:venueId')
  @StaffRoles('superadmin', 'finance')
  removeOverride(@CurrentStaff() staff: StaffPrincipal, @Param('venueId') venueId: string) {
    return this.settings.removeOverride(staff, venueId);
  }

  @Get('venues')
  venues(@Query(new ZodPipe(z.object({ q: z.string().trim().min(2).max(60) }))) q: { q: string }) {
    return this.settings.searchVenues(q.q);
  }
}
