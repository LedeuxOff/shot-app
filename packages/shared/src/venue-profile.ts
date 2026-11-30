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

export const VENUE_LIMITS = { name: 60, description: 500, avgCheck: 40, entrance: 120, link: 120, photos: 12 } as const;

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
  link: string | null;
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
  link?: string | null;
  /** ключ из /org/uploads; null — удалить */
  coverKey?: string | null;
  logoKey?: string | null;
}

export const UPLOAD_KINDS = ['cover', 'logo', 'photo', 'menu', 'event'] as const;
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
