import { Controller, Get, Param, Query, Sse, UseGuards } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { LIVE_MAX_IDS, VENUE_KINDS, VENUE_SORTS, type HereNowResponse, type LiveEvent, type MapVenuesResponse, type VenueDetail } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AppAuthGuard, CurrentUser, type AppPrincipal } from '../app-auth/app-auth.guard';
import { AppVenuesService, type MapQuery } from './app-venues.service';
import { PresenceService } from './presence.service';

const LiveSchema = z.object({
  ids: z.string().max(LIVE_MAX_IDS * 41).transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter((x) => x.length >= 5 && x.length <= 40))].slice(0, LIVE_MAX_IDS)),
});

const Id = new ZodPipe(z.string().min(5).max(40));
const Flag = z.enum(['1', '0', 'true', 'false']).transform((v) => v === '1' || v === 'true').optional();
const MapSchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  q: z.string().trim().max(60).optional().transform((v) => v || undefined),
  kind: z.enum(VENUE_KINDS).optional(),
  hot: Flag,
  friends: Flag,
  all: Flag,
  sort: z.enum(VENUE_SORTS).default('popular'),
});

/** Карта и карточки заведений для гостя. Регистрируется после AppFeedController: «venues/places» должен совпасть раньше «venues/:id» */
@Controller('app/venues')
@UseGuards(AppAuthGuard)
export class AppVenuesController {
  constructor(
    private readonly venues: AppVenuesService,
    private readonly presence: PresenceService,
  ) {}

  @Get()
  map(@CurrentUser() u: AppPrincipal, @Query(new ZodPipe(MapSchema)) q: MapQuery): Promise<MapVenuesResponse> {
    return this.venues.map(u.userId, q);
  }

  /** Живые числа гостей для заведений на экране (SSE). Объявлен до :id */
  @Sse('live')
  live(@Query(new ZodPipe(LiveSchema)) q: { ids: string[] }): Observable<{ data: LiveEvent }> {
    return this.presence.stream(q.ids);
  }

  @Get(':id')
  detail(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string): Promise<VenueDetail> {
    return this.venues.detail(u.userId, id);
  }

  @Get(':id/here')
  here(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string): Promise<HereNowResponse> {
    return this.venues.hereNow(u.userId, id);
  }
}
