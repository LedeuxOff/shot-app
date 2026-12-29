import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ADMIN_RANGES, type AdminOverviewData, type AdminRange } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminOverviewService } from './admin-overview.service';
import { StaffGuard } from './staff.guard';

/** «Обзор» видят все роли команды */
@Controller('admin/overview')
@UseGuards(StaffGuard)
export class AdminOverviewController {
  constructor(private readonly overview: AdminOverviewService) {}

  @Get()
  get(@Query(new ZodPipe(z.object({ range: z.enum(ADMIN_RANGES).default('today') }))) q: { range: AdminRange }): Promise<AdminOverviewData> {
    return this.overview.get(q.range);
  }
}
