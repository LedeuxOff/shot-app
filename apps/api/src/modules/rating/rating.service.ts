import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { DEFAULT_RATING_CONFIG, type RatingConfig, type RatingView } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay } from '../../common/business-day';

const ID = 'main';

/** Настройки рейтинга. Читать — current(); правки админки копятся в next до 06:00 */
@Injectable()
export class RatingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Применить отложенные изменения, если 06:00 уже наступило */
  private async row() {
    let r = await this.prisma.ratingConfig.findUnique({ where: { id: ID } });
    if (r?.next && r.nextFrom && r.nextFrom <= new Date()) {
      r = await this.prisma.ratingConfig.update({ where: { id: ID }, data: { config: r.next, next: null as unknown as Prisma.InputJsonValue, nextFrom: null } });
    }
    return r;
  }

  /** Действующие правила — для начисления очков */
  async current(): Promise<RatingConfig> {
    const r = await this.row();
    return { ...DEFAULT_RATING_CONFIG, ...((r?.config as unknown as RatingConfig | undefined) ?? {}) };
  }

  async view(): Promise<RatingView> {
    const r = await this.row();
    const config = { ...DEFAULT_RATING_CONFIG, ...((r?.next ?? r?.config) as unknown as RatingConfig | undefined) };
    const rankUsers = await Promise.all(
      config.ranks.map((rk, i) => {
        const next = config.ranks[i + 1];
        return this.prisma.user.count({ where: { level: { gte: rk.fromLevel, ...(next ? { lt: next.fromLevel } : {}) } } });
      }),
    );
    return { config, pendingFrom: r?.next && r.nextFrom ? r.nextFrom.toISOString() : null, rankUsers };
  }

  async save(config: RatingConfig, staffId: string): Promise<RatingView> {
    const from = businessDay(new Date(), 'Europe/Moscow').end;
    const json = config as unknown as Prisma.InputJsonValue;
    const exists = await this.prisma.ratingConfig.findUnique({ where: { id: ID }, select: { id: true } });
    if (exists) await this.prisma.ratingConfig.update({ where: { id: ID }, data: { next: json, nextFrom: from, updatedBy: staffId } });
    // первый раз: действующими считаем значения по умолчанию, правки — с 06:00
    else await this.prisma.ratingConfig.create({ data: { id: ID, config: DEFAULT_RATING_CONFIG as unknown as Prisma.InputJsonValue, next: json, nextFrom: from, updatedBy: staffId } });
    return this.view();
  }
}
