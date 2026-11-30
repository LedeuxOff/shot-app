/**
 * «Сегодня» для заведения: ночь не рвётся в полночь, сутки начинаются в 06:00 местного времени.
 * Возвращает границы текущих рабочих суток в UTC.
 */
export function businessDay(now: Date, timeZone: string, startHour = 6): { start: Date; end: Date } {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now)) {
    parts[p.type] = p.value;
  }
  const y = Number(parts.year);
  const m = Number(parts.month) - 1;
  const d = Number(parts.day);
  const h = Number(parts.hour);
  const localAsUtc = Date.UTC(y, m, d, h, Number(parts.minute), Number(parts.second));
  const offset = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;

  let startLocal = Date.UTC(y, m, d, startHour);
  if (h < startHour) startLocal -= 86_400_000;
  const start = new Date(startLocal - offset);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export const formatTime = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat('ru-RU', { timeZone, hour: '2-digit', minute: '2-digit' }).format(date);
