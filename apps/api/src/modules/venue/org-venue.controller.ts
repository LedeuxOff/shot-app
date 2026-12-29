import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AGE_LIMITS, VENUE_FEATURES, VENUE_LIMITS, socialHandle, websiteHost, type OrgVenueProfile, type Social } from '@shot/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod.pipe';
import { CurrentOrg, OrgAuthGuard, RequirePermission } from '../org-auth/org-auth.guard';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { OrgVenueService } from './org-venue.service';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время в формате ЧЧ:ММ');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable();

/** Аккаунт в соцсети: принимаем «@name», «name» и ссылку, храним имя */
const social = (kind: Social, label: string) =>
  z
    .string()
    .trim()
    .max(VENUE_LIMITS.social)
    .transform((s, ctx) => {
      if (!s) return null;
      const h = socialHandle(kind, s);
      if (!h) ctx.addIssue({ code: 'custom', message: `Проверьте ${label}` });
      return h;
    })
    .nullable();

const PatchSchema = z
  .object({
    name: z.string().trim().min(2, 'Введите название').max(VENUE_LIMITS.name),
    capacity: z.number().int().min(5, 'Вместимость — от 5 гостей').max(5000),
    description: optText(VENUE_LIMITS.description),
    avgCheck: optText(VENUE_LIMITS.avgCheck),
    ageLimit: z.number().refine((n) => (AGE_LIMITS as readonly number[]).includes(n), 'Неверный возраст'),
    features: z.array(z.enum(VENUE_FEATURES)).max(VENUE_FEATURES.length).transform((f) => [...new Set(f)]),
    hours: z.array(z.object({ open: z.boolean(), from: time, to: time })).length(7),
    entranceHint: optText(VENUE_LIMITS.entrance),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?[\d\s()-]{10,20})?$/, 'Проверьте телефон')
      .transform((s) => s || null)
      .nullable(),
    website: z
      .string()
      .trim()
      .max(VENUE_LIMITS.link)
      .transform((s, ctx) => {
        if (!s) return null;
        const h = websiteHost(s);
        if (!h) ctx.addIssue({ code: 'custom', message: 'Проверьте адрес сайта' });
        return h;
      })
      .nullable(),
    telegram: social('telegram', 'Telegram'),
    instagram: social('instagram', 'Instagram'),
    vk: social('vk', 'ВКонтакте'),
    coverKey: z.string().max(200).nullable(),
    logoKey: z.string().max(200).nullable(),
  })
  .partial();

/** «Профиль заведения» — то, что гости видят в приложении. Только владелец. */
@Controller('org/venue')
@UseGuards(OrgAuthGuard)
@RequirePermission('team.manage')
export class OrgVenueController {
  constructor(private readonly venue: OrgVenueService) {}

  @Get()
  get(@CurrentOrg() org: OrgPrincipal): Promise<OrgVenueProfile> {
    return this.venue.get(org.venueId);
  }

  @Patch()
  update(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(PatchSchema)) body: z.infer<typeof PatchSchema>): Promise<OrgVenueProfile> {
    return this.venue.update(org, body);
  }

  @Post('photos')
  addPhoto(@CurrentOrg() org: OrgPrincipal, @Body(new ZodPipe(z.object({ key: z.string().max(200) }))) body: { key: string }): Promise<OrgVenueProfile> {
    return this.venue.addPhoto(org, body.key);
  }

  @Delete('photos/:id')
  removePhoto(@CurrentOrg() org: OrgPrincipal, @Param('id') id: string): Promise<OrgVenueProfile> {
    return this.venue.removePhoto(org, id);
  }
}
