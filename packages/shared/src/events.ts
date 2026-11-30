import type { Kopecks } from './domain';

/** Контракты раздела «События» кабинета (/api/v1/org/events) */

export const EVENT_ENTRIES = ['free', 'paid', 'deposit'] as const;
export type EventEntry = (typeof EVENT_ENTRIES)[number];
export const EVENT_ENTRY_LABEL: Record<EventEntry, string> = { free: 'Свободный', paid: 'Платный', deposit: 'Депозит' };

export const EVENT_TABS = ['upcoming', 'past', 'drafts'] as const;
export type EventTab = (typeof EVENT_TABS)[number];

export type EventState = 'draft' | 'upcoming' | 'live' | 'past' | 'cancelled';

export const EVENT_LIMITS = { title: 100, description: 2000, maxPriceRub: 100_000, pushesPerMonthPro: 8, pushHoursBefore: 3 } as const;

export interface OrgEvent {
  id: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  /** Дата и время в часовом поясе заведения: «2026-12-04», «23:00» */
  date: string;
  start: string;
  end: string;
  startsAt: string;
  endsAt: string;
  entry: EventEntry;
  entryPrice: Kopecks | null;
  state: EventState;
  pushToFollowers: boolean;
  going: number;
  views: number;
  /** Сколько гостей отметились (чек-ин) во время события — для прошедших */
  attended: number | null;
}

export interface OrgEventList {
  items: OrgEvent[];
  tabs: Record<EventTab, number>;
  /** Пуши подписчикам: лимит Pro на месяц; null — тариф без пушей */
  push: { used: number; limit: number } | null;
}

export interface OrgEventInput {
  title: string;
  description?: string | null;
  date: string;
  start: string;
  end: string;
  entry: EventEntry;
  entryPrice?: Kopecks | null;
  pushToFollowers?: boolean;
  /** ключ из /org/uploads (kind=event); null — убрать обложку */
  coverKey?: string | null;
  publish: boolean;
}
