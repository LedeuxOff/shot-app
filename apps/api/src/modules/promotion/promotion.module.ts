import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { StaffAuditService } from '../admin/staff-audit.service';
import { StaffGuard } from '../admin/staff.guard';
import { AdminPromotionController } from './promotion.controller';
import { PromotionService } from './promotion.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [AdminPromotionController],
  providers: [PromotionService, StaffAuditService, StaffGuard],
  exports: [PromotionService],
})
export class PromotionModule {}
