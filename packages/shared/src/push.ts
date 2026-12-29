/** Рассылки (пуши гостям) из админки */
export const PUSH_AUDIENCES = ['all', 'active30', 'level', 'inactive14'] as const;
export type PushAudience = (typeof PUSH_AUDIENCES)[number];
export const PUSH_AUDIENCE_LABEL: Record<PushAudience, string> = { all: 'Все', active30: 'Активные за 30 дней', level: 'Уровень от…', inactive14: 'Не заходили 14+ дней' };

export const PUSH_TARGETS = ['none', 'map_hot', 'events', 'quests', 'feed'] as const;
export type PushTarget = (typeof PUSH_TARGETS)[number];
export const PUSH_TARGET_LABEL: Record<PushTarget, string> = { none: 'Главный экран', map_hot: 'Карта · фильтр HOT', events: 'События', quests: 'Задания дня', feed: 'Лента' };

export type PushStatus = 'draft' | 'planned' | 'sent' | 'canceled';
export const PUSH_LIMITS = { title: 60, body: 180 } as const;
/** тихие часы по Москве: [с, до) — днём гости спят */
export const PUSH_QUIET = [10, 14] as const;

export interface PushRow {
  id: string;
  title: string;
  body: string;
  audience: PushAudience;
  level: number | null;
  /** «Уровень 50+», «Все» */
  audienceLabel: string;
  target: PushTarget;
  scheduledAt: string | null;
  sentAt: string | null;
  status: PushStatus;
  recipients: number;
  opened: number;
  createdBy: string;
}

export interface PushList {
  items: PushRow[];
  /** охват по сегментам сейчас */
  reach: Record<Exclude<PushAudience, 'level'>, number>;
}

export interface PushInput {
  title: string;
  body: string;
  audience: PushAudience;
  level: number | null;
  target: PushTarget;
  /** null — черновик */
  scheduledAt: string | null;
}
