/** Гостевое приложение: вход по телефону и Apple ID, регистрация 18+ */

export const APP_CODE_LENGTH = 4;
export const APP_RESEND_SEC = 60;
export const NICK_RE = /^[a-z0-9._]{3,24}$/;
export const APP_MIN_AGE = 18;

export interface AppTokens {
  accessToken: string;
  refreshToken: string;
  /** сек до истечения access-токена */
  expiresIn: number;
}

export interface AppMe {
  id: string;
  name: string;
  nick: string | null;
  avatarUrl: string | null;
  birthDate: string;
  age: number;
  level: number;
  city: string | null;
}

export interface AppPhoneResponse {
  challengeId: string;
  phoneMask: string;
  resendIn: number;
}

export type AppVerifyResponse = { status: 'ok'; tokens: AppTokens; me: AppMe } | { status: 'register'; registerToken: string; phone: string; name: string | null };

export type AppAppleResponse = { status: 'ok'; tokens: AppTokens; me: AppMe } | { status: 'phone_required'; appleToken: string; name: string | null };

export interface AppRegisterInput {
  registerToken: string;
  name: string;
  /** ГГГГ-ММ-ДД */
  birthDate: string;
  nick?: string | null;
}

/** Полных лет на сегодня */
export function ageOf(birth: string | Date, now = new Date()): number {
  const b = typeof birth === 'string' ? new Date(`${birth.slice(0, 10)}T00:00:00Z`) : birth;
  let a = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) a -= 1;
  return a;
}
