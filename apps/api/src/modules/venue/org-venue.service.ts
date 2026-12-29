import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { VENUE_LIMITS, type DayHours, type OrgVenuePatch, type OrgVenueProfile } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { venueRating } from '../reviews/org-reviews.service';

const DEFAULT_HOURS: DayHours[] = Array.from({ length: 7 }, () => ({ open: true, from: '18:00', to: '02:00' }));

@Injectable()
export class OrgVenueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async get(venueId: string): Promise<OrgVenueProfile> {
    const v = await this.prisma.venue.findUnique({
      where: { id: venueId },
      include: { photos: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] } },
    });
    if (!v) throw new NotFoundException('Заведение не найдено');
    // TODO: «на карте» — когда заполнена геоточка
    const onMap = v.status === 'active';
    const { rating, count } = await venueRating(this.prisma, venueId);
    return {
      id: v.id,
      name: v.name,
      address: v.address,
      capacity: v.capacity,
      description: v.description,
      avgCheck: v.avgCheck,
      ageLimit: v.ageLimit,
      features: v.features,
      hours: Array.isArray(v.hours) && v.hours.length === 7 ? (v.hours as unknown as DayHours[]) : DEFAULT_HOURS,
      entranceHint: v.entranceHint,
      phone: v.phone,
      website: v.link,
      telegram: v.telegram,
      instagram: v.instagram,
      vk: v.vk,
      coverUrl: this.storage.url(v.coverKey),
      logoUrl: this.storage.url(v.logoKey),
      photos: v.photos.map((p) => ({ id: p.id, url: this.storage.url(p.key) })),
      rating,
      reviews: count,
      onMap,
    };
  }

  async update(actor: OrgPrincipal, patch: OrgVenuePatch): Promise<OrgVenueProfile> {
    const { coverKey, logoKey, hours, website, ...rest } = patch;
    if (coverKey) await this.storage.assertUploaded(`venues/${actor.venueId}`, 'cover', coverKey);
    if (logoKey) await this.storage.assertUploaded(`venues/${actor.venueId}`, 'logo', logoKey);

    const data: Prisma.VenueUpdateInput = {
      ...rest,
      ...(website !== undefined && { link: website }),
      ...(coverKey !== undefined && { coverKey }),
      ...(logoKey !== undefined && { logoKey }),
      ...(hours !== undefined && { hours: hours as unknown as Prisma.InputJsonValue }),
    };
    await this.prisma.venue.update({ where: { id: actor.venueId }, data });
    // TODO: старые обложку и логотип удалять из S3 фоновой задачей
    await this.audit.log(actor, 'venue.update', actor.venueId, { fields: Object.keys(patch) });
    return this.get(actor.venueId);
  }

  async addPhoto(actor: OrgPrincipal, key: string): Promise<OrgVenueProfile> {
    await this.storage.assertUploaded(`venues/${actor.venueId}`, 'photo', key);
    const count = await this.prisma.venuePhoto.count({ where: { venueId: actor.venueId } });
    if (count >= VENUE_LIMITS.photos) throw new BadRequestException(`Можно добавить до ${VENUE_LIMITS.photos} фото`);
    await this.prisma.venuePhoto.create({ data: { venueId: actor.venueId, key, sort: count } });
    await this.audit.log(actor, 'venue.photo.add', actor.venueId);
    return this.get(actor.venueId);
  }

  async removePhoto(actor: OrgPrincipal, id: string): Promise<OrgVenueProfile> {
    const { count } = await this.prisma.venuePhoto.deleteMany({ where: { id, venueId: actor.venueId } });
    if (!count) throw new NotFoundException('Фото не найдено');
    await this.audit.log(actor, 'venue.photo.remove', actor.venueId);
    return this.get(actor.venueId);
  }
}
