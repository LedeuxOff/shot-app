import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgOverviewController } from './org-overview.controller';
import { OrgOverviewService } from './org-overview.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgOverviewController], providers: [OrgOverviewService] })
export class OverviewModule {}
