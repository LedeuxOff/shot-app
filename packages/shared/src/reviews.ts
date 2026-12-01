/** Контракты раздела «Отзывы» кабинета (/api/v1/org/reviews) */

export const REVIEW_TABS = ['all', 'unanswered', 'low', 'high'] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];

/** Оценка 0–10. Низкие — 0–4, высокие — 9–10 */
export const REVIEW_LOW_MAX = 4;
export const REVIEW_HIGH_MIN = 9;
export const REVIEW_REPLY_MAX = 1000;
/** Сколько часов после публикации можно править ответ */
export const REVIEW_REPLY_EDIT_HOURS = 24;

export interface OrgReview {
  id: string;
  author: string;
  /** Визитов гостя в заведение (по чек-инам) */
  visits: number;
  score: number;
  text: string | null;
  createdAt: string;
  visitedAt: string | null;
  reply: { text: string; at: string; by: string | null; editable: boolean } | null;
  reported: boolean;
}

export interface OrgReviewSummary {
  rating: number | null;
  /** Изменение среднего за 30 дней; null — не с чем сравнить */
  ratingDelta: number | null;
  total: number;
  /** 9–10, 7–8, 5–6, 3–4, 0–2 */
  distribution: [number, number, number, number, number];
  unanswered: number;
  /** Среднее время ответа за 90 дней, минуты */
  avgReplyMinutes: number | null;
  tabs: Record<ReviewTab, number>;
}
