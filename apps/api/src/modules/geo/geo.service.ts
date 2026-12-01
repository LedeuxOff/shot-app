import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type Redis from 'ioredis';
import { env } from '../../config/env';
import { REDIS } from '../../redis/redis.module';
import { sha256 } from '../../common/crypto';

export interface GeoPoint {
  lat: number;
  lng: number;
  address: string;
}

interface YandexResponse {
  response?: {
    GeoObjectCollection?: {
      featureMember?: { GeoObject: { Point: { pos: string }; metaDataProperty: { GeocoderMetaData: { text: string } } } }[];
    };
  };
}

const CACHE_SEC = 30 * 86_400;

/**
 * Геокодер через наш API: ключ Яндекса не светится в браузере, ответы кешируются в Redis
 * (адреса меняются редко, а у геокодера дневной лимит запросов).
 */
@Injectable()
export class GeoService {
  private readonly logger = new Logger('Geo');

  /** Адрес → точка */
  search(q: string): Promise<GeoPoint | null> {
    return this.cached(`geo:s:${sha256(q.trim().toLowerCase())}`, { geocode: q });
  }

  /** Точка → адрес (сначала дом, если рядом нет — что ближе) */
  async reverse(lat: number, lng: number): Promise<GeoPoint | null> {
    const ll = `${lng.toFixed(6)},${lat.toFixed(6)}`; // у Яндекса порядок «долгота,широта»
    return (
      (await this.cached(`geo:r:h:${ll}`, { geocode: ll, kind: 'house' })) ?? (await this.cached(`geo:r:${ll}`, { geocode: ll }))
    );
  }

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private async cached(key: string, params: Record<string, string>): Promise<GeoPoint | null> {
    const hit = await this.redis.get(key);
    if (hit) return JSON.parse(hit) as GeoPoint | null;
    const result = await this.request(params);
    await this.redis.set(key, JSON.stringify(result), 'EX', CACHE_SEC);
    return result;
  }

  private async request(params: Record<string, string>): Promise<GeoPoint | null> {
    if (!env.YANDEX_GEOCODER_KEY) throw new ServiceUnavailableException('Геокодер не подключён: нет YANDEX_GEOCODER_KEY');
    const url = `https://geocode-maps.yandex.ru/1.x/?${new URLSearchParams({ apikey: env.YANDEX_GEOCODER_KEY, format: 'json', lang: 'ru_RU', results: '1', ...params })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) }).catch((e: Error) => {
      this.logger.warn(`Yandex geocoder: сеть — ${e.message}`);
      return null;
    });
    if (!res) throw new ServiceUnavailableException('Геокодер недоступен, попробуйте позже');
    if (!res.ok) {
      // 403 — ключ ещё не активирован (до 15 минут после выпуска), не тот сервис или ограничение по HTTP Referer/IP
      const body = (await res.text().catch(() => '')).slice(0, 300);
      this.logger.warn(`Yandex geocoder ${res.status}: ${body}`);
      throw new ServiceUnavailableException(
        res.status === 403 ? 'Яндекс отклонил ключ геокодера — проверьте его настройки' : 'Геокодер недоступен, попробуйте позже',
      );
    }
    const body = (await res.json()) as YandexResponse;
    const obj = body.response?.GeoObjectCollection?.featureMember?.[0]?.GeoObject;
    if (!obj) return null;
    const [lng, lat] = obj.Point.pos.split(' ').map(Number) as [number, number];
    return { lat, lng, address: obj.metaDataProperty.GeocoderMetaData.text.replace(/^Россия,\s*/, '') };
  }
}
