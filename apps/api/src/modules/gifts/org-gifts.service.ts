import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { GIFT_QR_PREFIX, type OrgGift, type OrgGiftStats, type OrgGiftTab, type Page } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RateLimitService } from '../../common/rate-limit.service';
import { businessDay, formatTime } from '../../common/business-day';
import { AuditService } from '../audit/audit.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const include = {
  menuItem: { select: { title: true } },
  sender: { select: { name: true } },
  recipient: { select: { name: true } },
  redeemedBy: { select: { account: { select: { name: true } } } },
} satisfies Prisma.GiftInclude;
type GiftRow = Prisma.GiftGetPayload<{ include: typeof include }>;

const VISIBLE = ['paid', 'redeemed', 'expired', 'refunded'] as const;

export interface ListQuery {
  tab: OrgGiftTab;
  q?: string;
  cursor?: string;
  limit: number;
}

@Injectable()
export class OrgGiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  async stats(venueId: string): Promise<OrgGiftStats> {
    const now = new Date();
    const { timezone } = await this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { timezone: true } });
    const day = businessDay(now, timezone);

    const [waiting, redeemedCount, lastRedeemed, expiring, ...tabCounts] = await Promise.all([
      this.prisma.gift.aggregate({ where: this.tabWhere(venueId, 'waiting', now), _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.gift.count({ where: { venueId, status: 'redeemed', redeemedAt: { gte: day.start } } }),
      this.prisma.gift.findFirst({ where: { venueId, status: 'redeemed' }, orderBy: { redeemedAt: 'desc' }, select: { redeemedAt: true } }),
      this.prisma.gift.count({ where: { venueId, status: 'paid', expiresAt: { gt: now, lte: day.end } } }),
      ...(['all', 'waiting', 'redeemed', 'expired', 'refunded'] as const).map((tab) =>
        this.prisma.gift.count({ where: this.tabWhere(venueId, tab, now) }),
      ),
    ]);
    const [all = 0, w = 0, r = 0, e = 0, rf = 0] = tabCounts;

    return {
      waiting: { count: waiting._count._all, amount: waiting._sum.amount ?? 0 },
      redeemedToday: { count: redeemedCount, lastAt: lastRedeemed?.redeemedAt?.toISOString() ?? null },
      expiringToday: { count: expiring, until: day.end.toISOString() },
      tabs: { all, waiting: w, redeemed: r, expired: e, refunded: rf },
    };
  }

  async list(venueId: string, query: ListQuery): Promise<Page<OrgGift>> {
    const now = new Date();
    const and: Prisma.GiftWhereInput[] = [this.tabWhere(venueId, query.tab, now)];

    const q = query.q?.trim();
    if (q) {
      and.push(
        /^\d{6}$/.test(q)
          ? { code: q }
          : {
              OR: [
                { sender: { name: { contains: q, mode: 'insensitive' } } },
                { recipient: { name: { contains: q, mode: 'insensitive' } } },
                { menuItem: { title: { contains: q, mode: 'insensitive' } } },
              ],
            },
      );
    }

    const cursor = decodeCursor(query.cursor);
    if (cursor) {
      and.push({ OR: [{ createdAt: { lt: cursor.at } }, { createdAt: cursor.at, id: { lt: cursor.id } }] });
    }

    const rows = await this.prisma.gift.findMany({
      where: { AND: and },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map((g) => toDto(g, now)),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /** Поиск угощения по QR или 6 цифрам перед выдачей */
  async lookup(actor: OrgPrincipal, input: { qr?: string; code?: string }): Promise<OrgGift> {
    await this.limits.hit(`gift-lookup:${actor.memberId}`, 30, 60);

    let gift: GiftRow | null = null;
    if (input.qr) {
      const token = input.qr.startsWith(GIFT_QR_PREFIX) ? input.qr.slice(GIFT_QR_PREFIX.length) : input.qr;
      gift = await this.prisma.gift.findFirst({ where: { venueId: actor.venueId, qrToken: token, status: { in: [...VISIBLE] } }, include });
    } else if (input.code) {
      gift = await this.prisma.gift.findFirst({
        where: { venueId: actor.venueId, code: input.code, status: { in: [...VISIBLE] } },
        include,
        // сначала действующее, иначе самое свежее с таким кодом
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      });
    }
    if (!gift) throw new NotFoundException('Код не найден — проверьте цифры или попросите гостя открыть QR заново');
    return toDto(gift, new Date());
  }

  /** Выдача: атомарно paid → redeemed, двойное погашение невозможно даже при одновременном скане на двух кассах */
  async redeem(actor: OrgPrincipal, id: string): Promise<OrgGift> {
    const now = new Date();
    const { count } = await this.prisma.gift.updateMany({
      where: { id, venueId: actor.venueId, status: 'paid', expiresAt: { gt: now } },
      data: { status: 'redeemed', redeemedAt: now, redeemedById: actor.memberId },
    });

    const gift = await this.prisma.gift.findFirst({ where: { id, venueId: actor.venueId }, include });
    if (!gift) throw new NotFoundException('Угощение не найдено');
    const dto = toDto(gift, now);

    if (count === 0) {
      if (dto.state === 'redeemed' && gift.redeemedAt) {
        const { timezone } = await this.prisma.venue.findUniqueOrThrow({ where: { id: actor.venueId }, select: { timezone: true } });
        const who = dto.redeemedBy ? ` · ${dto.redeemedBy}` : '';
        throw new ConflictException(`Уже погашено в ${formatTime(gift.redeemedAt, timezone)}${who}`);
      }
      if (dto.state === 'refunded') throw new ConflictException('По этому угощению оформлен возврат');
      throw new ConflictException('Срок угощения истёк — деньги вернутся гостю');
    }

    await this.audit.log(actor, 'gift.redeem', id, { amount: gift.amount, item: gift.menuItem.title });
    // TODO: событие gift.redeemed → пуш дарителю и получателю (очередь notifications)
    return dto;
  }

  async exportCsv(venueId: string): Promise<string> {
    const { timezone } = await this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { timezone: true } });
    const since = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.gift.findMany({
      where: { venueId, status: { in: [...VISIBLE] }, createdAt: { gte: since } },
      include,
      orderBy: { createdAt: 'desc' },
      take: 10_000,
    });
    const now = new Date();
    const dt = new Intl.DateTimeFormat('ru-RU', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' });
    const state = { waiting: 'Ждёт', redeemed: 'Погашен', expired: 'Сгорел', refunded: 'Возврат' };
    const esc = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [
      ['Оплачено', 'Позиция', 'Кол-во', 'От', 'Кому', 'Сумма, ₽', 'Статус', 'Погашено', 'Выдал'].join(';'),
      ...rows.map((g) => {
        const d = toDto(g, now);
        return [
          dt.format(g.paidAt ?? g.createdAt),
          d.item,
          String(d.quantity),
          d.from,
          d.to,
          (d.amount / 100).toFixed(2).replace('.', ','),
          state[d.state],
          g.redeemedAt ? dt.format(g.redeemedAt) : '',
          d.redeemedBy ?? '',
        ]
          .map(esc)
          .join(';');
      }),
    ];
    // BOM — чтобы Excel открыл кириллицу
    return '﻿' + lines.join('\n');
  }

  private tabWhere(venueId: string, tab: OrgGiftTab, now: Date): Prisma.GiftWhereInput {
    switch (tab) {
      case 'waiting':
        return { venueId, status: 'paid', expiresAt: { gt: now } };
      case 'redeemed':
        return { venueId, status: 'redeemed' };
      case 'expired':
        return { venueId, OR: [{ status: 'expired' }, { status: 'paid', expiresAt: { lte: now } }] };
      case 'refunded':
        return { venueId, status: 'refunded' };
      default:
        return { venueId, status: { in: [...VISIBLE] } };
    }
  }
}

function toDto(g: GiftRow, now: Date): OrgGift {
  const state =
    g.status === 'redeemed'
      ? 'redeemed'
      : g.status === 'refunded'
        ? 'refunded'
        : g.status === 'expired' || g.expiresAt <= now
          ? 'expired'
          : 'waiting';
  return {
    id: g.id,
    item: g.menuItem.title,
    quantity: g.quantity,
    amount: g.amount,
    from: g.sender.name,
    to: g.recipient.name,
    state,
    paidAt: (g.paidAt ?? g.createdAt).toISOString(),
    expiresAt: g.expiresAt.toISOString(),
    redeemedAt: g.redeemedAt?.toISOString() ?? null,
    redeemedBy: g.redeemedBy?.account.name ?? null,
    refundReason: g.refundReason,
  };
}

const encodeCursor = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');

function decodeCursor(raw?: string): { at: Date; id: string } | null {
  if (!raw) return null;
  const [iso, id] = Buffer.from(raw, 'base64url').toString().split('|');
  const at = new Date(iso ?? '');
  return id && !Number.isNaN(at.getTime()) ? { at, id } : null;
}
