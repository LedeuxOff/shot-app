import type { StaffRole } from './roles';

export const MODERATION_TABS = ['all', 'post', 'review', 'profile', 'chat'] as const;
export type ModerationTab = (typeof MODERATION_TABS)[number];
export const MODERATION_TAB_LABEL: Record<ModerationTab, string> = { all: 'Все', post: 'Посты и сторис', review: 'Отзывы', profile: 'Профили', chat: 'Сообщения' };

/** Разбирают жалобы суперадмин, модерация и поддержка; блокировать автора — как в «Пользователях» */
export const CAN_MODERATE: readonly StaffRole[] = ['superadmin', 'moderator', 'support'];

export type ModerationDecisionKind = 'keep' | 'remove' | 'remove_ban' | 'escalate';

export interface ModerationCase {
  /** «review:ck…» — тип и id объекта */
  id: string;
  type: 'profile' | 'post' | 'comment' | 'chat' | 'review' | 'venue';
  kind: string;
  author: string;
  reason: string;
  /** Насколько серьёзно: насилие и младше 18 — bad */
  tone: 'bad' | 'warn' | 'mute';
  count: number;
  escalated: boolean;
  thumb: string | null;
  firstAt: string;
}

export interface ModerationQueue {
  counts: Record<ModerationTab, number>;
  /** Среднее время от первой жалобы до решения за 7 дней, минут */
  avgMinutes: number | null;
  items: ModerationCase[];
}

export interface ModerationDetail {
  id: string;
  type: ModerationCase['type'];
  escalated: boolean;
  content: {
    /** На что жалуются, одной фразой: «Отзыв @oleg о «Полночь · Покровке»» */
    subject: string;
    /** Для ссылок внутри subject: заведение и публикация, к которым относится контент */
    venue: { id: string; name: string } | null;
    postId: string | null;
    /** Кто автор: «@night.max · Максим, 24» или заведение */
    authorLine: string;
    meta: string;
    text: string | null;
    mediaUrl: string | null;
    mediaType: 'photo' | 'video' | null;
    hidden: boolean;
    /** Был ли автор в заведении: для отзыва — визит, к которому он привязан; для остального — чек-ин за сутки до публикации */
    checkIn: { venue: string; found: boolean; from: string | null; to: string | null; visits: number } | null;
    /** Контент уже удалён или его нельзя показать (переписки — только текст жалобы) */
    missing: boolean;
  };
  reasons: { label: string; count: number; tone: 'bad' | 'warn' | 'mute' }[];
  reporters: number;
  comments: string[];
  /** Кто пожаловался — видно только команде Shot. trust — сколько прошлых жалоб подтвердилось */
  reportersList: {
    kind: 'user' | 'venue';
    id: string;
    name: string;
    at: string;
    reason: string;
    tone: 'bad' | 'warn' | 'mute';
    text: string | null;
    trust: { confirmed: number; total: number } | null;
  }[];
  author: { kind: 'user'; id: string; level: number; since: string; sanctions: string | null; otherReportsWeek: number } | { kind: 'venue'; id: string; name: string } | null;
  /** Можно ли удалить и заблокировать автора (есть гость-автор и права) */
  canBan: boolean;
}

export interface ModerationResult {
  decisionId: string;
  text: string;
  next: string | null;
}

/** Публикация заведения целиком — окно просмотра из «Модерации» */
export interface ModerationPost {
  id: string;
  venue: { id: string; name: string; logoUrl: string | null };
  kind: 'post' | 'story';
  mediaType: 'photo' | 'video';
  mediaUrl: string;
  caption: string | null;
  createdAt: string;
  views: number;
  hidden: boolean;
  commentsTotal: number;
  comments: { id: string; user: { id: string; handle: string }; text: string; at: string; hidden: boolean; reports: { count: number; reasons: string[] } | null }[];
}
