import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Event, Prisma } from '@prisma/client';
import { EVENT_LIMITS, type EventState, type EventTab, type OrgEvent, type OrgEventInput, type OrgEventList } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { localToUtc, utcToLocal } from '../../common/business-day';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const MAX_DURATION_MS = 24 * 3600_000;

@Injectable()
export class OrgEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async list(venueId: string, tab: EventTab): Promise<OrgEventList> {
    const now = new Date();
    const venue = await this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { timezone: true, plan: true } });
    const where = (t: EventTab): Prisma.EventWhereInput => {
      switch (t) {
        case 'upcoming':
          return { venueId, status: 'published', endsAt: { gte: now } };
        case 'past':
          return { venueId, OR: [{ status: 'cancelled' }, { status: 'published', endsAt: { lt: now } }] };
        case 'drafts':
          return { venueId, status: 'draft' };
      }
    };

    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [rows, upcoming, past, drafts, pushUsed] = await Promise.all([
      this.prisma.event.findMany({
        where: where(tab),
        orderBy: { startsAt: tab === 'past' ? 'desc' : 'asc' },
        take: 100,
        include: { _count: { select: { going: true } } },
      }),
      this.prisma.event.count({ where: where('upcoming') }),
      this.prisma.event.count({ where: where('past') }),
      this.prisma.event.count({ where: where('drafts') }),
      this.prisma.event.count({ where: { venueId, pushToFollowers: true, status: 'published', startsAt: { gte: monthStart } } }),
    ]);

    // «Пришли по отметкам» — чек-ины во время прошедших событий
    const attended = new Map<string, number>();
    if (tab === 'past') {
      await Promise.all(
        rows
          .filter((e) => e.status === 'published')
          .map(async (e) =>
            attended.set(e.id, await this.prisma.checkIn.count({ where: { venueId, startedAt: { gte: e.startsAt, lt: e.endsAt } } })),
          ),
      );
    }

    return {
      items: rows.map((e) => this.toDto(e, venue.timezone, e._count.going, attended.get(e.id) ?? null, now)),
      tabs: { upcoming, past, drafts },
      push: venue.plan === 'pro' ? { used: pushUsed, limit: EVENT_LIMITS.pushesPerMonthPro } : null,
    };
  }

  async create(actor: OrgPrincipal, input: OrgEventInput): Promise<OrgEvent> {
    const data = await this.prepare(actor, input, null);
    const event = await this.prisma.event.create({ data: { ...data, venueId: actor.venueId } });
    await this.audit.log(actor, input.publish ? 'event.publish' : 'event.draft', event.id, { title: event.title });
    return this.dtoFor(actor.venueId, event);
  }

  async update(actor: OrgPrincipal, id: string, input: OrgEventInput): Promise<OrgEvent> {
    const current = await this.find(actor.venueId, id);
    if (current.status === 'cancelled') throw new BadRequestException('Событие отменено — создайте новое');
    const data = await this.prepare(actor, input, current);
    const event = await this.prisma.event.update({ where: { id }, data });
    const published = current.status === 'draft' && event.status === 'published';
    await this.audit.log(actor, published ? 'event.publish' : 'event.update', id, { title: event.title });
    // TODO: если сдвинули время опубликованного события — уведомить тех, кто нажал «Пойду»
    return this.dtoFor(actor.venueId, event);
  }

  async cancel(actor: OrgPrincipal, id: string): Promise<OrgEvent> {
    const current = await this.find(actor.venueId, id);
    if (current.status !== 'published') throw new BadRequestException('Отменить можно только опубликованное событие');
    if (current.endsAt < new Date()) throw new BadRequestException('Событие уже прошло');
    const event = await this.prisma.event.update({ where: { id }, data: { status: 'cancelled', cancelledAt: new Date() } });
    await this.audit.log(actor, 'event.cancel', id, { title: event.title });
    // TODO: пуш «Событие отменено» всем, кто нажал «Пойду» (очередь notifications)
    return this.dtoFor(actor.venueId, event);
  }

  async removeDraft(actor: OrgPrincipal, id: string): Promise<void> {
    const current = await this.find(actor.venueId, id);
    if (current.status !== 'draft') throw new BadRequestException('Удалить можно только черновик — опубликованное событие отмените');
    await this.prisma.event.delete({ where: { id } });
    await this.audit.log(actor, 'event.delete', id, { title: current.title });
  }

  /** Проверки и перевод локального времени заведения в UTC */
  private async prepare(actor: OrgPrincipal, input: OrgEventInput, current: Event | null) {
    const venue = await this.prisma.venue.findUniqueOrThrow({ where: { id: actor.venueId }, select: { timezone: true, plan: true } });
    const startsAt = localToUtc(input.date, input.start, venue.timezone);
    let endsAt = localToUtc(input.date, input.end, venue.timezone);
    if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 24 * 3600_000); // закончится после полуночи
    if (endsAt.getTime() - startsAt.getTime() > MAX_DURATION_MS) throw new BadRequestException('Событие длится не больше суток');

    const publish = input.publish || current?.status === 'published';
    if (publish && endsAt < new Date()) throw new BadRequestException('Это время уже прошло — проверьте дату');

    if (input.entry !== 'free' && !input.entryPrice) throw new BadRequestException('Укажите стоимость входа или депозита');

    let push = Boolean(input.pushToFollowers);
    if (push && !current?.pushToFollowers) {
      if (venue.plan !== 'pro') throw new BadRequestException('Пуши подписчикам доступны в Shot Pro');
      const now = new Date();
      const used = await this.prisma.event.count({
        where: { venueId: actor.venueId, pushToFollowers: true, status: 'published', startsAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } },
      });
      if (used >= EVENT_LIMITS.pushesPerMonthPro) throw new BadRequestException(`Лимит пушей на этот месяц исчерпан (${EVENT_LIMITS.pushesPerMonthPro})`);
    }
    if (current?.pushSentAt) push = true; // уже отправленный пуш не отменить

    if (input.coverKey) await this.storage.assertUploaded(`venues/${actor.venueId}`, 'event', input.coverKey);

    return {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      startsAt,
      endsAt,
      entry: input.entry,
      entryPrice: input.entry === 'free' ? null : (input.entryPrice ?? null),
      pushToFollowers: push,
      status: publish ? ('published' as const) : ('draft' as const),
      ...(input.coverKey !== undefined && { coverKey: input.coverKey }),
    };
  }

  private async find(venueId: string, id: string) {
    const e = await this.prisma.event.findFirst({ where: { id, venueId } });
    if (!e) throw new NotFoundException('Событие не найдено');
    return e;
  }

  private async dtoFor(venueId: string, e: Event): Promise<OrgEvent> {
    const [{ timezone }, going] = await Promise.all([
      this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { timezone: true } }),
      this.prisma.eventGoing.count({ where: { eventId: e.id } }),
    ]);
    return this.toDto(e, timezone, going, null, new Date());
  }

  private toDto(e: Event, tz: string, going: number, attended: number | null, now: Date): OrgEvent {
    const start = utcToLocal(e.startsAt, tz);
    const state: EventState =
      e.status === 'draft' ? 'draft' : e.status === 'cancelled' ? 'cancelled' : e.endsAt < now ? 'past' : e.startsAt <= now ? 'live' : 'upcoming';
    return {
      id: e.id,
      title: e.title,
      description: e.description,
      coverUrl: this.storage.url(e.coverKey),
      date: start.date,
      start: start.time,
      end: utcToLocal(e.endsAt, tz).time,
      startsAt: e.startsAt.toISOString(),
      endsAt: e.endsAt.toISOString(),
      entry: e.entry,
      entryPrice: e.entryPrice,
      state,
      pushToFollowers: e.pushToFollowers,
      going,
      views: e.views,
      attended,
    };
  }
}
