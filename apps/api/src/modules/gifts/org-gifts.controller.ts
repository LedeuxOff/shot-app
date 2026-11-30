import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ORG_GIFT_TABS, type OrgGift, type OrgGiftStats, type Page } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgGiftsService } from './org-gifts.service';

const ListSchema = z.object({
  tab: z.enum(ORG_GIFT_TABS).default('all'),
  q: z.string().trim().max(64).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const LookupSchema = z
  .object({
    qr: z.string().trim().min(1).max(200).optional(),
    code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр').optional(),
  })
  .refine((d) => d.qr || d.code, 'Отсканируйте QR или введите код');

/** «Угощения и QR»: всё, что нужно бармену у стойки */
@Controller('org/gifts')
@UseGuards(OrgAuthGuard)
@RequirePermission('qr.redeem')
export class OrgGiftsController {
  constructor(private readonly gifts: OrgGiftsService) {}

  @Get('stats')
  stats(@CurrentOrg() org: OrgPrincipal): Promise<OrgGiftStats> {
    return this.gifts.stats(org.venueId);
  }

  @Get()
  list(@CurrentOrg() org: OrgPrincipal, @Query(new ZodPipe(ListSchema)) query: z.infer<typeof ListSchema>): Promise<Page<OrgGift>> {
    return this.gifts.list(org.venueId, query);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="shot-gifts.csv"')
  export(@CurrentOrg() org: OrgPrincipal): Promise<string> {
    return this.gifts.exportCsv(org.venueId);
  }

  @Post('lookup')
  @HttpCode(200)
  lookup(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(LookupSchema)) body: z.infer<typeof LookupSchema>): Promise<OrgGift> {
    return this.gifts.lookup(org, body);
  }

  @Post(':id/redeem')
  @HttpCode(200)
  redeem(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgGift> {
    return this.gifts.redeem(org, id);
  }
}
