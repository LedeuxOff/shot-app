import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { QUEST_KEYS, RATING_ACTIONS, RATING_LIMITS as L, type RatingConfig, type RatingView } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from '../admin/staff.guard';
import { StaffAuditService } from '../admin/staff-audit.service';
import { RatingService } from './rating.service';

const int = (r: readonly [number, number]) => z.number().int().min(r[0]).max(r[1]);
const Action = z.object({ points: int(L.points), dailyLimit: int(L.dailyLimit) });
const Config = z
  .object({
    actions: z.object(Object.fromEntries(RATING_ACTIONS.map((a) => [a, Action])) as Record<(typeof RATING_ACTIONS)[number], typeof Action>),
    streak: z.object({ on: z.boolean(), step: z.number().min(0).max(1), max: z.number().min(1).max(5) }),
    quests: z.array(z.object({ key: z.enum(QUEST_KEYS), points: int(L.points), on: z.boolean() })).length(QUEST_KEYS.length),
    questsPerDay: int(L.questsPerDay),
    pointsPerLevel: int(L.pointsPerLevel),
    ranks: z.array(z.object({ name: z.string().trim().min(1, 'Назовите ранг').max(30), fromLevel: int(L.level) })).min(2).max(12),
    abuse: z.object({ geoRequired: z.boolean(), mockReset: z.boolean(), reviewDelayOn: z.boolean(), reviewDelayMin: int(L.reviewDelayMin), manualReviewOn: z.boolean(), manualReviewOver: int(L.manualReviewOver) }),
  })
  .superRefine((c, ctx) => {
    if (c.ranks[0]?.fromLevel !== 0) ctx.addIssue({ code: 'custom', path: ['ranks'], message: 'Первый ранг должен начинаться с 0 уровня' });
    for (let i = 1; i < c.ranks.length; i++)
      if (c.ranks[i]!.fromLevel <= c.ranks[i - 1]!.fromLevel) ctx.addIssue({ code: 'custom', path: ['ranks'], message: `«${c.ranks[i]!.name}» должен начинаться выше «${c.ranks[i - 1]!.name}»` });
    const on = c.quests.filter((q) => q.on).length;
    if (on < c.questsPerDay) ctx.addIssue({ code: 'custom', path: ['quests'], message: `Включите хотя бы ${c.questsPerDay} заданий — столько показываем в день` });
  });

/** «Рейтинг и задания»: смотрят все, меняет суперадмин */
@Controller('admin/rating')
@UseGuards(StaffGuard)
export class AdminRatingController {
  constructor(
    private readonly rating: RatingService,
    private readonly audit: StaffAuditService,
  ) {}

  @Get()
  view(): Promise<RatingView> {
    return this.rating.view();
  }

  @Put()
  @StaffRoles('superadmin')
  async save(@CurrentStaff() staff: StaffPrincipal, @Body(new ZodPipe(Config)) b: RatingConfig): Promise<RatingView> {
    const r = await this.rating.save(b, staff.id);
    await this.audit.log(staff, 'rating.update', { type: 'settings', id: 'rating' });
    return r;
  }
}
