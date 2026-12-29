import type { StaffRole } from './roles';
import type { OverridableSetting, PlatformSettings } from './settings';
import type { Application, ApplicationStatus } from './applications';

/** Контракты админ-панели Shot (admin.shot-app.ru → /api/v1/admin/*) */

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  superadmin: 'Суперадмин',
  moderator: 'Модератор',
  support: 'Поддержка',
  finance: 'Финансы',
};

/** Кто может принимать решения по заявкам */
export const CAN_REVIEW_APPLICATIONS: readonly StaffRole[] = ['superadmin', 'moderator'];

/** Вход: пароль → код из приложения-аутентификатора. Если 2FA ещё не настроена — сначала привязка */
export type AdminLoginResponse =
  /** Локальная разработка с ADMIN_2FA=off — сразу вошли */
  | { status: 'ok'; accessToken: string }
  | { status: 'totp'; challengeId: string }
  | { status: 'enroll'; challengeId: string; secret: string; otpauthUrl: string };

export interface AdminMe {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  /** Вошёл по временному паролю — сначала задать свой */
  mustChangePassword: boolean;
}

/* ── Настройки ── */

/** Кто может менять настройки платформы и индивидуальные условия */
export const CAN_EDIT_SETTINGS: readonly StaffRole[] = ['superadmin', 'finance'];

export interface AdminSettings {
  values: PlatformSettings;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AdminOverride {
  venueId: string;
  venueName: string;
  values: Partial<Pick<PlatformSettings, OverridableSetting>>;
  until: string | null;
  note: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

/* ── Команда Shot ── */

export interface AdminTeamMember {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  totpEnabled: boolean;
  invited: boolean;
  disabled: boolean;
  lastSeenAt: string | null;
  lastIp: string | null;
  isSelf: boolean;
}

export const TEAM_LOG_KINDS = ['all', 'money', 'mod', 'access'] as const;
export type TeamLogKind = (typeof TEAM_LOG_KINDS)[number];

export interface AdminLogEntry {
  id: string;
  at: string;
  staff: { id: string; name: string };
  text: string;
  kind: Exclude<TeamLogKind, 'all'>;
}

/** Матрица прав ролей — для раздела «Команда Shot» (сверено с проверками в API) */
export const STAFF_PERMISSIONS: [string, Record<StaffRole, boolean>][] = [
  ['Заявки заведений', { superadmin: true, moderator: true, support: false, finance: false }],
  ['Модерация контента', { superadmin: true, moderator: true, support: true, finance: false }],
  ['Настройки и индивидуальные условия', { superadmin: true, moderator: false, support: false, finance: true }],
  ['Возвраты и выплаты', { superadmin: true, moderator: false, support: false, finance: true }],
  ['Команда и роли', { superadmin: true, moderator: false, support: false, finance: false }],
];

export const ADMIN_APPLICATION_TABS = ['new', 'rework', 'approved', 'rejected'] as const;
export type AdminApplicationTab = (typeof ADMIN_APPLICATION_TABS)[number];

/** Автопроверки: ok — прошла, bad — не прошла, warn — требует внимания */
export type CheckState = 'ok' | 'warn' | 'bad';

export interface AdminApplicationRow {
  id: string;
  number: string;
  venueName: string;
  formats: string[];
  address: string;
  legalName: string;
  inn: string;
  status: ApplicationStatus;
  submittedAt: string | null;
  autoChecks: { company: CheckState; account: CheckState; location: CheckState };
  assignee: { id: string; name: string } | null;
}

export interface AdminApplicationList {
  items: AdminApplicationRow[];
  tabs: Record<AdminApplicationTab, number>;
  approvedToday: number;
}

/** Ручные пункты чек-листа модератора */
export const MANUAL_CHECKS = [
  ['photos', 'Фото и обложка подходят', 'вручную'],
  ['menu', 'Меню адекватное, без запрещённого', 'вручную'],
  ['call', 'Позвонили владельцу', 'вручную'],
] as const;
export type ManualCheck = (typeof MANUAL_CHECKS)[number][0];

export interface AdminApplicationDetail extends AdminApplicationRow {
  application: Application;
  manualChecks: ManualCheck[];
  ownerLoginPreview: string;
  reviewer: { name: string; at: string } | null;
  history: { at: string; who: string; text: string }[];
}

export interface AdminApproveResult {
  venueId: string;
  ownerLogin: string;
  /** Учётка владельца уже была (вторая точка сети) — пароль не менялся */
  existingAccount: boolean;
}
