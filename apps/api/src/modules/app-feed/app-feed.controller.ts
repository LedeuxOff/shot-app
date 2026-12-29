import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  APP_MEDIA_TYPES,
  OVERLAYS_MAX,
  OVERLAY_ALIGNS,
  OVERLAY_STYLES,
  CAPTION_MAX,
  COMMENT_MAX,
  FEED_TABS,
  POST_AUDIENCES,
  POST_MAX_PHOTOS,
  type AppMediaType,
  type ComposeInfo,
  type CreatePostInput,
  type FeedComment,
  type FeedPage,
  type FeedPost,
  type FeedTab,
  type FriendsOut,
  type PlacesResponse,
  type PostComments,
  type StoryOwner,
  type StoryRing,
  type UploadTicket,
} from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { AppAuthGuard, CurrentUser, type AppPrincipal } from '../app-auth/app-auth.guard';
import { AppFeedService } from './app-feed.service';

const Id = new ZodPipe(z.string().min(5).max(40));
const Key = z.string().min(5).max(300);
const Frac = z.number().min(-0.5).max(1.5);
const Overlay = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    text: z.string().trim().min(1).max(300),
    x: Frac,
    y: Frac,
    w: z.number().min(0.1).max(1.2),
    rot: z.number().min(-720).max(720),
    size: z.number().min(0.02).max(0.3),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    style: z.enum(OVERLAY_STYLES),
    align: z.enum(OVERLAY_ALIGNS),
  }),
  z.object({ type: z.literal('place'), x: Frac, y: Frac, rot: z.number().min(-720).max(720), scale: z.number().min(0.4).max(3) }),
]);

@Controller('app')
@UseGuards(AppAuthGuard)
export class AppFeedController {
  constructor(private readonly feed: AppFeedService) {}

  @Get('feed')
  list(@CurrentUser() u: AppPrincipal, @Query(new ZodPipe(z.object({ tab: z.enum(FEED_TABS).default('popular'), cursor: z.string().max(200).optional() }))) q: { tab: FeedTab; cursor?: string }): Promise<FeedPage> {
    return this.feed.feed(u.userId, q.tab, q.cursor);
  }

  @Get('feed/friends-out')
  friendsOut(@CurrentUser() u: AppPrincipal, @Query(new ZodPipe(z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() }))) q: { lat?: number; lng?: number }): Promise<FriendsOut> {
    return this.feed.friendsOut(u.userId, q.lat, q.lng);
  }

  @Get('stories')
  rings(@CurrentUser() u: AppPrincipal): Promise<StoryRing[]> {
    return this.feed.storyRings(u.userId);
  }

  @Get('stories/:type/:id')
  stories(@CurrentUser() u: AppPrincipal, @Param('type', new ZodPipe(z.enum(['venue', 'user']))) type: 'venue' | 'user', @Param('id', Id) id: string): Promise<StoryOwner> {
    return this.feed.stories(u.userId, type, id);
  }

  @Get('venues/places')
  places(
    @CurrentUser() u: AppPrincipal,
    @Query(new ZodPipe(z.object({ q: z.string().trim().max(60).default(''), lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() }))) q: { q: string; lat?: number; lng?: number },
  ): Promise<PlacesResponse> {
    return this.feed.places(u.userId, q.q, q.lat, q.lng);
  }

  @Get('posts/compose')
  compose(@CurrentUser() u: AppPrincipal): Promise<ComposeInfo> {
    return this.feed.compose(u.userId);
  }

  @Post('media/upload')
  @HttpCode(200)
  upload(@CurrentUser() u: AppPrincipal, @Body(new ZodPipe(z.object({ contentType: z.enum(APP_MEDIA_TYPES), size: z.number().int().min(1) }))) b: { contentType: AppMediaType; size: number }): Promise<UploadTicket> {
    return this.feed.mediaUpload(u.userId, b.contentType, b.size);
  }

  @Post('posts')
  @HttpCode(200)
  create(
    @CurrentUser() u: AppPrincipal,
    @Body(
      new ZodPipe(
        z.object({
          kind: z.enum(['post', 'story']),
          media: z.array(z.object({ key: Key, type: z.enum(['photo', 'video']), previewKey: Key.nullish() })).min(1, 'Выберите фото или видео').max(POST_MAX_PHOTOS),
          durationSec: z.number().int().min(0).max(600).nullish(),
          caption: z.string().max(CAPTION_MAX).nullish(),
          venueId: z.string().min(5).max(40).nullish(),
          overlays: z.array(Overlay).max(OVERLAYS_MAX).nullish(),
          withPlace: z.boolean().default(false),
          audience: z.enum(POST_AUDIENCES).default('everyone'),
        }),
      ),
    )
    b: CreatePostInput,
  ): Promise<{ id: string }> {
    return this.feed.create(u.userId, b);
  }

  @Get('posts/:id')
  post(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string): Promise<FeedPost> {
    return this.feed.post(u.userId, id);
  }

  @Delete('posts/:id')
  remove(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.remove(u.userId, id);
  }

  @Post('posts/:id/like')
  @HttpCode(200)
  like(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.like(u.userId, id, true);
  }

  @Delete('posts/:id/like')
  unlike(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.like(u.userId, id, false);
  }

  @Post('posts/:id/save')
  @HttpCode(200)
  save(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.save(u.userId, id, true);
  }

  @Delete('posts/:id/save')
  unsave(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.save(u.userId, id, false);
  }

  @Post('posts/:id/view')
  @HttpCode(200)
  view(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.view(u.userId, id);
  }

  @Get('posts/:id/comments')
  comments(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string): Promise<PostComments> {
    return this.feed.comments(u.userId, id);
  }

  @Post('posts/:id/comments')
  @HttpCode(200)
  addComment(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string, @Body(new ZodPipe(z.object({ text: z.string().trim().min(1, 'Напишите комментарий').max(COMMENT_MAX), parentId: z.string().max(40).nullish() }))) b: { text: string; parentId?: string | null }): Promise<FeedComment> {
    return this.feed.addComment(u.userId, id, b.text, b.parentId);
  }

  @Delete('comments/:id')
  removeComment(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.removeComment(u.userId, id);
  }

  @Post('users/:id/follow')
  @HttpCode(200)
  followUser(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.followUser(u.userId, id, true);
  }

  @Delete('users/:id/follow')
  unfollowUser(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.followUser(u.userId, id, false);
  }

  @Post('venues/:id/follow')
  @HttpCode(200)
  followVenue(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.followVenue(u.userId, id, true);
  }

  @Delete('venues/:id/follow')
  unfollowVenue(@CurrentUser() u: AppPrincipal, @Param('id', Id) id: string) {
    return this.feed.followVenue(u.userId, id, false);
  }
}
