import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';

/** Фиксированное окно в Redis — работает одинаково при любом числе инстансов API. */
@Injectable()
export class RateLimitService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async hit(key: string, limit: number, windowSec: number): Promise<void> {
    const k = `rl:${key}`;
    const count = await this.redis.incr(k);
    if (count === 1) await this.redis.expire(k, windowSec);
    if (count > limit) throw new HttpException('Слишком много попыток, попробуйте позже', HttpStatus.TOO_MANY_REQUESTS);
  }
}
