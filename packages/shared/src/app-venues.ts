import type { FeedPost, StoryRing } from './app-feed';
import type { MenuCategory } from './menu';
import type { DayHours } from './venue-profile';

/** Карта и заведения в приложении гостя (/api/v1/app/venues…) */

export const VENUE_KINDS = ['bar', 'club', 'pub'] as const;
export type VenueKind = (typeof VENUE_KINDS)[number];

export const VENUE_SORTS = ['popular', 'rating', 'near', 'friends'] as const;
export type VenueSort = (typeof VENUE_SORTS)[number];

/** Радиус выдачи на карте по умолчанию, км */
export const MAP_RADIUS_KM = 15;
export const MAP_LIMIT = 200;

export interface MapVenue {
  id: string;
  name: string;
  logoUrl: string | null;
  kind: VenueKind;
  /** «Коктейльный бар» */
  format: string | null;
  /** Район: первая часть адреса */
  area: string | null;
  lat: number | null;
  lng: number | null;
  distanceM: number | null;
  /** Открыто сейчас; till — «06:00» */
  open: boolean;
  till: string | null;
  hereNow: number;
  capacity: number;
  hot: boolean;
  /** 0–10, одна цифра после запятой; null — отзывов нет */
  rating: number | null;
  reviews: number;
  /** Друзья (взаимная подписка), отметившиеся здесь сейчас */
  friendsHere: number;
  pro: boolean;
}

export interface MapVenuesResponse {
  items: MapVenue[];
}

export interface HerePerson {
  id: string;
  name: string;
  age: number | null;
  avatarUrl: string | null;
  /** Уровень профиля — для значка */
  level: number;
  friend: boolean;
  /** Когда отметился, ISO */
  since: string;
}

export interface HereNowResponse {
  venue: { id: string; name: string; hereNow: number };
  people: HerePerson[];
  /** Отметились скрытно — в списке их нет */
  hidden: number;
}

export interface VenueEventBrief {
  id: string;
  title: string;
  startsAt: string;
  /** Сколько ещё предстоящих событий */
  more: number;
}

export interface VenueMenuItem {
  id: string;
  title: string;
  category: MenuCategory;
  /** Копейки */
  price: number;
  volume: string | null;
  description: string | null;
  photoUrl: string | null;
  /** Можно угостить */
  giftable: boolean;
}

export interface VenueDetail extends MapVenue {
  address: string;
  description: string | null;
  coverUrl: string | null;
  photos: string[];
  avgCheck: string | null;
  ageLimit: number;
  features: string[];
  entranceHint: string | null;
  /** 7 дней с понедельника */
  hours: DayHours[];
  phone: string | null;
  website: string | null;
  telegram: string | null;
  instagram: string | null;
  vk: string | null;
  following: boolean;
  /** Первые из «Сейчас здесь»: друзья впереди */
  here: HerePerson[];
  hidden: number;
  event: VenueEventBrief | null;
  posts: FeedPost[];
  /** Истории заведения; null — сейчас нет */
  story: StoryRing | null;
  menu: VenueMenuItem[];
}


/** Живые числа гостей: поток SSE GET /app/venues/live?ids=a,b,c */
export const LIVE_MAX_IDS = 200;
export const LIVE_TICK_MS = 4000;

export interface LivePresence {
  id: string;
  hereNow: number;
  hot: boolean;
}

export type LiveEvent = { type: 'presence'; items: LivePresence[] } | { type: 'ping' };
