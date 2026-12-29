import { Body, Controller, Get, Patch, Put, UseGuards } from '@nestjs/common';
import { BOOKING_CONFIRM, BOOKING_SOURCES, BOOKING_TABLES_MAX, type BookingSettingsView, FLOOR_DOORS, FLOOR_ITEM_KINDS, FLOOR_WALL_TYPES, FLOOR_WINDOW_TYPES, ZONE_COLORS, FLOOR_LIMITS, type BookingSettings, type FloorPlan, type FloorPlanInput } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgBookingsService } from './org-bookings.service';

const L = FLOOR_LIMITS;
const coord = z.number().finite().min(-L.size).max(L.size).transform(Math.round);
const Point = z.object({ x: coord, y: coord, r: z.number().int().min(0).max(1000).optional() });
const Item = z
  .object({
    id: z.string().min(1).max(40),
    kind: z.enum(FLOOR_ITEM_KINDS),
    x: coord,
    y: coord,
    w: z.number().finite().min(10).max(L.size).transform(Math.round),
    h: z.number().finite().min(10).max(L.size).transform(Math.round),
    rot: z.number().finite().transform((r) => ((Math.round(r) % 360) + 360) % 360),
    label: z.string().trim().max(L.label, `Номер — до ${L.label} символов`),
    minGuests: z.number().int().min(1).max(L.maxGuests).optional(),
    maxGuests: z.number().int().min(1).max(L.maxGuests).optional(),
    deposit: z.number().int().min(0).max(L.maxDepositRub * 100).optional(),
    zoneId: z.string().max(40).nullish(),
    description: z.string().trim().max(L.description, `Описание — до ${L.description} символов`).optional(),
    bookable: z.boolean().optional(),
    door: z.enum(FLOOR_DOORS).optional(),
    flip: z.boolean().optional(),
    wallType: z.enum(FLOOR_WALL_TYPES).optional(),
    points: z.array(Point).min(3).max(L.points).optional(),
    windowType: z.enum(FLOOR_WINDOW_TYPES).optional(),
    markNear: z.boolean().optional(),
    audience: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
    color: z.enum(Object.keys(ZONE_COLORS) as [keyof typeof ZONE_COLORS, ...(keyof typeof ZONE_COLORS)[]]).optional(),
  })
  .refine((i) => i.minGuests == null || i.maxGuests == null || i.minGuests <= i.maxGuests, { message: 'Гостей «от» больше, чем «до»' });
const Floor = z.object({
  id: z.string().max(40).optional(),
  name: z.string().trim().min(1, 'Назовите этаж').max(L.name),
  outline: z.array(Point).min(3, 'В контуре нужно минимум 3 точки').max(L.points, `В контуре — до ${L.points} точек`),
  items: z.array(Item).max(L.items, `На этаже — до ${L.items} предметов`),
  bgKey: z.string().max(200).nullable(),
  bgOpacity: z.number().int().min(0).max(100),
});
const FloorsSchema = z.object({ floors: z.array(Floor).min(1, 'Нужен хотя бы один этаж').max(L.floors, `До ${L.floors} этажей`) });
const SettingsSchema = z
  .object({
    enabled: z.boolean(),
    durationMin: z.number().int().min(30).max(720),
    holdMin: z.number().int().min(0).max(120),
    confirm: z.enum(BOOKING_CONFIRM),
    freeCancelHours: z.number().int().min(0).max(72),
    source: z.enum(BOOKING_SOURCES),
    tables: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            label: z.string().trim().min(1, 'Укажите номер стола').max(L.label, `Номер — до ${L.label} символов`),
            count: z.number().int().min(1).max(100).default(1),
            minGuests: z.number().int().min(1).max(L.maxGuests),
            maxGuests: z.number().int().min(1).max(L.maxGuests),
            deposit: z.number().int().min(0).max(L.maxDepositRub * 100),
            description: z.string().trim().max(L.description, `Описание — до ${L.description} символов`),
            bookable: z.boolean(),
          })
          .refine((t) => t.minGuests <= t.maxGuests, { message: 'Гостей «от» больше, чем «до»' }),
      )
      .max(BOOKING_TABLES_MAX, `До ${BOOKING_TABLES_MAX} столов`),
  })
  .partial();

/** «Бронирования»: схема зала и правила брони */
@Controller('org/bookings')
@UseGuards(OrgAuthGuard)
@RequirePermission('menu.manage')
export class OrgBookingsController {
  constructor(private readonly bookings: OrgBookingsService) {}

  @Get('floors')
  async floors(@CurrentOrg() org: OrgPrincipal): Promise<{ floors: FloorPlan[] }> {
    return { floors: await this.bookings.floors(org.venueId) };
  }

  @Put('floors')
  async save(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(FloorsSchema)) body: { floors: FloorPlanInput[] }): Promise<{ floors: FloorPlan[] }> {
    return { floors: await this.bookings.saveFloors(org, body.floors) };
  }

  @Get('settings')
  settings(@CurrentOrg() org: OrgPrincipal): Promise<BookingSettingsView> {
    return this.bookings.settings(org.venueId);
  }

  @Patch('settings')
  saveSettings(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(SettingsSchema)) body: Partial<BookingSettings>): Promise<BookingSettingsView> {
    return this.bookings.saveSettings(org, body);
  }
}
