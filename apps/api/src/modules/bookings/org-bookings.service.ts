import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PRO_REQUIRED, BOOKINGS_NOT_READY, DEFAULT_BOOKING_SETTINGS, bookingsReady, isSeatKind, itemInside, outlineSelfIntersects, type BookingSettings, type BookingSettingsView, type BookingTable, type FloorItem, type FloorPlan, type FloorPlanInput, type FloorPoint } from '@shot/shared';
import type { Prisma, VenueFloor } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';

const prefix = (venueId: string) => `venues/${venueId}`;

@Injectable()
export class OrgBookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  private toDto(f: VenueFloor): FloorPlan {
    return {
      id: f.id,
      name: f.name,
      outline: f.outline as unknown as FloorPoint[],
      items: f.items as unknown as FloorItem[],
      bgKey: f.bgKey,
      bgUrl: this.storage.url(f.bgKey),
      bgOpacity: f.bgOpacity,
    };
  }

  async floors(venueId: string): Promise<FloorPlan[]> {
    const rows = await this.prisma.venueFloor.findMany({ where: { venueId }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((f) => this.toDto(f));
  }

  /** Сохраняем все этажи разом: чего нет в запросе — удаляется */
  async saveFloors(actor: OrgPrincipal, input: FloorPlanInput[]): Promise<FloorPlan[]> {
    const venueId = actor.venueId;
    const venue = await this.prisma.venue.findUnique({ where: { id: venueId }, select: { plan: true } });
    if (venue?.plan !== 'pro') throw new ForbiddenException({ code: PRO_REQUIRED, message: 'Конструктор схемы зала доступен на Shot Pro' });
    input.forEach((f) => {
      if (outlineSelfIntersects(f.outline)) throw new BadRequestException(`«${f.name}»: стены зала пересекаются — поправьте контур`);
      const ids = new Set<string>();
      f.items.forEach((it) => {
        if (ids.has(it.id)) throw new BadRequestException('Повторяется id предмета');
        ids.add(it.id);
      });
    });

    const existing = await this.prisma.venueFloor.findMany({ where: { venueId }, select: { id: true, bgKey: true } });
    const known = new Map(existing.map((f) => [f.id, f.bgKey]));
    for (const f of input) {
      if (f.bgKey && f.bgKey !== known.get(f.id ?? '')) await this.storage.assertUploaded(prefix(venueId), 'floor', f.bgKey);
    }

    const keep = input.map((f) => f.id).filter((id): id is string => !!id && known.has(id));
    await this.prisma.$transaction(async (tx) => {
      await tx.venueFloor.deleteMany({ where: { venueId, id: { notIn: keep } } });
      for (const [sort, f] of input.entries()) {
        const data = {
          name: f.name,
          sort,
          outline: f.outline as unknown as Prisma.InputJsonValue,
          items: f.items as unknown as Prisma.InputJsonValue,
          bgKey: f.bgKey,
          bgOpacity: f.bgOpacity,
        };
        if (f.id && known.has(f.id)) await tx.venueFloor.update({ where: { id: f.id }, data });
        else await tx.venueFloor.create({ data: { ...data, venueId } });
      }
      const seats = input.reduce((n, f) => n + f.items.filter((it) => isSeatKind(it.kind) && itemInside(it, f.outline)).length, 0);
      await tx.venue.update({ where: { id: venueId }, data: { floorSeats: seats } });
    });

    const st = await this.raw(venueId);
    const seats = input.reduce((n, f) => n + f.items.filter((it) => isSeatKind(it.kind) && itemInside(it, f.outline)).length, 0);
    if (st.enabled && !bookingsReady(st, seats, true)) await this.prisma.venueBookingSettings.update({ where: { venueId }, data: { enabled: false } });

    const outside = input.reduce((n, f) => n + f.items.filter((it) => !itemInside(it, f.outline)).length, 0);
    await this.audit.log(actor, 'floors.save', venueId, { floors: input.length, items: input.reduce((n, f) => n + f.items.length, 0), outside });
    return this.floors(venueId);
  }

  private async raw(venueId: string): Promise<BookingSettings> {
    const s = await this.prisma.venueBookingSettings.findUnique({ where: { venueId } });
    if (!s) return { ...DEFAULT_BOOKING_SETTINGS };
    return {
      enabled: s.enabled,
      durationMin: s.durationMin,
      holdMin: s.holdMin,
      confirm: s.confirm === 'auto' ? 'auto' : 'manual',
      freeCancelHours: s.freeCancelHours,
      source: s.source === 'list' ? 'list' : 'plan',
      tables: ((s.tables as unknown as BookingTable[]) ?? []).map((t) => ({ ...t, count: t.count ?? 1 })),
    };
  }

  private async plan(venueId: string) {
    const [v, floors] = await Promise.all([
      this.prisma.venue.findUnique({ where: { id: venueId }, select: { floorSeats: true, plan: true } }),
      this.prisma.venueFloor.count({ where: { venueId } }),
    ]);
    return { planSeats: v?.floorSeats ?? 0, planFloors: floors, pro: v?.plan === 'pro' };
  }

  async settings(venueId: string): Promise<BookingSettingsView> {
    const [s, p] = await Promise.all([this.raw(venueId), this.plan(venueId)]);
    return { ...s, ...p };
  }

  async saveSettings(actor: OrgPrincipal, patch: Partial<BookingSettings>): Promise<BookingSettingsView> {
    const [cur, p] = await Promise.all([this.raw(actor.venueId), this.plan(actor.venueId)]);
    const next = { ...cur, ...patch };
    // без столов брони не включаем; если столы пропали — выключаем
    if (!bookingsReady(next, p.planSeats, p.pro)) {
      if (patch.enabled) throw new BadRequestException(BOOKINGS_NOT_READY);
      next.enabled = false;
    }
    const data = { ...next, tables: next.tables as unknown as Prisma.InputJsonValue };
    await this.prisma.venueBookingSettings.upsert({ where: { venueId: actor.venueId }, create: { venueId: actor.venueId, ...data }, update: data });
    const { tables, ...rest } = patch;
    await this.audit.log(actor, 'bookings.settings', actor.venueId, { ...rest, ...(tables ? { tables: tables.length } : {}) } as Prisma.InputJsonValue);
    return { ...next, ...p };
  }
}
