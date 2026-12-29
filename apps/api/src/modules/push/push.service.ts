import { BadRequestException, Inject, Injectable, Logger, NotFoundException, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Prisma, PushCampaign } from '@prisma/client';
import Redis from 'ioredis';
import { PUSH_AUDIENCE_LABEL, PUSH_QUIET, type PushAudience, type PushInput, type PushList, type PushRow, type PushStatus, type PushTarget } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';

const DAY = 86_400_000;
const TICK_MS = 60_000;
const LOCK = 'jobs:push';
/** Час и дата по Москве */
const msk = (d: Date) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) };
};

/** Рассылки: черновики, план по времени, отправка. Пуш-провайдер — заглушка до приложения */
@Injectable()
export class PushService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Push');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }
  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  private where(audience: PushAudience, level: number | null): Prisma.UserWhereInput {
    const now = Date.now();
    if (audience === 'active30') return { lastSeenAt: { gte: new Date(now - 30 * DAY) }, bannedAt: null };
    if (audience === 'inactive14') return { OR: [{ lastSeenAt: { lt: new Date(now - 14 * DAY) } }, { lastSeenAt: null }], bannedAt: null };
    if (audience === 'level') return { level: { gte: level ?? 1 }, bannedAt: null };
    return { bannedAt: null };
  }

  private label(c: Pick<PushCampaign, 'audience' | 'level'>) {
    return c.audience === 'level' ? `Уровень ${c.level ?? 1}+` : PUSH_AUDIENCE_LABEL[c.audience as PushAudience];
  }

  private row(c: PushCampaign, author: string): PushRow {
    return {
      id: c.id,
      title: c.title,
      body: c.body,
      audience: c.audience as PushAudience,
      level: c.level,
      audienceLabel: this.label(c),
      target: c.target as PushTarget,
      scheduledAt: c.scheduledAt?.toISOString() ?? null,
      sentAt: c.sentAt?.toISOString() ?? null,
      status: c.status as PushStatus,
      recipients: c.recipients,
      opened: c.opened,
      createdBy: author,
    };
  }

  async list(): Promise<PushList> {
    const rows = await this.prisma.pushCampaign.findMany({ where: { status: { not: 'canceled' } }, orderBy: [{ scheduledAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], take: 200 });
    const staff = await this.prisma.staffAccount.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.createdBy))] } }, select: { id: true, name: true } });
    const sn = new Map(staff.map((s) => [s.id, s.name]));
    const [all, active30, inactive14] = await Promise.all([
      this.prisma.user.count({ where: this.where('all', null) }),
      this.prisma.user.count({ where: this.where('active30', null) }),
      this.prisma.user.count({ where: this.where('inactive14', null) }),
    ]);
    return { items: rows.map((r) => this.row(r, sn.get(r.createdBy) ?? '')), reach: { all, active30, inactive14 } };
  }

  reach(audience: PushAudience, level: number | null): Promise<number> {
    return this.prisma.user.count({ where: this.where(audience, level) });
  }

  /** Правила: не в тихие часы, не в прошлом, не больше одной рассылки в день */
  private async check(at: Date, skipId?: string) {
    if (at.getTime() < Date.now() - 60_000) throw new BadRequestException('Время уже прошло');
    const { date, hour } = msk(at);
    if (hour >= PUSH_QUIET[0] && hour < PUSH_QUIET[1]) throw new BadRequestException(`С ${PUSH_QUIET[0]}:00 до ${PUSH_QUIET[1]}:00 рассылки не отправляем — гости спят`);
    const same = await this.prisma.pushCampaign.findMany({ where: { status: { in: ['planned', 'sent'] }, id: skipId ? { not: skipId } : undefined, scheduledAt: { gte: new Date(at.getTime() - DAY), lte: new Date(at.getTime() + DAY) } }, select: { scheduledAt: true, title: true } });
    const clash = same.find((s) => s.scheduledAt && msk(s.scheduledAt).date === date);
    if (clash) throw new BadRequestException(`На этот день уже есть рассылка «${clash.title}» — не чаще одной в день`);
  }

  async create(staffId: string, b: PushInput): Promise<PushRow> {
    const at = b.scheduledAt ? new Date(b.scheduledAt) : null;
    if (at) await this.check(at);
    const c = await this.prisma.pushCampaign.create({
      data: { title: b.title, body: b.body, audience: b.audience, level: b.audience === 'level' ? b.level : null, target: b.target, scheduledAt: at, status: at ? 'planned' : 'draft', recipients: at ? await this.reach(b.audience, b.level) : 0, createdBy: staffId },
    });
    const me = await this.prisma.staffAccount.findUnique({ where: { id: staffId }, select: { name: true } });
    return this.row(c, me?.name ?? '');
  }

  async cancel(id: string): Promise<void> {
    const c = await this.prisma.pushCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Рассылка не найдена');
    if (c.status === 'sent') throw new BadRequestException('Рассылка уже отправлена');
    await this.prisma.pushCampaign.update({ where: { id }, data: { status: 'canceled' } });
  }

  /** Отправить запланированные, время которых пришло */
  async tick(): Promise<void> {
    if (!(await this.redis.set(LOCK, '1', 'PX', TICK_MS - 5_000, 'NX'))) return;
    try {
      const due = await this.prisma.pushCampaign.findMany({ where: { status: 'planned', scheduledAt: { lte: new Date() } }, take: 20 });
      for (const c of due) {
        const n = await this.reach(c.audience as PushAudience, c.level);
        // заглушка: пуш-сервис (FCM / APNs / RuStore) подключим вместе с приложением
        this.log.log(`рассылка «${c.title}» → ${n} получателей (заглушка)`);
        await this.prisma.pushCampaign.update({ where: { id: c.id }, data: { status: 'sent', sentAt: new Date(), recipients: n } });
      }
    } catch (e) {
      this.log.error(e instanceof Error ? e.stack : e);
    } finally {
      await this.redis.del(LOCK);
    }
  }
}
