/** Shot Pro для заведений: подписка, списания, тариф */

export const PRO_PERIODS = ['month', 'year'] as const;
export type ProPeriod = (typeof PRO_PERIODS)[number];
export const PRO_METHODS = ['card', 'invoice'] as const;
export type ProMethod = (typeof PRO_METHODS)[number];
/** manual — Pro выдан командой Shot, без оплаты */
export type SubMethod = ProMethod | 'manual';
/** «бессрочный» Pro: окончание дальше этой даты не показываем */
export const PRO_FOREVER = '2100-01-01T00:00:00.000Z';

/** trial — бесплатный период; past_due — списание не прошло, Pro держим 3 дня; awaiting_invoice — ждём оплату счёта */
export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'canceled' | 'awaiting_invoice';
export const PRO_GRACE_DAYS = 3;
export const PRO_REQUIRED = 'PRO_REQUIRED';

export interface SubscriptionChargeRow {
  id: string;
  at: string;
  period: ProPeriod;
  method: SubMethod;
  /** копейки */
  amount: number;
  status: 'paid' | 'failed' | 'pending' | 'refunded';
  note: string | null;
  invoiceNumber: string | null;
}

export interface TariffView {
  plan: 'basic' | 'pro';
  planUntil: string | null;
  /** копейки */
  prices: Record<ProPeriod, number>;
  trialDays: number;
  trialAvailable: boolean;
  commission: { base: number; pro: number };
  /** продажи за 30 дней и сколько сэкономили бы на Pro (или сэкономили), копейки */
  savings: { sales30: number; saved: number };
  subscription: {
    period: ProPeriod;
    nextPeriod: ProPeriod | null;
    method: ProMethod;
    status: SubscriptionStatus;
    autoRenew: boolean;
    periodEnd: string;
    card: { brand: string; last4: string } | null;
    nextCharge: { date: string; amount: number } | null;
  } | null;
  /** Pro выдан командой Shot вручную, без подписки */
  manual: boolean;
  legalName: string | null;
  charges: SubscriptionChargeRow[];
}

export const PRO_PERIOD_LABEL: Record<ProPeriod, string> = { month: 'месяц', year: 'год' };
