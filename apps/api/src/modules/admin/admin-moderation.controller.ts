import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { MODERATION_TABS, type ModerationDecisionKind, type ModerationDetail, type ModerationPost, type ModerationQueue, type ModerationResult, type ModerationTab } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AdminModerationService } from './admin-moderation.service';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffPrincipal } from './staff.guard';

const Tab = z.object({ tab: z.enum(MODERATION_TABS).default('all') });
const Decide = z.object({ action: z.enum(['keep', 'remove', 'remove_ban', 'escalate']), tab: z.enum(MODERATION_TABS).default('all') });

/** «Модерация»: суперадмин, модерация и поддержка (финансы — нет) */
@Controller('admin/moderation')
@UseGuards(StaffGuard)
@StaffRoles('superadmin', 'moderator', 'support')
export class AdminModerationController {
  constructor(private readonly moderation: AdminModerationService) {}

  @Get()
  queue(@Query(new ZodPipe(Tab)) q: { tab: ModerationTab }): Promise<ModerationQueue> {
    return this.moderation.queue(q.tab);
  }

  @Get('posts/:id')
  post(@Param('id') id: string): Promise<ModerationPost> {
    return this.moderation.post(id);
  }

  @Post('posts/:id/hidden')
  @HttpCode(200)
  hide(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(z.object({ hidden: z.boolean() }))) b: { hidden: boolean }): Promise<ModerationPost> {
    return this.moderation.setPostHidden(staff, id, b.hidden);
  }

  @Get(':id')
  detail(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<ModerationDetail> {
    return this.moderation.detail(staff, id);
  }

  @Post(':id/decide')
  @HttpCode(200)
  decide(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body(new ZodPipe(Decide)) b: { action: ModerationDecisionKind; tab: ModerationTab }): Promise<ModerationResult> {
    return this.moderation.decide(staff, id, b.action, b.tab);
  }

  @Post('decisions/:id/undo')
  @HttpCode(200)
  undo(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string): Promise<{ id: string }> {
    return this.moderation.undo(staff, id);
  }
}
