import type { StaffRole } from './roles';
import type { Kopecks } from './domain';

export const ADMIN_USER_TABS = ['all', 'flag', 'age', 'ban'] as const;
export type AdminUserTab = (typeof ADMIN_USER_TABS)[number];

/** Причины жалоб и блокировок — одни и те же коды в приложении и админке */
export const REPORT_REASONS = ['abuse', 'spam', 'violence', 'minor', 'fraud', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  abuse: 'Оскорбления',
  spam: 'Спам',
  violence: 'Насилие',
  minor: 'Младше 18',
  fraud: 'Мошенничество',
  other: 'Другое',
};

/** Сроки блокировки в днях; null — навсегда */
export const USER_BAN_TERMS = [1, 7, 30, null] as const;

/** Предупредить может любой, кто разбирает жалобы; блокировать — модерация; телефон целиком — суперадмин и поддержка */
export const CAN_WARN_USERS: readonly StaffRole[] = ['superadmin', 'moderator', 'support'];
export const CAN_BAN_USERS: readonly StaffRole[] = ['superadmin', 'moderator'];
export const CAN_SEE_PHONE: readonly StaffRole[] = ['superadmin', 'support'];

export type AdminUserState = { label: string; tone: 'ok' | 'warn' | 'bad' };

export interface AdminUserRow {
  id: string;
  name: string;
  age: number;
  nick: string | null;
  registeredAt: string;
  phoneMasked: string;
  level: number;
  checkIns30: number;
  reports30: number;
  state: AdminUserState;
}

export interface AdminUserList {
  counts: Record<AdminUserTab, number>;
  total: number;
  ageVerified: number;
  items: AdminUserRow[];
  /** Сколько нашлось по текущей вкладке и поиску — для пагинации */
  found: number;
}

export interface AdminUser {
  id: string;
  name: string;
  age: number;
  nick: string | null;
  level: number;
  registeredAt: string;
  ageStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  state: AdminUserState;
  ban: { reason: string; until: string | null; at: string } | null;
  kpis: { checkIns30: number; venues30: number; giftsSent: number; giftsSentAmount: Kopecks; giftsReceived: number; giftsRedeemed: number; reports: number; reporters: number };
  reports: { key: string; type: string; title: string; count: number; reasons: string[]; status: 'open' | 'resolved' | 'dismissed'; at: string }[];
  checkIns: { venue: string; at: string }[];
  info: { phoneMasked: string; birthDate: string; auth: string; city: string | null; lastSeenAt: string | null; visibility: string };
  sanctions: { kind: 'warning' | 'ban' | 'unban'; what: string; who: string; at: string }[];
}
