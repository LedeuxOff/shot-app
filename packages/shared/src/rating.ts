/** Рейтинг гостей: очки за действия, задания дня, ранги, защита от накруток */

export const RATING_ACTIONS = ['checkin', 'review', 'gift', 'video', 'story'] as const;
export type RatingAction = (typeof RATING_ACTIONS)[number];
export const RATING_ACTION_LABEL: Record<RatingAction, [string, string]> = {
  checkin: ['Чек-ин в заведении', 'засчитывается раз в сутки на заведение'],
  review: ['Отзыв', 'только после чек-ина'],
  gift: ['Угостить через приложение', 'оплаченный подарок'],
  video: ['Видео', 'из заведения, от 5 сек'],
  story: ['Сторис', 'из заведения'],
};

export const QUEST_KEYS = ['checkin_any', 'gift_friend', 'story_venue', 'review', 'new_place', 'event'] as const;
export type QuestKey = (typeof QUEST_KEYS)[number];
export const QUEST_LABEL: Record<QuestKey, [string, string]> = {
  checkin_any: ['Отметься в заведении', 'любом'],
  gift_friend: ['Угости друга через приложение', ''],
  story_venue: ['Сторис из заведения', ''],
  review: ['Оставь отзыв', 'после чек-ина'],
  new_place: ['Отметься в новом месте', 'где ещё не был'],
  event: ['Сходи на событие', 'нажми «Пойду» и отметься'],
};

export interface RatingConfig {
  actions: Record<RatingAction, { points: number; dailyLimit: number }>;
  /** серия дней: множитель растёт на step за день, до max */
  streak: { on: boolean; step: number; max: number };
  quests: { key: QuestKey; points: number; on: boolean }[];
  questsPerDay: number;
  pointsPerLevel: number;
  ranks: { name: string; fromLevel: number }[];
  abuse: { geoRequired: boolean; mockReset: boolean; reviewDelayOn: boolean; reviewDelayMin: number; manualReviewOn: boolean; manualReviewOver: number };
}

export const DEFAULT_RATING_CONFIG: RatingConfig = {
  actions: {
    checkin: { points: 10, dailyLimit: 3 },
    review: { points: 15, dailyLimit: 2 },
    gift: { points: 25, dailyLimit: 3 },
    video: { points: 8, dailyLimit: 3 },
    story: { points: 5, dailyLimit: 5 },
  },
  streak: { on: true, step: 0.1, max: 1.5 },
  quests: [
    { key: 'checkin_any', points: 20, on: true },
    { key: 'gift_friend', points: 25, on: true },
    { key: 'story_venue', points: 10, on: true },
    { key: 'review', points: 15, on: true },
    { key: 'new_place', points: 30, on: false },
    { key: 'event', points: 30, on: true },
  ],
  questsPerDay: 4,
  pointsPerLevel: 40,
  ranks: [
    { name: 'Новичок', fromLevel: 0 },
    { name: 'Свой человек', fromLevel: 10 },
    { name: 'Завсегдатай', fromLevel: 20 },
    { name: 'Тусовщик', fromLevel: 50 },
    { name: 'Душа компании', fromLevel: 100 },
    { name: 'Король танцпола', fromLevel: 300 },
    { name: 'Легенда ночи', fromLevel: 500 },
    { name: 'Икона Shot', fromLevel: 1000 },
  ],
  abuse: { geoRequired: true, mockReset: true, reviewDelayOn: true, reviewDelayMin: 30, manualReviewOn: false, manualReviewOver: 300 },
};

export const RATING_LIMITS = { points: [0, 1000], dailyLimit: [0, 50], questsPerDay: [1, 6], pointsPerLevel: [10, 1000], level: [0, 100_000], reviewDelayMin: [0, 600], manualReviewOver: [50, 10_000] } as const;

export interface RatingView {
  config: RatingConfig;
  /** изменения сохранены и вступят в силу в это время (06:00 по Москве) */
  pendingFrom: string | null;
  /** сколько пользователей в каждом ранге */
  rankUsers: number[];
}
