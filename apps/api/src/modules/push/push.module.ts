import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { StaffAuditService } from '../admin/staff-audit.service';
import { StaffGuard } from '../admin/staff.guard';
import { AdminPushController } from './push.controller';
import { PushService } from './push.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [AdminPushController],
  providers: [PushService, StaffAuditService, StaffGuard],
})
export class PushModule {}
