import type { VenueRole } from './roles';
import type { VenuePlan } from './domain';

/** Контракты входа в кабинет заведения (business.shot-app.ru ↔ /api/v1/org/*). */

export const PASSWORD_MIN_LENGTH = 8;

export type OrgLoginResponse =
  | { status: 'ok'; accessToken: string }
  | { status: 'code_required'; challengeId: string; phoneMask: string };

export interface OrgTokenResponse {
  accessToken: string;
}

export interface OrgMeVenue {
  id: string;
  name: string;
  logoUrl: string | null;
  role: VenueRole;
  plan: VenuePlan;
  memberId: string;
  guestsNow: number;
  /** Окончание логинов сотрудников этого заведения: имя.<loginSuffix> */
  loginSuffix: string | null;
  /** Ограничение от Shot: приостановка (кабинет работает) или бан (любые действия запрещены) */
  restriction: VenueRestriction | null;
}

export interface VenueRestriction {
  kind: 'blocked' | 'banned';
  reason: string;
  /** null — бессрочно */
  until: string | null;
}

/** Код ошибки API, когда заведение забанено: клиенты показывают экран блокировки */
export const VENUE_BANNED = 'VENUE_BANNED';
export const SUPPORT_EMAIL = 'support@shot-app.ru';

export interface OrgMe {
  account: { id: string; name: string; login: string; mustChangePassword: boolean };
  /** Заведение, на которое выписан текущий access-токен */
  venueId: string;
  venues: OrgMeVenue[];
}
