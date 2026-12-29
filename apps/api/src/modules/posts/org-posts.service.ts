import { Injectable, NotFoundException } from '@nestjs/common';
import type { Post, Prisma } from '@prisma/client';
import type { OrgPostDetail, OrgPostList, OrgPostTile, OrgStory, PostFilter } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const shortName = (name: string) => {
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : (first ?? 'Гость');
};

@Injectable()
export class OrgPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async stories(venueId: string): Promise<OrgStory[]> {
    const rows = await this.prisma.post.findMany({
      where: { venueId, userId: null, kind: 'story', deletedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((s) => ({ id: s.id, previewUrl: this.storage.url(s.previewKey ?? s.mediaKey), views: s.views, expiresAt: s.expiresAt!.toISOString() }));
  }

  async list(venueId: string, filter: PostFilter, cursor?: string, limit = 24): Promise<OrgPostList> {
    const base: Prisma.PostWhereInput = { venueId, userId: null, kind: 'post', deletedAt: null };
    const where = (f: PostFilter): Prisma.PostWhereInput => (f === 'all' ? base : { ...base, mediaType: f });
    const c = decodeCursor(cursor);
    const since = new Date(Date.now() - 30 * 86_400_000);

    const [rows, all, photo, video, views30, likes30] = await Promise.all([
      this.prisma.post.findMany({
        where: { AND: [where(filter), ...(c ? [{ OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] }] : [])] },
        include: { _count: { select: { likes: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.prisma.post.count({ where: where('all') }),
      this.prisma.post.count({ where: where('photo') }),
      this.prisma.post.count({ where: where('video') }),
      this.prisma.post.aggregate({ where: { venueId, userId: null, deletedAt: null, createdAt: { gte: since } }, _sum: { views: true } }),
      this.prisma.postLike.count({ where: { post: { venueId, userId: null, deletedAt: null }, createdAt: { gte: since } } }),
    ]);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      page: {
        items: page.map((p) => this.tile(p, p._count.likes)),
        nextCursor: rows.length > limit && last ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString('base64url') : null,
      },
      counts: { all, photo, video },
      last30d: { views: views30._sum.views ?? 0, likes: likes30 },
    };
  }

  async detail(venueId: string, id: string): Promise<OrgPostDetail> {
    const post = await this.prisma.post.findFirst({
      where: { id, venueId, userId: null, deletedAt: null },
      include: {
        author: { select: { role: true, account: { select: { name: true } } } },
        comments: { where: { hiddenAt: null }, orderBy: { createdAt: 'desc' }, take: 20, include: { user: { select: { name: true } } } },
        _count: { select: { likes: true, comments: { where: { hiddenAt: null } } } },
      },
    });
    if (!post) throw new NotFoundException('Публикация не найдена');

    // Атрибуция: зритель отметился в заведении в течение суток после просмотра
    const [{ count }] = await this.prisma.$queryRaw<[{ count: bigint }]>`
      SELECT COUNT(DISTINCT v."userId") AS count
      FROM "PostView" v
      JOIN "CheckIn" c ON c."userId" = v."userId" AND c."venueId" = ${venueId}
        AND c."startedAt" BETWEEN v."viewedAt" AND v."viewedAt" + INTERVAL '24 hours'
      WHERE v."postId" = ${id}`;

    return {
      ...this.tile(post, post._count.likes),
      mediaUrl: this.storage.url(post.mediaKey),
      author: { name: post.author?.account.name ?? 'Команда заведения', role: post.author?.role ?? null },
      comments: post.comments.map((c) => ({ id: c.id, author: shortName(c.user.name), text: c.text, at: c.createdAt.toISOString() })),
      commentsTotal: post._count.comments,
      visitsAfter: Number(count),
    };
  }

  private tile(p: Post, likes: number): OrgPostTile {
    return {
      id: p.id,
      caption: p.caption,
      mediaType: p.mediaType,
      previewUrl: this.storage.url(p.previewKey ?? (p.mediaType === 'photo' ? p.mediaKey : null)),
      durationSec: p.durationSec,
      views: p.views,
      likes,
      createdAt: p.createdAt.toISOString(),
    };
  }
}

function decodeCursor(raw?: string): { at: Date; id: string } | null {
  if (!raw) return null;
  const [iso, id] = Buffer.from(raw, 'base64url').toString().split('|');
  const at = new Date(iso ?? '');
  return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
}
