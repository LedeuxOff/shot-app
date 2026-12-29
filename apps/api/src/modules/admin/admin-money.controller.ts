import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { MONEY_PERIODS, PAGE_SIZES, PAYMENT_STATES, REFUND_REASONS, SUB_STATUS_FILTERS, type MoneyPayment, type MoneyPayments, type MoneyPayouts, type MoneySub, type MoneySubs, type MoneySummary } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminMoneyService } from './admin-money.service';
import { AdminSubsService } from './admin-subs.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const Page = { page: z.coerce.number().int().min(1).max(10_000).default(1), size: z.coerce.number().int().refine((n) => (PAGE_SIZES as readonly number[]).includes(n)).default(30) };
const Payments = z.object({ q: z.string().max(100).optional(), period: z.enum(MONEY_PERIODS).default('today'), state: z.enum(PAYMENT_STATES).default('all'), refunds: z.enum(['0', '1']).default('0').transform((v) => v === '1'), ...Page });
const Payouts = z.object({ status: z.enum(['all', 'processing', 'paid', 'failed']).default('all'), ...Page });
const Subs = z.object({ q: z.string().max(100).optional(), status: z.enum(SUB_STATUS_FILTERS).default('all'), ...Page });
const Refund = z.object({ amount: z.number().int().positive().nullable(), reason: z.enum(REFUND_REASONS) });

/** «Деньги»: смотрят суперадмин, финансы и поддержка; двигают деньги — суперадмин и финансы */
@Controller('admin/money')
@UseGuards(StaffGuard)
@StaffRoles('superadmin', 'finance', 'support')
export class AdminMoneyController {
  constructor(
    private readonly money: AdminMoneyService,
    private readonly subs: AdminSubsService,
  ) {}

  @Get('subs')
  subsList(@Query(new ZodPipe(Subs)) q: z.infer<typeof Subs>): Promise<MoneySubs> {
    return this.subs.list(q.status, q.q, q.page, q.size);
  }

  @Get('subs/:venueId')
  sub(@Param('venueId') venueId: string): Promise<MoneySub> {
    return this.subs.get(venueId);
  }

  @Post('subs/:venueId/extend')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  extend(@CurrentStaff() staff: StaffPrincipal, @Param('venueId') venueId: string, @Body(new ZodPipe(z.object({ days: z.number().int().min(1).max(365) }))) b: { days: number }): Promise<MoneySub> {
    return this.subs.extend(staff, venueId, b.days);
  }

  @Post('subs/:venueId/refund')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  refundSub(@CurrentStaff() staff: StaffPrincipal, @Param('venueId') venueId: string): Promise<MoneySub> {
    return this.subs.refundLast(staff, venueId);
  }

  @Post('subs/:venueId/cancel')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  cancelSub(@CurrentStaff() staff: StaffPrincipal, @Param('venueId') venueId: string): Promise<MoneySub> {
    return this.subs.cancel(staff, venueId);
  }

  @Get('summary')
  summary(): Promise<MoneySummary> {
    return this.money.summary();
  }

  @Get('payments')
  payments(@Query(new ZodPipe(Payments)) q: z.infer<typeof Payments>): Promise<MoneyPayments> {
    return this.money.payments({ q: q.q, period: q.period, state: q.state, refundsOnly: q.refunds, page: q.page, size: q.size });
  }

  @Get('payments/:id')
  payment(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<MoneyPayment> {
    return this.money.payment(staff.role, id);
  }

  @Post('payments/:id/refund')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  refund(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(Refund)) b: z.infer<typeof Refund>): Promise<MoneyPayment> {
    return this.money.refund(staff, id, b.amount, b.reason);
  }

  @Get('payouts')
  payouts(@Query(new ZodPipe(Payouts)) q: z.infer<typeof Payouts>): Promise<MoneyPayouts> {
    return this.money.payouts(q.status, q.page, q.size);
  }

  @Post('payouts/:id/retry')
  @HttpCode(200)
  @StaffRoles('superadmin', 'finance')
  retry(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<{ ok: true }> {
    return this.money.retryPayout(staff, id);
  }
}
