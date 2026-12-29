import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  APP_PHOTO_MAX_BYTES,
  APP_VIDEO_MAX_BYTES,
  POST_MAX_PHOTOS,
  STORY_TTL_HOURS,
  type AppMediaType,
  type ComposeInfo,
  type CreatePostInput,
  type FeedAuthor,
  type FeedComment,
  type FeedPage,
  type FeedPlace,
  type FeedPost,
  type FeedTab,
  type FriendsOut,
  type PlacesResponse,
  type PostComments,
  type VenueOption,
  type StoryOwner,
  type StoryOverlay,
  type StoryRing,
  type UploadTicket,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RateLimitService } from '../../common/rate-limit.service';
import { StorageService } from '../storage/storage.service';

const PAGE = 15;
/** Популярное — публикации за неделю; кандидатов считаем в памяти (позже — предрасчёт в Redis по городу) */
const POPULAR_WINDOW_DAYS = 7;
const POPULAR_CANDIDATES = 400;

const postInclude = (me: string) =>
  ({
    venue: { select: { id: true, name: true, logoKey: true, address: true } },
    user: { select: { id: true, name: true, avatarKey: true } },
    likes: { where: { userId: me }, select: { userId: true }, take: 1 },
    saves: { where: { userId: me }, select: { userId: true }, take: 1 },
    _count: { select: { likes: true, comments: { where: { hiddenAt: null } } } },
  }) satisfies Prisma.PostInclude;

type PostRow = Prisma.PostGetPayload<{ include: ReturnType<typeof postInclude> }>;

/** Район из адреса: «Покровка, 12» → «Покровка» */
const area = (address: string | null | undefined) => (address ? (address.split(',')[0]?.trim() ?? null) : null);

@Injectable()
export class AppFeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly limits: RateLimitService,
  ) {}

  // ── видимость ──────────────────────────────────────────────

  /** Что гость может видеть: посты активных заведений, свои, открытые посты гостей и «для подписчиков» тех, на кого подписан */
  private visible(me: string): Prisma.PostWhereInput {
    const now = new Date();
    return {
      deletedAt: null,
      OR: [
        { userId: null, venue: { status: 'active' } },
        { userId: me },
        {
          user: { deletedAt: null, OR: [{ bannedAt: null }, { bannedUntil: { lt: now } }] },
          OR: [{ audience: 'everyone' }, { user: { followers: { some: { followerId: me } } } }],
        },
      ],
    };
  }

  private async hereNow(venueIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(venueIds)];
    if (!ids.length) return new Map();
    const rows = await this.prisma.checkIn.groupBy({ by: ['venueId'], where: { venueId: { in: ids }, endedAt: null, expiresAt: { gt: new Date() } }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.venueId, r._count._all]));
  }

  private author(p: { userId: string | null; venue: PostRow['venue']; user: PostRow['user'] }): FeedAuthor {
    if (p.userId && p.user) return { type: 'user', id: p.user.id, name: p.user.name, avatarUrl: this.storage.url(p.user.avatarKey) };
    return { type: 'venue', id: p.venue?.id ?? '', name: p.venue?.name ?? 'Заведение', avatarUrl: this.storage.url(p.venue?.logoKey) };
  }

  private place(v: PostRow['venue'], here: Map<string, number>): FeedPlace | null {
    return v ? { id: v.id, name: v.name, hereNow: here.get(v.id) ?? 0 } : null;
  }

  private map(p: PostRow, me: string, here: Map<string, number>): FeedPost {
    const media =
      p.mediaType === 'video'
        ? [{ type: 'video' as const, url: this.storage.url(p.mediaKey), previewUrl: this.storage.url(p.previewKey) }]
        : [p.mediaKey, ...p.extraKeys].map((k) => ({ type: 'photo' as const, url: this.storage.url(k), previewUrl: null }));
    return {
      id: p.id,
      author: this.author(p),
      place: this.place(p.venue, here),
      area: p.userId ? null : area(p.venue?.address),
      media,
      durationSec: p.durationSec,
      caption: p.caption,
      likes: p._count.likes,
      comments: p._count.comments,
      liked: p.likes.length > 0,
      saved: p.saves.length > 0,
      mine: p.userId === me,
      createdAt: p.createdAt.toISOString(),
    };
  }

  private async mapAll(rows: PostRow[], me: string): Promise<FeedPost[]> {
    const here = await this.hereNow(rows.flatMap((r) => (r.venueId ? [r.venueId] : [])));
    return rows.map((r) => this.map(r, me, here));
  }

  // ── лента ─────────────────────────────────────────────────

  async feed(me: string, tab: FeedTab, cursor?: string): Promise<FeedPage> {
    return tab === 'popular' ? this.popular(me, cursor) : this.following(me, cursor);
  }

  /** Популярное: лайки и комментарии с затуханием по времени */
  private async popular(me: string, cursor?: string): Promise<FeedPage> {
    const offset = Math.max(0, Number.parseInt(cursor ?? '0', 10) || 0);
    const since = new Date(Date.now() - POPULAR_WINDOW_DAYS * 86_400_000);
    const candidates = await this.prisma.post.findMany({
      where: { AND: [this.visible(me), { kind: 'post', createdAt: { gte: since } }] },
      select: { id: true, createdAt: true, _count: { select: { likes: true, comments: { where: { hiddenAt: null } } } } },
      orderBy: { createdAt: 'desc' },
      take: POPULAR_CANDIDATES,
    });
    const now = Date.now();
    const ranked = candidates
      .map((c) => {
        const hours = (now - c.createdAt.getTime()) / 3_600_000;
        return { id: c.id, score: (c._count.likes + 2 * c._count.comments + 1) / Math.pow(hours + 2, 1.4) };
      })
      .sort((a, b) => b.score - a.score);
    const ids = ranked.slice(offset, offset + PAGE).map((r) => r.id);
    const rows = await this.prisma.post.findMany({ where: { id: { in: ids } }, include: postInclude(me) });
    const order = new Map(ids.map((id, i) => [id, i]));
    rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return { items: await this.mapAll(rows, me), nextCursor: offset + PAGE < ranked.length ? String(offset + PAGE) : null };
  }

  /** Подписки: заведения и гости, на которых подписан, плюс свои — по времени */
  private async following(me: string, cursor?: string): Promise<FeedPage> {
    const [users, venues] = await Promise.all([
      this.prisma.userFollow.findMany({ where: { followerId: me }, select: { followeeId: true } }),
      this.prisma.venueFollow.findMany({ where: { userId: me }, select: { venueId: true } }),
    ]);
    const c = decodeCursor(cursor);
    const rows = await this.prisma.post.findMany({
      where: {
        AND: [
          this.visible(me),
          { kind: 'post' },
          { OR: [{ userId: me }, { userId: { in: users.map((u) => u.followeeId) } }, { userId: null, venueId: { in: venues.map((v) => v.venueId) } }] },
          ...(c ? [{ OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] }] : []),
        ],
      },
      include: postInclude(me),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
    });
    const page = rows.slice(0, PAGE);
    const last = page[page.length - 1];
    return { items: await this.mapAll(page, me), nextCursor: rows.length > PAGE && last ? encodeCursor(last.createdAt, last.id) : null };
  }

  async post(me: string, id: string): Promise<FeedPost> {
    const row = await this.prisma.post.findFirst({ where: { AND: [this.visible(me), { id, kind: 'post' }] }, include: postInclude(me) });
    if (!row) throw new NotFoundException('Публикация удалена или недоступна');
    const [p] = await this.mapAll([row], me);
    return p!;
  }

  private async assertVisible(me: string, id: string) {
    const p = await this.prisma.post.findFirst({ where: { AND: [this.visible(me), { id }] }, select: { id: true, kind: true, expiresAt: true } });
    if (!p || (p.kind === 'story' && p.expiresAt && p.expiresAt < new Date())) throw new NotFoundException('Публикация удалена или недоступна');
    return p;
  }

  async like(me: string, id: string, on: boolean): Promise<{ liked: boolean; likes: number }> {
    await this.assertVisible(me, id);
    if (on) await this.prisma.postLike.upsert({ where: { postId_userId: { postId: id, userId: me } }, create: { postId: id, userId: me }, update: {} });
    else await this.prisma.postLike.deleteMany({ where: { postId: id, userId: me } });
    return { liked: on, likes: await this.prisma.postLike.count({ where: { postId: id } }) };
  }

  async save(me: string, id: string, on: boolean): Promise<{ saved: boolean }> {
    await this.assertVisible(me, id);
    if (on) await this.prisma.postSave.upsert({ where: { postId_userId: { postId: id, userId: me } }, create: { postId: id, userId: me }, update: {} });
    else await this.prisma.postSave.deleteMany({ where: { postId: id, userId: me } });
    return { saved: on };
  }

  async remove(me: string, id: string): Promise<{ ok: true }> {
    const p = await this.prisma.post.findFirst({ where: { id, userId: me, deletedAt: null }, select: { id: true } });
    if (!p) throw new NotFoundException('Публикация не найдена');
    await this.prisma.post.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }

  // ── комментарии ───────────────────────────────────────────

  async comments(me: string, postId: string): Promise<PostComments> {
    await this.assertVisible(me, postId);
    const [rows, total] = await Promise.all([
      this.prisma.postComment.findMany({
        where: { postId, hiddenAt: null },
        include: { user: { select: { id: true, name: true, avatarKey: true } } },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.postComment.count({ where: { postId, hiddenAt: null } }),
    ]);
    // ответы — сразу под своим комментарием
    const top = rows.filter((r) => !r.parentId);
    const byParent = new Map<string, typeof rows>();
    for (const r of rows) if (r.parentId) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
    const ordered = top.flatMap((t) => [t, ...(byParent.get(t.id) ?? [])]);
    return { items: ordered.map((c) => this.comment(c, me)), total };
  }

  private comment(c: { id: string; text: string; parentId: string | null; createdAt: Date; user: { id: string; name: string; avatarKey: string | null } }, me: string): FeedComment {
    return { id: c.id, author: { id: c.user.id, name: c.user.name, avatarUrl: this.storage.url(c.user.avatarKey) }, text: c.text, parentId: c.parentId, mine: c.user.id === me, createdAt: c.createdAt.toISOString() };
  }

  async addComment(me: string, postId: string, text: string, parentId?: string | null): Promise<FeedComment> {
    await this.assertVisible(me, postId);
    await this.limits.hit(`app:comment:${me}`, 60, 3600);
    let parent: string | null = null;
    if (parentId) {
      const p = await this.prisma.postComment.findFirst({ where: { id: parentId, postId, hiddenAt: null }, select: { id: true, parentId: true } });
      if (!p) throw new BadRequestException('Комментарий, на который вы отвечаете, удалён');
      parent = p.parentId ?? p.id;
    }
    const c = await this.prisma.postComment.create({ data: { postId, userId: me, text, parentId: parent }, include: { user: { select: { id: true, name: true, avatarKey: true } } } });
    return this.comment(c, me);
  }

  async removeComment(me: string, id: string): Promise<{ ok: true }> {
    const c = await this.prisma.postComment.findUnique({ where: { id }, select: { userId: true, post: { select: { userId: true } } } });
    if (!c) throw new NotFoundException('Комментарий не найден');
    // удалить может автор комментария или автор поста
    if (c.userId !== me && c.post.userId !== me) throw new ForbiddenException('Нельзя удалить чужой комментарий');
    // вместе с ответами
    await this.prisma.postComment.updateMany({ where: { OR: [{ id }, { parentId: id }], hiddenAt: null }, data: { hiddenAt: new Date() } });
    return { ok: true };
  }

  // ── сторис ────────────────────────────────────────────────

  async storyRings(me: string): Promise<StoryRing[]> {
    const followees = (await this.prisma.userFollow.findMany({ where: { followerId: me }, select: { followeeId: true } })).map((f) => f.followeeId);
    const followedVenues = new Set((await this.prisma.venueFollow.findMany({ where: { userId: me }, select: { venueId: true } })).map((f) => f.venueId));
    const rows = await this.prisma.post.findMany({
      where: { AND: [this.visible(me), { kind: 'story', expiresAt: { gt: new Date() } }, { OR: [{ userId: me }, { userId: { in: followees } }, { userId: null }] }] },
      select: { id: true, userId: true, createdAt: true, venue: { select: { id: true, name: true, logoKey: true, address: true } }, user: { select: { id: true, name: true, avatarKey: true } } },
      orderBy: { createdAt: 'desc' },
      take: 400,
    });
    const seen = new Set((await this.prisma.postView.findMany({ where: { userId: me, postId: { in: rows.map((r) => r.id) } }, select: { postId: true } })).map((v) => v.postId));

    const rings = new Map<string, StoryRing & { followed: boolean; unseen: number }>();
    for (const r of rows) {
      const a = this.author(r);
      const key = `${a.type}:${a.id}`;
      const ring = rings.get(key) ?? { author: a, count: 0, seen: true, mine: r.userId === me, lastAt: r.createdAt.toISOString(), followed: a.type === 'user' || followedVenues.has(a.id), unseen: 0 };
      ring.count += 1;
      if (!seen.has(r.id)) ring.unseen += 1;
      rings.set(key, ring);
    }
    const weight = (r: { mine: boolean; unseen: number; followed: boolean }) => (r.mine ? 0 : r.unseen ? (r.followed ? 1 : 2) : r.followed ? 3 : 4);
    return [...rings.values()]
      .map((r) => ({ ...r, seen: r.unseen === 0 }))
      .sort((a, b) => weight(a) - weight(b) || b.lastAt.localeCompare(a.lastAt))
      .slice(0, 40)
      .map(({ author, count, seen: s, mine, lastAt }) => ({ author, count, seen: s, mine, lastAt }));
  }

  async stories(me: string, type: 'venue' | 'user', id: string): Promise<StoryOwner> {
    const rows = await this.prisma.post.findMany({
      where: { AND: [this.visible(me), { kind: 'story', expiresAt: { gt: new Date() } }, type === 'user' ? { userId: id } : { userId: null, venueId: id }] },
      include: postInclude(me),
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    if (!rows.length) throw new NotFoundException('Сторис больше нет');
    const here = await this.hereNow(rows.flatMap((r) => (r.venueId ? [r.venueId] : [])));
    return {
      author: this.author(rows[0]!),
      items: rows.map((r) => ({
        id: r.id,
        type: r.mediaType,
        url: this.storage.url(r.mediaKey),
        previewUrl: this.storage.url(r.previewKey),
        durationSec: r.durationSec,
        caption: r.caption,
        place: this.place(r.venue, here),
        overlays: Array.isArray(r.overlays) ? (r.overlays as unknown as StoryOverlay[]) : [],
        liked: r.likes.length > 0,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Просмотр: уникальный зритель + счётчик */
  async view(me: string, id: string): Promise<{ ok: true }> {
    await this.assertVisible(me, id);
    const created = await this.prisma.postView.createMany({ data: [{ postId: id, userId: me }], skipDuplicates: true });
    if (created.count) await this.prisma.post.update({ where: { id }, data: { views: { increment: 1 } } });
    return { ok: true };
  }

  // ── друзья в барах ────────────────────────────────────────

  async friendsOut(me: string, lat?: number, lng?: number): Promise<FriendsOut> {
    const now = new Date();
    const checkIns = await this.prisma.checkIn.findMany({
      where: {
        endedAt: null,
        expiresAt: { gt: now },
        venue: { status: 'active' },
        // друзья — взаимная подписка
        user: { deletedAt: null, checkInVisibility: { not: 'nobody' }, followers: { some: { followerId: me } }, following: { some: { followeeId: me } } },
      },
      select: { venueId: true, user: { select: { id: true, name: true, avatarKey: true } } },
      orderBy: { startedAt: 'desc' },
      take: 200,
    });
    const byUser = new Map(checkIns.map((c) => [c.user.id, c]));
    let nearestM: number | null = null;
    if (byUser.size && lat !== undefined && lng !== undefined) {
      const venueIds = [...new Set([...byUser.values()].map((c) => c.venueId))];
      const [row] = await this.prisma.$queryRaw<[{ m: number | null }]>`
        SELECT MIN(ST_Distance(location, ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography))::float AS m
        FROM "Venue" WHERE id IN (${Prisma.join(venueIds)}) AND location IS NOT NULL`;
      nearestM = row?.m != null ? Math.round(row.m) : null;
    }
    const friends = [...byUser.values()].slice(0, 5).map((c) => ({ id: c.user.id, name: c.user.name, avatarUrl: this.storage.url(c.user.avatarKey) }));
    return { count: byUser.size, friends, nearestM };
  }

  // ── публикация ────────────────────────────────────────────

  private async activePlace(me: string): Promise<FeedPlace | null> {
    const c = await this.prisma.checkIn.findFirst({
      where: { userId: me, endedAt: null, expiresAt: { gt: new Date() }, venue: { status: 'active' } },
      select: { venue: { select: { id: true, name: true, logoKey: true, address: true } } },
      orderBy: { startedAt: 'desc' },
    });
    if (!c) return null;
    const here = await this.hereNow([c.venue.id]);
    return this.place(c.venue, here);
  }

  async compose(me: string): Promise<ComposeInfo> {
    return { place: await this.activePlace(me) };
  }

  async mediaUpload(me: string, contentType: AppMediaType, size: number): Promise<UploadTicket> {
    const video = contentType.startsWith('video/');
    if (size > (video ? APP_VIDEO_MAX_BYTES : APP_PHOTO_MAX_BYTES)) throw new BadRequestException(video ? 'Видео больше 150 МБ — выберите покороче' : 'Фото больше 15 МБ');
    await this.limits.hit(`app:media:${me}`, 120, 3600);
    return this.storage.presign(`users/${me}`, 'post', contentType, size);
  }

  async create(me: string, b: CreatePostInput): Promise<{ id: string }> {
    await this.limits.hit(`app:post:${me}`, 30, 3600);
    const videos = b.media.filter((m) => m.type === 'video');
    if (b.kind === 'story' && b.media.length !== 1) throw new BadRequestException('В сторис — одно фото или видео');
    if (videos.length && b.media.length > 1) throw new BadRequestException('Видео публикуется отдельно от фото');
    if (b.media.length > POST_MAX_PHOTOS) throw new BadRequestException(`Не больше ${POST_MAX_PHOTOS} фото`);
    const prefix = `users/${me}`;
    for (const m of b.media) {
      await this.storage.assertUploaded(prefix, 'post', m.key);
      if (m.previewKey) await this.storage.assertUploaded(prefix, 'post', m.previewKey);
    }
    let venueId: string | null = null;
    if (b.venueId) {
      const v = await this.prisma.venue.findFirst({ where: { id: b.venueId, status: 'active' }, select: { id: true } });
      if (!v) throw new BadRequestException('Заведение не найдено — выберите другое');
      venueId = v.id;
    } else if (b.withPlace) {
      const place = await this.activePlace(me);
      if (!place) throw new BadRequestException('Ты сейчас не отмечен в заведении — убери место');
      venueId = place.id;
    }
    const [first, ...rest] = b.media;
    const p = await this.prisma.post.create({
      data: {
        userId: me,
        venueId,
        kind: b.kind,
        mediaType: first!.type,
        mediaKey: first!.key,
        previewKey: first!.previewKey ?? null,
        extraKeys: first!.type === 'photo' ? rest.map((m) => m.key) : [],
        durationSec: videos.length ? (b.durationSec ?? null) : null,
        caption: b.caption?.trim() || null,
        // стикер заведения без заведения не храним; слои — только у сторис
        overlays: b.kind === 'story' && b.overlays?.length ? (b.overlays.filter((o) => o.type !== 'place' || venueId) as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
        audience: b.audience,
        expiresAt: b.kind === 'story' ? new Date(Date.now() + STORY_TTL_HOURS * 3_600_000) : null,
      },
      select: { id: true },
    });
    return p;
  }

  // ── выбор заведения для публикации ────────────────────────

  async places(me: string, q: string, lat?: number, lng?: number): Promise<PlacesResponse> {
    const geo = lat !== undefined && lng !== undefined;
    const dist = geo ? Prisma.sql`ST_Distance(location, ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography)` : Prisma.sql`NULL`;
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const rows = await this.prisma.$queryRaw<{ id: string; name: string; logoKey: string | null; address: string; formats: string[]; m: number | null }[]>`
      SELECT id, name, "logoKey", address, formats, (${dist})::float AS m
      FROM "Venue"
      WHERE status = 'active' ${q ? Prisma.sql`AND name ILIKE ${like}` : Prisma.empty}
      ORDER BY m ASC NULLS LAST, name ASC
      LIMIT 30`;
    const hereCheckIn = await this.prisma.checkIn.findFirst({
      where: { userId: me, endedAt: null, expiresAt: { gt: new Date() }, venue: { status: 'active' } },
      select: { venueId: true },
      orderBy: { startedAt: 'desc' },
    });
    let hereRow: (typeof rows)[number] | undefined = hereCheckIn ? rows.find((r) => r.id === hereCheckIn.venueId) : undefined;
    if (hereCheckIn && !hereRow && !q) {
      const v = await this.prisma.venue.findUnique({ where: { id: hereCheckIn.venueId }, select: { id: true, name: true, logoKey: true, address: true, formats: true } });
      if (v) hereRow = { ...v, m: null };
    }
    const counts = await this.hereNow([...rows.map((r) => r.id), ...(hereRow ? [hereRow.id] : [])]);
    const opt = (r: (typeof rows)[number]): VenueOption => ({
      id: r.id,
      name: r.name,
      logoUrl: this.storage.url(r.logoKey),
      meta: [r.formats[0], area(r.address)].filter(Boolean).join(' · '),
      distanceM: r.m != null ? Math.round(r.m) : null,
      hereNow: counts.get(r.id) ?? 0,
    });
    return { here: hereRow ? opt(hereRow) : null, items: rows.filter((r) => r.id !== hereRow?.id).map(opt) };
  }

  /** Кольцо историй самого заведения (без историй гостей) */
  async venueStoryRing(me: string, venueId: string): Promise<StoryRing | null> {
    const rows = await this.prisma.post.findMany({
      where: { AND: [this.visible(me), { kind: 'story', userId: null, venueId, expiresAt: { gt: new Date() } }] },
      select: { id: true, userId: true, createdAt: true, venue: { select: { id: true, name: true, logoKey: true, address: true } }, user: { select: { id: true, name: true, avatarKey: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!rows.length) return null;
    const seen = await this.prisma.postView.count({ where: { userId: me, postId: { in: rows.map((r) => r.id) } } });
    return { author: this.author(rows[0]!), count: rows.length, seen: seen >= rows.length, mine: false, lastAt: rows[0]!.createdAt.toISOString() };
  }

  /** Лента заведения: его публикации и посты гостей с отметкой */
  async venuePosts(me: string, venueId: string, take = 9): Promise<FeedPost[]> {
    const rows = await this.prisma.post.findMany({
      where: { AND: [this.visible(me), { venueId, kind: 'post' }] },
      include: postInclude(me),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
    });
    return this.mapAll(rows, me);
  }

  // ── подписки ──────────────────────────────────────────────

  async followUser(me: string, id: string, on: boolean): Promise<{ following: boolean }> {
    if (id === me) throw new BadRequestException('Нельзя подписаться на себя');
    const u = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!u) throw new NotFoundException('Пользователь не найден');
    if (on) await this.prisma.userFollow.upsert({ where: { followerId_followeeId: { followerId: me, followeeId: id } }, create: { followerId: me, followeeId: id }, update: {} });
    else await this.prisma.userFollow.deleteMany({ where: { followerId: me, followeeId: id } });
    return { following: on };
  }

  async followVenue(me: string, id: string, on: boolean): Promise<{ following: boolean }> {
    const v = await this.prisma.venue.findFirst({ where: { id, status: 'active' }, select: { id: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    if (on) await this.prisma.venueFollow.upsert({ where: { userId_venueId: { userId: me, venueId: id } }, create: { userId: me, venueId: id }, update: {} });
    else await this.prisma.venueFollow.deleteMany({ where: { userId: me, venueId: id } });
    return { following: on };
  }
}

function encodeCursor(at: Date, id: string) {
  return Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
}

function decodeCursor(raw?: string): { at: Date; id: string } | null {
  if (!raw) return null;
  const [iso, id] = Buffer.from(raw, 'base64url').toString().split('|');
  const at = new Date(iso ?? '');
  return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
}
