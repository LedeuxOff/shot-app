import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PromoCampaign } from '@prisma/client';
import { type CampaignInput, type CampaignList, type CampaignRow, type CampaignStatus, type PromoFormat } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';

const DAY = 86_400_000;
type Extra = { venueName: string; venueStatus: string; author: string };

@Injectable()
export class PromotionService {
  constructor(private readonly prisma: PrismaService) {}

  private status(c: PromoCampaign, venueStatus: string): { status: CampaignStatus; pauseReason: string | null } {
    const now = Date.now();
    if (c.state === 'cancel' || c.endsAt.getTime() <= now || c.spent >= c.budget) return { status: 'end', pauseReason: null };
    if (venueStatus !== 'active') return { status: 'pause', pauseReason: 'заведение приостановлено' };
    if (c.state === 'pause') return { status: 'pause', pauseReason: 'остановлена вручную' };
    if (c.startsAt.getTime() > now) return { status: 'plan', pauseReason: null };
    return { status: 'on', pauseReason: null };
  }

  private row(c: PromoCampaign, x: Extra): CampaignRow {
    return {
      id: c.id,
      venue: { id: c.venueId, name: x.venueName },
      format: c.format as PromoFormat,
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      hoursFrom: c.hoursFrom,
      hoursTo: c.hoursTo,
      budget: c.budget,
      spent: c.spent,
      views: c.views,
      came: c.came,
      ...this.status(c, x.venueStatus),
      canceled: c.state === 'cancel',
      createdBy: x.author,
    };
  }

  private async extras(list: PromoCampaign[]): Promise<(c: PromoCampaign) => Extra> {
    const [venues, staff] = await Promise.all([
      this.prisma.venue.findMany({ where: { id: { in: [...new Set(list.map((c) => c.venueId))] } }, select: { id: true, name: true, status: true } }),
      this.prisma.staffAccount.findMany({ where: { id: { in: [...new Set(list.map((c) => c.createdBy))] } }, select: { id: true, name: true } }),
    ]);
    const v = new Map(venues.map((x) => [x.id, x])), s = new Map(staff.map((x) => [x.id, x.name]));
    return (c) => ({ venueName: v.get(c.venueId)?.name ?? '—', venueStatus: v.get(c.venueId)?.status ?? 'active', author: s.get(c.createdBy) ?? '' });
  }

  async list(): Promise<CampaignList> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const rows = await this.prisma.promoCampaign.findMany({ orderBy: { startsAt: 'desc' }, take: 300 });
    const ex = await this.extras(rows);
    const items = rows.map((c) => this.row(c, ex(c)));
    const order: Record<CampaignStatus, number> = { on: 0, plan: 1, pause: 2, end: 3 };
    items.sort((a, b) => order[a.status] - order[b.status]);
    const recent = rows.filter((c) => c.endsAt >= weekAgo);
    const live = items.filter((i) => i.status === 'on');
    return {
      kpis: {
        active: live.length,
        venues: new Set(live.map((i) => i.venue.id)).size,
        views7: recent.reduce((n, c) => n + c.views, 0),
        came7: recent.reduce((n, c) => n + c.came, 0),
        revenueMonth: rows.filter((c) => c.endsAt >= monthStart).reduce((n, c) => n + c.spent, 0),
      },
      items,
    };
  }

  async create(staffId: string, b: CampaignInput): Promise<CampaignRow> {
    const v = await this.prisma.venue.findUnique({ where: { id: b.venueId }, select: { name: true, status: true, plan: true } });
    if (!v) throw new NotFoundException('Заведение не найдено');
    if (v.plan !== 'pro') throw new BadRequestException(`Продвижение доступно на Shot Pro — у «${v.name}» базовый тариф`);
    if (v.status !== 'active') throw new BadRequestException('Заведение приостановлено или заблокировано');
    const starts = new Date(b.startsAt), ends = new Date(b.endsAt);
    if (ends <= starts) throw new BadRequestException('Дата окончания раньше начала');
    if (ends.getTime() <= Date.now()) throw new BadRequestException('Период уже закончился');
    const c = await this.prisma.promoCampaign.create({
      data: { venueId: b.venueId, format: b.format, startsAt: starts, endsAt: ends, budget: b.budget, hoursFrom: b.hoursFrom, hoursTo: b.hoursTo, createdBy: staffId },
    });
    return this.row(c, (await this.extras([c]))(c));
  }

  async setState(id: string, state: 'on' | 'pause' | 'cancel'): Promise<CampaignRow> {
    const c = await this.prisma.promoCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Кампания не найдена');
    if (c.state === 'cancel') throw new BadRequestException('Кампания уже остановлена');
    const n = await this.prisma.promoCampaign.update({ where: { id }, data: { state } });
    return this.row(n, (await this.extras([n]))(n));
  }
}
