import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { FLOOR_KIND, ZONE_COLOR_HEX, formatRub, outlineArea as outlineAreaOf, isSeatKind, itemCorners, itemInside, outlinePath, outlineSelfIntersects, zoneFrame, type FloorItem, type FloorPoint } from '@shot/shared';
import { cn } from '@shot/ui';
import { bbox, constrain45, nearWall, snap, snapToWall, toLocal, toM, wallEnds, wallFromEnds, zonePoints } from './geometry';

export type Mode = 'items' | 'outline';
export type Sel = { type: 'item'; id: string } | { type: 'vert'; i: number } | { type: 'zvert'; id: string; i: number } | null;

type Drag =
  | { kind: 'move'; id: string; dx: number; dy: number }
  | { kind: 'resize'; id: string; sx: -1 | 0 | 1; sy: -1 | 0 | 1; orig?: FloorItem }
  | { kind: 'rotate'; id: string }
  | { kind: 'wallEnd'; id: string; end: 0 | 1 }
  | { kind: 'zmove'; id: string; sx: number; sy: number; orig: FloorPoint[] }
  | { kind: 'zvert'; id: string; i: number }
  | { kind: 'vert'; i: number };

interface Props {
  outline: FloorPoint[];
  items: FloorItem[];
  mode: Mode;
  sel: Sel;
  bgUrl: string | null;
  bgOpacity: number;
  onSelect: (s: Sel) => void;
  /** начало перетаскивания — точка для «отменить» */
  onCheckpoint: () => void;
  onItem: (id: string, patch: Partial<FloorItem>) => void;
  onOutline: (pts: FloorPoint[]) => void;
  onDoubleItem: (id: string) => void;
  /** режим рисования стены: клик — начало, клик — конец */
  drawWall: boolean;
  onWallDrawn: (a: P, b: P) => void;
}

type P = { x: number; y: number };

/** Фон подложки: фиксированный прямоугольник 20 × 14 м */
const BG = { x: 0, y: 0, w: 2000, h: 1400 };

export function FloorCanvas({ outline, items, mode, sel, bgUrl, bgOpacity, onSelect, onCheckpoint, onItem, onOutline, onDoubleItem, drawWall, onWallDrawn }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  // точку для «отменить» ставим при первом движении, а не на каждый клик
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  // перекрестие через то, что тянем: вертикаль и горизонталь видны всегда
  const [cross, setCross] = useState<{ x: number; y: number } | null>(null);
  const drawA = useRef<P | null>(null);
  const [wallDraft, setWallDraft] = useState<{ a: P; b: P } | null>(null);
  useEffect(() => {
    if (drawWall) return;
    drawA.current = null;
    setWallDraft(null);
  }, [drawWall]);
  const [pxW, setPxW] = useState(800);
  const pid = useId().replace(/:/g, '');

  // Рамка видимой области: по контуру + 1 м; пока тянем — не меняется, иначе всё «уезжает»
  const frozen = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const live = useMemo(() => {
    const b = bbox([...outline, ...items.map((i) => ({ x: i.x, y: i.y }))]);
    const x = Math.min(b.x0 - 200, 0), y = Math.min(b.y0 - 200, 0);
    return { x, y, w: Math.max(b.x1 + 200 - x, 1200), h: Math.max(b.y1 + 200 - y, 700) };
  }, [outline, items]);
  // пока тянем, рамка только растёт: точку можно увести за край, и поле расширится
  if (!dragging || !frozen.current) frozen.current = live;
  else {
    const f = frozen.current;
    const x = Math.min(f.x, live.x), y = Math.min(f.y, live.y);
    frozen.current = { x, y, w: Math.max(f.x + f.w, live.x + live.w) - x, h: Math.max(f.y + f.h, live.y + live.h) - y };
  }
  const vb = frozen.current;

  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPxW(el.getBoundingClientRect().width || 800));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // сантиметров в одном пикселе экрана
  const u = vb.w / Math.max(pxW, 1);

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const start = (e: RPointerEvent, d: Drag) => {
    e.stopPropagation();
    e.preventDefault();
    svgRef.current?.setPointerCapture(e.pointerId);
    moved.current = false;
    drag.current = d;
    setDragging(true);
  };

  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!moved.current) {
      moved.current = true;
      onCheckpoint();
    }
    const p = toWorld(e);
    const free = e.altKey;
    const s = (v: number) => (free ? Math.round(v) : snap(v));
    const thr = 10 * u;
    if (d.kind === 'vert') {
      const n = outline.length;
      let q = { x: s(p.x), y: s(p.y) };
      const g = { x: [] as number[], y: [] as number[] };
      if (e.shiftKey) q = constrain45(outline[(d.i - 1 + n) % n]!, p.x, p.y);
      else if (!free) {
        const t = targets(null, d.i);
        const sx = nearest([0], p.x, t.x, thr), sy = nearest([0], p.y, t.y, thr);
        if (sx) (q.x = p.x + sx.shift), g.x.push(sx.at);
        if (sy) (q.y = p.y + sy.shift), g.y.push(sy.at);
      }
      setGuides(g);
      setCross(q);
      onOutline(outline.map((pt, i) => (i === d.i ? { ...pt, ...q } : pt)));
      return;
    }
    const it = items.find((i) => i.id === d.id);
    if (!it) return;
    if (d.kind === 'zmove') {
      const dx = free ? Math.round(p.x - d.sx) : snap(p.x - d.sx), dy = free ? Math.round(p.y - d.sy) : snap(p.y - d.sy);
      const points = d.orig.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy }));
      onItem(it.id, { points, ...zoneFrame(points), rot: 0 });
      return;
    }
    if (d.kind === 'zvert') {
      const pts = zonePoints(it);
      const prev = pts[(d.i - 1 + pts.length) % pts.length]!;
      const others = pts.filter((_, k) => k !== d.i);
      const r = snapPoint(p, e, prev, it.id, others);
      setGuides(r.g);
      setCross(r.p);
      const points = pts.map((q, k) => (k === d.i ? { ...q, ...r.p } : q));
      onItem(it.id, { points, ...zoneFrame(points), rot: 0 });
      return;
    }
    if (d.kind === 'wallEnd') {
      const ends = wallEnds(it);
      const fixed = ends[1 - d.end]!;
      const r = snapPoint(p, e, fixed, it.id);
      setGuides(r.g);
      setCross(r.p);
      onItem(it.id, d.end === 0 ? wallFromEnds(r.p, fixed) : wallFromEnds(fixed, r.p));
      return;
    }
    if (d.kind === 'move' && (it.kind === 'entrance' || it.kind === 'window')) {
      const w = snapToWall(outline, { x: p.x - d.dx, y: p.y - d.dy }, it.w);
      if (w) onItem(it.id, { x: w.x, y: w.y, rot: w.rot });
      return;
    }
    if (d.kind === 'move') {
      const cx = p.x - d.dx, cy = p.y - d.dy;
      let nx = s(cx), ny = s(cy);
      const g = { x: [] as number[], y: [] as number[] };
      if (!free) {
        // края и центр предмета прилипают к краям и центрам других предметов и к углам зала
        const b = bbox(itemCorners(it));
        const ox = [b.x0 - it.x, (b.x0 + b.x1) / 2 - it.x, b.x1 - it.x], oy = [b.y0 - it.y, (b.y0 + b.y1) / 2 - it.y, b.y1 - it.y];
        const t = targets(it.id, -1);
        const sx = nearest(ox, cx, t.x, thr), sy = nearest(oy, cy, t.y, thr);
        if (sx) (nx = Math.round(cx + sx.shift)), g.x.push(sx.at);
        if (sy) (ny = Math.round(cy + sy.shift)), g.y.push(sy.at);
      }
      setGuides(g);
      setCross({ x: nx, y: ny });
      onItem(it.id, { x: nx, y: ny });
    }
    else if (d.kind === 'rotate') {
      const a = (Math.atan2(p.y - it.y, p.x - it.x) * 180) / Math.PI + 90;
      onItem(it.id, { rot: ((Math.round(free ? a : Math.round(a / 15) * 15) % 360) + 360) % 360 });
    } else {
      const l = toLocal(it, p);
      if (it.kind === 'entrance' || it.kind === 'window') return onItem(it.id, { w: Math.max(it.kind === 'window' ? 40 : 60, s(Math.abs(l.x) * 2)) });
      // противоположный край (угол) стоит на месте
      const o = d.orig ?? it;
      const lo = toLocal(o, p);
      const ax = (-d.sx * o.w) / 2, ay = (-d.sy * o.h) / 2;
      let w = d.sx ? Math.max(20, s(Math.abs(lo.x - ax))) : o.w;
      let h = d.sy ? Math.max(20, s(Math.abs(lo.y - ay))) : o.h;
      if (FLOOR_KIND[it.kind].round && d.sx && d.sy) w = h = Math.max(w, h);
      const cx = d.sx ? ax + (d.sx * w) / 2 : 0, cy = d.sy ? ay + (d.sy * h) / 2 : 0;
      const r = (o.rot * Math.PI) / 180;
      onItem(it.id, { w, h, x: Math.round(o.x + cx * Math.cos(r) - cy * Math.sin(r)), y: Math.round(o.y + cx * Math.sin(r) + cy * Math.cos(r)) });
    }
  };

  /** Линии, к которым можно прилипнуть: края и центры предметов, углы зала */
  const targets = (skipItem: string | null, skipVert: number) => {
    const x: number[] = [], y: number[] = [];
    items.forEach((o) => {
      if (o.id === skipItem) return;
      if (o.kind === 'wall') wallEnds(o).forEach((pt) => (x.push(pt.x), y.push(pt.y)));
      if (o.kind === 'zone') zonePoints(o).forEach((pt) => (x.push(pt.x), y.push(pt.y)));
      const b = bbox(itemCorners(o));
      x.push(b.x0, (b.x0 + b.x1) / 2, b.x1);
      y.push(b.y0, (b.y0 + b.y1) / 2, b.y1);
    });
    const n = outline.length;
    outline.forEach((pt, i) => {
      if (i !== skipVert) {
        x.push(pt.x);
        y.push(pt.y);
      }
      // середины стен (точки с плюсом); стены у перетаскиваемой точки двигаются вместе с ней
      const j = (i + 1) % n;
      if (i === skipVert || j === skipVert) return;
      const q = outline[j]!;
      x.push((pt.x + q.x) / 2);
      y.push((pt.y + q.y) / 2);
    });
    return { x, y };
  };

  /** Точка стены: к стенам зала, к ориентирам, к сетке; Shift — 45°, Alt — свободно */
  const snapPoint = (raw: P, e: { altKey: boolean; shiftKey: boolean }, anchor: P | null, skipItem: string | null, extra: P[] = []) => {
    const g = { x: [] as number[], y: [] as number[] };
    if (e.altKey) return { p: { x: Math.round(raw.x), y: Math.round(raw.y) }, g };
    if (e.shiftKey && anchor) return { p: constrain45(anchor, raw.x, raw.y), g };
    const thr = 10 * u;
    const w = nearWall(outline, raw, thr);
    if (w) return { p: w, g };
    const q = { x: snap(raw.x), y: snap(raw.y) };
    const t = targets(skipItem, -1);
    extra.forEach((pt) => (t.x.push(pt.x), t.y.push(pt.y)));
    const sx = nearest([0], raw.x, t.x, thr), sy = nearest([0], raw.y, t.y, thr);
    if (sx) (q.x = Math.round(raw.x + sx.shift)), g.x.push(sx.at);
    if (sy) (q.y = Math.round(raw.y + sy.shift)), g.y.push(sy.at);
    return { p: q, g };
  };

  const finishWall = (a: P, b: P) => {
    drawA.current = null;
    setWallDraft(null);
    setGuides({ x: [], y: [] });
    setCross(null);
    if (Math.hypot(b.x - a.x, b.y - a.y) >= 30) onWallDrawn(a, b);
  };

  const end = () => {
    setGuides({ x: [], y: [] });
    setCross(null);
    drag.current = null;
    setDragging(false);
  };
  useEffect(() => {
    if (!dragging) return;
    window.addEventListener('blur', end);
    return () => window.removeEventListener('blur', end);
  }, [dragging]);

  const broken = outlineSelfIntersects(outline);
  const wallPath = outlinePath(outline);
  const outsideIds = useMemo(() => new Set(items.filter((i) => !itemInside(i, outline)).map((i) => i.id)), [items, outline]);
  const zones = items.filter((i) => i.kind === 'zone');
  const rest = items.filter((i) => i.kind !== 'zone');
  const selItem = sel?.type === 'item' || sel?.type === 'zvert' ? items.find((i) => i.id === sel.id) : undefined;
  const OL = mode === 'outline';
  const hs = 10 * u; // размер ручки
  const fs = 12 * u; // подписи интерфейса

  const label = (x: number, y: number, text: string, cls = 'fill-text', bg = 'fill-panel') => {
    const w = text.length * fs * 0.62 + fs;
    return (
      <g pointerEvents="none">
        <rect x={x - w / 2} y={y - fs * 0.85} width={w} height={fs * 1.7} rx={fs * 0.5} className={bg} />
        <text x={x} y={y} dominantBaseline="central" textAnchor="middle" fontSize={fs} fontWeight={800} className={cls}>
          {text}
        </text>
      </g>
    );
  };

  const renderDoor = (it: FloorItem) => {
    const on = selItem?.id === it.id && !OL;
    const w = it.w, sx = it.flip ? 1 : -1, sy = it.door === 'out' ? -1 : 1;
    const hinge = { x: (sx * w) / 2, y: 0 };
    const t = 7 * u;
    return (
      <g
        key={it.id}
        transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}
        className={cn(!OL && 'cursor-move')}
        onPointerDown={(e) => {
          if (OL || drawWall) return;
          onSelect({ type: 'item', id: it.id });
          const p = toWorld(e);
          start(e, { kind: 'move', id: it.id, dx: p.x - it.x, dy: p.y - it.y });
        }}
        role="button"
        aria-label={it.label || 'Вход'}
      >
        <rect x={-w / 2} y={-t * 1.5} width={w} height={t * 3} fill="transparent" />
        {it.door !== 'none' && (
          <path
            d={`M${hinge.x} ${hinge.y}L${hinge.x} ${sy * w}A${w} ${w} 0 0 ${sx * sy > 0 ? 1 : 0} ${-hinge.x} 0`}
            fill="none"
            className="stroke-acc-ink"
            strokeWidth={1.5 * u}
            strokeDasharray={`${4 * u} ${3 * u}`}
            pointerEvents="none"
          />
        )}
        <rect x={-w / 2} y={-t / 2} width={w} height={t} rx={t / 2} className={cn('fill-acc-ink', on && 'stroke-text')} strokeWidth={on ? 3 * u : 0} />
        <text
          transform={`translate(0 ${-sy * 16 * u}) rotate(${(-it.rot)})`}
          dominantBaseline="central"
          textAnchor="middle"
          fontSize={fs}
          fontWeight={800}
          className="fill-acc-ink"
          pointerEvents="none"
        >
          {it.label || 'Вход'}
        </text>
      </g>
    );
  };

  const renderWall = (it: FloorItem) => {
    const on = selItem?.id === it.id && !OL;
    const t = it.wallType ?? 'solid';
    return (
      <g
        key={it.id}
        transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}
        className={cn(!OL && !drawWall && 'cursor-move')}
        onPointerDown={(e) => {
          if (OL || drawWall) return;
          onSelect({ type: 'item', id: it.id });
          const p = toWorld(e);
          start(e, { kind: 'move', id: it.id, dx: p.x - it.x, dy: p.y - it.y });
        }}
        role="button"
        aria-label={t === 'glass' ? 'Стеклянная стена' : t === 'rail' ? 'Перила' : 'Стена'}
      >
        <rect
          x={-it.w / 2}
          y={-it.h / 2}
          width={it.w}
          height={it.h}
          rx={2 * u}
          className={t === 'solid' ? 'fill-text' : t === 'glass' ? 'fill-panel-2 stroke-text' : 'fill-transparent stroke-text'}
          strokeWidth={1.5 * u}
          strokeDasharray={t === 'rail' ? `${6 * u} ${4 * u}` : undefined}
        />
        {t === 'glass' && <line x1={-it.w / 2} x2={it.w / 2} y1={0} y2={0} className="stroke-text" strokeWidth={1.5 * u} pointerEvents="none" />}
        {on && <rect x={-it.w / 2 - 4 * u} y={-it.h / 2 - 4 * u} width={it.w + 8 * u} height={it.h + 8 * u} rx={4 * u} fill="none" className="stroke-acc-ink" strokeWidth={2 * u} pointerEvents="none" />}
      </g>
    );
  };

  const renderZone = (it: FloorItem) => {
    const pts = zonePoints(it);
    const on = selItem?.id === it.id && !OL;
    const hex = ZONE_COLOR_HEX[it.color ?? 'lime'];
    const b = bbox(pts);
    const tag = [it.label || 'Зона', ...(it.audience ?? []).slice(0, 2), it.deposit ? `от ${formatRub(it.deposit)}` : ''].filter(Boolean).join(' · ');
    return (
      <g
        key={it.id}
        className={cn(!OL && !drawWall && 'cursor-move')}
        onPointerDown={(e) => {
          if (OL || drawWall) return;
          onSelect({ type: 'item', id: it.id });
          const p = toWorld(e);
          start(e, { kind: 'zmove', id: it.id, sx: p.x, sy: p.y, orig: pts });
        }}
        role="button"
        aria-label={`Зона ${it.label}`}
      >
        <path d={outlinePath(pts)} fill={hex} fillOpacity={on ? 0.16 : 0.1} stroke={hex} strokeWidth={(on ? 2.5 : 1.5) * u} strokeDasharray={`${6 * u} ${4 * u}`} strokeLinejoin="round" />
        <text x={b.x0 + 12 * u} y={b.y0 + 18 * u} fontSize={fs} fontWeight={800} fill={hex} pointerEvents="none">
          {tag}
        </text>
      </g>
    );
  };

  const renderWindow = (it: FloorItem) => {
    const on = selItem?.id === it.id && !OL;
    const t = it.windowType ?? 'window';
    const th = (t === 'window' ? 9 : 13) * u;
    return (
      <g
        key={it.id}
        transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}
        className={cn(!OL && !drawWall && 'cursor-move')}
        onPointerDown={(e) => {
          if (OL || drawWall) return;
          onSelect({ type: 'item', id: it.id });
          const p = toWorld(e);
          start(e, { kind: 'move', id: it.id, dx: p.x - it.x, dy: p.y - it.y });
        }}
        role="button"
        aria-label={t === 'panoramic' ? 'Панорамное окно' : t === 'showcase' ? 'Витрина' : 'Окно'}
      >
        <rect x={-it.w / 2} y={-th / 2} width={it.w} height={th} className={t === 'showcase' ? 'fill-acc-soft stroke-text' : 'fill-panel stroke-text'} strokeWidth={2 * u} />
        <line x1={-it.w / 2} x2={it.w / 2} y1={0} y2={0} className="stroke-text" strokeWidth={1.2 * u} strokeDasharray={t === 'panoramic' ? `${5 * u} ${3 * u}` : undefined} pointerEvents="none" />
        {on && <rect x={-it.w / 2 - 4 * u} y={-th / 2 - 4 * u} width={it.w + 8 * u} height={th + 8 * u} rx={3 * u} fill="none" className="stroke-acc-ink" strokeWidth={2 * u} pointerEvents="none" />}
      </g>
    );
  };

  const renderItem = (it: FloorItem) => {
    if (it.kind === 'window') return renderWindow(it);
    if (it.kind === 'zone') return renderZone(it);
    if (it.kind === 'entrance') return renderDoor(it);
    if (it.kind === 'wall') return renderWall(it);
    const k = FLOOR_KIND[it.kind];
    const on = selItem?.id === it.id && !OL;
    const out = outsideIds.has(it.id);
    const seat = isSeatKind(it.kind);
    const off = seat && it.bookable === false;
    const shapeCls = cn(
      it.kind === 'column'
          ? cn('fill-panel-2', on ? 'stroke-text' : 'stroke-muted')
          : seat
            ? cn(on ? 'fill-acc stroke-text' : 'fill-panel stroke-acc-ink', off && !on && 'stroke-muted')
            : 'fill-panel-2 stroke-line',
      out && 'stroke-bad',
    );
    const common = { className: shapeCls, strokeWidth: (on ? 2.5 : 1.5) * u, strokeDasharray: off ? `${6 * u} ${4 * u}` : undefined };
    const txt = it.label || (it.kind === 'column' ? '' : k.title);
    const tSize = Math.min(Math.min(it.w, it.h) * 0.42, 15 * u);
    return (
      <g
        key={it.id}
        transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}
        className={cn(!OL && 'cursor-move')}
        onPointerDown={(e) => {
          if (OL || drawWall) return;
          onSelect({ type: 'item', id: it.id });
          const p = toWorld(e);
          start(e, { kind: 'move', id: it.id, dx: p.x - it.x, dy: p.y - it.y });
        }}
        onDoubleClick={() => !OL && onDoubleItem(it.id)}
        role="button"
        aria-label={`${k.title}${it.label ? ' ' + it.label : ''}${out ? ', за пределами зала' : ''}`}
      >
        {k.round ? <ellipse rx={it.w / 2} ry={it.h / 2} {...common} /> : <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} rx={it.kind === 'column' ? 2 : 10} {...common} />}
        {it.kind === 'column' && (
          <path d={`M${-it.w / 2} ${-it.h / 2}L${it.w / 2} ${it.h / 2}M${it.w / 2} ${-it.h / 2}L${-it.w / 2} ${it.h / 2}`} className={out ? 'stroke-bad' : 'stroke-muted'} strokeWidth={common.strokeWidth} pointerEvents="none" />
        )}
        {txt && (
          <text transform={`rotate(${-it.rot})`} dominantBaseline="central" textAnchor="middle" fontSize={seat ? tSize : Math.min(tSize, fs)} fontWeight={800} className={seat ? (on ? 'fill-on-acc' : 'fill-text') : 'fill-muted'} pointerEvents="none">
            {txt}
          </text>
        )}
      </g>
    );
  };

  const handles = () => {
    if (!selItem || OL) return null;
    const it = selItem;
    if (it.kind === 'zone') {
      const pts = zonePoints(it);
      const hex = ZONE_COLOR_HEX[it.color ?? 'lime'];
      const n = pts.length;
      const b = bbox(pts);
      return (
        <g>
          {pts.map((p, i) => {
            const q = pts[(i + 1) % n]!;
            const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
            return (
              <g
                key={`zm${i}`}
                className="cursor-copy"
                onPointerDown={(e) => {
                  onCheckpoint();
                  const points = [...pts.slice(0, i + 1), { x: snap(mx), y: snap(my) }, ...pts.slice(i + 1)];
                  onItem(it.id, { points, ...zoneFrame(points), rot: 0 });
                  onSelect({ type: 'zvert', id: it.id, i: i + 1 });
                  e.stopPropagation();
                  e.preventDefault();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  moved.current = true;
                  drag.current = { kind: 'zvert', id: it.id, i: i + 1 };
                  setDragging(true);
                }}
              >
                <circle cx={mx} cy={my} r={hs * 0.8} className="fill-panel" stroke={hex} strokeWidth={1.5 * u} strokeDasharray={`${3 * u} ${2 * u}`} />
                <path d={`M${mx - hs * 0.4} ${my}H${mx + hs * 0.4}M${mx} ${my - hs * 0.4}V${my + hs * 0.4}`} stroke={hex} strokeWidth={2 * u} pointerEvents="none" />
                <title>Добавить точку зоны</title>
              </g>
            );
          })}
          {pts.map((p, i) => {
            const on = sel?.type === 'zvert' && sel.i === i;
            return (
              <circle
                key={`zv${i}`}
                cx={p.x}
                cy={p.y}
                r={hs * 0.85}
                className={cn('cursor-grab', on ? 'fill-acc' : 'fill-panel')}
                stroke={hex}
                strokeWidth={3 * u}
                onPointerDown={(e) => {
                  onSelect({ type: 'zvert', id: it.id, i });
                  start(e, { kind: 'zvert', id: it.id, i });
                }}
              >
                <title>{`Точка зоны ${i + 1}`}</title>
              </circle>
            );
          })}
          {label((b.x0 + b.x1) / 2, b.y1 - 16 * u, `${it.label || 'Зона'} · ${(outlineAreaOf(pts)).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} м²`, 'fill-panel', 'fill-acc-ink')}
        </g>
      );
    }
    if (it.kind === 'wall')
      return (
        <g>
          {wallEnds(it).map((pt, k) => (
            <circle
              key={k}
              cx={pt.x}
              cy={pt.y}
              r={hs * 0.8}
              className={cn('cursor-grab stroke-text', k === 0 ? 'fill-acc' : 'fill-panel')}
              strokeWidth={3 * u}
              onPointerDown={(e) => start(e, { kind: 'wallEnd', id: it.id, end: k as 0 | 1 })}
            />
          ))}
          {label(it.x - Math.sin((it.rot * Math.PI) / 180) * (it.h / 2 + 16 * u), it.y + Math.cos((it.rot * Math.PI) / 180) * (it.h / 2 + 16 * u), `${toM(it.w)} м`, 'fill-bg', 'fill-text')}
        </g>
      );
    if (it.kind === 'entrance' || it.kind === 'window')
      return (
        <g transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}>
          {[-1, 1].map((sx) => (
            <rect key={sx} x={(sx * it.w) / 2 - hs / 2} y={-hs / 2} width={hs} height={hs} rx={2 * u} className="cursor-ew-resize fill-panel stroke-text" strokeWidth={2 * u} onPointerDown={(e) => start(e, { kind: 'resize', id: it.id, sx: 0, sy: 0 })} />
          ))}
        </g>
      );
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    const edges = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const;
    return (
      <g transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}>
        <line x1={0} y1={-it.h / 2} x2={0} y2={-it.h / 2 - 22 * u} className="stroke-text" strokeWidth={1.5 * u} />
        <circle
          cx={0}
          cy={-it.h / 2 - 22 * u}
          r={hs * 0.6}
          className="cursor-grab fill-panel stroke-text"
          strokeWidth={2 * u}
          onPointerDown={(e) => start(e, { kind: 'rotate', id: it.id })}
        >
          <title>Повернуть</title>
        </circle>
        {edges.map(([sx, sy]) => (
          <rect
            key={`e${sx}${sy}`}
            x={(sx * it.w) / 2 - (sx ? hs * 0.35 : hs * 0.8)}
            y={(sy * it.h) / 2 - (sy ? hs * 0.35 : hs * 0.8)}
            width={sx ? hs * 0.7 : hs * 1.6}
            height={sy ? hs * 0.7 : hs * 1.6}
            rx={2 * u}
            className={cn('fill-panel stroke-text', sx ? 'cursor-ew-resize' : 'cursor-ns-resize')}
            strokeWidth={2 * u}
            onPointerDown={(e) => start(e, { kind: 'resize', id: it.id, sx, sy, orig: it })}
          >
            <title>{sx ? 'Ширина' : 'Глубина'}</title>
          </rect>
        ))}
        {corners.map(([sx, sy]) => (
          <rect
            key={`${sx}${sy}`}
            x={(sx * it.w) / 2 - hs / 2}
            y={(sy * it.h) / 2 - hs / 2}
            width={hs}
            height={hs}
            rx={2 * u}
            className={cn('fill-panel stroke-text', sx === sy ? 'cursor-nwse-resize' : 'cursor-nesw-resize')}
            strokeWidth={2 * u}
            onPointerDown={(e) => start(e, { kind: 'resize', id: it.id, sx, sy, orig: it })}
          />
        ))}
      </g>
    );
  };

  const outlineUi = () => {
    if (!OL) return null;
    const n = outline.length;
    const ccw = (() => {
      let a = 0;
      outline.forEach((p, i) => {
        const q = outline[(i + 1) % n]!;
        a += p.x * q.y - q.x * p.y;
      });
      return a < 0;
    })();
    const selV = sel?.type === 'vert' ? outline[sel.i] : undefined;
    return (
      <g>
        {outline.map((p, i) => {
          const q = outline[(i + 1) % n]!;
          const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
          const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
          const s = ccw ? -1 : 1;
          const nx = (-(q.y - p.y) / d) * s, ny = ((q.x - p.x) / d) * s;
          return (
            <g key={`e${i}`}>
              {label(mx + nx * 22 * u, my + ny * 22 * u, `${toM(d)} м`, 'fill-bg', 'fill-text')}
              <g
                className="cursor-copy"
                onPointerDown={(e) => {
                  const pt = { x: snap(mx), y: snap(my) };
                  onCheckpoint();
                  const next = [...outline.slice(0, i + 1), pt, ...outline.slice(i + 1)];
                  onOutline(next);
                  onSelect({ type: 'vert', i: i + 1 });
                  e.stopPropagation();
                  e.preventDefault();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  moved.current = true;
                  drag.current = { kind: 'vert', i: i + 1 };
                  setDragging(true);
                }}
              >
                <circle cx={mx} cy={my} r={hs * 0.9} className="fill-panel stroke-text" strokeWidth={1.5 * u} strokeDasharray={`${3 * u} ${2 * u}`} />
                <path d={`M${mx - hs * 0.45} ${my}H${mx + hs * 0.45}M${mx} ${my - hs * 0.45}V${my + hs * 0.45}`} className="stroke-text" strokeWidth={2 * u} pointerEvents="none" />
                <title>Добавить точку</title>
              </g>
            </g>
          );
        })}
        {outline.map((p, i) => {
          const on = sel?.type === 'vert' && sel.i === i;
          return (
            <circle
              key={`v${i}`}
              cx={p.x}
              cy={p.y}
              r={hs * 0.9}
              className={cn('cursor-grab stroke-text', on ? 'fill-acc' : 'fill-panel')}
              strokeWidth={3 * u}
              onPointerDown={(e) => {
                onSelect({ type: 'vert', i });
                start(e, { kind: 'vert', i });
              }}
            >
              <title>{`Точка ${i + 1}`}</title>
            </circle>
          );
        })}
        {selV && sel?.type === 'vert' && label(selV.x + 70 * u, selV.y + 24 * u, `Точка ${sel.i + 1} · ${toM(selV.x)} × ${toM(selV.y)} м`)}
      </g>
    );
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      role="group"
      aria-label="Редактор схемы зала"
      className={cn('block max-h-[72vh] w-full touch-none rounded-[14px] border border-line bg-input select-none', drawWall && 'cursor-crosshair')}
      style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
      onPointerMove={(e) => {
        if (drawWall && drawA.current) {
          const r = snapPoint(toWorld(e), e, drawA.current, null);
          setGuides(r.g);
          setWallDraft({ a: drawA.current, b: r.p });
          return;
        }
        onMove(e);
      }}
      onPointerUp={() => {
        // протянули мышью — стена готова; просто кликнули — ждём второй клик
        if (drawWall && drawA.current && wallDraft && Math.hypot(wallDraft.b.x - wallDraft.a.x, wallDraft.b.y - wallDraft.a.y) >= 30) return finishWall(wallDraft.a, wallDraft.b);
        end();
      }}
      onPointerCancel={end}
      onPointerDown={(e) => {
        if (drawWall) {
          const r = snapPoint(toWorld(e), e, drawA.current, null);
          if (drawA.current) return finishWall(drawA.current, r.p);
          drawA.current = r.p;
          setWallDraft({ a: r.p, b: r.p });
          svgRef.current?.setPointerCapture(e.pointerId);
          return;
        }
        onSelect(null);
      }}
    >
      <defs>
        <pattern id={`g${pid}`} width={100} height={100} patternUnits="userSpaceOnUse" x={0} y={0}>
          <path d="M50 0V100M0 50H100" fill="none" className="stroke-line" strokeWidth={0.6} vectorEffect="non-scaling-stroke" opacity={0.6} />
          <path d="M0 0V100M0 0H100" fill="none" className="stroke-line" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
        </pattern>
      </defs>
      {bgUrl && <image href={bgUrl} x={BG.x} y={BG.y} width={BG.w} height={BG.h} opacity={bgOpacity / 100} preserveAspectRatio="xMidYMid meet" pointerEvents="none" />}
      <path d={wallPath} className="fill-panel" fillOpacity={bgUrl ? 0.35 : 1} />
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={`url(#g${pid})`} pointerEvents="none" />
      <g opacity={OL ? 0.3 : 1} pointerEvents={OL ? 'none' : undefined}>
        {zones.map(renderItem)}
        {rest.map(renderItem)}
      </g>
      <path d={wallPath} fill="none" className={broken ? 'stroke-bad' : 'stroke-text'} strokeWidth={4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" pointerEvents="none" />
      {cross && (
        <g pointerEvents="none" className="stroke-muted" opacity={0.7}>
          {!guides.x.length && <line x1={cross.x} x2={cross.x} y1={vb.y} y2={vb.y + vb.h} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 4" />}
          {!guides.y.length && <line y1={cross.y} y2={cross.y} x1={vb.x} x2={vb.x + vb.w} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 4" />}
        </g>
      )}
      {guides.x.map((x, i) => (
        <line key={`gx${i}`} x1={x} x2={x} y1={vb.y} y2={vb.y + vb.h} className="stroke-hot" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      ))}
      {guides.y.map((y, i) => (
        <line key={`gy${i}`} y1={y} y2={y} x1={vb.x} x2={vb.x + vb.w} className="stroke-hot" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      ))}
      {wallDraft && (
        <g pointerEvents="none">
          <line x1={wallDraft.a.x} y1={wallDraft.a.y} x2={wallDraft.b.x} y2={wallDraft.b.y} className="stroke-text" strokeWidth={50} strokeOpacity={0.55} />
          <circle cx={wallDraft.a.x} cy={wallDraft.a.y} r={hs * 0.7} className="fill-acc stroke-text" strokeWidth={2 * u} />
          {label((wallDraft.a.x + wallDraft.b.x) / 2, (wallDraft.a.y + wallDraft.b.y) / 2 - 40 * u, `${toM(Math.hypot(wallDraft.b.x - wallDraft.a.x, wallDraft.b.y - wallDraft.a.y))} м`, 'fill-bg', 'fill-text')}
        </g>
      )}
      {handles()}
      {outlineUi()}
    </svg>
  );
}

/** Ближайшая линия-ориентир для любого из отступов (край, центр) в пределах порога */
function nearest(offsets: number[], pos: number, lines: number[], thr: number): { shift: number; at: number } | null {
  let best: { shift: number; at: number } | null = null;
  for (const o of offsets)
    for (const l of lines) {
      const shift = l - (pos + o);
      if (Math.abs(shift) <= thr && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at: l };
    }
  return best;
}
