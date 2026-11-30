/** Моки экранов до подключения API (значения как на макете Dashboard). Деньги — в копейках. */
export type Range = 'today' | 'week' | 'month';

export const OVERVIEW: Record<Range, { sold: number; soldDelta: string; sales: number }> = {
  today: { sold: 38, soldDelta: '+12% к прошлой пятнице', sales: 1_845_000 },
  week: { sold: 214, soldDelta: '+8% к прошлой неделе', sales: 10_230_000 },
  month: { sold: 861, soldDelta: '+21% к прошлому месяцу', sales: 41_590_000 },
};

export const NOW = { present: 24, capacity: 40, rating: 8.7, reviews: 214, unanswered: 2 };

/** [час, факт сегодня (0 — ещё не наступил), как в прошлую пятницу]; текущий час — 23 */
export const HOURS: [string, number, number][] = [
  ['18', 4, 6], ['19', 7, 9], ['20', 11, 13], ['21', 16, 17], ['22', 21, 22], ['23', 24, 27],
  ['00', 0, 31], ['01', 0, 33], ['02', 0, 29], ['03', 0, 18], ['04', 0, 9],
];
export const CURRENT_HOUR = '23';

export const RECENT_GIFTS = [
  { id: 'g1', time: '23:20', item: 'Негрони', from: 'Макс', to: 'Аня', price: 65_000, status: 'paid' as const },
  { id: 'g2', time: '23:14', item: 'Шот «Полночь»', from: 'Кирилл', to: 'Лера', price: 30_000, status: 'redeemed' as const },
  { id: 'g3', time: '22:58', item: 'Негрони', from: 'Аня', to: 'Макс', price: 65_000, status: 'redeemed' as const },
  { id: 'g4', time: '22:41', item: 'Апероль-шприц', from: 'Тимур', to: 'Катя', price: 70_000, status: 'paid' as const },
  { id: 'g5', time: '22:30', item: 'Домашний лимонад', from: 'Оля', to: 'Влад', price: 35_000, status: 'redeemed' as const },
];

export const TOP_GIFTS = [
  { name: 'Негрони', count: 64 },
  { name: 'Шот «Полночь»', count: 52 },
  { name: 'Апероль-шприц', count: 31 },
  { name: 'Домашний лимонад', count: 12 },
];

export const NEXT_EVENT = { title: 'Ночной джаз-сет', when: 'Сегодня, 23:00 · вход свободный', going: 31 };
export const LAST_REVIEW = { author: 'Дима', score: 7, text: 'атмосфера супер, но после полуночи долго ждали заказ у бара.' };
