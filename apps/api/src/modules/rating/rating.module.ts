import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { StaffAuditService } from '../admin/staff-audit.service';
import { StaffGuard } from '../admin/staff.guard';
import { AdminRatingController } from './rating.controller';
import { RatingService } from './rating.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [AdminRatingController],
  providers: [RatingService, StaffAuditService, StaffGuard],
  exports: [RatingService],
})
export class RatingModule {}
