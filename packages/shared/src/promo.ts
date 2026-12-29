/** Промокоды: скидка гостю на угощение, Shot Pro заведению, очки рейтинга */
export const PROMO_KINDS = ['gift', 'pro', 'points'] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];
export const PROMO_AUDIENCES = ['all', 'new'] as const;
export type PromoAudience = (typeof PROMO_AUDIENCES)[number];
export type PromoStatus = 'on' | 'off' | 'end';

export const PROMO_KIND_LABEL: Record<PromoKind, string> = { gift: 'Скидка на угощение', pro: 'Shot Pro для заведения', points: 'Очки рейтинга' };
export const PROMO_LIMITS = { code: [4, 20], giftPercent: [5, 90], proMonths: [1, 12], points: [10, 10_000], uses: [1, 1_000_000], perUser: [1, 10] } as const;
/** Латиница и цифры, без похожих символов при генерации */
export const PROMO_CODE_RE = /^[A-Z0-9]{4,20}$/;

/** Что даёт код — одной строкой */
export function promoWhat(kind: PromoKind, value: number, venueName?: string | null): string {
  if (kind === 'gift') return `−${value}% на угощения${venueName ? ` в «${venueName}»` : ''}`;
  if (kind === 'pro') return `Shot Pro бесплатно ${value} ${value === 1 ? 'месяц' : value < 5 ? 'месяца' : 'месяцев'}`;
  return `+${value} очков рейтинга`;
}

export interface PromoRow {
  id: string;
  code: string;
  kind: PromoKind;
  value: number;
  what: string;
  /** для кого — строкой */
  who: string;
  venue: { id: string; name: string } | null;
  audience: PromoAudience;
  perUser: number;
  used: number;
  limit: number;
  until: string;
  status: PromoStatus;
  createdBy: string;
  createdAt: string;
}

export interface PromoList {
  kpis: { active: number; expiringMonth: number; usedMonth: number; usedPrevMonth: number; costMonth: number; newUsersMonth: number };
  items: PromoRow[];
}

export interface PromoInput {
  kind: PromoKind;
  value: number;
  code: string;
  limit: number;
  until: string;
  audience: PromoAudience;
  perUser: number;
  venueId: string | null;
}
