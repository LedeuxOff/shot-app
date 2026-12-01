import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgPostsController } from './org-posts.controller';
import { OrgPostsService } from './org-posts.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgPostsController], providers: [OrgPostsService] })
export class PostsModule {}
