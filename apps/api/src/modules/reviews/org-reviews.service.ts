import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  REVIEW_HIGH_MIN,
  REVIEW_LOW_MAX,
  REVIEW_REPLY_EDIT_HOURS,
  type OrgReview,
  type OrgReviewSummary,
  type Page,
  type ReviewTab,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const include = {
  user: { select: { name: true } },
  checkIn: { select: { startedAt: true } },
  repliedBy: { select: { account: { select: { name: true } } } },
} satisfies Prisma.ReviewInclude;
type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof include }>;

const EDIT_MS = REVIEW_REPLY_EDIT_HOURS * 3600_000;

/** Рейтинг заведения: средняя оценка видимых отзывов, с одним знаком после запятой */
export async function venueRating(prisma: PrismaService, venueId: string, before?: Date) {
  const agg = await prisma.review.aggregate({
    where: { venueId, hiddenAt: null, ...(before && { createdAt: { lt: before } }) },
    _avg: { score: true },
    _count: { _all: true },
  });
  return { rating: agg._avg.score === null ? null : Math.round(agg._avg.score * 10) / 10, count: agg._count._all };
}

@Injectable()
export class OrgReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async summary(venueId: string): Promise<OrgReviewSummary> {
    const monthAgo = new Date(Date.now() - 30 * 86_400_000);
    const base: Prisma.ReviewWhereInput = { venueId, hiddenAt: null };
    const [now, then, buckets, replied, ...tabs] = await Promise.all([
      venueRating(this.prisma, venueId),
      venueRating(this.prisma, venueId, monthAgo),
      Promise.all(
        [
          [9, 10],
          [7, 8],
          [5, 6],
          [3, 4],
          [0, 2],
        ].map(([gte, lte]) => this.prisma.review.count({ where: { ...base, score: { gte, lte } } })),
      ),
      this.prisma.review.findMany({
        where: { ...base, repliedAt: { not: null, gte: new Date(Date.now() - 90 * 86_400_000) } },
        select: { createdAt: true, repliedAt: true },
        take: 1000,
      }),
      ...(['all', 'unanswered', 'low', 'high'] as const).map((t) => this.prisma.review.count({ where: this.tabWhere(venueId, t) })),
    ]);
    const [all = 0, unanswered = 0, low = 0, high = 0] = tabs;
    const avgReply = replied.length
      ? Math.round(replied.reduce((s, r) => s + (r.repliedAt!.getTime() - r.createdAt.getTime()), 0) / replied.length / 60_000)
      : null;

    return {
      rating: now.rating,
      ratingDelta: now.rating !== null && then.rating !== null && then.count > 0 ? Math.round((now.rating - then.rating) * 10) / 10 : null,
      total: now.count,
      distribution: buckets as OrgReviewSummary['distribution'],
      unanswered,
      avgReplyMinutes: avgReply,
      tabs: { all, unanswered, low, high },
    };
  }

  async list(venueId: string, tab: ReviewTab, cursor?: string, limit = 20): Promise<Page<OrgReview>> {
    const c = decodeCursor(cursor);
    const rows = await this.prisma.review.findMany({
      where: {
        AND: [this.tabWhere(venueId, tab), ...(c ? [{ OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] }] : [])],
      },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const visits = await this.prisma.checkIn.groupBy({
      by: ['userId'],
      where: { venueId, userId: { in: [...new Set(page.map((r) => r.userId))] } },
      _count: { _all: true },
    });
    const visitsBy = new Map(visits.map((v) => [v.userId, v._count._all]));
    const last = page[page.length - 1];
    return {
      items: page.map((r) => toDto(r, visitsBy.get(r.userId) ?? 0)),
      nextCursor: rows.length > limit && last ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString('base64url') : null,
    };
  }

  /** Ответ публичный. Повторно — это правка, разрешена 24 часа после первого ответа */
  async reply(actor: OrgPrincipal, id: string, text: string): Promise<OrgReview> {
    const review = await this.find(actor.venueId, id);
    if (review.repliedAt && Date.now() - review.repliedAt.getTime() > EDIT_MS) {
      throw new BadRequestException(`Ответ можно изменить только в течение ${REVIEW_REPLY_EDIT_HOURS} часов`);
    }
    const updated = await this.prisma.review.update({
      where: { id },
      data: { replyText: text.trim(), repliedById: actor.memberId, ...(!review.repliedAt && { repliedAt: new Date() }) },
      include,
    });
    await this.audit.log(actor, review.repliedAt ? 'review.reply.edit' : 'review.reply', id, { author: updated.user.name, score: updated.score });
    // TODO: пуш автору отзыва «Заведение ответило»
    return toDto(updated, await this.prisma.checkIn.count({ where: { venueId: actor.venueId, userId: updated.userId } }));
  }

  /** Жалоба уходит модераторам Shot; отзыв остаётся виден, пока его не проверят */
  async report(actor: OrgPrincipal, id: string, reason: string | undefined): Promise<void> {
    const review = await this.find(actor.venueId, id);
    if (review.reportedAt) return;
    await this.prisma.$transaction([
      this.prisma.review.update({ where: { id }, data: { reportedAt: new Date(), reportReason: reason?.trim() || null } }),
      // В очередь «Модерации» админки
      this.prisma.report.create({
        data: { authorVenueId: actor.venueId, targetType: 'review', targetId: id, targetUserId: review.userId, targetVenueId: actor.venueId, reason: 'other', comment: reason?.trim() || 'Жалоба заведения на отзыв' },
      }),
    ]);
    await this.audit.log(actor, 'review.report', id, { score: review.score });
  }

  private async find(venueId: string, id: string) {
    const r = await this.prisma.review.findFirst({ where: { id, venueId, hiddenAt: null } });
    if (!r) throw new NotFoundException('Отзыв не найден');
    return r;
  }

  private tabWhere(venueId: string, tab: ReviewTab): Prisma.ReviewWhereInput {
    const base = { venueId, hiddenAt: null };
    switch (tab) {
      case 'unanswered':
        return { ...base, repliedAt: null };
      case 'low':
        return { ...base, score: { lte: REVIEW_LOW_MAX } };
      case 'high':
        return { ...base, score: { gte: REVIEW_HIGH_MIN } };
      default:
        return base;
    }
  }
}

function toDto(r: ReviewRow, visits: number): OrgReview {
  return {
    id: r.id,
    author: shortName(r.user.name),
    visits,
    score: r.score,
    text: r.text,
    createdAt: r.createdAt.toISOString(),
    visitedAt: r.checkIn?.startedAt.toISOString() ?? null,
    reply:
      r.replyText && r.repliedAt
        ? {
            text: r.replyText,
            at: r.repliedAt.toISOString(),
            by: r.repliedBy?.account.name ?? null,
            editable: Date.now() - r.repliedAt.getTime() <= EDIT_MS,
          }
        : null,
    reported: Boolean(r.reportedAt),
  };
}

/** «Дмитрий Козлов» → «Дмитрий К.» — заведению не нужна полная фамилия гостя */
const shortName = (name: string) => {
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : (first ?? 'Гость');
};

function decodeCursor(raw?: string): { at: Date; id: string } | null {
  if (!raw) return null;
  const [iso, id] = Buffer.from(raw, 'base64url').toString().split('|');
  const at = new Date(iso ?? '');
  return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
}
