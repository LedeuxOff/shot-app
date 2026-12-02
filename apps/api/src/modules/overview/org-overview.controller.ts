import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { OVERVIEW_RANGES, type OrgOverview, type OverviewRange } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgOverviewService } from './org-overview.service';

/** «Обзор» видят все роли; суммы — только с правом на финансы */
@Controller('org/overview')
@UseGuards(OrgAuthGuard)
export class OrgOverviewController {
  constructor(private readonly overview: OrgOverviewService) {}

  @Get()
  get(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(z.object({ range: z.enum(OVERVIEW_RANGES).default('today') }))) q: { range: OverviewRange }): Promise<OrgOverview> {
    return this.overview.get(org, q.range);
  }
}
