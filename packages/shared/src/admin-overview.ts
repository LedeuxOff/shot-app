/** «Обзор» в админке: сводка платформы */
export const ADMIN_RANGES = ['today', 'week', 'month'] as const;
export type AdminRange = (typeof ADMIN_RANGES)[number];

export interface AdminOverviewData {
  range: AdminRange;
  kpis: {
    users: { total: number; added: number };
    checkIns: { n: number; prev: number };
    /** копейки */
    sales: { gross: number; commission: number };
    venues: { active: number; added: number; suspended: number };
  };
  queues: {
    applications: { n: number; overdue: number };
    reports: { n: number; cases: number };
    payoutsFailed: number;
    subsFailed: number;
  };
  /** 14 дней по Москве */
  chart: { date: string; checkIns: number; gifts: number }[];
  alerts: { text: string; sub: string; href: string; tone: 'bad' | 'warn' }[];
  log: { id: string; who: string; whoId: string; what: string; at: string; href: string | null }[];
}
