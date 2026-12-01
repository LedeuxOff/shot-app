import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { REVIEW_REPLY_MAX, REVIEW_TABS, type OrgReview, type OrgReviewSummary, type Page } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgReviewsService } from './org-reviews.service';

const ListSchema = z.object({
  tab: z.enum(REVIEW_TABS).default('all'),
  cursor: z.string().max(200).optional(),
});

/** «Отзывы»: ответы и жалобы. Права — reviews.reply (владелец, администратор) */
@Controller('org/reviews')
@UseGuards(OrgAuthGuard)
@RequirePermission('reviews.reply')
export class OrgReviewsController {
  constructor(private readonly reviews: OrgReviewsService) {}

  @Get('summary')
  summary(@CurrentOrg() org: OrgPrincipal): Promise<OrgReviewSummary> {
    return this.reviews.summary(org.venueId);
  }

  @Get()
  list(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(ListSchema)) q: z.infer<typeof ListSchema>): Promise<Page<OrgReview>> {
    return this.reviews.list(org.venueId, q.tab, q.cursor);
  }

  @Post(':id/reply')
  @HttpCode(200)
  reply(
    @CurrentOrg() org: OrgPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(z.object({ text: z.string().trim().min(2, 'Напишите ответ').max(REVIEW_REPLY_MAX) }))) body: { text: string },
  ): Promise<OrgReview> {
    return this.reviews.reply(org, id, body.text);
  }

  @Post(':id/report')
  @HttpCode(204)
  report(
    @CurrentOrg() org: OrgPrincipal,
    @Param('id') id: string,
    @Body(new ZodPipe(z.object({ reason: z.string().max(300).optional() }))) body: { reason?: string },
  ): Promise<void> {
    return this.reviews.report(org, id, body.reason);
  }
}
