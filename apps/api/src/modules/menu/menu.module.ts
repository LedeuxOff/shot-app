import { Module } from '@nestjs/common';
import { OrgAuthModule } from '../org-auth/org-auth.module';
import { OrgMenuController } from './org-menu.controller';
import { OrgMenuService } from './org-menu.service';

@Module({ imports: [OrgAuthModule], controllers: [OrgMenuController], providers: [OrgMenuService] })
export class MenuModule {}
