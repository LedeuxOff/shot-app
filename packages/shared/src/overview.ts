import type { Kopecks } from './domain';

export const OVERVIEW_RANGES = ['today', 'week', 'month'] as const;
export type OverviewRange = (typeof OVERVIEW_RANGES)[number];

export interface OrgOverview {
  now: { present: number; capacity: number };
  sold: number;
  /** Изменение к прошлому периоду, %; null — сравнивать не с чем */
  soldDelta: number | null;
  /** «к прошлой пятнице», «к прошлой неделе» */
  compareLabel: string;
  /** Деньги — только тем, у кого есть доступ к финансам */
  money: { gross: Kopecks; net: Kopecks; commissionPercent: number } | null;
  /** Ждут погашения прямо сейчас */
  waiting: number;
  rating: number | null;
  reviews: number;
  unanswered: number;
  /** Гости по часам сегодня; fact = null — час ещё не наступил */
  hours: { hour: string; fact: number | null; ref: number }[];
  currentHour: string | null;
  /** «как в прошлую пятницу» */
  refLabel: string;
  recent: { id: string; time: string; item: string; from: string; to: string; amount: Kopecks; status: 'paid' | 'redeemed' | 'expired' | 'refunded' }[];
  top: { name: string; count: number }[];
  nextEvent: { id: string; title: string; when: string; going: number } | null;
  lastReview: { author: string; score: number; text: string } | null;
}
