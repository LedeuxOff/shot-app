import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomInt, randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import type { VenueApplication } from '@prisma/client';
import {
  emptyApplication,
  expandHours,
  JOIN_STEPS,
  normalizePhone,
  stepErrors,
  type Application,
  type ApplicationData,
  type JoinStep,
  type UploadTicket,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { RateLimitService } from '../../common/rate-limit.service';
import { SmsService } from '../../common/sms.service';
import { sha256 } from '../../common/crypto';
import { StorageService } from '../storage/storage.service';

export interface ApplicantJwt {
  typ: 'applicant';
  sub: string; // телефон
}

const CODE_TTL = 300;

@Injectable()
export class JoinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly storage: StorageService,
    private readonly sms: SmsService,
    private readonly limits: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Шаг 1 входа: код на телефон */
  async start(rawPhone: string, ip: string) {
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new BadRequestException('Проверьте номер телефона');
    await this.limits.hit(`join:sms:${phone}`, 5, 3600);
    await this.limits.hit(`join:sms-ip:${ip}`, 20, 3600);

    const challengeId = randomUUID();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.redis.set(`join:code:${challengeId}`, JSON.stringify({ phone, codeHash: sha256(code), attempts: 0 }), 'EX', CODE_TTL);
    await this.sms.send(phone, `Shot: код для заявки ${code}`);
    return { challengeId, phoneMask: `+7 ••• •••-••-${phone.slice(-2)}` };
  }

  /** Шаг 2 входа: проверка кода → токен заявителя на 7 дней */
  async verify(challengeId: string, code: string) {
    const key = `join:code:${challengeId}`;
    const raw = await this.redis.get(key);
    if (!raw) throw new UnauthorizedException('Код истёк, запросите новый');
    const data = JSON.parse(raw) as { phone: string; codeHash: string; attempts: number };
    if (data.codeHash !== sha256(code)) {
      if (++data.attempts >= 5) {
        await this.redis.del(key);
        throw new UnauthorizedException('Слишком много неверных кодов, запросите новый');
      }
      await this.redis.set(key, JSON.stringify(data), 'PX', Math.max(await this.redis.pttl(key), 1));
      throw new UnauthorizedException('Неверный код');
    }
    await this.redis.del(key);
    const payload: ApplicantJwt = { typ: 'applicant', sub: data.phone };
    return { token: await this.jwt.signAsync(payload, { expiresIn: '7d' }) };
  }

  async get(phone: string): Promise<Application> {
    const app =
      (await this.prisma.venueApplication.findUnique({ where: { phone } })) ??
      (await this.prisma.venueApplication.create({ data: { phone, data: emptyApplication() as object } }));
    return this.toDto(app);
  }

  async save(phone: string, step: JoinStep, data: ApplicationData): Promise<Application> {
    const app = await this.editable(phone);
    await this.assertOwnFiles(app.id, data);
    const saved = await this.prisma.venueApplication.update({
      where: { id: app.id },
      // на доработке статус сохраняем, чтобы владелец видел причину до повторной отправки
      data: { step, data: data as object, status: app.status === 'rework' ? 'rework' : 'draft' },
    });
    return this.toDto(saved);
  }

  async submit(phone: string): Promise<Application> {
    const app = await this.editable(phone);
    const data = (await this.toDto(app)).data;
    const errors = JOIN_STEPS.flatMap((s) => stepErrors(s, data));
    if (errors.length) throw new BadRequestException(errors[0]);
    const saved = await this.prisma.venueApplication.update({
      where: { id: app.id },
      data: { status: 'submitted', step: 'review', submittedAt: new Date(), rejectReason: null },
    });
    // TODO: уведомить модераторов Shot (очередь notifications / Telegram-бот команды)
    return this.toDto(saved);
  }

  async upload(phone: string, kind: 'cover' | 'logo', contentType: Parameters<StorageService['presign']>[2], size: number): Promise<UploadTicket> {
    const app = await this.editable(phone);
    await this.limits.hit(`join:upload:${app.id}`, 30, 3600);
    return this.storage.presign(`applications/${app.id}`, kind, contentType, size);
  }

  private async editable(phone: string): Promise<VenueApplication> {
    const app = await this.prisma.venueApplication.findUnique({ where: { phone } });
    if (!app) throw new BadRequestException('Заявка не найдена');
    if (app.status === 'submitted') throw new BadRequestException('Заявка уже на проверке');
    if (app.status === 'approved') throw new BadRequestException('Заявка одобрена — войдите в кабинет');
    if (app.status === 'rejected') throw new BadRequestException('Заявка отклонена');
    return app;
  }

  private async assertOwnFiles(id: string, d: ApplicationData) {
    if (d.venue.coverKey) await this.storage.assertUploaded(`applications/${id}`, 'cover', d.venue.coverKey);
    if (d.venue.logoKey) await this.storage.assertUploaded(`applications/${id}`, 'logo', d.venue.logoKey);
  }

  private toDto(a: VenueApplication): Application {
    const stored = a.data as unknown as ApplicationData;
    const data: ApplicationData = { ...stored, venue: { ...stored.venue, location: stored.venue.location ?? null, hours: expandHours(stored.venue.hours) } };
    return {
      id: a.id,
      phone: a.phone,
      status: a.status,
      step: (JOIN_STEPS as readonly string[]).includes(a.step) ? (a.step as JoinStep) : 'company',
      data,
      coverUrl: this.storage.url(data.venue.coverKey),
      logoUrl: this.storage.url(data.venue.logoKey),
      submittedAt: a.submittedAt?.toISOString() ?? null,
      rejectReason: a.rejectReason,
    };
  }
}
