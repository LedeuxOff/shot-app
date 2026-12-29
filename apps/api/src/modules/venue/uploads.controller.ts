import { Body, Controller, ForbiddenException, Post, UseGuards } from '@nestjs/common';
import { UPLOAD_KINDS, UPLOAD_MAX_BYTES, UPLOAD_TYPES, VENUE_ROLE_PERMISSIONS, type UploadTicket } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { RateLimitService } from '../../common/rate-limit.service';
import { CurrentOrg, OrgAuthGuard } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { StorageService } from '../storage/storage.service';

const UploadSchema = z.object({
  kind: z.enum(UPLOAD_KINDS),
  contentType: z.enum(UPLOAD_TYPES, { message: 'Подойдут JPG, PNG или WebP' }),
  size: z
    .number()
    .int()
    .min(1)
    .max(UPLOAD_MAX_BYTES, `Файл больше ${UPLOAD_MAX_BYTES / 1024 / 1024} МБ`),
});

/** Ссылка для прямой загрузки файла в хранилище */
@Controller('org/uploads')
@UseGuards(OrgAuthGuard)
export class UploadsController {
  constructor(
    private readonly storage: StorageService,
    private readonly limits: RateLimitService,
  ) {}

  @Post()
  async create(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(UploadSchema)) body: z.infer<typeof UploadSchema>): Promise<UploadTicket> {
    const needed = body.kind === 'menu' || body.kind === 'event' || body.kind === 'floor' ? 'menu.manage' : 'team.manage';
    if (!VENUE_ROLE_PERMISSIONS[org.role].includes(needed)) throw new ForbiddenException('Недостаточно прав');
    await this.limits.hit(`upload:${org.memberId}`, 60, 3600);
    return this.storage.presign(`venues/${org.venueId}`, body.kind, body.contentType, body.size);
  }
}
