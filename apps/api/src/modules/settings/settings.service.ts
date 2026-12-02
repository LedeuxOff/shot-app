import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { DEFAULT_PLATFORM_SETTINGS, type PlatformSettings } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';

const CACHE_KEY = 'settings:platform';
const CACHE_SEC = 60;

/**
 * Настройки платформы (админка → «Настройки») с переопределениями для отдельных заведений.
 * Порядок: действующий VenueOverride → PlatformSettings из БД → DEFAULT_PLATFORM_SETTINGS.
 * Глобальные значения кешируются в Redis — их читают на каждом платеже и чек-ине.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async platform(): Promise<PlatformSettings> {
    const hit = await this.redis.get(CACHE_KEY);
    if (hit) return JSON.parse(hit) as PlatformSettings;
    const row = await this.prisma.platformSettings.findUnique({ where: { id: 1 } });
    const value = { ...DEFAULT_PLATFORM_SETTINGS, ...((row?.values as Partial<PlatformSettings>) ?? {}) };
    await this.redis.set(CACHE_KEY, JSON.stringify(value), 'EX', CACHE_SEC);
    return value;
  }

  async forVenue(venueId: string): Promise<PlatformSettings> {
    const [base, override] = await Promise.all([this.platform(), this.prisma.venueOverride.findUnique({ where: { venueId } })]);
    const active = override && (!override.until || override.until > new Date());
    return { ...base, ...(active ? ((override.values as Partial<PlatformSettings>) ?? {}) : {}) };
  }

  /** Сохранение из админки: пишем только отличия от умолчаний, сбрасываем кеш */
  async save(values: Partial<PlatformSettings>, staffId: string): Promise<PlatformSettings> {
    const current = await this.platform();
    const next = { ...current, ...values };
    const diff = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => DEFAULT_PLATFORM_SETTINGS[k as keyof PlatformSettings] !== v),
    );
    await this.prisma.platformSettings.upsert({
      where: { id: 1 },
      update: { values: diff, updatedBy: staffId },
      create: { id: 1, values: diff, updatedBy: staffId },
    });
    await this.redis.del(CACHE_KEY);
    return next;
  }
}
