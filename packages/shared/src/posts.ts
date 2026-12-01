import type { VenueRole } from './roles';

/** Контракты раздела «Публикации» кабинета (/api/v1/org/posts). Выкладывают из мобильного приложения, здесь — просмотр и статистика */

export const POST_FILTERS = ['all', 'photo', 'video'] as const;
export type PostFilter = (typeof POST_FILTERS)[number];

/** Сторис живут сутки */
export const STORY_TTL_HOURS = 24;

export interface OrgStory {
  id: string;
  previewUrl: string | null;
  views: number;
  expiresAt: string;
}

export interface OrgPostTile {
  id: string;
  caption: string | null;
  mediaType: 'photo' | 'video';
  previewUrl: string | null;
  durationSec: number | null;
  views: number;
  likes: number;
  createdAt: string;
}

export interface OrgPostList {
  page: { items: OrgPostTile[]; nextCursor: string | null };
  counts: Record<PostFilter, number>;
  last30d: { views: number; likes: number };
}

export interface OrgPostDetail extends OrgPostTile {
  mediaUrl: string | null;
  author: { name: string; role: VenueRole | null };
  comments: { id: string; author: string; text: string; at: string }[];
  commentsTotal: number;
  /** Гостей, отметившихся в заведении в течение суток после просмотра */
  visitsAfter: number;
}
