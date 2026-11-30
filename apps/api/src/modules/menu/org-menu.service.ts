import { Injectable, NotFoundException } from '@nestjs/common';
import { MENU_CATEGORIES, type OrgMenu, type OrgMenuItem, type OrgMenuItemInput } from '@shot/shared';
import type { MenuItem } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const SOLD = ['paid', 'redeemed', 'expired'] as const;

@Injectable()
export class OrgMenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(venueId: string): Promise<OrgMenu> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [items, gifted, avg] = await Promise.all([
      this.prisma.menuItem.findMany({ where: { venueId, deletedAt: null }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }], take: 500 }),
      this.prisma.gift.groupBy({
        by: ['menuItemId'],
        where: { venueId, status: { in: [...SOLD] }, createdAt: { gte: since } },
        _sum: { quantity: true },
      }),
      this.prisma.gift.aggregate({ where: { venueId, status: { in: [...SOLD] }, createdAt: { gte: since } }, _avg: { amount: true } }),
    ]);
    const giftedBy = new Map(gifted.map((g) => [g.menuItemId, g._sum.quantity ?? 0]));
    const order = (c: MenuItem['category']) => MENU_CATEGORIES.indexOf(c);

    return {
      items: items
        .sort((a, b) => order(a.category) - order(b.category))
        .map((i) => toDto(i, giftedBy.get(i.id) ?? 0)),
      avgGift: avg._avg.amount === null ? null : Math.round(avg._avg.amount),
    };
  }

  async create(actor: OrgPrincipal, input: OrgMenuItemInput): Promise<OrgMenuItem> {
    const last = await this.prisma.menuItem.findFirst({ where: { venueId: actor.venueId }, orderBy: { sort: 'desc' }, select: { sort: true } });
    const item = await this.prisma.menuItem.create({
      data: { ...normalize(input), venueId: actor.venueId, sort: (last?.sort ?? 0) + 1 },
    });
    await this.audit.log(actor, 'menu.create', item.id, { title: item.title, price: item.price });
    return toDto(item, 0);
  }

  /** Цена меняется только для новых подарков: в купленном угощении она уже зафиксирована */
  async update(actor: OrgPrincipal, id: string, input: Partial<OrgMenuItemInput>): Promise<OrgMenuItem> {
    const current = await this.find(actor.venueId, id);
    const item = await this.prisma.menuItem.update({ where: { id: current.id }, data: normalize(input) });
    const changed = Object.keys(input).filter((k) => input[k as keyof OrgMenuItemInput] !== current[k as keyof MenuItem]);
    await this.audit.log(actor, 'menu.update', id, { changed, title: item.title });
    return toDto(item, 0);
  }

  /** Мягкое удаление: история угощений по позиции сохраняется */
  async remove(actor: OrgPrincipal, id: string): Promise<void> {
    const current = await this.find(actor.venueId, id);
    await this.prisma.menuItem.update({ where: { id: current.id }, data: { deletedAt: new Date(), available: false } });
    await this.audit.log(actor, 'menu.delete', id, { title: current.title });
  }

  private async find(venueId: string, id: string) {
    const item = await this.prisma.menuItem.findFirst({ where: { id, venueId, deletedAt: null } });
    if (!item) throw new NotFoundException('Позиция не найдена');
    return item;
  }
}

function normalize<T extends Partial<OrgMenuItemInput>>(input: T) {
  return {
    ...input,
    ...(input.title !== undefined && { title: input.title.trim() }),
    ...(input.volume !== undefined && { volume: input.volume?.trim() || null }),
    ...(input.description !== undefined && { description: input.description?.trim() || null }),
  };
}

const toDto = (i: MenuItem, gifted30d: number): OrgMenuItem => ({
  id: i.id,
  title: i.title,
  category: i.category,
  price: i.price,
  volume: i.volume,
  description: i.description,
  available: i.available,
  gifted30d,
});
