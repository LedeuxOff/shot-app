import { Controller, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { RateLimitService } from '../../common/rate-limit.service';
import { GeoService, type GeoPoint } from './geo.service';

const SearchSchema = z.object({ q: z.string().trim().min(3).max(300) });
const ReverseSchema = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

/** Публичный (нужен и в заявке до входа), поэтому с лимитом по IP */
@Controller('geo')
export class GeoController {
  constructor(
    private readonly geo: GeoService,
    private readonly limits: RateLimitService,
  ) {}

  @Get('search')
  async search(@Query(new ZodPipe(SearchSchema)) q: z.infer<typeof SearchSchema>, @Req() req: Request): Promise<GeoPoint | null> {
    await this.limits.hit(`geo:${req.ip}`, 60, 60);
    return this.geo.search(q.q);
  }

  @Get('reverse')
  async reverse(@Query(new ZodPipe(ReverseSchema)) q: z.infer<typeof ReverseSchema>, @Req() req: Request): Promise<GeoPoint | null> {
    await this.limits.hit(`geo:${req.ip}`, 60, 60);
    return this.geo.reverse(q.lat, q.lng);
  }
}
