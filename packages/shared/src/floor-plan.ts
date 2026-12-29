/** Схема зала: координаты в сантиметрах, начало — левый верхний угол */

export interface FloorPoint {
  x: number;
  y: number;
  /** радиус скругления угла, см */
  r?: number;
}

export const FLOOR_ITEM_KINDS = ['table_round', 'table_square', 'table_long', 'sofa', 'bar_seat', 'bar', 'stage', 'column', 'wall', 'entrance', 'window', 'zone'] as const;
export type FloorItemKind = (typeof FLOOR_ITEM_KINDS)[number];

export interface FloorItem {
  id: string;
  kind: FloorItemKind;
  /** центр предмета */
  x: number;
  y: number;
  w: number;
  h: number;
  /** поворот, градусы */
  rot: number;
  label: string;
  minGuests?: number;
  maxGuests?: number;
  /** депозит в копейках */
  deposit?: number;
  /** id предмета-зоны */
  zoneId?: string | null;
  description?: string;
  bookable?: boolean;
  /** вход: куда открывается дверь */
  door?: FloorDoor;
  /** вход: петли с другой стороны */
  flip?: boolean;
  /** стена: глухая, стекло, перила */
  wallType?: FloorWallType;
  /** зона: контур (абсолютные координаты); x, y — центр, w, h — габариты */
  points?: FloorPoint[];
  /** зона: для кого */
  audience?: string[];
  /** зона: цвет на схеме */
  color?: ZoneColor;
  /** окно: обычное, панорамное, витрина */
  windowType?: FloorWindowType;
  /** окно: отмечать ближние столы «у окна» */
  markNear?: boolean;
}

export const FLOOR_WINDOW_TYPES = ['window', 'panoramic', 'showcase'] as const;
export type FloorWindowType = (typeof FLOOR_WINDOW_TYPES)[number];
/** стол «у окна», если до окна не дальше 1,5 м */
export const NEAR_WINDOW_CM = 150;

/** Стол стоит у окна (окна с выключенной отметкой не считаются) */
export function nearWindow(it: Pick<FloorItem, 'x' | 'y' | 'w' | 'h'>, items: FloorItem[]): boolean {
  return items.some((wn) => {
    if (wn.kind !== 'window' || wn.markNear === false) return false;
    const r = (wn.rot * Math.PI) / 180, dx = Math.cos(r), dy = Math.sin(r);
    const t = Math.max(-wn.w / 2, Math.min(wn.w / 2, (it.x - wn.x) * dx + (it.y - wn.y) * dy));
    const d = Math.hypot(it.x - (wn.x + dx * t), it.y - (wn.y + dy * t));
    return d - Math.max(it.w, it.h) / 2 <= NEAR_WINDOW_CM;
  });
}

export const ZONE_AUDIENCES = ['Все гости', 'Компании от 4', 'Shot+', '21+', 'По приглашению'] as const;
export const ZONE_COLORS = { lime: 'Салатовый', violet: 'Фиолетовый', blue: 'Голубой', orange: 'Оранжевый', pink: 'Розовый' } as const;
export type ZoneColor = keyof typeof ZONE_COLORS;
export const ZONE_COLOR_HEX: Record<ZoneColor, string> = { lime: '#6E9600', violet: '#7A3CFF', blue: '#1E9FD0', orange: '#FF6A2B', pink: '#E0457B' };

/** Габариты и центр зоны по её точкам */
export function zoneFrame(points: FloorPoint[]): { x: number; y: number; w: number; h: number } {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2), w: Math.max(10, x1 - x0), h: Math.max(10, y1 - y0) };
}

/** Зона, в которую попадает центр предмета */
export function zoneOf(it: Pick<FloorItem, 'x' | 'y'>, items: FloorItem[]): FloorItem | undefined {
  return items.find((z) => z.kind === 'zone' && z.points && z.points.length >= 3 && pointInOutline(it.x, it.y, z.points));
}

export const FLOOR_WALL_TYPES = ['solid', 'glass', 'rail'] as const;
export type FloorWallType = (typeof FLOOR_WALL_TYPES)[number];
/** толщина стены — одна клетка сетки */
export const WALL_THICKNESS = 50;

export const FLOOR_DOORS = ['in', 'out', 'none'] as const;
export type FloorDoor = (typeof FLOOR_DOORS)[number];

export interface FloorPlan {
  id: string;
  name: string;
  outline: FloorPoint[];
  items: FloorItem[];
  bgKey: string | null;
  bgUrl: string | null;
  /** прозрачность подложки, 0–100 */
  bgOpacity: number;
}

export type FloorPlanInput = Omit<FloorPlan, 'bgUrl' | 'id'> & { id?: string };

export const BOOKING_CONFIRM = ['manual', 'auto'] as const;
export type BookingConfirm = (typeof BOOKING_CONFIRM)[number];

export const BOOKING_SOURCES = ['plan', 'list'] as const;
/** откуда гости выбирают стол: по схеме зала или из списка столов */
export type BookingSource = (typeof BOOKING_SOURCES)[number];

/** Стол из списка — когда схемы зала нет */
export interface BookingTable {
  id: string;
  label: string;
  /** сколько одинаковых столов в строке */
  count: number;
  minGuests: number;
  maxGuests: number;
  /** депозит в копейках, 0 — без депозита */
  deposit: number;
  description: string;
  bookable: boolean;
}

export interface BookingSettings {
  enabled: boolean;
  durationMin: number;
  holdMin: number;
  confirm: BookingConfirm;
  freeCancelHours: number;
  source: BookingSource;
  tables: BookingTable[];
}

/** Ответ API: настройки + что есть на схеме */
export interface BookingSettingsView extends BookingSettings {
  /** столов на схеме зала (внутри стен) */
  planSeats: number;
  planFloors: number;
  /** конструктор схемы — только на Shot Pro */
  pro: boolean;
}

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = { enabled: false, durationMin: 180, holdMin: 15, confirm: 'manual', freeCancelHours: 3, source: 'plan', tables: [] };
export const BOOKING_TABLES_MAX = 200;
export const BOOKINGS_NOT_READY = 'Чтобы включить брони, нарисуйте схему зала или добавьте столы списком';

/** Можно ли включить брони: в выбранном источнике есть хотя бы один стол для брони */
export function bookingsReady(s: Pick<BookingSettings, 'source' | 'tables'>, planSeats: number, pro: boolean): boolean {
  return s.source === 'plan' ? pro && planSeats > 0 : s.tables.some((t) => t.bookable);
}

export const FLOOR_LIMITS = { floors: 10, points: 64, items: 300, size: 20_000, name: 40, label: 12, description: 120, maxGuests: 50, maxDepositRub: 1_000_000 } as const;

interface KindInfo {
  title: string;
  sub: string;
  w: number;
  h: number;
  round?: boolean;
  /** стол или место — его можно бронировать */
  seat?: boolean;
  guests?: [number, number];
  prefix: string;
}

export const FLOOR_KIND: Record<FloorItemKind, KindInfo> = {
  table_round: { title: 'Стол круглый', sub: 'на 2', w: 80, h: 80, round: true, seat: true, guests: [1, 2], prefix: '' },
  table_square: { title: 'Стол квадратный', sub: 'на 4', w: 90, h: 90, seat: true, guests: [2, 4], prefix: '' },
  table_long: { title: 'Длинный стол', sub: 'на 6–8', w: 200, h: 90, seat: true, guests: [4, 8], prefix: '' },
  sofa: { title: 'Диван VIP', sub: 'с низким столом', w: 240, h: 100, seat: true, guests: [4, 8], prefix: 'V' },
  bar_seat: { title: 'Место у бара', sub: 'одиночное', w: 50, h: 50, round: true, seat: true, guests: [1, 1], prefix: 'Б' },
  bar: { title: 'Барная стойка', sub: 'не бронируется', w: 300, h: 70, prefix: '' },
  stage: { title: 'Сцена / диджей', sub: 'не бронируется', w: 200, h: 120, prefix: '' },
  column: { title: 'Колонна', sub: 'препятствие', w: 40, h: 40, prefix: '' },
  wall: { title: 'Стена, перегородка', sub: 'рисуется отрезком', w: 300, h: 50, prefix: '' },
  window: { title: 'Окно', sub: 'ставится на стену', w: 300, h: 12, prefix: '' },
  entrance: { title: 'Вход', sub: 'ставится на стену', w: 160, h: 12, prefix: '' },
  zone: { title: 'Зона', sub: 'группа столов с правилами', w: 500, h: 400, prefix: '' },
};

export const isSeatKind = (k: FloorItemKind) => !!FLOOR_KIND[k].seat;

/** Готовые формы зала, в метрах; сдвигаются на 1 м от края */
export const FLOOR_PRESETS: { key: string; name: string; points: [number, number][] }[] = [
  { key: 'rect', name: 'Прямоугольник', points: [[0, 0], [18, 0], [18, 11], [0, 11]] },
  { key: 'l', name: 'Г-образный', points: [[0, 0], [10, 0], [10, 5], [18, 5], [18, 11], [0, 11]] },
  { key: 't', name: 'Т-образный', points: [[0, 0], [18, 0], [18, 5], [12, 5], [12, 11], [6, 11], [6, 5], [0, 5]] },
  { key: 'tri', name: 'Треугольник', points: [[9, 0], [18, 12], [0, 12]] },
  { key: 'trap', name: 'Трапеция', points: [[5, 0], [13, 0], [18, 11], [0, 11]] },
];

export function presetOutline(key: string): FloorPoint[] {
  const p = FLOOR_PRESETS.find((x) => x.key === key) ?? FLOOR_PRESETS[0]!;
  return p.points.map(([x, y]) => ({ x: x * 100 + 100, y: y * 100 + 100 }));
}

/** Площадь контура, м² (без учёта скруглений) */
export function outlineArea(pts: FloorPoint[]): number {
  let a = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    a += p.x * q.y - q.x * p.y;
  });
  return Math.abs(a) / 2 / 10_000;
}

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
function segmentsCross(a: FloorPoint, b: FloorPoint, c: FloorPoint, d: FloorPoint) {
  const d1 = cross(c.x, c.y, d.x, d.y, a.x, a.y), d2 = cross(c.x, c.y, d.x, d.y, b.x, b.y);
  const d3 = cross(a.x, a.y, b.x, b.y, c.x, c.y), d4 = cross(a.x, a.y, b.x, b.y, d.x, d.y);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Стены не должны пересекаться */
export function outlineSelfIntersects(pts: FloorPoint[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!)) return true;
    }
  return false;
}

export function pointInOutline(x: number, y: number, pts: FloorPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Углы предмета с учётом поворота */
export function itemCorners(it: Pick<FloorItem, 'x' | 'y' | 'w' | 'h' | 'rot'>): FloorPoint[] {
  const r = (it.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => {
    const px = (dx! * it.w) / 2, py = (dy! * it.h) / 2;
    return { x: it.x + px * c - py * s, y: it.y + px * s + py * c };
  });
}

/** Предмет целиком внутри зала */
export function itemInside(it: FloorItem, pts: FloorPoint[]): boolean {
  if (it.kind === 'entrance' || it.kind === 'window') return true;
  if (it.kind === 'zone' || it.kind === 'wall') return pointInOutline(it.x, it.y, pts);
  return itemCorners(it).every((p) => pointInOutline(p.x, p.y, pts));
}

/** SVG-путь контура со скруглёнными углами */
export function outlinePath(pts: FloorPoint[]): string {
  const n = pts.length;
  if (n < 3) return '';
  const parts: string[] = [];
  pts.forEach((p, i) => {
    const prev = pts[(i - 1 + n) % n]!, next = pts[(i + 1) % n]!;
    const r = p.r ?? 0;
    if (!r) {
      parts.push(`${i ? 'L' : 'M'}${p.x} ${p.y}`);
      return;
    }
    const l1 = Math.hypot(prev.x - p.x, prev.y - p.y), l2 = Math.hypot(next.x - p.x, next.y - p.y);
    const k = Math.min(r, l1 / 2, l2 / 2);
    const a = { x: p.x + ((prev.x - p.x) * k) / l1, y: p.y + ((prev.y - p.y) * k) / l1 };
    const b = { x: p.x + ((next.x - p.x) * k) / l2, y: p.y + ((next.y - p.y) * k) / l2 };
    parts.push(`${i ? 'L' : 'M'}${a.x} ${a.y}Q${p.x} ${p.y} ${b.x} ${b.y}`);
  });
  return parts.join('') + 'Z';
}
