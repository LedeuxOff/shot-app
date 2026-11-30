import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { OrgAuthController, OrgMeController } from './org-auth.controller';
import { OrgAuthGuard } from './org-auth.guard';
import { OrgAuthService } from './org-auth.service';
import { OrgSessionService } from './org-session.service';
import { TwoFactorService } from './two-factor.service';

@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET, signOptions: { expiresIn: '15m' } })],
  controllers: [OrgAuthController, OrgMeController],
  providers: [OrgAuthService, OrgSessionService, TwoFactorService, OrgAuthGuard],
  exports: [OrgAuthGuard, JwtModule, OrgSessionService],
})
export class OrgAuthModule {}
