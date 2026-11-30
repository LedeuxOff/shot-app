import { Controller, Get } from '@nestjs/common';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Публичные значения, нужные клиентам (срок подарка, длительность чек-ина и т. п.). */
  @Get('platform')
  platform() {
    return this.settings.platform();
  }
}
