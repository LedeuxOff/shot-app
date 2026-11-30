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

const partsIn = (date: Date, timeZone: string) => {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date)) {
    p[x.type] = x.value;
  }
  return p;
};

/** Смещение часового пояса относительно UTC в мс в данный момент */
export function tzOffsetMs(date: Date, timeZone: string): number {
  const p = partsIn(date, timeZone);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return asUtc - Math.floor(date.getTime() / 60_000) * 60_000;
}

/** «2026-12-04» + «23:00» в поясе заведения → момент в UTC */
export function localToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = guess - tzOffsetMs(new Date(guess), timeZone);
  // второй проход — на случай перехода на летнее/зимнее время между guess и результатом
  return new Date(guess - tzOffsetMs(new Date(first), timeZone));
}

/** Момент в UTC → { date: «2026-12-04», time: «23:00» } в поясе заведения */
export function utcToLocal(at: Date, timeZone: string): { date: string; time: string } {
  const p = partsIn(at, timeZone);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
