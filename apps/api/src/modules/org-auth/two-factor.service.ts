import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import { REDIS } from '../../redis/redis.module';
import { SmsService } from '../../common/sms.service';
import { sha256 } from '../../common/crypto';

const TTL_SEC = 300;
const MAX_ATTEMPTS = 5;

interface Challenge {
  accountId: string;
  venueId?: string;
  codeHash: string;
  attempts: number;
}

/** Второй фактор для владельцев: код из SMS, хранится в Redis 5 минут. */
@Injectable()
export class TwoFactorService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly sms: SmsService,
  ) {}

  async start(accountId: string, phone: string, venueId?: string) {
    const challengeId = randomUUID();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const data: Challenge = { accountId, venueId, codeHash: sha256(code), attempts: 0 };
    await this.redis.set(this.key(challengeId), JSON.stringify(data), 'EX', TTL_SEC);
    await this.sms.send(phone, `Shot: код входа ${code}. Никому его не сообщайте.`);
    return { challengeId, phoneMask: `+7 ••• •••-••-${phone.slice(-2)}` };
  }

  async verify(challengeId: string, code: string): Promise<Challenge> {
    const key = this.key(challengeId);
    const raw = await this.redis.get(key);
    if (!raw) throw new UnauthorizedException('Код истёк, войдите заново');
    const data = JSON.parse(raw) as Challenge;

    if (data.codeHash !== sha256(code)) {
      data.attempts += 1;
      if (data.attempts >= MAX_ATTEMPTS) {
        await this.redis.del(key);
        throw new UnauthorizedException('Слишком много неверных кодов, войдите заново');
      }
      const ttl = await this.redis.pttl(key);
      await this.redis.set(key, JSON.stringify(data), 'PX', Math.max(ttl, 1));
      throw new UnauthorizedException('Неверный код');
    }

    await this.redis.del(key);
    return data;
  }

  private key(id: string) {
    return `org:2fa:${id}`;
  }
}
