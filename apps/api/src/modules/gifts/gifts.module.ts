import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgGiftsController } from './org-gifts.controller';
import { OrgGiftsService } from './org-gifts.service';

@Module({
  imports: [OrgAuthModule],
  controllers: [OrgGiftsController],
  providers: [OrgGiftsService],
})
export class GiftsModule {}
