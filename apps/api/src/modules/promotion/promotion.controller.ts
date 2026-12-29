import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { PROMO_BUDGET, PROMO_FORMATS, type CampaignInput, type CampaignList, type CampaignRow } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from '../admin/staff.guard';
import { StaffAuditService } from '../admin/staff-audit.service';
import { PromotionService } from './promotion.service';

const hour = z.number().int().min(0).max(23);
const Input = z.object({
  venueId: z.string().min(1).max(40),
  format: z.enum(PROMO_FORMATS),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  budget: z
    .number()
    .int()
    .min(PROMO_BUDGET.min * 100, `Бюджет — от ${PROMO_BUDGET.min.toLocaleString('ru-RU')} ₽`)
    .max(PROMO_BUDGET.max * 100),
  hoursFrom: hour,
  hoursTo: hour,
});

/** «Продвижение»: смотрят все, запускают и останавливают суперадмин и финансы */
@Controller('admin/promotion')
@UseGuards(StaffGuard)
export class AdminPromotionController {
  constructor(
    private readonly promo: PromotionService,
    private readonly audit: StaffAuditService,
  ) {}

  @Get()
  list(): Promise<CampaignList> {
    return this.promo.list();
  }

  @Post()
  @StaffRoles('superadmin', 'finance')
  async create(@CurrentStaff() staff: StaffPrincipal, @Body(new ZodPipe(Input)) b: CampaignInput): Promise<CampaignRow> {
    const r = await this.promo.create(staff.id, b);
    await this.audit.log(staff, 'promotion.create', { type: 'venue', id: b.venueId }, { venue: r.venue.name, format: b.format, budget: b.budget });
    return r;
  }

  @Post(':id/state')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  async state(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(z.object({ state: z.enum(['on', 'pause', 'cancel']) }))) b: { state: 'on' | 'pause' | 'cancel' }): Promise<CampaignRow> {
    const r = await this.promo.setState(id, b.state);
    await this.audit.log(staff, `promotion.${b.state}`, { type: 'venue', id: r.venue.id }, { venue: r.venue.name });
    return r;
  }
}
