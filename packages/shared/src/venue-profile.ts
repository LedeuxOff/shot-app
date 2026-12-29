/** Контракты «Профиля заведения» (/api/v1/org/venue) и загрузки файлов (/api/v1/org/uploads) */

export const VENUE_FEATURES = [
  'Диджей',
  'Живая музыка',
  'Танцпол',
  'Караоке',
  'Веранда',
  'Кальян',
  'Фейс-контроль',
  'Дресс-код',
  'Кухня до утра',
  'Можно с собакой',
] as const;
export type VenueFeature = (typeof VENUE_FEATURES)[number];

export const AGE_LIMITS = [18, 21, 25] as const;

export const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'] as const;

export interface DayHours {
  open: boolean;
  /** «18:00»; to меньше from — значит закрытие после полуночи */
  from: string;
  to: string;
}

export const VENUE_LIMITS = { name: 60, description: 500, avgCheck: 40, entrance: 120, link: 120, social: 120, photos: 12 } as const;

export const SOCIALS = ['telegram', 'instagram', 'vk'] as const;
export type Social = (typeof SOCIALS)[number];

const SOCIAL_HOSTS: Record<Social, RegExp> = {
  telegram: /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/+/i,
  instagram: /^(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am)\/+/i,
  vk: /^(?:https?:\/\/)?(?:www\.|m\.)?(?:vk\.com|vk\.ru)\/+/i,
};
const SOCIAL_BASE: Record<Social, string> = { telegram: 'https://t.me/', instagram: 'https://instagram.com/', vk: 'https://vk.com/' };

/** «@polnoch», «t.me/polnoch», «https://instagram.com/polnoch/» → «polnoch»; null — не похоже на аккаунт */
export function socialHandle(kind: Social, raw: string): string | null {
  const h = raw.trim().replace(SOCIAL_HOSTS[kind], '').replace(/^@/, '').split(/[/?#]/)[0] ?? '';
  return /^[A-Za-z0-9_.]{2,64}$/.test(h) ? h : null;
}

export const socialUrl = (kind: Social, handle: string) => SOCIAL_BASE[kind] + handle;

/** Сайт: «polnoch.bar» или «https://polnoch.bar/» → «polnoch.bar»; null — не похоже на адрес */
export function websiteHost(raw: string): string | null {
  const s = raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return /^[^\s/]+\.[^\s/]{2,}(\/\S*)?$/.test(s) ? s : null;
}

export interface VenuePhotoDto {
  id: string;
  url: string;
}

export interface OrgVenueProfile {
  id: string;
  name: string;
  address: string;
  capacity: number;
  description: string | null;
  avgCheck: string | null;
  ageLimit: number;
  features: string[];
  hours: DayHours[];
  entranceHint: string | null;
  phone: string | null;
  /** Сайт без протокола */
  website: string | null;
  /** Имена аккаунтов, без @ */
  telegram: string | null;
  instagram: string | null;
  vk: string | null;
  coverUrl: string | null;
  logoUrl: string | null;
  photos: VenuePhotoDto[];
  /** null — пока нечего показать (отзывов ещё нет) */
  rating: number | null;
  reviews: number;
  onMap: boolean;
}

export interface OrgVenuePatch {
  name?: string;
  capacity?: number;
  description?: string | null;
  avgCheck?: string | null;
  ageLimit?: number;
  features?: string[];
  hours?: DayHours[];
  entranceHint?: string | null;
  phone?: string | null;
  website?: string | null;
  telegram?: string | null;
  instagram?: string | null;
  vk?: string | null;
  /** ключ из /org/uploads; null — удалить */
  coverKey?: string | null;
  logoKey?: string | null;
}

export const UPLOAD_KINDS = ['cover', 'logo', 'photo', 'menu', 'event', 'floor', 'avatar', 'post'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

export interface UploadRequest {
  kind: UploadKind;
  contentType: (typeof UPLOAD_TYPES)[number];
  size: number;
}

/** Файл загружается напрямую в хранилище PUT-запросом на uploadUrl, API его не проксирует */
export interface UploadTicket {
  key: string;
  uploadUrl: string;
  publicUrl: string;
}
