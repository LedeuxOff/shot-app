export const GiftStatus = {
  PendingPayment: 'pending_payment',
  Paid: 'paid',
  Redeemed: 'redeemed',
  Expired: 'expired',
  Refunded: 'refunded',
} as const;
export type GiftStatus = (typeof GiftStatus)[keyof typeof GiftStatus];

export const VenuePlan = { Basic: 'basic', Pro: 'pro' } as const;
export type VenuePlan = (typeof VenuePlan)[keyof typeof VenuePlan];

export const VenueStatus = {
  Draft: 'draft',
  Review: 'review',
  Active: 'active',
  Suspended: 'suspended',
} as const;
export type VenueStatus = (typeof VenueStatus)[keyof typeof VenueStatus];

/** Деньги храним в копейках (целые числа), чтобы не ловить ошибки округления. */
export type Kopecks = number;

export const formatRub = (kopecks: Kopecks): string =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(kopecks / 100)} ₽`;

/** Курсорная пагинация — единый формат ответа списков API. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
