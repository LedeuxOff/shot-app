import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { AppFeedController } from './app-feed.controller';
import { AppFeedService } from './app-feed.service';
import { AppVenuesController } from './app-venues.controller';
import { AppVenuesService } from './app-venues.service';
import { PresenceService } from './presence.service';

@Module({
  imports: [StorageModule],
  // порядок важен: app/venues/places объявлен в AppFeedController и должен совпасть раньше app/venues/:id
  controllers: [AppFeedController, AppVenuesController],
  providers: [AppFeedService, AppVenuesService, PresenceService],
})
export class AppFeedModule {}
