import type { CSSProperties } from 'react';
import type { BadgeTone } from '@shot/ui';
import type { EventState } from '@shot/shared';

const GRADIENTS = [
  ['#7A3CFF', '#1A1020'],
  ['#FF6A2B', '#2B1030'],
  ['#36C5F0', '#101830'],
  ['#E0407B', '#1A1020'],
  ['#D4FF3A', '#1F3A10'],
];

/** Обложка события или фирменный градиент, пока её нет */
export function coverStyle(url: string | null, seed: string): CSSProperties {
  if (url) return { backgroundImage: `url(${url})` };
  const [a, b] = GRADIENTS[[...seed].reduce((h, c) => h + c.charCodeAt(0), 0) % GRADIENTS.length]!;
  return { background: `radial-gradient(circle at 30% 30%, ${a} 0, transparent 55%), ${b}` };
}

export const STATE_BADGE: Record<EventState, [string, BadgeTone]> = {
  draft: ['Черновик', 'muted'],
  upcoming: ['Опубликовано', 'ok'],
  live: ['Идёт сейчас', 'acc'],
  past: ['Прошло', 'muted'],
  cancelled: ['Отменено', 'bad'],
};

const MONTHS = ['ЯНВ', 'ФЕВ', 'МАР', 'АПР', 'МАЙ', 'ИЮН', 'ИЮЛ', 'АВГ', 'СЕН', 'ОКТ', 'НОЯ', 'ДЕК'];
export const dayMonth = (date: string) => {
  const [, m, d] = date.split('-');
  return { day: d ?? '', mon: MONTHS[Number(m) - 1] ?? '' };
};
