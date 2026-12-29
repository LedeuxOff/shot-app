import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AppAuthController, AppMeController } from './app-auth.controller';
import { AppAuthGuard } from './app-auth.guard';
import { AppAuthService } from './app-auth.service';

@Global()
@Module({
  imports: [JwtModule.register({ secret: env.JWT_ACCESS_SECRET })],
  controllers: [AppAuthController, AppMeController],
  providers: [AppAuthService, AppAuthGuard],
  exports: [AppAuthService, AppAuthGuard, JwtModule],
})
export class AppAuthModule {}
