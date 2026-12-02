import type { Kopecks } from './domain';

/** Как часто заведение получает деньги: Pro — каждый день, базовый — раз в неделю по понедельникам */
export type PayoutSchedule = 'daily' | 'weekly';
export type PayoutStatus = 'planned' | 'processing' | 'paid' | 'failed';

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  planned: 'Запланировано',
  processing: 'В обработке',
  paid: 'Выплачено',
  failed: 'Ошибка',
};

export interface FinanceMonth {
  /** «2026-11» */
  key: string;
  label: string;
}

export interface FinanceSummary {
  months: FinanceMonth[];
  month: string;
  schedule: PayoutSchedule;
  /** Ближайшая выплата: накопленное с последней выплаты. date — «2026-12-02» */
  next: { date: string; amount: Kopecks } | null;
  gross: Kopecks;
  count: number;
  commission: Kopecks;
  commissionPercent: number;
  /** Сколько была бы комиссия на другом тарифе (на базовом — для Pro, и наоборот) */
  commissionOtherPlan: Kopecks;
  otherPlanPercent: number;
  /** Возвраты гостям — полная сумма, и сколько угощений */
  refunds: Kopecks;
  refundsCount: number;
  /** По рабочим суткам месяца: продажи минус комиссия и комиссия */
  days: { date: string; net: Kopecks; commission: Kopecks }[];
}

export interface FinancePayout {
  id: string;
  /** Дата выплаты */
  date: string;
  periodFrom: string;
  periodTo: string;
  gross: Kopecks;
  commission: Kopecks;
  refunds: Kopecks;
  net: Kopecks;
  status: PayoutStatus;
}

export interface FinanceRequisites {
  legalName: string;
  inn: string;
  ogrn: string;
  bik: string;
  /** Полный номер — только владельцу; в остальных местах маска */
  account: string;
  verified: boolean;
  offerAcceptedAt: string;
  canEdit: boolean;
}

export interface FinanceDocument {
  kind: 'offer' | 'statement';
  title: string;
  meta: string;
  /** Для детализации — месяц, CSV выгружается из API */
  month?: string;
}
