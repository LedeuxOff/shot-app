import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { AuditModule } from '../audit/audit.module';
import { OrgBookingsController } from './org-bookings.controller';
import { OrgBookingsService } from './org-bookings.service';

@Module({ imports: [OrgAuthModule, AuditModule], controllers: [OrgBookingsController], providers: [OrgBookingsService] })
export class BookingsModule {}
