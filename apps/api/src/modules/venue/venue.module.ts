import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgVenueController } from './org-venue.controller';
import { OrgVenueService } from './org-venue.service';
import { UploadsController } from './uploads.controller';

@Module({ imports: [OrgAuthModule], controllers: [OrgVenueController, UploadsController], providers: [OrgVenueService] })
export class VenueModule {}
