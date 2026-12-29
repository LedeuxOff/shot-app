import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { PROMO_AUDIENCES, PROMO_CODE_RE, PROMO_KINDS, PROMO_LIMITS as L, type PromoInput, type PromoList, type PromoRow } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from '../admin/staff.guard';
import { StaffAuditService } from '../admin/staff-audit.service';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { AuditService } from '../audit/audit.service';
import { PromoService } from './promo.service';

const Input = z
  .object({
    kind: z.enum(PROMO_KINDS),
    value: z.number().int(),
    code: z.string().trim().toUpperCase().regex(PROMO_CODE_RE, 'Код — 4–20 латинских букв и цифр'),
    limit: z.number().int().min(L.uses[0]).max(L.uses[1]),
    until: z.string().datetime({ offset: true }),
    audience: z.enum(PROMO_AUDIENCES),
    perUser: z.number().int().min(L.perUser[0]).max(L.perUser[1]),
    venueId: z.string().max(40).nullable(),
  })
  .superRefine((v, ctx) => {
    const [lo, hi] = v.kind === 'gift' ? L.giftPercent : v.kind === 'pro' ? L.proMonths : L.points;
    if (v.value < lo || v.value > hi) ctx.addIssue({ code: 'custom', path: ['value'], message: `${v.kind === 'gift' ? 'Скидка' : v.kind === 'pro' ? 'Срок' : 'Очки'} — от ${lo} до ${hi}` });
  });

/** «Промокоды» в админке: смотрят все, создают и выключают суперадмин и финансы */
@Controller('admin/codes')
@UseGuards(StaffGuard)
export class AdminPromoController {
  constructor(
    private readonly promo: PromoService,
    private readonly audit: StaffAuditService,
  ) {}

  @Get()
  list(): Promise<PromoList> {
    return this.promo.list();
  }

  @Post()
  @StaffRoles('superadmin', 'finance')
  async create(@CurrentStaff() staff: StaffPrincipal, @Body(new ZodPipe(Input)) b: PromoInput): Promise<PromoRow> {
    const r = await this.promo.create(staff.id, b);
    await this.audit.log(staff, 'promo.create', { type: 'promo', id: r.id }, { code: r.code, what: r.what });
    return r;
  }

  @Post(':id/status')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  async status(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(z.object({ on: z.boolean() }))) b: { on: boolean }): Promise<PromoRow> {
    const r = await this.promo.setStatus(id, b.on);
    await this.audit.log(staff, b.on ? 'promo.on' : 'promo.off', { type: 'promo', id }, { code: r.code });
    return r;
  }
}

/** Кабинет: ввести промокод на Shot Pro */
@Controller('org/promo')
@UseGuards(OrgAuthGuard)
@RequirePermission('finance.manage')
export class OrgPromoController {
  constructor(
    private readonly promo: PromoService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  @HttpCode(200)
  async redeem(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(z.object({ code: z.string().trim().min(1, 'Введите промокод').max(30) }))) b: { code: string }): Promise<{ until: string; months: number }> {
    const r = await this.promo.redeemPro(org.venueId, b.code);
    await this.audit.log(org, 'promo.redeem', org.venueId, { code: b.code.toUpperCase(), months: r.months });
    return r;
  }
}
