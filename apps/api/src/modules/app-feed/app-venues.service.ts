import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  MAP_LIMIT,
  MAP_RADIUS_KM,
  type DayHours,
  type HereNowResponse,
  type HerePerson,
  type MapVenue,
  type MapVenuesResponse,
  type VenueDetail,
  type VenueKind,
  type VenueSort,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { AppFeedService } from './app-feed.service';

export interface MapQuery {
  lat?: number;
  lng?: number;
  q?: string;
  kind?: VenueKind;
  hot?: boolean;
  friends?: boolean;
  /** Список: все заведения без радиуса, ближние — сверху */
  all?: boolean;
  sort: VenueSort;
}

interface VenueRow {
  id: string;
  name: string;
  logoKey: string | null;
  address: string;
  formats: string[];
  capacity: number;
  hours: Prisma.JsonValue;
  timezone: string;
  plan: 'basic' | 'pro';
  planUntil: Date | null;
  lat: number | null;
  lng: number | null;
  m: number | null;
}

const area = (address: string) => address.split(',')[0]?.trim() || null;

const kindOf = (formats: string[]): VenueKind => {
  const f = (formats[0] ?? '').toLowerCase();
  if (f.includes('клуб')) return 'club';
  if (f.includes('паб')) return 'pub';
  return 'bar';
};

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Открыто ли сейчас по графику заведения (в его часовом поясе) и до скольки */
export function openNow(hours: Prisma.JsonValue, tz: string, at = new Date()): { open: boolean; till: string | null } {
  const days = Array.isArray(hours) ? (hours as unknown as DayHours[]) : [];
  if (days.length !== 7) return { open: false, till: null };
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.find((p) => p.type === 'weekday')?.value ?? '');
  const now = Number(parts.find((p) => p.type === 'hour')?.value) * 60 + Number(parts.find((p) => p.type === 'minute')?.value);
  if (wd < 0) return { open: false, till: null };
  // вчерашняя смена, которая идёт после полуночи
  const y = days[(wd + 6) % 7]!;
  if (y.open && minutes(y.to) <= minutes(y.from) && now < minutes(y.to)) return { open: true, till: y.to };
  const d = days[wd]!;
  if (!d.open) return { open: false, till: null };
  const from = minutes(d.from);
  const to = minutes(d.to);
  const open = to > from ? now >= from && now < to : now >= from;
  return { open, till: open ? d.to : null };
}

const age = (birth: Date, at = new Date()) => {
  let a = at.getUTCFullYear() - birth.getUTCFullYear();
  const m = at.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < birth.getUTCDate())) a--;
  return a;
};

@Injectable()
export class AppVenuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly feed: AppFeedService,
  ) {}

  /** Друзья гостя — взаимная подписка */
  private async friendIds(me: string): Promise<Set<string>> {
    const rows = await this.prisma.userFollow.findMany({
      where: { followerId: me, followee: { deletedAt: null, following: { some: { followeeId: me } } } },
      select: { followeeId: true },
    });
    return new Set(rows.map((r) => r.followeeId));
  }

  private activeCheckIn(venueIds: string[]): Prisma.CheckInWhereInput {
    return { venueId: { in: venueIds }, endedAt: null, expiresAt: { gt: new Date() }, user: { deletedAt: null } };
  }

  /** Сколько здесь сейчас и сколько из них друзей */
  private async presence(me: string, venueIds: string[], friends: Set<string>) {
    const here = new Map<string, number>();
    const friendsHere = new Map<string, number>();
    if (!venueIds.length) return { here, friendsHere };
    const [counts, fr] = await Promise.all([
      this.prisma.checkIn.groupBy({ by: ['venueId'], where: this.activeCheckIn(venueIds), _count: { _all: true } }),
      friends.size
        ? this.prisma.checkIn.groupBy({
            by: ['venueId'],
            where: { ...this.activeCheckIn(venueIds), userId: { in: [...friends] }, user: { deletedAt: null, checkInVisibility: { not: 'nobody' } } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);
    counts.forEach((c) => here.set(c.venueId, c._count._all));
    fr.forEach((c) => friendsHere.set(c.venueId, c._count._all));
    return { here, friendsHere };
  }

  private async ratings(venueIds: string[]) {
    const rows = venueIds.length
      ? await this.prisma.review.groupBy({ by: ['venueId'], where: { venueId: { in: venueIds }, hiddenAt: null }, _avg: { score: true }, _count: { _all: true } })
      : [];
    return new Map(rows.map((r) => [r.venueId, { rating: r._avg.score != null ? Math.round(r._avg.score * 10) / 10 : null, reviews: r._count._all }]));
  }

  private async build(me: string, rows: VenueRow[]): Promise<MapVenue[]> {
    const ids = rows.map((r) => r.id);
    const friends = await this.friendIds(me);
    const [{ here, friendsHere }, ratings, { hotThreshold }] = await Promise.all([this.presence(me, ids, friends), this.ratings(ids), this.settings.platform()]);
    const now = new Date();
    return rows.map((r) => {
      const n = here.get(r.id) ?? 0;
      const rt = ratings.get(r.id);
      const { open, till } = openNow(r.hours, r.timezone, now);
      return {
        id: r.id,
        name: r.name,
        logoUrl: this.storage.url(r.logoKey),
        kind: kindOf(r.formats),
        format: r.formats[0] ?? null,
        area: area(r.address),
        lat: r.lat,
        lng: r.lng,
        distanceM: r.m != null ? Math.round(r.m) : null,
        open,
        till,
        hereNow: n,
        capacity: r.capacity,
        hot: r.capacity > 0 && n >= Math.ceil(r.capacity * hotThreshold),
        rating: rt?.rating ?? null,
        reviews: rt?.reviews ?? 0,
        friendsHere: friendsHere.get(r.id) ?? 0,
        pro: r.plan === 'pro' && (!r.planUntil || r.planUntil > now),
      };
    });
  }

  private select(lat?: number, lng?: number) {
    const geo = lat !== undefined && lng !== undefined;
    const dist = geo ? Prisma.sql`ST_Distance(location, ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography)` : Prisma.sql`NULL`;
    return {
      geo,
      cols: Prisma.sql`id, name, "logoKey", address, formats, capacity, hours, timezone, plan::text AS plan, "planUntil",
        ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng, (${dist})::float AS m`,
    };
  }

  async map(me: string, q: MapQuery): Promise<MapVenuesResponse> {
    const { geo, cols } = this.select(q.lat, q.lng);
    const like = q.q ? `%${q.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
    const near = geo && !q.all
      ? Prisma.sql`AND location IS NOT NULL AND ST_DWithin(location, ST_SetSRID(ST_MakePoint(${q.lng}::float8, ${q.lat}::float8), 4326)::geography, ${MAP_RADIUS_KM * 1000}::float8)`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<VenueRow[]>`
      SELECT ${cols} FROM "Venue"
      WHERE status = 'active' ${like ? Prisma.sql`AND name ILIKE ${like}` : near}
      ORDER BY m ASC NULLS LAST, name ASC
      LIMIT ${MAP_LIMIT}`;
    let items = await this.build(me, rows);
    items = items.filter((v) => (!q.kind || v.kind === q.kind) && (!q.hot || v.hot) && (!q.friends || v.friendsHere > 0));
    const by: Record<VenueSort, (a: MapVenue, b: MapVenue) => number> = {
      popular: (a, b) => Number(b.pro) - Number(a.pro) || b.hereNow - a.hereNow,
      rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || b.reviews - a.reviews,
      near: (a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity),
      friends: (a, b) => b.friendsHere - a.friendsHere || b.hereNow - a.hereNow,
    };
    return { items: items.sort(by[q.sort]) };
  }

  /** Кто сейчас здесь: видимость отметки — как задал гость в настройках */
  private async people(me: string, venueId: string, take?: number) {
    const friends = await this.friendIds(me);
    const rows = await this.prisma.checkIn.findMany({
      where: this.activeCheckIn([venueId]),
      select: {
        startedAt: true,
        user: { select: { id: true, name: true, avatarKey: true, birthDate: true, level: true, checkInVisibility: true, followers: { where: { followerId: me }, select: { followerId: true }, take: 1 } } },
      },
      orderBy: { startedAt: 'desc' },
    });
    const seen = new Set<string>();
    const visible: HerePerson[] = [];
    let hidden = 0;
    for (const r of rows) {
      const u = r.user;
      if (seen.has(u.id)) continue;
      seen.add(u.id);
      const ok = u.id === me || u.checkInVisibility === 'everyone' || (u.checkInVisibility === 'followers' && u.followers.length > 0);
      if (!ok) {
        hidden++;
        continue;
      }
      visible.push({ id: u.id, name: u.name, age: age(u.birthDate), avatarUrl: this.storage.url(u.avatarKey), level: u.level, friend: friends.has(u.id), since: r.startedAt.toISOString() });
    }
    visible.sort((a, b) => Number(b.friend) - Number(a.friend));
    return { people: take ? visible.slice(0, take) : visible, hidden, total: seen.size };
  }

  async detail(me: string, id: string): Promise<VenueDetail> {
    const { cols } = this.select();
    const [row] = await this.prisma.$queryRaw<VenueRow[]>`SELECT ${cols} FROM "Venue" WHERE id = ${id} AND status = 'active'`;
    if (!row) throw new NotFoundException('Заведение не найдено');
    const now = new Date();
    const [[base], v, follow, events, eventsCount, here, posts, story, menu] = await Promise.all([
      this.build(me, [row]),
      this.prisma.venue.findUniqueOrThrow({
        where: { id },
        select: { address: true, description: true, coverKey: true, avgCheck: true, ageLimit: true, features: true, entranceHint: true, hours: true, phone: true, link: true, telegram: true, instagram: true, vk: true, photos: { orderBy: { sort: 'asc' }, select: { key: true } } },
      }),
      this.prisma.venueFollow.findUnique({ where: { userId_venueId: { userId: me, venueId: id } }, select: { userId: true } }),
      this.prisma.event.findMany({ where: { venueId: id, status: 'published', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, take: 1, select: { id: true, title: true, startsAt: true } }),
      this.prisma.event.count({ where: { venueId: id, status: 'published', endsAt: { gt: now } } }),
      this.people(me, id, 3),
      this.feed.venuePosts(me, id, 9),
      this.feed.venueStoryRing(me, id),
      this.prisma.menuItem.findMany({
        where: { venueId: id, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, title: true, category: true, price: true, volume: true, description: true, photoKey: true, available: true },
      }),
    ]);
    const e = events[0];
    return {
      ...base!,
      address: v.address,
      description: v.description,
      coverUrl: this.storage.url(v.coverKey),
      photos: v.photos.map((p) => this.storage.url(p.key)).filter((u): u is string => !!u),
      avgCheck: v.avgCheck,
      ageLimit: v.ageLimit,
      features: v.features,
      entranceHint: v.entranceHint,
      hours: Array.isArray(v.hours) && v.hours.length === 7 ? (v.hours as unknown as DayHours[]) : [],
      phone: v.phone,
      website: v.link,
      telegram: v.telegram,
      instagram: v.instagram,
      vk: v.vk,
      following: !!follow,
      here: here.people,
      hidden: here.hidden,
      event: e ? { id: e.id, title: e.title, startsAt: e.startsAt.toISOString(), more: Math.max(0, eventsCount - 1) } : null,
      posts,
      story,
      menu: menu.map((m) => ({
        id: m.id,
        title: m.title,
        category: m.category,
        price: m.price,
        volume: m.volume,
        description: m.description,
        photoUrl: this.storage.url(m.photoKey),
        giftable: m.available,
      })),
    };
  }

  async hereNow(me: string, id: string): Promise<HereNowResponse> {
    const v = await this.prisma.venue.findFirst({ where: { id, status: 'active' }, select: { id: true, name: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    const h = await this.people(me, id);
    return { venue: { id: v.id, name: v.name, hereNow: h.total }, people: h.people, hidden: h.hidden };
  }
}
