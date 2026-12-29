import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { AuditModule } from '../audit/audit.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { StaffAuditService } from '../admin/staff-audit.service';
import { StaffGuard } from '../admin/staff.guard';
import { AdminPromoController, OrgPromoController } from './promo.controller';
import { PromoService } from './promo.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET }), OrgAuthModule, AuditModule, SubscriptionModule],
  controllers: [AdminPromoController, OrgPromoController],
  providers: [PromoService, StaffAuditService, StaffGuard],
})
export class PromoModule {}
