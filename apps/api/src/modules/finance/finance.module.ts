import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { AuditModule } from '../audit/audit.module';
import { FinanceJobService } from './finance-job.service';
import { LedgerService } from './ledger.service';
import { OrgFinanceController } from './org-finance.controller';
import { OrgFinanceService } from './org-finance.service';

@Module({
  imports: [OrgAuthModule, AuditModule],
  controllers: [OrgFinanceController],
  providers: [LedgerService, OrgFinanceService, FinanceJobService],
  exports: [LedgerService],
})
export class FinanceModule {}
