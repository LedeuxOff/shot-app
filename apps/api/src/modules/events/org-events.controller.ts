import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { EVENT_ENTRIES, EVENT_LIMITS, EVENT_TABS, type OrgEvent, type OrgEventList } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgEventsService } from './org-events.service';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ');

const EventSchema = z.object({
  title: z.string().trim().min(2, 'Введите название').max(EVENT_LIMITS.title),
  description: z.string().max(EVENT_LIMITS.description, `Описание — до ${EVENT_LIMITS.description} символов`).nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Укажите дату'),
  start: time,
  end: time,
  entry: z.enum(EVENT_ENTRIES),
  entryPrice: z
    .number()
    .int()
    .min(100, 'Стоимость — от 1 ₽')
    .max(EVENT_LIMITS.maxPriceRub * 100)
    .nullish(),
  pushToFollowers: z.boolean().optional(),
  coverKey: z.string().max(200).nullish(),
  publish: z.boolean(),
});

/** «События»: афиша заведения. Права — как у меню (owner, admin) */
@Controller('org/events')
@UseGuards(OrgAuthGuard)
@RequirePermission('menu.manage')
export class OrgEventsController {
  constructor(private readonly events: OrgEventsService) {}

  @Get()
  list(
    @CurrentOrg() org: OrgPrincipal,
    @Query(new ZodPipe(z.object({ tab: z.enum(EVENT_TABS).default('upcoming') }))) q: { tab: (typeof EVENT_TABS)[number] },
  ): Promise<OrgEventList> {
    return this.events.list(org.venueId, q.tab);
  }

  @Post()
  create(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(EventSchema)) body: z.infer<typeof EventSchema>): Promise<OrgEvent> {
    return this.events.create(org, body);
  }

  @Put(':id')
  update(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string, @Body(new ZodPipe(EventSchema)) body: z.infer<typeof EventSchema>): Promise<OrgEvent> {
    return this.events.update(org, id, body);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgEvent> {
    return this.events.cancel(org, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<void> {
    return this.events.removeDraft(org, id);
  }
}
