import type { StaffRole } from './roles';
import type { Kopecks } from './domain';

export const MONEY_TABS = ['pay', 'subs', 'payout', 'refund', 'dispute'] as const;
export type MoneyTab = (typeof MONEY_TABS)[number];
export const MONEY_PERIODS = ['today', 'week', 'month'] as const;
export type MoneyPeriod = (typeof MONEY_PERIODS)[number];
export const PAYMENT_STATES = ['all', 'paid', 'redeemed', 'expired', 'refunded'] as const;
export type PaymentStateFilter = (typeof PAYMENT_STATES)[number];

/** Возвраты и повтор выплат — суперадмин и финансы (как в «Правах ролей») */
export const CAN_MOVE_MONEY: readonly StaffRole[] = ['superadmin', 'finance'];

export const REFUND_REASONS = ['expired', 'venue', 'guest', 'dup'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];
export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  expired: 'Подарок сгорел',
  venue: 'Позиция закончилась',
  guest: 'Жалоба гостя',
  dup: 'Двойная оплата',
};

export type PaymentState = 'paid' | 'redeemed' | 'expired' | 'refunded' | 'pending';

export interface MoneySummary {
  provider: string;
  counts: Record<MoneyTab, number>;
  kpis: {
    turnoverToday: Kopecks;
    turnoverDelta: number | null;
    compareLabel: string;
    commissionToday: Kopecks;
    commissionAvgPercent: number | null;
    refundsToday: Kopecks;
    refundsShare: number | null;
    payoutsQueued: number;
    payoutsFailed: number;
  };
}

export interface MoneyPaymentRow {
  id: string;
  number: string;
  at: string;
  who: string;
  venue: { id: string; name: string };
  amount: Kopecks;
  method: string;
  state: PaymentState;
}

export interface MoneyPayments {
  items: MoneyPaymentRow[];
  found: number;
}

export interface MoneyPayment extends MoneyPaymentRow {
  item: string;
  sender: { id: string; handle: string };
  recipient: { id: string; handle: string };
  commission: Kopecks;
  commissionPercent: number;
  refund: { amount: Kopecks; reason: string | null; at: string; by: string | null } | null;
  timeline: { what: string; at: string }[];
  canRefund: boolean;
}

export interface MoneyPayoutRow {
  id: string;
  venue: { id: string; name: string };
  schedule: string;
  periodFrom: string;
  periodTo: string;
  gross: Kopecks;
  net: Kopecks;
  status: 'processing' | 'paid' | 'failed';
  failReason: string | null;
}

export interface MoneyPayouts {
  items: MoneyPayoutRow[];
  found: number;
}

/** Вкладка «Подписки»: Shot Pro заведений (Shot+ гостей появится с приложением) */
export const SUB_KINDS = ['all', 'pro', 'plus'] as const;
export type SubKind = (typeof SUB_KINDS)[number];
export const SUB_STATUS_FILTERS = ['all', 'active', 'trial', 'past_due', 'awaiting_invoice', 'canceled'] as const;
export type SubStatusFilter = (typeof SUB_STATUS_FILTERS)[number];

export interface MoneySubRow {
  venueId: string;
  kind: 'pro';
  name: string;
  logoUrl: string | null;
  period: import('./subscription').ProPeriod;
  /** копейки — цена следующего периода */
  amount: number;
  method: import('./subscription').SubMethod;
  card: string | null;
  status: import('./subscription').SubscriptionStatus;
  autoRenew: boolean;
  periodEnd: string;
  since: string;
}

export interface MoneySubs {
  kpis: { active: number; trial: number; manual: number; revenueMonth: number; paidMonth: number; failedMonth: number; canceledMonth: number };
  items: MoneySubRow[];
  found: number;
}

export interface MoneySub extends MoneySubRow {
  legalName: string | null;
  planUntil: string | null;
  charges: import('./subscription').SubscriptionChargeRow[];
}
