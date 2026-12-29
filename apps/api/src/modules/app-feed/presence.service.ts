import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { LIVE_TICK_MS, type LiveEvent, type LivePresence } from '@shot/shared';
import { Observable, Subject, interval, map, merge } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

interface Sub {
  ids: Set<string>;
  out: Subject<LiveEvent>;
}

/**
 * Живое «сейчас здесь»: раз в несколько секунд один запрос считает отметки по всем заведениям,
 * подписчикам уходят только изменившиеся. Так же ловятся отметки, истёкшие по времени.
 * Пока никто не смотрит — не опрашиваем базу. Каждый экземпляр API считает сам — общий канал не нужен.
 */
@Injectable()
export class PresenceService implements OnModuleDestroy {
  private readonly log = new Logger(PresenceService.name);
  private readonly subs = new Set<Sub>();
  private counts = new Map<string, number>();
  private capacity = new Map<string, number>();
  private timer?: NodeJS.Timeout;
  private ready?: Promise<void>;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  stream(ids: string[]): Observable<{ data: LiveEvent }> {
    return new Observable<{ data: LiveEvent }>((observer) => {
      const sub: Sub = { ids: new Set(ids), out: new Subject<LiveEvent>() };
      const s = merge(sub.out, interval(20_000).pipe(map((): LiveEvent => ({ type: 'ping' })))).subscribe((e) => observer.next({ data: e }));
      this.subs.add(sub);
      this.start();
      // сразу — текущие числа: между загрузкой списка и подпиской кто-то мог прийти
      void (this.ready ?? Promise.resolve()).then(async () => {
        const items = await this.snapshot(sub.ids);
        if (items.length) sub.out.next({ type: 'presence', items });
      });
      return () => {
        s.unsubscribe();
        this.subs.delete(sub);
        if (!this.subs.size && this.timer) {
          clearInterval(this.timer);
          this.timer = undefined;
          this.ready = undefined;
          this.counts.clear();
        }
      };
    });
  }

  private start() {
    if (this.timer) return;
    this.ready = this.tick();
    this.timer = setInterval(() => void this.tick(), LIVE_TICK_MS);
  }

  private async load(): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<{ venueId: string; n: number }[]>`
      SELECT c."venueId", COUNT(*)::int AS n
      FROM "CheckIn" c JOIN "User" u ON u.id = c."userId"
      WHERE c."endedAt" IS NULL AND c."expiresAt" > now() AND u."deletedAt" IS NULL
      GROUP BY c."venueId"`;
    return new Map(rows.map((r) => [r.venueId, r.n]));
  }

  private async hot(items: { id: string; hereNow: number }[]): Promise<LivePresence[]> {
    const missing = items.filter((i) => !this.capacity.has(i.id)).map((i) => i.id);
    if (missing.length) {
      const vs = await this.prisma.venue.findMany({ where: { id: { in: missing } }, select: { id: true, capacity: true } });
      vs.forEach((v) => this.capacity.set(v.id, v.capacity));
    }
    const { hotThreshold } = await this.settings.platform();
    return items.map((i) => {
      const cap = this.capacity.get(i.id) ?? 0;
      return { ...i, hot: cap > 0 && i.hereNow >= Math.ceil(cap * hotThreshold) };
    });
  }

  private async snapshot(ids: Set<string>): Promise<LivePresence[]> {
    return this.hot([...ids].map((id) => ({ id, hereNow: this.counts.get(id) ?? 0 })));
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const next = await this.load();
      const changed: { id: string; hereNow: number }[] = [];
      for (const [id, n] of next) if (this.counts.get(id) !== n) changed.push({ id, hereNow: n });
      for (const id of this.counts.keys()) if (!next.has(id)) changed.push({ id, hereNow: 0 });
      this.counts = next;
      if (!changed.length) return;
      // вместимость могли поменять в кабинете — перечитываем для изменившихся
      changed.forEach((c) => this.capacity.delete(c.id));
      const items = await this.hot(changed);
      for (const sub of this.subs) {
        const mine = items.filter((i) => sub.ids.has(i.id));
        if (mine.length) sub.out.next({ type: 'presence', items: mine });
      }
    } catch (e) {
      this.log.warn(`presence tick: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.busy = false;
    }
  }
}
