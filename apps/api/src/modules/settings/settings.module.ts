import { Global, Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Global()
@Module({ imports: [OrgAuthModule], controllers: [SettingsController], providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
