import { FLOOR_KIND, WALL_THICKNESS, isSeatKind, itemCorners, pointInOutline, zoneFrame, type FloorItem, type FloorItemKind, type FloorPoint } from '@shot/shared';

export const SNAP = 10;
export const snap = (v: number, step = SNAP) => Math.round(v / step) * step;
export const toM = (cm: number) => (cm / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
export const uid = () => Math.random().toString(36).slice(2, 10);

export function bbox(pts: { x: number; y: number }[]) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Shift: стена от предыдущей точки под углом, кратным 45° */
export function constrain45(prev: FloorPoint, x: number, y: number): { x: number; y: number } {
  const dx = x - prev.x, dy = y - prev.y;
  const len = Math.hypot(dx, dy);
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: snap(prev.x + Math.cos(a) * len), y: snap(prev.y + Math.sin(a) * len) };
}

export function nextLabel(kind: FloorItemKind, items: FloorItem[]): string {
  const info = FLOOR_KIND[kind];
  if (kind === 'zone') return `Зона ${items.filter((i) => i.kind === 'zone').length + 1}`;
  if (kind === 'entrance') { const n = items.filter((i) => i.kind === 'entrance').length; return n ? `Вход ${n + 1}` : 'Главный вход'; }
  if (kind === 'bar') return 'Бар';
  if (kind === 'stage') return 'Сцена';
  if (kind === 'column' || kind === 'wall' || kind === 'window') return '';
  const used = items
    .filter((i) => isSeatKind(i.kind) && FLOOR_KIND[i.kind].prefix === info.prefix && i.label.startsWith(info.prefix))
    .map((i) => Number(i.label.slice(info.prefix.length)))
    .filter((n) => Number.isFinite(n));
  return info.prefix + String((used.length ? Math.max(...used) : 0) + 1);
}

export function newItem(kind: FloorItemKind, items: FloorItem[], at: { x: number; y: number }): FloorItem {
  const k = FLOOR_KIND[kind];
  let { x, y } = at;
  while (items.some((i) => Math.abs(i.x - x) < 20 && Math.abs(i.y - y) < 20)) {
    x += 40;
    y += 40;
  }
  const base: FloorItem = { id: uid(), kind, x: snap(x), y: snap(y), w: k.w, h: k.h, rot: 0, label: nextLabel(kind, items) };
  if (kind === 'entrance') return { ...base, door: 'in', flip: false };
  if (kind === 'wall') return { ...base, wallType: 'solid' };
  if (kind === 'window') return { ...base, windowType: 'window', markNear: true };
  if (kind === 'zone') {
    const points = [
      { x: base.x - 200, y: base.y - 150 },
      { x: base.x + 200, y: base.y - 150 },
      { x: base.x + 200, y: base.y + 150 },
      { x: base.x - 200, y: base.y + 150 },
    ];
    return { ...base, ...zoneFrame(points), points, audience: ['Все гости'], color: 'lime', deposit: 0 };
  }
  if (!k.seat) return base;
  return { ...base, minGuests: k.guests?.[0] ?? 1, maxGuests: k.guests?.[1] ?? 2, deposit: 0, zoneId: null, description: '', bookable: true };
}

/** Точка в системе координат предмета (без поворота, от центра) */
export function toLocal(it: FloorItem, p: { x: number; y: number }) {
  const r = (-it.rot * Math.PI) / 180, dx = p.x - it.x, dy = p.y - it.y;
  return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
}

/** Вход прилипает к ближайшей стене: центр на стене, локальная ось +y смотрит в зал */
export function snapToWall(outline: FloorPoint[], p: { x: number; y: number }, width: number): { x: number; y: number; rot: number; wall: number } | null {
  const n = outline.length;
  let best: { x: number; y: number; rot: number; wall: number; d: number } | null = null;
  for (let i = 0; i < n; i++) {
    const a = outline[i]!, b = outline[(i + 1) % n]!;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const half = Math.min(width / 2, len / 2);
    const t = Math.max(half, Math.min(len - half, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    const x = a.x + (dx / len) * t, y = a.y + (dy / len) * t;
    const d = Math.hypot(p.x - x, p.y - y);
    if (best && d >= best.d) continue;
    let rot = (Math.atan2(dy, dx) * 180) / Math.PI;
    // (-sin, cos) — направление локальной +y; если смотрит наружу, разворачиваем
    const r = (rot * Math.PI) / 180;
    if (!pointInOutline(x - Math.sin(r) * 15, y + Math.cos(r) * 15, outline)) rot += 180;
    best = { x: Math.round(x), y: Math.round(y), rot: ((Math.round(rot) % 360) + 360) % 360, wall: i, d };
  }
  return best && { x: best.x, y: best.y, rot: best.rot, wall: best.wall };
}

type P = { x: number; y: number };
/** Концы стены */
export function wallEnds(it: FloorItem): [P, P] {
  const r = (it.rot * Math.PI) / 180, dx = (Math.cos(r) * it.w) / 2, dy = (Math.sin(r) * it.w) / 2;
  return [
    { x: it.x - dx, y: it.y - dy },
    { x: it.x + dx, y: it.y + dy },
  ];
}

/** Стена по двум концам: центр, длина, угол */
export function wallFromEnds(a: P, b: P): Pick<FloorItem, 'x' | 'y' | 'w' | 'h' | 'rot'> {
  const w = Math.max(WALL_THICKNESS, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
  const rot = ((Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 360) + 360) % 360;
  return { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), w, h: WALL_THICKNESS, rot };
}

/** Ближайшая точка на стенах зала, если она ближе порога */
export function nearWall(outline: FloorPoint[], p: P, thr: number): P | null {
  let best: (P & { d: number }) | null = null;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    if (!l2) return;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const x = a.x + dx * t, y = a.y + dy * t, d = Math.hypot(p.x - x, p.y - y);
    if (d <= thr && (!best || d < best.d)) best = { x, y, d };
  });
  return best && { x: Math.round((best as P).x), y: Math.round((best as P).y) };
}

/** Точки зоны; у старых зон-прямоугольников — углы */
export const zonePoints = (it: FloorItem): FloorPoint[] => (it.points && it.points.length >= 3 ? it.points : itemCorners(it).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })));

/** Сдвиг предмета; у зоны двигаются и все её точки */
export function shifted(it: FloorItem, dx: number, dy: number): Partial<FloorItem> {
  if (it.kind !== 'zone') return { x: it.x + dx, y: it.y + dy };
  const points = zonePoints(it).map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  return { points, ...zoneFrame(points), rot: 0 };
}
