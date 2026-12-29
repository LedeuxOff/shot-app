import type { StaffRole } from './roles';
import type { Kopecks } from './domain';
import type { PayoutSchedule } from './finance';

export const ADMIN_VENUE_TABS = ['all', 'active', 'blocked', 'banned', 'pro'] as const;
export type AdminVenueTab = (typeof ADMIN_VENUE_TABS)[number];
/** фильтр «Схема зала» в списке заведений */
export const ADMIN_FLOOR_FILTERS = ['all', 'yes', 'no'] as const;
export type AdminFloorFilter = (typeof ADMIN_FLOOR_FILTERS)[number];

/** Приостановить и вернуть — модерация; тариф и комиссия — финансы */
/** Размеры страниц в таблицах админки */
export const PAGE_SIZES = [30, 50, 100] as const;

export const CAN_BLOCK_VENUES: readonly StaffRole[] = ['superadmin', 'moderator'];
export const CAN_EDIT_PLAN: readonly StaffRole[] = ['superadmin', 'finance'];
/** Бан с возвратом денег гостям — только суперадмин */
export const CAN_BAN_VENUES: readonly StaffRole[] = ['superadmin'];

export type AdminVenueState = { label: string; tone: 'ok' | 'warn' | 'bad' | 'acc' };

export interface AdminVenueRow {
  id: string;
  name: string;
  kind: string;
  owner: string;
  logoUrl: string | null;
  plan: 'basic' | 'pro';
  present: number;
  capacity: number;
  hot: boolean;
  sales30: Kopecks;
  rating: number | null;
  reports: number;
  state: AdminVenueState;
  /** столов на схеме зала; 0 — схемы нет */
  floorSeats: number;
  /** схема сохранена (может быть без столов) */
  hasFloor: boolean;
}

export interface AdminVenueList {
  counts: Record<AdminVenueTab, number>;
  items: AdminVenueRow[];
  /** Сколько нашлось по текущей вкладке и поиску — для пагинации */
  found: number;
}

export interface AdminVenue {
  id: string;
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  status: 'pending' | 'active' | 'blocked' | 'banned';
  block: { reason: string; until: string | null } | null;
  ban: { reason: string; until: string | null; at: string; by: string | null; refunded: number; refundedAmount: Kopecks } | null;
  /** Непогашенные угощения — при бане вернутся гостям */
  waiting: { count: number; amount: Kopecks };
  plan: 'basic' | 'pro';
  planUntil: string | null;
  legalName: string | null;
  inn: string | null;
  createdAt: string;
  kpis: {
    sales30: Kopecks;
    salesDelta: number | null;
    commission30: Kopecks;
    refundRate: number;
    refunds30: number;
    gifts30: number;
    checkIns30: number;
    guests30: number;
  };
  profile: { formats: string[]; address: string; capacity: number; hotFrom: number; rating: number | null; reviews: number; posts: number; events: number; floorSeats: number; floors: number };
  staff: { id: string; name: string; login: string; role: 'owner' | 'admin' | 'bartender'; state: AdminVenueState }[];
  tariff: { commissionPercent: number; custom: boolean; schedule: PayoutSchedule; next: { date: string; amount: Kopecks } | null; payoutsStopped: boolean };
  notes: { id: string; author: string; text: string; at: string }[];
  history: { who: string; what: string; at: string }[];
}
