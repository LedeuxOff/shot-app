import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AdminApplicationsController } from './admin-applications.controller';
import { AdminApplicationsService } from './admin-applications.service';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { StaffAuditService } from './staff-audit.service';
import { StaffGuard } from './staff.guard';

/**
 * Админ-панель Shot. В проде /api/v1/admin/* доступен только из VPN (правило на балансировщике),
 * плюс вход по паролю и TOTP.
 */
@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [AdminAuthController, AdminApplicationsController],
  providers: [AdminAuthService, AdminApplicationsService, StaffAuditService, StaffGuard],
})
export class AdminModule {}
