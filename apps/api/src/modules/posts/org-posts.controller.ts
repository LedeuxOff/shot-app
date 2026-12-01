import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { POST_FILTERS, type OrgPostDetail, type OrgPostList, type OrgStory } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgPostsService } from './org-posts.service';

const ListSchema = z.object({ filter: z.enum(POST_FILTERS).default('all'), cursor: z.string().max(200).optional() });

/** «Публикации»: просмотр и статистика (выкладывают из мобильного приложения) */
@Controller('org/posts')
@UseGuards(OrgAuthGuard)
@RequirePermission('content.publish')
export class OrgPostsController {
  constructor(private readonly posts: OrgPostsService) {}

  @Get('stories')
  stories(@CurrentOrg() org: OrgPrincipal): Promise<OrgStory[]> {
    return this.posts.stories(org.venueId);
  }

  @Get()
  list(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(ListSchema)) q: z.infer<typeof ListSchema>): Promise<OrgPostList> {
    return this.posts.list(org.venueId, q.filter, q.cursor);
  }

  @Get(':id')
  detail(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgPostDetail> {
    return this.posts.detail(org.venueId, id);
  }
}
