import type { StaffRole } from './roles';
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
  | { status: 'totp'; challengeId: string }
  | { status: 'enroll'; challengeId: string; secret: string; otpauthUrl: string };

export interface AdminMe {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
}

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
