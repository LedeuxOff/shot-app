import type { Session } from '@/app/session';

/** Моки до подключения API. Деньги — в копейках. */
export const MOCK_SESSION: Session = {
  member: { id: 'm_1', name: 'Никита Водеников', login: 'nikita.polnoch' },
  venues: [
    { id: 'v_1', name: 'Полночь · Покровка', initial: 'П', role: 'owner', plan: 'pro', now: '24 гостя сейчас', color: '#D4FF3A' },
    { id: 'v_2', name: 'Полночь · Патриаршие', initial: 'П', role: 'owner', plan: 'basic', now: '9 гостей сейчас', color: '#7A3CFF' },
    { id: 'v_3', name: 'Тёплая · Чистые пруды', initial: 'Т', role: 'admin', plan: 'basic', now: 'откроется в 18:00', color: '#FF6A2B' },
  ],
};

export type Range = 'today' | 'week' | 'month';

export const OVERVIEW: Record<Range, { gifts: number; giftsDelta: string; sales: number; capacity: number; present: number; rating: number; reviews: number }> = {
  today: { gifts: 18, giftsDelta: '+6 к прошлой пятнице', sales: 1_845_000, capacity: 40, present: 33, rating: 8.7, reviews: 214 },
  week: { gifts: 141, giftsDelta: '+12% к прошлой неделе', sales: 10_230_000, capacity: 40, present: 33, rating: 8.7, reviews: 214 },
  month: { gifts: 861, giftsDelta: '+21% к октябрю', sales: 41_590_000, capacity: 40, present: 33, rating: 8.7, reviews: 214 },
};

/** Гости по часам: сегодня до текущего часа + прошлая пятница целиком */
export const HOURS = ['18', '19', '20', '21', '22', '23', '00', '01', '02', '03', '04'];
export const GUESTS_TODAY = [6, 11, 17, 24, 29, 33];
export const GUESTS_LAST_FRIDAY = [5, 9, 15, 22, 30, 36, 38, 34, 26, 14, 6];

export const RECENT_GIFTS = [
  { id: 'g1', time: '23:20', item: 'Негрони', from: 'Макс', to: 'Аня', price: 65_000, status: 'paid' as const },
  { id: 'g2', time: '23:14', item: 'Шот «Полночь» ×2', from: 'Кирилл', to: 'Лера', price: 60_000, status: 'redeemed' as const },
  { id: 'g3', time: '22:58', item: 'Негрони', from: 'Аня', to: 'Макс', price: 65_000, status: 'redeemed' as const },
  { id: 'g4', time: '22:41', item: 'Апероль-шприц', from: 'Тимур', to: 'Катя', price: 70_000, status: 'paid' as const },
  { id: 'g5', time: '22:30', item: 'Домашний лимонад', from: 'Оля', to: 'Влад', price: 35_000, status: 'redeemed' as const },
];
