import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionJobService } from './subscription-job.service';
import { SubscriptionService } from './subscription.service';

@Module({
  imports: [OrgAuthModule, AuditModule, SettingsModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService, SubscriptionJobService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
