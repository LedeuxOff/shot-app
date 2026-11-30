import { Injectable } from '@nestjs/common';
import { DEFAULT_PLATFORM_SETTINGS, type PlatformSettings } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Настройки платформы (админка → «Настройки») с переопределениями для отдельных заведений.
 * Порядок: VenueOverride → PlatformSettings из БД → DEFAULT_PLATFORM_SETTINGS.
 * TODO: кешировать в Redis, сбрасывать кеш при сохранении в админке.
 */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async platform(): Promise<PlatformSettings> {
    const row = await this.prisma.platformSettings.findUnique({ where: { id: 1 } });
    return { ...DEFAULT_PLATFORM_SETTINGS, ...((row?.values as Partial<PlatformSettings>) ?? {}) };
  }

  async forVenue(venueId: string): Promise<PlatformSettings> {
    const [base, override] = await Promise.all([
      this.platform(),
      this.prisma.venueOverride.findUnique({ where: { venueId } }),
    ]);
    return { ...base, ...((override?.values as Partial<PlatformSettings>) ?? {}) };
  }
}
