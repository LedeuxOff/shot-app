import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AdminApplicationsController } from './admin-applications.controller';
import { AdminApplicationsService } from './admin-applications.service';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { StaffAuditService } from './staff-audit.service';
import { StaffGuard } from './staff.guard';
import { AdminSettingsController } from './admin-settings.controller';
import { AdminSettingsService } from './admin-settings.service';
import { AdminTeamController } from './admin-team.controller';
import { AdminTeamService } from './admin-team.service';
import { AdminVenuesController } from './admin-venues.controller';
import { AdminVenuesService } from './admin-venues.service';
import { FinanceModule } from '../finance/finance.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

/**
 * Админ-панель Shot. В проде /api/v1/admin/* доступен только из VPN (правило на балансировщике),
 * плюс вход по паролю и TOTP.
 */
@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET }), FinanceModule],
  controllers: [AdminAuthController, AdminApplicationsController, AdminSettingsController, AdminTeamController, AdminVenuesController, AdminUsersController],
  providers: [AdminAuthService, AdminApplicationsService, AdminSettingsService, AdminTeamService, AdminVenuesService, AdminUsersService, StaffAuditService, StaffGuard],
})
export class AdminModule {}
