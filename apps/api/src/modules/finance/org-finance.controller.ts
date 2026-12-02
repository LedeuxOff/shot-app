import { Body, Controller, Get, Header, Put, Query, UseGuards } from '@nestjs/common';
import { isValidAccount, isValidInn, isValidOgrn, type FinanceDocument, type FinancePayout, type FinanceRequisites, type FinanceSummary, type Page } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgFinanceService, type RequisitesInput } from './org-finance.service';

const digits = (s: string) => s.replace(/\D/g, '');
const Month = z.string().regex(/^\d{4}-\d{2}$/);
const RequisitesSchema = z
  .object({
    legalName: z.string().trim().min(3, 'Укажите получателя').max(200),
    inn: z.string().transform(digits).refine(isValidInn, 'Проверьте ИНН'),
    ogrn: z.string().transform(digits).refine(isValidOgrn, 'Проверьте ОГРН или ОГРНИП'),
    bik: z.string().transform(digits).refine((s) => s.length === 9, 'БИК — 9 цифр'),
    account: z.string().transform(digits),
  })
  .refine((r) => isValidAccount(r.account, r.bik), { message: 'Проверьте расчётный счёт — он не сходится с БИК', path: ['account'] });

/** «Финансы» — только владелец (право finance.manage) */
@Controller('org/finance')
@UseGuards(OrgAuthGuard)
@RequirePermission('finance.manage')
export class OrgFinanceController {
  constructor(private readonly finance: OrgFinanceService) {}

  @Get('summary')
  summary(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(z.object({ month: Month.optional() }))) q: { month?: string }): Promise<FinanceSummary> {
    return this.finance.summary(org.venueId, q.month);
  }

  @Get('payouts')
  payouts(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(z.object({ cursor: z.string().max(40).optional() }))) q: { cursor?: string }): Promise<Page<FinancePayout>> {
    return this.finance.payouts(org.venueId, q.cursor);
  }

  @Get('payouts.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  payoutsCsv(@CurrentOrg() org: OrgPrincipal): Promise<string> {
    return this.finance.payoutsCsv(org.venueId);
  }

  @Get('statement.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  statement(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(z.object({ month: Month }))) q: { month: string }): Promise<string> {
    return this.finance.statementCsv(org.venueId, q.month);
  }

  @Get('documents')
  documents(@CurrentOrg() org: OrgPrincipal): Promise<FinanceDocument[]> {
    return this.finance.documents(org.venueId);
  }

  @Get('requisites')
  async requisites(@CurrentOrg() org: OrgPrincipal): Promise<{ requisites: FinanceRequisites | null }> {
    return { requisites: await this.finance.requisites(org) };
  }

  @Put('requisites')
  update(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(RequisitesSchema)) body: RequisitesInput): Promise<FinanceRequisites> {
    return this.finance.updateRequisites(org, body);
  }
}
