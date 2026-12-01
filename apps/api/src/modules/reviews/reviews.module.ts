import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgReviewsController } from './org-reviews.controller';
import { OrgReviewsService } from './org-reviews.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgReviewsController], providers: [OrgReviewsService] })
export class ReviewsModule {}
