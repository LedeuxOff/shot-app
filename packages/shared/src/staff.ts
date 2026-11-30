import type { VenueRole } from './roles';

/** Контракты раздела «Сотрудники» кабинета (/api/v1/org/staff) */

/** active — уже вошёл и сменил пароль; invited — ещё на временном пароле; disabled — доступ отключён */
export type StaffStatus = 'active' | 'invited' | 'disabled';

export interface OrgStaffMember {
  /** id членства в заведении */
  id: string;
  name: string;
  login: string;
  phone: string | null;
  role: VenueRole;
  status: StaffStatus;
  lastSeenAt: string | null;
  qrToday: number;
  since: string;
  isSelf: boolean;
  /** Учётка владельца: сбросить пароль и отключить её может только поддержка Shot */
  isOwnerAccount: boolean;
}

export interface OrgStaffLogEntry {
  at: string;
  text: string;
}

export interface OrgStaffDetail extends OrgStaffMember {
  stats: { qr30d: number; actions30d: number };
  log: OrgStaffLogEntry[];
}

export interface OrgStaffInput {
  name: string;
  phone?: string | null;
  role: VenueRole;
}

/** Временный пароль показывается один раз — после создания или сброса */
export interface OrgStaffWithPassword {
  member: OrgStaffMember;
  tempPassword: string;
}

export const STAFF_NAME_MAX = 60;
