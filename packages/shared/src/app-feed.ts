/** Контракты ленты гостевого приложения (/api/v1/app/feed, /app/posts, /app/stories) */

export const FEED_TABS = ['popular', 'following'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

export const POST_AUDIENCES = ['everyone', 'followers'] as const;
export type PostAudience = (typeof POST_AUDIENCES)[number];

/** Фото и видео из приложения */
export const APP_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'] as const;
export type AppMediaType = (typeof APP_MEDIA_TYPES)[number];
export const APP_PHOTO_MAX_BYTES = 15 * 1024 * 1024;
export const APP_VIDEO_MAX_BYTES = 150 * 1024 * 1024;
export const APP_VIDEO_MAX_SEC = 60;
export const POST_MAX_PHOTOS = 10;
export const COMMENT_MAX = 500;
export const CAPTION_MAX = 2200;

/** Автор публикации: заведение или гость */
export interface FeedAuthor {
  type: 'venue' | 'user';
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface FeedMedia {
  type: 'photo' | 'video';
  url: string;
  previewUrl: string | null;
}

export interface FeedPlace {
  id: string;
  name: string;
  /** Гостей отмечено сейчас */
  hereNow: number;
}

export interface FeedPost {
  id: string;
  author: FeedAuthor;
  /** Для заведения — само заведение, для гостя — где он был отмечен */
  place: FeedPlace | null;
  /** Подзаголовок: район заведения */
  area: string | null;
  media: FeedMedia[];
  durationSec: number | null;
  caption: string | null;
  likes: number;
  comments: number;
  liked: boolean;
  saved: boolean;
  mine: boolean;
  createdAt: string;
}

export interface FeedPage {
  items: FeedPost[];
  nextCursor: string | null;
}

/** Кружок сторис в ленте */
export interface StoryRing {
  author: FeedAuthor;
  count: number;
  /** Все сторис просмотрены */
  seen: boolean;
  mine: boolean;
  lastAt: string;
}

/** Слои поверх сторис. x, y — центр в долях экрана; rot — градусы; w и size — доли ширины экрана */
export const OVERLAY_STYLES = ['bold', 'plain', 'neon'] as const;
export const OVERLAY_ALIGNS = ['left', 'center', 'right'] as const;
export const OVERLAYS_MAX = 10;

export interface StoryOverlayText {
  type: 'text';
  text: string;
  x: number;
  y: number;
  w: number;
  rot: number;
  size: number;
  color: string;
  style: (typeof OVERLAY_STYLES)[number];
  align: (typeof OVERLAY_ALIGNS)[number];
}

export interface StoryOverlayPlace {
  type: 'place';
  x: number;
  y: number;
  rot: number;
  scale: number;
}

export type StoryOverlay = StoryOverlayText | StoryOverlayPlace;

export interface StoryItem {
  id: string;
  type: 'photo' | 'video';
  url: string;
  previewUrl: string | null;
  durationSec: number | null;
  caption: string | null;
  place: FeedPlace | null;
  overlays: StoryOverlay[];
  liked: boolean;
  createdAt: string;
}

export interface StoryOwner {
  author: FeedAuthor;
  items: StoryItem[];
}

/** «3 друга сейчас в барах» */
export interface FriendsOut {
  count: number;
  friends: { id: string; name: string; avatarUrl: string | null }[];
  /** До ближайшего, метры; null — геопозиция неизвестна */
  nearestM: number | null;
}

export interface FeedComment {
  id: string;
  author: { id: string; name: string; avatarUrl: string | null };
  text: string;
  parentId: string | null;
  mine: boolean;
  createdAt: string;
}

export interface PostComments {
  items: FeedComment[];
  total: number;
}

/** Где гость сейчас отмечен — место для новой публикации */
export interface ComposeInfo {
  place: FeedPlace | null;
}

export interface CreatePostInput {
  kind: 'post' | 'story';
  media: { key: string; type: 'photo' | 'video'; previewKey?: string | null }[];
  durationSec?: number | null;
  caption?: string | null;
  /** Отмеченное заведение (любое активное). Если не передано — withPlace берёт то, где гость сейчас */
  venueId?: string | null;
  overlays?: StoryOverlay[] | null;
  withPlace: boolean;
  audience: PostAudience;
}

/** Заведение в выборе места для публикации */
export interface VenueOption {
  id: string;
  name: string;
  logoUrl: string | null;
  /** «Коктейльный бар · Покровка» */
  meta: string;
  distanceM: number | null;
  hereNow: number;
}

export interface PlacesResponse {
  /** Где гость сейчас отмечен */
  here: VenueOption | null;
  items: VenueOption[];
}

export interface MediaUploadInput {
  contentType: AppMediaType;
  size: number;
}
