import type { Kopecks } from './domain';

/** Контракты раздела «Угощения и QR» кабинета (/api/v1/org/gifts) */

/** Статус для кабинета: оплаченное, но просроченное угощение показываем как «Сгорел» ещё до фоновой обработки */
export type OrgGiftState = 'waiting' | 'redeemed' | 'expired' | 'refunded';

export const ORG_GIFT_TABS = ['all', 'waiting', 'redeemed', 'expired', 'refunded'] as const;
export type OrgGiftTab = (typeof ORG_GIFT_TABS)[number];

/** Префикс содержимого QR: shot:g:<qrToken> */
export const GIFT_QR_PREFIX = 'shot:g:';
export const GIFT_CODE_LENGTH = 6;

export interface OrgGift {
  id: string;
  item: string;
  quantity: number;
  amount: Kopecks;
  from: string;
  to: string;
  state: OrgGiftState;
  paidAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedBy: string | null;
  refundReason: string | null;
}

export interface OrgGiftStats {
  waiting: { count: number; amount: Kopecks };
  redeemedToday: { count: number; lastAt: string | null };
  expiringToday: { count: number; until: string };
  tabs: Record<OrgGiftTab, number>;
}

export interface OrgGiftLookup {
  qr?: string;
  code?: string;
}
