import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Redis from 'ioredis';
import {
  CAN_BAN_USERS,
  REPORT_REASON_LABEL,
  type ModerationCase,
  type ModerationDecisionKind,
  type ModerationDetail,
  type ModerationPost,
  type ModerationQueue,
  type ModerationResult,
  type ModerationTab,
  type ReportReason,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { StorageService } from '../storage/storage.service';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

type Target = ModerationCase['type'];
const DAY = 86_400_000;
const BAN_DAYS = 7;
const TAB_TYPES: Record<ModerationTab, Target[] | null> = { all: null, post: ['post', 'comment'], review: ['review'], profile: ['profile'], chat: ['chat'] };
const KIND: Record<Target, string> = { post: 'Пост', comment: 'Комментарий', review: 'Отзыв', profile: 'Профиль', chat: 'Сообщение', venue: 'Заведение' };
const label = (r: string) => REPORT_REASON_LABEL[r as ReportReason] ?? r;
const tone = (r: string): ModerationCase['tone'] => (r === 'violence' || r === 'minor' ? 'bad' : r === 'other' ? 'mute' : 'warn');
const ageOf = (b: Date) => Math.floor((Date.now() - b.getTime()) / (365.25 * DAY));
const shortDate = (d: Date) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).replace('.', '');
const caseId = (type: string, id: string) => `${type}:${id}`;
const parse = (id: string): [Target, string] => {
  const i = id.indexOf(':');
  if (i < 1) throw new BadRequestException('Неверный идентификатор жалобы');
  return [id.slice(0, i) as Target, id.slice(i + 1)];
};

type Effects = { hidden?: { model: 'review' | 'comment' | 'post'; prev: string | null }; unhidden?: { model: 'review' | 'comment'; prev: string }; sanctionIds?: string[]; banUserId?: string };

/**
 * «Модерация»: жалобы собраны по объекту (пост, отзыв, профиль…). Решение закрывает все жалобы на объект
 * и запоминает, что поменяло, чтобы его можно было отменить.
 */
@Injectable()
export class AdminModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: StaffAuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async queue(tab: ModerationTab): Promise<ModerationQueue> {
    const types = TAB_TYPES[tab];
    const groups = await this.prisma.report.groupBy({
      by: ['targetType', 'targetId'],
      where: { status: 'open', ...(types && { targetType: { in: types } }) },
      _count: { _all: true },
      _min: { createdAt: true },
      orderBy: [{ _count: { targetId: 'desc' } }, { _min: { createdAt: 'asc' } }],
      take: 100,
    });
    const reports = groups.length
      ? await this.prisma.report.findMany({
          where: { status: 'open', OR: groups.map((g) => ({ targetType: g.targetType, targetId: g.targetId })) },
          select: { targetType: true, targetId: true, reason: true, targetUserId: true, targetVenueId: true, escalatedAt: true },
        })
      : [];
    const byCase = new Map<string, typeof reports>();
    for (const r of reports) byCase.set(caseId(r.targetType, r.targetId), [...(byCase.get(caseId(r.targetType, r.targetId)) ?? []), r]);

    const userIds = [...new Set(reports.map((r) => r.targetUserId).filter(Boolean))] as string[];
    const venueIds = [...new Set(reports.map((r) => r.targetVenueId).filter(Boolean))] as string[];
    const postIds = groups.filter((g) => g.targetType === 'post').map((g) => g.targetId);
    const [users, venues, posts, counts, avg] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, nick: true, name: true } }),
      this.prisma.venue.findMany({ where: { id: { in: venueIds } }, select: { id: true, name: true } }),
      this.prisma.post.findMany({ where: { id: { in: postIds } }, select: { id: true, mediaKey: true, previewKey: true, mediaType: true, kind: true, venue: { select: { name: true } }, user: { select: { name: true, nick: true } } } }),
      this.counts(),
      this.avgMinutes(),
    ]);
    const u = new Map(users.map((x) => [x.id, x.nick ? `@${x.nick}` : x.name]));
    const v = new Map(venues.map((x) => [x.id, x.name]));
    const p = new Map(posts.map((x) => [x.id, x]));

    const items: ModerationCase[] = groups.map((g) => {
      const list = byCase.get(caseId(g.targetType, g.targetId)) ?? [];
      const top = mostCommon(list.map((r) => r.reason));
      const first = list[0];
      const post = g.targetType === 'post' ? p.get(g.targetId) : undefined;
      const who = first?.targetUserId ? u.get(first.targetUserId) : post?.venue?.name ?? (post?.user ? (post.user.nick ? `@${post.user.nick}` : post.user.name) : undefined) ?? (first?.targetVenueId ? v.get(first.targetVenueId) : undefined);
      const author = g.targetType === 'review' && first?.targetVenueId ? `${who ?? 'гость'} → ${v.get(first.targetVenueId) ?? 'заведение'}` : who ?? '—';
      return {
        id: caseId(g.targetType, g.targetId),
        type: g.targetType,
        kind: post ? (post.kind === 'story' ? 'Сторис' : post.mediaType === 'video' ? 'Видео' : 'Фото') : KIND[g.targetType],
        author,
        reason: label(top),
        tone: tone(top),
        count: g._count._all,
        escalated: list.some((r) => r.escalatedAt),
        thumb: post ? this.storage.url(post.previewKey ?? post.mediaKey) : null,
        firstAt: g._min.createdAt!.toISOString(),
      };
    });
    return { counts, avgMinutes: avg, items };
  }

  private async counts(): Promise<Record<ModerationTab, number>> {
    const rows = await this.prisma.$queryRaw<{ t: string; n: bigint }[]>`
      SELECT "targetType"::text t, count(DISTINCT "targetId") n FROM "Report" WHERE status = 'open' GROUP BY 1`;
    const by = Object.fromEntries(rows.map((r) => [r.t, Number(r.n)])) as Record<string, number>;
    const sum = (ts: string[]) => ts.reduce((s, t) => s + (by[t] ?? 0), 0);
    return { all: sum(Object.keys(by)), post: sum(['post', 'comment']), review: sum(['review']), profile: sum(['profile']), chat: sum(['chat']) };
  }

  private async avgMinutes(): Promise<number | null> {
    const [r] = await this.prisma.$queryRaw<{ m: number | null }[]>`
      SELECT avg(extract(epoch FROM d."createdAt" - f.first)) / 60 m
      FROM "ModerationDecision" d
      JOIN (SELECT "decisionId", min("createdAt") first FROM "Report" WHERE "decisionId" IS NOT NULL GROUP BY 1) f ON f."decisionId" = d.id
      WHERE d."createdAt" > ${new Date(Date.now() - 7 * DAY)} AND d."undoneAt" IS NULL`;
    return r?.m == null ? null : Math.round(Number(r.m));
  }

  async detail(staff: StaffPrincipal, id: string): Promise<ModerationDetail> {
    const [type, targetId] = parse(id);
    const reports = await this.prisma.report.findMany({ where: { targetType: type, targetId, status: 'open' }, orderBy: { createdAt: 'asc' } });
    if (!reports.length) throw new NotFoundException('Жалобы уже разобраны');
    const userId = reports.find((r) => r.targetUserId)?.targetUserId ?? null;
    const reasonCounts = new Map<string, number>();
    for (const r of reports) reasonCounts.set(r.reason, (reasonCounts.get(r.reason) ?? 0) + 1);

    const content = await this.content(type, targetId, userId, reports[0]!.comment);
    const reportersList = await this.reporters(type, targetId, reports);
    let author: ModerationDetail['author'] = null;
    if (userId) {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, level: true, createdAt: true } });
      if (u) {
        const [warns, lastSanction, other] = await Promise.all([
          this.prisma.userSanction.count({ where: { userId, kind: { in: ['warning', 'ban'] } } }),
          this.prisma.userSanction.findFirst({ where: { userId, kind: { in: ['warning', 'ban'] } }, orderBy: { createdAt: 'desc' } }),
          this.prisma.report.count({ where: { targetUserId: userId, createdAt: { gte: new Date(Date.now() - 7 * DAY) }, NOT: { targetType: type, targetId } } }),
        ]);
        author = {
          kind: 'user',
          id: u.id,
          level: u.level,
          since: u.createdAt.toISOString(),
          sanctions: warns ? `${warns} · последняя ${lastSanction!.kind === 'ban' ? 'блокировка' : 'предупреждение'} (${shortDate(lastSanction!.createdAt)})` : null,
          otherReportsWeek: other,
        };
      }
    } else if (reports[0]!.targetVenueId || type === 'post' || type === 'venue') {
      const venueId = reports[0]!.targetVenueId ?? (type === 'venue' ? targetId : (await this.prisma.post.findUnique({ where: { id: targetId }, select: { venueId: true } }))?.venueId);
      const venue = venueId ? await this.prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, name: true } }) : null;
      if (venue) author = { kind: 'venue', id: venue.id, name: venue.name };
    }

    return {
      id,
      type,
      escalated: reports.some((r) => r.escalatedAt),
      content,
      reasons: [...reasonCounts].map(([r, count]) => ({ label: label(r), count, tone: tone(r) })).sort((a, b) => b.count - a.count),
      reporters: new Set(reports.map((r) => r.authorId ?? `venue:${r.authorVenueId}`)).size,
      comments: reports.map((r) => r.comment).filter((c): c is string => Boolean(c)).slice(0, 5),
      reportersList,
      author,
      canBan: Boolean(userId && CAN_BAN_USERS.includes(staff.role)),
    };
  }

  /** Кто пожаловался и насколько ему можно верить: доля подтверждённых прошлых жалоб */
  private async reporters(type: Target, targetId: string, reports: { authorId: string | null; authorVenueId: string | null; reason: string; comment: string | null; createdAt: Date }[]) {
    const userIds = [...new Set(reports.map((r) => r.authorId).filter(Boolean))] as string[];
    const venueIds = [...new Set(reports.map((r) => r.authorVenueId).filter(Boolean))] as string[];
    const [users, venues, past] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, nick: true, name: true } }),
      this.prisma.venue.findMany({ where: { id: { in: venueIds } }, select: { id: true, name: true } }),
      this.prisma.report.groupBy({
        by: ['authorId', 'status'],
        where: { authorId: { in: userIds }, status: { in: ['resolved', 'dismissed'] }, NOT: { targetType: type, targetId } },
        _count: { _all: true },
      }),
    ]);
    const u = new Map(users.map((x) => [x.id, x.nick ? `@${x.nick}` : x.name]));
    const v = new Map(venues.map((x) => [x.id, x.name]));
    const trust = new Map<string, { confirmed: number; total: number }>();
    for (const g of past) {
      const t = trust.get(g.authorId!) ?? { confirmed: 0, total: 0 };
      t.total += g._count._all;
      if (g.status === 'resolved') t.confirmed += g._count._all;
      trust.set(g.authorId!, t);
    }
    return reports.map((r) => ({
      kind: r.authorId ? ('user' as const) : ('venue' as const),
      id: (r.authorId ?? r.authorVenueId)!,
      name: r.authorId ? (u.get(r.authorId) ?? 'гость') : (v.get(r.authorVenueId!) ?? 'заведение'),
      at: r.createdAt.toISOString(),
      reason: label(r.reason),
      tone: tone(r.reason),
      text: r.comment,
      trust: r.authorId ? (trust.get(r.authorId) ?? { confirmed: 0, total: 0 }) : null,
    }));
  }

  private async content(type: Target, id: string, userId: string | null, comment: string | null): Promise<ModerationDetail['content']> {
    const user = userId ? await this.prisma.user.findUnique({ where: { id: userId }, select: { nick: true, name: true, birthDate: true } }) : null;
    const who = user ? `${user.nick ? `@${user.nick} · ` : ''}${user.name}, ${ageOf(user.birthDate)}` : '';
    const handle = user ? (user.nick ? `@${user.nick}` : user.name) : 'гостя';
    const at = (d: Date) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
    const empty = {
      subject: type === 'chat' ? `Сообщения ${handle} в личной переписке` : type === 'profile' ? `Профиль ${handle}` : `${KIND[type]} ${handle}`,
      authorLine: who || '—',
      meta: KIND[type],
      text: comment,
      mediaUrl: null,
      mediaType: null,
      hidden: false,
      missing: true,
      checkIn: null,
      venue: null,
      postId: null,
    };

    if (type === 'review') {
      const r = await this.prisma.review.findUnique({ where: { id }, include: { venue: { select: { name: true } }, checkIn: true } });
      if (!r) return empty;
      return {
        subject: `Отзыв ${handle} о «${r.venue.name}»`,
        authorLine: who,
        meta: `Отзыв · ${r.score}/10 · «${r.venue.name}» · ${at(r.createdAt)}`,
        text: r.text,
        mediaUrl: null,
        mediaType: null,
        hidden: Boolean(r.hiddenAt),
        missing: false,
        checkIn: await this.checkIn(r.userId, r.venueId, r.venue.name, r.createdAt, r.checkIn),
        venue: { id: r.venueId, name: r.venue.name },
        postId: null,
      };
    }
    if (type === 'comment') {
      const c = await this.prisma.postComment.findUnique({ where: { id }, include: { post: { select: { venueId: true, venue: { select: { name: true } }, user: { select: { name: true } } } } } });
      if (!c) return empty;
      const whose = c.post.venue?.name ?? c.post.user?.name ?? 'гостя';
      return {
        subject: `Комментарий ${handle} к публикации «${whose}»`,
        authorLine: who,
        meta: `Комментарий к публикации «${whose}» · ${at(c.createdAt)}`,
        text: c.text,
        mediaUrl: null,
        mediaType: null,
        hidden: Boolean(c.hiddenAt),
        missing: false,
        checkIn: c.post.venueId && c.post.venue ? await this.checkIn(c.userId, c.post.venueId, c.post.venue.name, c.createdAt) : null,
        venue: c.post.venueId && c.post.venue ? { id: c.post.venueId, name: c.post.venue.name } : null,
        postId: c.postId,
      };
    }
    if (type === 'post') {
      const p = await this.prisma.post.findUnique({ where: { id }, include: { venue: { select: { name: true } }, user: { select: { name: true, nick: true } } } });
      if (!p) return empty;
      const guest = p.user ? (p.user.nick ? `@${p.user.nick}` : p.user.name) : null;
      return {
        subject: guest ? `${p.kind === 'story' ? 'Сторис' : 'Публикация'} ${guest}${p.venue ? ` в «${p.venue.name}»` : ''}` : `${p.kind === 'story' ? 'Сторис' : 'Публикация'} заведения «${p.venue?.name ?? '—'}»`,
        authorLine: who || guest || p.venue?.name || '—',
        meta: `${p.kind === 'story' ? 'Сторис' : 'Публикация'} · ${p.mediaType === 'video' ? 'видео' : 'фото'} · ${at(p.createdAt)}`,
        text: p.caption,
        mediaUrl: this.storage.url(p.mediaKey),
        mediaType: p.mediaType,
        hidden: Boolean(p.deletedAt),
        missing: false,
        // Публикация заведения — проверять визит некому; у гостя — отметка места
        checkIn: p.userId && p.venueId && p.venue ? await this.checkIn(p.userId, p.venueId, p.venue.name, p.createdAt) : null,
        venue: p.venueId && p.venue ? { id: p.venueId, name: p.venue.name } : null,
        postId: p.id,
      };
    }
    if (type === 'profile' && user) return { ...empty, meta: 'Профиль · имя, ник и фото', missing: false };
    // Переписки модераторы не читают целиком — только то, что приложил пожаловавшийся
    return { ...empty, meta: type === 'chat' ? 'Переписка · текст из жалобы' : KIND[type] };
  }

  /** Публикация целиком: медиа, подпись и комментарии; у тех, на которые жалуются, — сколько и за что */
  async post(id: string): Promise<ModerationPost> {
    const p = await this.prisma.post.findUnique({ where: { id }, include: { venue: { select: { id: true, name: true, logoKey: true } }, user: { select: { id: true, name: true, avatarKey: true } }, _count: { select: { comments: true } } } });
    if (!p) throw new NotFoundException('Публикация не найдена');
    const comments = await this.prisma.postComment.findMany({ where: { postId: id }, orderBy: { createdAt: 'asc' }, take: 100, include: { user: { select: { id: true, nick: true, name: true } } } });
    const reports = await this.prisma.report.findMany({ where: { targetType: 'comment', targetId: { in: comments.map((c) => c.id) }, status: 'open' }, select: { targetId: true, reason: true } });
    const by = new Map<string, { count: number; reasons: Set<string> }>();
    for (const r of reports) {
      const x = by.get(r.targetId) ?? { count: 0, reasons: new Set<string>() };
      x.count++;
      x.reasons.add(label(r.reason).toLowerCase());
      by.set(r.targetId, x);
    }
    return {
      id: p.id,
      // у публикации гостя в шапке — сам гость
      venue: p.venue ? { id: p.venue.id, name: p.venue.name, logoUrl: this.storage.url(p.venue.logoKey) } : { id: p.user?.id ?? '', name: p.user?.name ?? 'Гость', logoUrl: this.storage.url(p.user?.avatarKey) },
      kind: p.kind,
      mediaType: p.mediaType,
      mediaUrl: this.storage.url(p.mediaKey),
      caption: p.caption,
      createdAt: p.createdAt.toISOString(),
      views: p.views,
      hidden: Boolean(p.deletedAt),
      commentsTotal: p._count.comments,
      comments: comments.map((c) => {
        const r = by.get(c.id);
        return {
          id: c.id,
          user: { id: c.user.id, handle: c.user.nick ? `@${c.user.nick}` : c.user.name },
          text: c.text,
          at: c.createdAt.toISOString(),
          hidden: Boolean(c.hiddenAt),
          reports: r ? { count: r.count, reasons: [...r.reasons] } : null,
        };
      }),
    };
  }

  async setPostHidden(staff: StaffPrincipal, id: string, hidden: boolean): Promise<ModerationPost> {
    const p = await this.prisma.post.findUnique({ where: { id }, select: { id: true } });
    if (!p) throw new NotFoundException('Публикация не найдена');
    await this.prisma.post.update({ where: { id }, data: { deletedAt: hidden ? new Date() : null } });
    await this.audit.log(staff, hidden ? 'moderation.post_hide' : 'moderation.post_restore', { type: 'post', id });
    return this.post(id);
  }

  /** Визит автора: привязанный к отзыву или любой чек-ин в заведении за сутки до публикации */
  private async checkIn(
    userId: string,
    venueId: string,
    venue: string,
    at: Date,
    linked?: { startedAt: Date; endedAt: Date | null; expiresAt: Date } | null,
  ): Promise<ModerationDetail['content']['checkIn']> {
    const [visit, visits] = await Promise.all([
      linked ??
        this.prisma.checkIn.findFirst({
          where: { userId, venueId, startedAt: { gte: new Date(at.getTime() - DAY), lte: at } },
          orderBy: { startedAt: 'desc' },
        }),
      this.prisma.checkIn.count({ where: { userId, venueId } }),
    ]);
    return {
      venue,
      found: Boolean(visit),
      from: visit?.startedAt.toISOString() ?? null,
      to: visit ? (visit.endedAt ?? visit.expiresAt).toISOString() : null,
      visits,
    };
  }

  async decide(staff: StaffPrincipal, id: string, kind: ModerationDecisionKind, tab: ModerationTab): Promise<ModerationResult> {
    const [type, targetId] = parse(id);
    const reports = await this.prisma.report.findMany({ where: { targetType: type, targetId, status: 'open' } });
    if (!reports.length) throw new BadRequestException('Жалобы уже разобраны');
    const escalated = reports.some((r) => r.escalatedAt);
    if (escalated && staff.role !== 'superadmin') throw new ForbiddenException('Эту жалобу решает суперадмин');
    const userId = reports.find((r) => r.targetUserId)?.targetUserId ?? null;
    const topReason = mostCommon(reports.map((r) => r.reason));

    if (kind === 'escalate') {
      if (escalated) throw new BadRequestException('Уже передано старшему');
      await this.prisma.report.updateMany({ where: { targetType: type, targetId, status: 'open' }, data: { escalatedAt: new Date() } });
      await this.audit.log(staff, 'moderation.escalate', { type: 'report', id });
      return { decisionId: '', text: 'Передано суперадмину', next: await this.next(tab, id) };
    }
    if (kind === 'remove_ban' && (!userId || !CAN_BAN_USERS.includes(staff.role))) throw new ForbiddenException('Блокировать может модерация');

    const effects: Effects = {};
    const ops: ((tx: Prisma.TransactionClient) => Promise<unknown>)[] = [];
    const now = new Date();

    if (kind === 'keep') {
      // Скрыли автоматически, а жалобы не подтвердились — возвращаем
      if (type === 'review' || type === 'comment') {
        const row = type === 'review' ? await this.prisma.review.findUnique({ where: { id: targetId } }) : await this.prisma.postComment.findUnique({ where: { id: targetId } });
        if (row?.hiddenAt) {
          effects.unhidden = { model: type, prev: row.hiddenAt.toISOString() };
          ops.push((tx) => (type === 'review' ? tx.review.update({ where: { id: targetId }, data: { hiddenAt: null } }) : tx.postComment.update({ where: { id: targetId }, data: { hiddenAt: null } })));
        }
      }
    } else {
      if (type === 'review') {
        const r = await this.prisma.review.findUnique({ where: { id: targetId } });
        if (r) (effects.hidden = { model: 'review', prev: r.hiddenAt?.toISOString() ?? null }), ops.push((tx) => tx.review.update({ where: { id: targetId }, data: { hiddenAt: now } }));
      } else if (type === 'comment') {
        const c = await this.prisma.postComment.findUnique({ where: { id: targetId } });
        if (c) (effects.hidden = { model: 'comment', prev: c.hiddenAt?.toISOString() ?? null }), ops.push((tx) => tx.postComment.update({ where: { id: targetId }, data: { hiddenAt: now } }));
      } else if (type === 'post') {
        const p = await this.prisma.post.findUnique({ where: { id: targetId } });
        if (p) (effects.hidden = { model: 'post', prev: p.deletedAt?.toISOString() ?? null }), ops.push((tx) => tx.post.update({ where: { id: targetId }, data: { deletedAt: now } }));
      }
    }

    const decision = await this.prisma.$transaction(async (tx) => {
      for (const op of ops) await op(tx);
      const sanctionIds: string[] = [];
      if (userId && kind === 'remove') {
        sanctionIds.push((await tx.userSanction.create({ data: { userId, staffId: staff.id, kind: 'warning', reason: label(topReason).toLowerCase() } })).id);
      }
      if (userId && kind === 'remove_ban') {
        const until = new Date(Date.now() + BAN_DAYS * DAY);
        const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { bannedAt: true, bannedUntil: true } });
        if (!u.bannedAt || (u.bannedUntil && u.bannedUntil.getTime() < Date.now())) {
          await tx.user.update({ where: { id: userId }, data: { bannedAt: now, bannedUntil: until, banReason: label(topReason).toLowerCase() } });
          await tx.checkIn.updateMany({ where: { userId, endedAt: null }, data: { endedAt: now } });
          effects.banUserId = userId;
        }
        sanctionIds.push((await tx.userSanction.create({ data: { userId, staffId: staff.id, kind: 'ban', reason: label(topReason).toLowerCase(), until } })).id);
      }
      effects.sanctionIds = sanctionIds;
      const d = await tx.moderationDecision.create({
        data: { targetType: type, targetId, action: kind, staffId: staff.id, effects: effects as Prisma.InputJsonValue },
      });
      await tx.report.updateMany({
        where: { targetType: type, targetId, status: 'open' },
        data: { status: kind === 'keep' ? 'dismissed' : 'resolved', resolvedAt: now, resolvedBy: staff.id, decisionId: d.id },
      });
      return d;
    });
    await this.redis.del('admin:users:counts');
    await this.audit.log(staff, `moderation.${kind}`, { type: 'report', id }, { decisionId: decision.id, reports: reports.length });

    const who = userId ? ((await this.prisma.user.findUnique({ where: { id: userId }, select: { nick: true, name: true } })) ?? null) : null;
    const handle = who ? (who.nick ? `@${who.nick}` : who.name) : 'автор';
    const what = type === 'review' ? 'Отзыв' : type === 'comment' ? 'Комментарий' : type === 'post' ? 'Публикация' : null;
    const text =
      kind === 'keep'
        ? what
          ? `${what} остаётся, жалобы отклонены`
          : 'Жалобы отклонены'
        : kind === 'remove'
          ? what
            ? `${what} удален${what === 'Публикация' ? 'а' : ''}${userId ? ', автор предупреждён' : ''}`
            : `${handle} предупреждён`
          : `${what ? 'Удалено, ' : ''}${handle} заблокирован на ${BAN_DAYS} дней`;
    return { decisionId: decision.id, text, next: await this.next(tab, id) };
  }

  /** «Отменить решение»: жалобы снова в очереди, контент и санкции — как были */
  async undo(staff: StaffPrincipal, decisionId: string): Promise<{ id: string }> {
    const d = await this.prisma.moderationDecision.findUnique({ where: { id: decisionId } });
    if (!d || d.undoneAt) throw new NotFoundException('Решение не найдено');
    if (d.staffId !== staff.id && staff.role !== 'superadmin') throw new ForbiddenException('Отменить может автор решения или суперадмин');
    const e = d.effects as Effects;
    await this.prisma.$transaction(async (tx) => {
      const restore = async (h: { model: string; prev: string | null }) => {
        const at = h.prev ? new Date(h.prev) : null;
        if (h.model === 'review') await tx.review.update({ where: { id: d.targetId }, data: { hiddenAt: at } });
        if (h.model === 'comment') await tx.postComment.update({ where: { id: d.targetId }, data: { hiddenAt: at } });
        if (h.model === 'post') await tx.post.update({ where: { id: d.targetId }, data: { deletedAt: at } });
      };
      if (e.hidden) await restore(e.hidden);
      if (e.unhidden) await restore(e.unhidden);
      if (e.sanctionIds?.length) await tx.userSanction.deleteMany({ where: { id: { in: e.sanctionIds } } });
      if (e.banUserId) await tx.user.update({ where: { id: e.banUserId }, data: { bannedAt: null, bannedUntil: null, banReason: null } });
      await tx.report.updateMany({ where: { decisionId }, data: { status: 'open', resolvedAt: null, resolvedBy: null, decisionId: null } });
      await tx.moderationDecision.update({ where: { id: decisionId }, data: { undoneAt: new Date() } });
    });
    await this.redis.del('admin:users:counts');
    await this.audit.log(staff, 'moderation.undo', { type: 'report', id: caseId(d.targetType, d.targetId) }, { decisionId });
    return { id: caseId(d.targetType, d.targetId) };
  }

  private async next(tab: ModerationTab, skip: string): Promise<string | null> {
    const q = await this.queue(tab);
    return q.items.find((i) => i.id !== skip)?.id ?? null;
  }
}

function mostCommon(xs: string[]): string {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'other';
}
