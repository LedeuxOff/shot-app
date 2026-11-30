import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgStaffController } from './org-staff.controller';
import { OrgStaffService } from './org-staff.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgStaffController], providers: [OrgStaffService] })
export class StaffModule {}
