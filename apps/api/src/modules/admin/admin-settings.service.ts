import { Injectable, NotFoundException } from '@nestjs/common';
import {
  OVERRIDABLE_SETTINGS,
  type AdminOverride,
  type AdminSettings,
  type OverridableSetting,
  type PlatformSettings,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

@Injectable()
export class AdminSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: StaffAuditService,
  ) {}

  async get(): Promise<AdminSettings> {
    const [values, row] = await Promise.all([this.settings.platform(), this.prisma.platformSettings.findUnique({ where: { id: 1 } })]);
    const by = row?.updatedBy ? await this.prisma.staffAccount.findUnique({ where: { id: row.updatedBy }, select: { name: true } }) : null;
    return { values, updatedAt: row?.updatedAt.toISOString() ?? null, updatedBy: by?.name ?? null };
  }

  async save(staff: StaffPrincipal, values: Partial<PlatformSettings>): Promise<AdminSettings> {
    const before = await this.settings.platform();
    await this.settings.save(values, staff.id);
    const changes = (Object.keys(values) as (keyof PlatformSettings)[])
      .filter((k) => values[k] !== before[k])
      .map((k) => ({ key: k, from: before[k], to: values[k] }));
    if (changes.length) await this.audit.log(staff, 'settings.update', { type: 'settings', id: 'platform' }, { changes });
    return this.get();
  }

  async overrides(): Promise<AdminOverride[]> {
    const rows = await this.prisma.venueOverride.findMany({ include: { venue: { select: { name: true } } }, orderBy: { updatedAt: 'desc' } });
    const staff = await this.prisma.staffAccount.findMany({
      where: { id: { in: rows.map((r) => r.updatedBy).filter((x): x is string => Boolean(x)) } },
      select: { id: true, name: true },
    });
    const names = new Map(staff.map((s) => [s.id, s.name]));
    return rows.map((r) => ({
      venueId: r.venueId,
      venueName: r.venue.name,
      values: pickOverridable(r.values as Partial<PlatformSettings>),
      until: r.until?.toISOString() ?? null,
      note: r.note,
      updatedBy: r.updatedBy ? (names.get(r.updatedBy) ?? null) : null,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async setOverride(staff: StaffPrincipal, venueId: string, input: { values: Partial<Record<OverridableSetting, number>>; until: string | null; note: string | null }) {
    const venue = await this.prisma.venue.findUnique({ where: { id: venueId }, select: { name: true } });
    if (!venue) throw new NotFoundException('Заведение не найдено');
    const data = { values: pickOverridable(input.values), until: input.until ? new Date(input.until) : null, note: input.note?.trim() || null, updatedBy: staff.id };
    await this.prisma.venueOverride.upsert({ where: { venueId }, update: data, create: { ...data, venueId } });
    await this.audit.log(staff, 'override.set', { type: 'venue', id: venueId }, { venue: venue.name, values: data.values, until: input.until });
    return this.overrides();
  }

  async removeOverride(staff: StaffPrincipal, venueId: string) {
    const row = await this.prisma.venueOverride.findUnique({ where: { venueId }, include: { venue: { select: { name: true } } } });
    if (!row) throw new NotFoundException('Условий для заведения нет');
    await this.prisma.venueOverride.delete({ where: { venueId } });
    await this.audit.log(staff, 'override.remove', { type: 'venue', id: venueId }, { venue: row.venue.name });
    return this.overrides();
  }

  /** Поиск заведения для «+ Добавить заведение» */
  async searchVenues(q: string) {
    return this.prisma.venue.findMany({
      where: { name: { contains: q, mode: 'insensitive' }, status: 'active' },
      select: { id: true, name: true, address: true },
      take: 10,
      orderBy: { name: 'asc' },
    });
  }
}

const pickOverridable = (v: Partial<PlatformSettings> | Partial<Record<OverridableSetting, number>>) =>
  Object.fromEntries(
    OVERRIDABLE_SETTINGS.filter((k) => typeof v[k] === 'number').map((k) => [k, v[k] as number]),
  ) as Partial<Pick<PlatformSettings, OverridableSetting>>;
