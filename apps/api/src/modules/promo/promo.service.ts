import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PromoCode } from '@prisma/client';
import { promoWhat, type PromoAudience, type PromoInput, type PromoKind, type PromoList, type PromoRow, type PromoStatus } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SubscriptionService } from '../subscription/subscription.service';

type Row = PromoCode & { venueName?: string | null; author?: string };

/** Промокоды: управление в админке, активация Pro-кодов в кабинете заведения */
@Injectable()
export class PromoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subs: SubscriptionService,
  ) {}

  status(c: Pick<PromoCode, 'status' | 'used' | 'limit' | 'until'>): PromoStatus {
    if (c.used >= c.limit || c.until.getTime() <= Date.now()) return 'end';
    return c.status === 'off' ? 'off' : 'on';
  }

  private toRow(c: Row): PromoRow {
    const kind = c.kind as PromoKind;
    const who =
      kind === 'pro'
        ? c.audience === 'new'
          ? 'новые заведения'
          : 'любые заведения'
        : c.venueId
          ? `гости «${c.venueName ?? 'заведения'}»`
          : c.audience === 'new'
            ? 'новые пользователи'
            : 'все пользователи';
    return {
      id: c.id,
      code: c.code,
      kind,
      value: c.value,
      what: promoWhat(kind, c.value, c.venueName),
      who: `${who} · ${c.perUser === 1 ? '1 раз' : `до ${c.perUser} раз`} на ${kind === 'pro' ? 'заведение' : 'человека'}`,
      venue: c.venueId ? { id: c.venueId, name: c.venueName ?? '' } : null,
      audience: c.audience as PromoAudience,
      perUser: c.perUser,
      used: c.used,
      limit: c.limit,
      until: c.until.toISOString(),
      status: this.status(c),
      createdBy: c.author ?? '',
      createdAt: c.createdAt.toISOString(),
    };
  }

  async list(): Promise<PromoList> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const [codes, usedMonth, usedPrev, cost, newUsers] = await Promise.all([
      this.prisma.promoCode.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.promoRedemption.count({ where: { createdAt: { gte: monthStart } } }),
      this.prisma.promoRedemption.count({ where: { createdAt: { gte: prevStart, lt: monthStart } } }),
      this.prisma.promoRedemption.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { cost: true } }),
      this.prisma.promoRedemption.count({ where: { createdAt: { gte: monthStart }, userId: { not: null }, code: { audience: 'new' } } }),
    ]);
    const venueIds = [...new Set(codes.map((c) => c.venueId).filter((x): x is string => !!x))];
    const staffIds = [...new Set(codes.map((c) => c.createdBy))];
    const [venues, staff] = await Promise.all([
      this.prisma.venue.findMany({ where: { id: { in: venueIds } }, select: { id: true, name: true } }),
      this.prisma.staffAccount.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }),
    ]);
    const vn = new Map(venues.map((v) => [v.id, v.name])), sn = new Map(staff.map((s) => [s.id, s.name]));
    const items = codes.map((c) => this.toRow({ ...c, venueName: c.venueId ? vn.get(c.venueId) : null, author: sn.get(c.createdBy) }));
    // активные сверху
    const order: Record<PromoStatus, number> = { on: 0, off: 1, end: 2 };
    items.sort((a, b) => order[a.status] - order[b.status]);
    return {
      kpis: {
        active: items.filter((i) => i.status === 'on').length,
        expiringMonth: items.filter((i) => i.status === 'on' && new Date(i.until) < monthEnd).length,
        usedMonth,
        usedPrevMonth: usedPrev,
        costMonth: cost._sum.cost ?? 0,
        newUsersMonth: newUsers,
      },
      items,
    };
  }

  async create(staffId: string, input: PromoInput): Promise<PromoRow> {
    const code = input.code.toUpperCase();
    if (await this.prisma.promoCode.findUnique({ where: { code } })) throw new ConflictException('Такой код уже есть — придумайте другой');
    if (new Date(input.until).getTime() <= Date.now()) throw new BadRequestException('Дата окончания уже прошла');
    let venueName: string | null = null;
    if (input.venueId) {
      if (input.kind !== 'gift') throw new BadRequestException('Заведение можно выбрать только для скидки на угощения');
      const v = await this.prisma.venue.findUnique({ where: { id: input.venueId }, select: { name: true } });
      if (!v) throw new NotFoundException('Заведение не найдено');
      venueName = v.name;
    }
    const c = await this.prisma.promoCode.create({
      data: { code, kind: input.kind, value: input.value, venueId: input.venueId, audience: input.audience, perUser: input.perUser, limit: input.limit, until: new Date(input.until), createdBy: staffId },
    });
    const author = await this.prisma.staffAccount.findUnique({ where: { id: staffId }, select: { name: true } });
    return this.toRow({ ...c, venueName, author: author?.name });
  }

  async setStatus(id: string, on: boolean): Promise<PromoRow> {
    const c = await this.prisma.promoCode.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Промокод не найден');
    const n = await this.prisma.promoCode.update({ where: { id }, data: { status: on ? 'on' : 'off' } });
    return this.toRow(n);
  }

  /** Кабинет заведения: ввести код на Shot Pro */
  async redeemPro(venueId: string, raw: string): Promise<{ until: string; months: number }> {
    const code = raw.trim().toUpperCase();
    const c = await this.prisma.promoCode.findUnique({ where: { code } });
    if (!c || c.kind !== 'pro') throw new BadRequestException('Такого промокода нет');
    const st = this.status(c);
    if (st !== 'on') throw new BadRequestException(st === 'off' ? 'Промокод выключен' : 'Промокод закончился');
    const usedHere = await this.prisma.promoRedemption.count({ where: { codeId: c.id, venueId } });
    if (usedHere >= c.perUser) throw new BadRequestException('Этот промокод уже использован');
    if (c.audience === 'new') {
      const paid = await this.prisma.subscriptionCharge.count({ where: { venueId, amount: { gt: 0 }, status: 'paid' } });
      if (paid) throw new BadRequestException('Промокод только для новых заведений');
    }
    // счётчик — атомарно, чтобы не превысить лимит при одновременных вводах
    const ok = await this.prisma.promoCode.updateMany({ where: { id: c.id, used: { lt: c.limit } }, data: { used: { increment: 1 } } });
    if (!ok.count) throw new BadRequestException('Промокод закончился');
    await this.prisma.promoRedemption.create({ data: { codeId: c.id, venueId } });
    const until = await this.subs.extendFree(venueId, c.value * 30, `Промокод ${c.code} · ${c.value} мес.`);
    return { until: until.toISOString(), months: c.value };
  }
}
