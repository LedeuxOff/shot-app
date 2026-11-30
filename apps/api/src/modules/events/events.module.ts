import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgEventsController } from './org-events.controller';
import { OrgEventsService } from './org-events.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgEventsController], providers: [OrgEventsService] })
export class EventsModule {}
