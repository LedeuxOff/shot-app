const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? 'сегодня' : date.format(d).replace('.', '')}, ${time.format(d)}`;
};

/** Сколько заявка ждёт и насколько это плохо: SLA проверки — 24 часа */
export function waiting(iso: string | null): { text: string; tone: 'bad' | 'warn' | 'muted' } {
  if (!iso) return { text: '—', tone: 'muted' };
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  const text = min < 60 ? `${min} мин` : min < 48 * 60 ? `${Math.round(min / 60)} ч` : `${Math.round(min / 1440)} дн`;
  return { text, tone: min >= 24 * 60 ? 'bad' : min >= 8 * 60 ? 'warn' : 'muted' };
}

const COLORS = ['#FF6A2B', '#7A3CFF', '#36C5F0', '#E0407B', '#1F7A3A', '#FF9A2B'];
export const colorFor = (id: string) => COLORS[[...id].reduce((h, c) => h + c.charCodeAt(0), 0) % COLORS.length]!;
