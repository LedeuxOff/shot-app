import type { Kopecks } from './domain';
import type { MenuCategory } from './menu';
import type { DayHours } from './venue-profile';

/**
 * Заявка на подключение заведения (business.shot-app.ru/join → /api/v1/join/*).
 * Заявитель входит по телефону и коду из SMS; аккаунт заведения создаётся после одобрения в админке Shot.
 */

export const VENUE_FORMATS = ['Бар', 'Коктейльный бар', 'Клуб', 'Караоке', 'Лаунж', 'Паб'] as const;

export const JOIN_STEPS = ['company', 'venue', 'payout', 'menu', 'review'] as const;
export type JoinStep = (typeof JOIN_STEPS)[number];

/** rework — вернули на доработку (можно править и отправить снова), rejected — отказ окончательный */
export type ApplicationStatus = 'draft' | 'submitted' | 'rework' | 'approved' | 'rejected';

/** Старые черновики хранили часы по группам дней (Пн–Чт, Пт–Сб, Вс) — разворачиваем в 7 дней */
export const expandHours = (h: DayHours[]): DayHours[] =>
  h.length === 3 ? [0, 0, 0, 0, 1, 1, 2].map((g) => ({ ...h[g]! })) : h;

export const JOIN_MENU_MIN = 3;

export interface ApplicationData {
  company: { inn: string; ogrn: string; legalName: string; ownerName: string; email: string };
  venue: {
    name: string;
    capacity: number | null;
    formats: string[];
    address: string;
    /** Точка входа на карте — по ней считаются чек-ины гостей */
    location: { lat: number; lng: number } | null;
    /** 7 дней с понедельника */
    hours: DayHours[];
    phone: string;
    link: string;
    coverKey: string | null;
    logoKey: string | null;
  };
  payout: { recipient: string; bik: string; account: string; offerAccepted: boolean };
  menu: { title: string; price: Kopecks; category: MenuCategory }[];
}

export interface Application {
  id: string;
  phone: string;
  status: ApplicationStatus;
  step: JoinStep;
  data: ApplicationData;
  coverUrl: string | null;
  logoUrl: string | null;
  submittedAt: string | null;
  rejectReason: string | null;
}

export const emptyApplication = (): ApplicationData => ({
  company: { inn: '', ogrn: '', legalName: '', ownerName: '', email: '' },
  venue: {
    name: '',
    capacity: null,
    formats: [],
    address: '',
    location: null,
    hours: [
      ...Array.from({ length: 4 }, () => ({ open: true, from: '18:00', to: '02:00' })),
      { open: true, from: '18:00', to: '06:00' },
      { open: true, from: '18:00', to: '06:00' },
      { open: false, from: '18:00', to: '00:00' },
    ],
    phone: '',
    link: '',
    coverKey: null,
    logoKey: null,
  },
  payout: { recipient: '', bik: '', account: '', offerAccepted: false },
  menu: [],
});

/* ── Проверки реквизитов (контрольные суммы ФНС и ЦБ) ── */

const digits = (s: string) => s.replace(/\D/g, '');

export function isValidInn(raw: string): boolean {
  const s = digits(raw);
  const n = s.split('').map(Number);
  const check = (w: number[]) => (w.reduce((sum, k, i) => sum + k * n[i]!, 0) % 11) % 10;
  if (s.length === 10) return check([2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[9];
  if (s.length === 12) return check([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[10] && check([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[11];
  return false;
}

/** ОГРН — 13 цифр (юрлицо), ОГРНИП — 15 */
export function isValidOgrn(raw: string): boolean {
  const s = digits(raw);
  if (s.length === 13) return Number(BigInt(s.slice(0, 12)) % 11n % 10n) === Number(s[12]);
  if (s.length === 15) return Number(BigInt(s.slice(0, 14)) % 13n % 10n) === Number(s[14]);
  return false;
}

/** Расчётный счёт проверяется вместе с БИК банка */
export function isValidAccount(rawAccount: string, rawBik: string): boolean {
  const acc = digits(rawAccount);
  const bik = digits(rawBik);
  if (acc.length !== 20 || bik.length !== 9) return false;
  const s = bik.slice(-3) + acc;
  const w = [7, 1, 3];
  return [...s].reduce((sum, d, i) => sum + ((Number(d) * w[i % 3]!) % 10), 0) % 10 === 0;
}

export const normalizePhone = (raw: string): string | null => {
  let d = digits(raw);
  if (d.length === 11 && d.startsWith('8')) d = '7' + d.slice(1);
  if (d.length === 10) d = '7' + d;
  return d.length === 11 && d.startsWith('7') ? `+${d}` : null;
};

/** Ошибки шага — для подсветки на фронте и проверки при отправке на бэкенде */
export function stepErrors(step: JoinStep, d: ApplicationData): string[] {
  const e: string[] = [];
  switch (step) {
    case 'company':
      if (!isValidInn(d.company.inn)) e.push('Проверьте ИНН');
      if (!isValidOgrn(d.company.ogrn)) e.push('Проверьте ОГРН или ОГРНИП');
      if (d.company.legalName.trim().length < 3) e.push('Укажите название юрлица или ИП');
      if (d.company.ownerName.trim().length < 3) e.push('Укажите имя владельца');
      if (!/^\S+@\S+\.\S+$/.test(d.company.email)) e.push('Проверьте email');
      break;
    case 'venue':
      if (d.venue.name.trim().length < 2) e.push('Укажите название заведения');
      if (!d.venue.capacity || d.venue.capacity < 5) e.push('Укажите вместимость — от 5 гостей');
      if (!d.venue.formats.length) e.push('Выберите формат');
      if (d.venue.address.trim().length < 8) e.push('Укажите адрес');
      if (!d.venue.hours.some((h) => h.open)) e.push('Укажите хотя бы один рабочий день');
      break;
    case 'payout':
      if (d.payout.recipient.trim().length < 3) e.push('Укажите получателя');
      if (digits(d.payout.bik).length !== 9) e.push('БИК — 9 цифр');
      else if (!isValidAccount(d.payout.account, d.payout.bik)) e.push('Проверьте расчётный счёт — он не сходится с БИК');
      if (!d.payout.offerAccepted) e.push('Примите оферту');
      break;
    case 'menu':
      if (d.menu.filter((m) => m.title.trim() && m.price >= 100).length < JOIN_MENU_MIN) e.push(`Добавьте минимум ${JOIN_MENU_MIN} позиции с ценой`);
      break;
  }
  return e;
}
