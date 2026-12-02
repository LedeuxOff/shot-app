import { Controller, Get, UseGuards } from '@nestjs/common';
import type { PlatformSettings } from '@shot/shared';
import { CurrentOrg, OrgAuthGuard } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { SettingsService } from './settings.service';

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Публичные значения (заявка на подключение: комиссия, HOT) */
  @Get('settings/platform')
  platform(): Promise<PlatformSettings> {
    return this.settings.platform();
  }

  /** Условия конкретного заведения — с учётом индивидуальных */
  @Get('org/settings')
  @UseGuards(OrgAuthGuard)
  forVenue(@CurrentOrg() org: OrgPrincipal): Promise<PlatformSettings> {
    return this.settings.forVenue(org.venueId);
  }
}
