import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { PRO_METHODS, PRO_PERIODS, type ProMethod, type ProPeriod, type TariffView } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { SubscriptionService } from './subscription.service';

/** «Тариф»: Shot Pro — только владелец */
@Controller('org/subscription')
@UseGuards(OrgAuthGuard)
@RequirePermission('finance.manage')
export class SubscriptionController {
  constructor(private readonly subs: SubscriptionService) {}

  @Get()
  view(@CurrentOrg() org: OrgPrincipal): Promise<TariffView> {
    return this.subs.view(org.venueId);
  }

  @Post()
  @HttpCode(200)
  start(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(z.object({ period: z.enum(PRO_PERIODS), method: z.enum(PRO_METHODS) }))) b: { period: ProPeriod; method: ProMethod }): Promise<TariffView> {
    return this.subs.start(org, b.period, b.method);
  }

  @Post('auto-renew')
  @HttpCode(200)
  autoRenew(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(z.object({ on: z.boolean() }))) b: { on: boolean }): Promise<TariffView> {
    return this.subs.setAutoRenew(org, b.on);
  }

  @Post('period')
  @HttpCode(200)
  period(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(z.object({ period: z.enum(PRO_PERIODS) }))) b: { period: ProPeriod }): Promise<TariffView> {
    return this.subs.setNextPeriod(org, b.period);
  }

  @Post('card')
  @HttpCode(200)
  card(@CurrentOrg() org: OrgPrincipal): Promise<TariffView> {
    return this.subs.changeCard(org);
  }
}
