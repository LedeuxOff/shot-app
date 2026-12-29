import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FLOOR_ITEM_KINDS,
  FLOOR_KIND,
  FLOOR_LIMITS,
  FLOOR_PRESETS,
  isSeatKind,
  itemInside,
  outlineArea,
  outlineSelfIntersects,
  presetOutline,
  type FloorItem,
  type FloorItemKind,
  type FloorPlan,
  type FloorPlanInput,
  type FloorPoint,
  ZONE_AUDIENCES,
  ZONE_COLORS,
  ZONE_COLOR_HEX,
  zoneFrame,
  zoneOf,
  nearWindow,
  type ZoneColor,
} from '@shot/shared';
import { Button, cn, Segmented, Toggle, useToast } from '@shot/ui';
import { ApiError } from '@/lib/api';
import { pickFile, uploadImage } from '@/lib/upload';
import { FloorCanvas, type Mode, type Sel } from './FloorCanvas';
import { bbox, newItem, shifted, snapToWall, uid, toM, wallFromEnds, zonePoints } from './geometry';
import { useSaveFloors } from './api';
import { useSession } from '@/app/session';

type Draft = FloorPlanInput & { key: string; bgUrl: string | null };
const fromServer = (f: FloorPlan): Draft => ({ ...f, key: f.id });
const blank = (name: string): Draft => ({ key: uid(), name, outline: presetOutline('rect'), items: [], bgKey: null, bgUrl: null, bgOpacity: 40 });
const strip = (d: Draft[]) => JSON.stringify(d.map(({ key: _k, bgUrl: _u, ...rest }) => rest));
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');

/** Состояние с историей для «отменить / вернуть» */
function useHistory<T>(initial: T) {
  const [h, setH] = useState({ past: [] as T[], present: initial, future: [] as T[] });
  const set = useCallback((fn: (p: T) => T, push = true) => setH((s) => ({ past: push ? [...s.past.slice(-99), s.present] : s.past, present: fn(s.present), future: push ? [] : s.future })), []);
  const checkpoint = useCallback(() => setH((s) => ({ past: [...s.past.slice(-99), s.present], present: s.present, future: [] })), []);
  const undo = useCallback(() => setH((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1]!, future: [s.present, ...s.future] } : s)), []);
  const redo = useCallback(() => setH((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0]!, future: s.future.slice(1) } : s)), []);
  const reset = useCallback((v: T) => setH({ past: [], present: v, future: [] }), []);
  return { value: h.present, set, checkpoint, undo, redo, reset };
}

const TOOL_ICON: Record<FloorItemKind, string> = {
  table_round: 'size-8 rounded-full border-[1.5px] border-acc-ink bg-panel',
  table_square: 'size-8 rounded-md border-[1.5px] border-acc-ink bg-panel',
  table_long: 'h-5 w-8 rounded-md border-[1.5px] border-acc-ink bg-panel',
  sofa: 'h-5 w-8 rounded-[10px] border-[1.5px] border-acc-ink bg-panel',
  bar_seat: 'size-6 rounded-full border-[1.5px] border-acc-ink bg-panel',
  bar: 'h-5 w-8 rounded bg-panel-2',
  stage: 'size-8 rounded bg-panel-2',
  column: "size-[22px] rounded-[2px] border-2 border-muted bg-panel-2 bg-[linear-gradient(45deg,transparent_calc(50%-1px),var(--muted)_calc(50%-1px)_calc(50%+1px),transparent_calc(50%+1px)),linear-gradient(-45deg,transparent_calc(50%-1px),var(--muted)_calc(50%-1px)_calc(50%+1px),transparent_calc(50%+1px))]",
  entrance: 'h-2 w-8 rounded-sm bg-acc-ink',
  wall: 'h-2.5 w-8 rounded-[1px] bg-text',
  window: 'h-2.5 w-8 border-2 border-text bg-[linear-gradient(var(--text),var(--text))] bg-[length:100%_1.5px] bg-center bg-no-repeat',
  zone: 'size-8 rounded-xl border-[1.5px] border-dashed border-line bg-panel-2',
};

export function FloorEditor({ floors }: { floors: FloorPlan[] }) {
  const toast = useToast();
  const save = useSaveFloors();
  const venueId = useSession().venue?.id;
  const draftKey = `shot:floors:${venueId}`;
  const initial = useMemo(() => (floors.length ? floors.map(fromServer) : [blank('Основной зал')]), [floors]);
  const [saved, setSaved] = useState(() => strip(initial));
  // несохранённый черновик из прошлого визита (ушли «Назад», закрыли вкладку)
  const [restored] = useState(() => readDraft(draftKey, strip(initial)));
  const doc = useHistory<Draft[]>(restored ?? initial);
  const [fi, setFi] = useState(0);
  const [mode, setMode] = useState<Mode>(floors.length ? 'items' : 'outline');
  const [sel, setSel] = useState<Sel>(null);
  const [uploading, setUploading] = useState(false);
  const [drawWall, setDrawWall] = useState(false);

  const draft = doc.value;
  const floor = draft[Math.min(fi, draft.length - 1)]!;
  const dirty = strip(draft) !== saved;
  const broken = outlineSelfIntersects(floor.outline);

  const setFloor = useCallback(
    (fn: (f: Draft) => Draft, push = true) => doc.set((d) => d.map((f, i) => (i === Math.min(fi, d.length - 1) ? fn(f) : f)), push),
    [doc, fi],
  );
  const patchItem = (id: string, patch: Partial<FloorItem>, push = true) => setFloor((f) => ({ ...f, items: f.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }), push);
  const removeItem = (id: string) => {
    setFloor((f) => ({ ...f, items: f.items.filter((i) => i.id !== id).map((i) => (i.zoneId === id ? { ...i, zoneId: null } : i)) }));
    setSel(null);
  };
  const duplicate = (id: string) => {
    const it = floor.items.find((i) => i.id === id);
    if (!it) return;
    if (floor.items.length >= FLOOR_LIMITS.items) return toast.error(`На этаже — до ${FLOOR_LIMITS.items} предметов`);
    const copy = newItem(it.kind, floor.items, { x: it.x + 40, y: it.y + 40 });
    let next: FloorItem = { ...it, id: copy.id, x: copy.x, y: copy.y, label: copy.label };
    if (it.kind === 'zone') next = { ...it, ...shifted(it, 50, 50), id: copy.id, label: `${it.label} копия`.slice(0, FLOOR_LIMITS.label) };
    if (it.kind === 'entrance' || it.kind === 'window') {
      const w = snapToWall(floor.outline, { x: it.x + it.w * 1.5 * Math.cos((it.rot * Math.PI) / 180), y: it.y + it.w * 1.5 * Math.sin((it.rot * Math.PI) / 180) }, it.w);
      if (w) next = { ...next, x: w.x, y: w.y, rot: w.rot };
    }
    setFloor((f) => ({ ...f, items: [...f.items, next] }));
    setSel({ type: 'item', id: next.id });
  };
  const removeVert = (i: number) => {
    if (floor.outline.length <= 3) return toast.error('В контуре нужно минимум 3 точки');
    setFloor((f) => ({ ...f, outline: f.outline.filter((_, k) => k !== i) }));
    setSel(null);
  };

  const add = (kind: FloorItemKind) => {
    if (floor.items.length >= FLOOR_LIMITS.items) return toast.error(`На этаже — до ${FLOOR_LIMITS.items} предметов`);
    if (kind === 'wall') {
      setMode('items');
      setSel(null);
      setDrawWall(true);
      return;
    }
    setDrawWall(false);
    const b = bbox(floor.outline);
    let it = newItem(kind, floor.items, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
    if (kind === 'entrance' || kind === 'window') {
      // на самую длинную стену, рядом с её серединой
      const n = floor.outline.length;
      const i = floor.outline.reduce((bi, p, k) => {
        const len = (j: number) => Math.hypot(floor.outline[(j + 1) % n]!.x - floor.outline[j]!.x, floor.outline[(j + 1) % n]!.y - floor.outline[j]!.y);
        return len(k) > len(bi) ? k : bi;
      }, 0);
      const a = floor.outline[i]!, c = floor.outline[(i + 1) % n]!;
      const w = snapToWall(floor.outline, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, it.w);
      if (w) it = { ...it, x: w.x, y: w.y, rot: w.rot };
    }
    setFloor((f) => ({ ...f, items: [...f.items, it] }));
    setMode('items');
    setSel({ type: 'item', id: it.id });
  };

  // клавиатура: удалить, сдвинуть стрелками, отменить
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) doc.redo();
        else doc.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        doc.redo();
        return;
      }
      if (e.key === 'Escape' && drawWall) return setDrawWall(false);
      if (!sel) return;
      if (e.key === 'Escape') return setSel(null);
      if (sel.type === 'zvert') {
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        const z = floor.items.find((i) => i.id === sel.id);
        if (!z) return;
        const pts = zonePoints(z);
        if (pts.length <= 3) return toast.error('В зоне нужно минимум 3 точки');
        const points = pts.filter((_, k) => k !== sel.i);
        patchItem(z.id, { points, ...zoneFrame(points), rot: 0 });
        return setSel({ type: 'item', id: z.id });
      }
      if (sel.type === 'item') {
        if (e.key === 'Delete' || e.key === 'Backspace') return removeItem(sel.id);
        if (mod && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          return duplicate(sel.id);
        }
        const step = e.shiftKey ? 50 : 10;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        const it = floor.items.find((i) => i.id === sel.id);
        if (d && it) {
          e.preventDefault();
          patchItem(it.id, shifted(it, d[0]!, d[1]!));
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') removeVert(sel.i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!restored) return;
    // «отменить» вернёт сохранённую версию
    doc.reset(initial);
    doc.set(() => restored);
    toast.show({ tone: 'info', title: 'Вернули несохранённые изменения', text: 'Сохраните схему или нажмите Ctrl + Z, чтобы вернуть сохранённую версию' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (dirty) localStorage.setItem(draftKey, JSON.stringify({ base: saved, draft }));
        else localStorage.removeItem(draftKey);
      } catch {
        /* хранилище недоступно — просто не сохраняем черновик */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [draft, dirty, saved, draftKey]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const submit = () => {
    const bad = draft.find((f) => outlineSelfIntersects(f.outline));
    if (bad) return toast.error(`«${bad.name}»: стены пересекаются`, 'Поправьте контур зала и сохраните снова');
    save.mutate(
      // столы получают зону по положению на схеме
      draft.map(({ key: _k, bgUrl: _u, ...f }) => ({ ...f, items: f.items.map((i) => (isSeatKind(i.kind) ? { ...i, zoneId: zoneOf(i, f.items)?.id ?? null } : i)) })),
      {
        onSuccess: (res) => {
          const next = res.map(fromServer);
          doc.reset(next);
          setSaved(strip(next));
          setSel(null);
          const outside = draft.reduce((n, f) => n + f.items.filter((i) => !itemInside(i, f.outline)).length, 0);
          if (outside) toast.show({ tone: 'info', title: 'Схема сохранена', text: `${outside} предм. стоят за стенами — гости их не увидят` });
          else toast.success('Схема сохранена');
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  const addFloor = () => {
    if (draft.length >= FLOOR_LIMITS.floors) return toast.error(`До ${FLOOR_LIMITS.floors} этажей`);
    doc.set((d) => [...d, blank(`Этаж ${d.length + 1}`)]);
    setFi(draft.length);
    setMode('outline');
    setSel(null);
  };
  const removeFloor = () => {
    if (draft.length <= 1) return;
    doc.set((d) => d.filter((_, i) => i !== fi));
    setFi(0);
    setSel(null);
  };

  const uploadBg = async () => {
    const file = await pickFile();
    if (!file) return;
    setUploading(true);
    try {
      const t = await uploadImage('floor', file);
      setFloor((f) => ({ ...f, bgKey: t.key, bgUrl: t.publicUrl }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const selItem = sel?.type === 'item' || sel?.type === 'zvert' ? floor.items.find((i) => i.id === sel.id) : undefined;
  const selVert = sel?.type === 'vert' ? floor.outline[sel.i] : undefined;
  const seats = floor.items.filter((i) => isSeatKind(i.kind));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_300px] lg:items-start">
        <section className="flex flex-col gap-1.5 rounded-[18px] border border-line bg-panel p-3.5">
          <b className="text-[13px]">Добавить</b>
          <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
            {FLOOR_ITEM_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => add(k)} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-transparent p-2 text-left hover:border-line hover:bg-panel-2">
                <span className="flex w-8 shrink-0 justify-center">
                  <span className={TOOL_ICON[k]} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="text-[13px]">{FLOOR_KIND[k].title}</b>
                  <span className="text-xs text-muted">{FLOOR_KIND[k].sub}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              {draft.map((f, i) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setFi(i);
                    setSel(null);
                  }}
                  className={cn('h-[34px] cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', i === fi ? 'border-text bg-text text-bg' : 'border-line bg-panel text-text')}
                >
                  {f.name || 'Без названия'}
                </button>
              ))}
              <button type="button" onClick={addFloor} className="h-[34px] cursor-pointer rounded-[10px] border border-dashed border-line px-3 text-[13px] font-bold text-muted hover:text-text">
                + Этаж
              </button>
            </div>
            <Segmented
              label="Режим редактора"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setDrawWall(false);
                setSel(null);
              }}
              options={[
                { value: 'items', label: 'Расстановка' },
                { value: 'outline', label: 'Контур зала' },
              ]}
            />
            <span className="flex-1" />
            <span className="hidden text-xs text-muted xl:inline">{drawWall ? 'Кликните начало и конец стены · Esc — отмена' : mode === 'outline' ? 'Тяните точки · + на стене добавит точку' : 'Перетаскивайте предметы · двойной клик — повернуть'}</span>
            <Button
              variant="ghost"
              className="h-[38px] gap-1.5 px-3 text-[13px]"
              disabled={save.isPending || (!floor.items.length && strip([floor]) === strip([{ ...floor, outline: presetOutline('rect') }]))}
              onClick={() => {
                // этаж с чистого листа: прямоугольный контур, без предметов
                setFloor((f) => ({ ...f, outline: presetOutline('rect'), items: [] }));
                setMode('outline');
                setSel(null);
                toast.show({ tone: 'info', title: `«${floor.name}» сброшен`, text: 'Ctrl + Z вернёт схему обратно' });
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 4v6h6M4.5 15a8 8 0 102-8.3L4 10" />
              </svg>
              Сбросить
            </Button>
            <Button className="h-[38px] text-[13px]" disabled={!dirty || save.isPending} onClick={submit}>
              {save.isPending ? 'Сохраняем…' : dirty ? 'Сохранить схему' : 'Сохранено'}
            </Button>
          </div>
          <FloorCanvas
            outline={floor.outline}
            items={floor.items}
            mode={mode}
            sel={sel}
            bgUrl={floor.bgUrl}
            bgOpacity={floor.bgOpacity}
            onSelect={setSel}
            onCheckpoint={doc.checkpoint}
            onItem={(id, p) => patchItem(id, p, false)}
            onOutline={(pts) => setFloor((f) => ({ ...f, outline: pts }), false)}
            drawWall={drawWall}
            onWallDrawn={(a, b) => {
              const it = { ...newItem('wall', floor.items, a), ...wallFromEnds(a, b) };
              setFloor((f) => ({ ...f, items: [...f.items, it] }));
              setSel({ type: 'item', id: it.id });
              setDrawWall(false);
            }}
            onDoubleItem={(id) => {
              const it = floor.items.find((i) => i.id === id);
              if (it) patchItem(id, { rot: (it.rot + 15) % 360 });
            }}
          />
          {broken && <span className="text-xs font-bold text-bad">Стены пересекаются — перетащите точки так, чтобы контур не перекрещивался</span>}
        </section>

        {mode === 'outline' ? (
          <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
            <span className="flex flex-col gap-0.5">
              <h2 className="m-0 font-display text-[17px] font-medium">Контур зала</h2>
              <span className="text-xs text-muted">
                {floor.outline.length} точек · {outlineArea(floor.outline).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} м²
              </span>
            </span>
            <TextField label="Название этажа" value={floor.name} max={FLOOR_LIMITS.name} onCommit={(v) => setFloor((f) => ({ ...f, name: v.trim() || f.name }))} />
            <span className="text-[13px] font-bold">Начать с формы</span>
            <div className="grid grid-cols-3 gap-1.5">
              {FLOOR_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setFloor((f) => ({ ...f, outline: presetOutline(p.key) }));
                    setSel(null);
                  }}
                  className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-line bg-input px-1 py-2 text-text hover:border-text"
                >
                  <PresetIcon points={p.points} />
                  <span className="text-[11px] font-bold">{p.name}</span>
                </button>
              ))}
            </div>
            {selVert && sel?.type === 'vert' ? (
              <>
                <div className="flex flex-col gap-0.5 border-t border-line pt-3">
                  <b className="text-sm">
                    Точка {sel.i + 1} из {floor.outline.length}
                  </b>
                  <span className="text-xs text-muted">Тяните на схеме или введите точно</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumField label="От левого края" unit="м" value={selVert.x / 100} step={0.1} onCommit={(v) => setFloor((f) => ({ ...f, outline: f.outline.map((p, i) => (i === sel.i ? { ...p, x: Math.round(v * 100) } : p)) }))} />
                  <NumField label="От верхнего края" unit="м" value={selVert.y / 100} step={0.1} onCommit={(v) => setFloor((f) => ({ ...f, outline: f.outline.map((p, i) => (i === sel.i ? { ...p, y: Math.round(v * 100) } : p)) }))} />
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" className="h-[38px] flex-1 text-[13px]" onClick={() => setFloor((f) => ({ ...f, outline: f.outline.map((p, i) => (i === sel.i ? { ...p, r: p.r ? 0 : 150 } : p)) }))}>
                    {selVert.r ? 'Острый угол' : 'Скруглить угол'}
                  </Button>
                  <Button variant="danger" className="h-[38px] flex-1 text-[13px]" onClick={() => removeVert(sel.i)}>
                    Удалить точку
                  </Button>
                </div>
              </>
            ) : (
              <span className="border-t border-line pt-3 text-xs text-muted">Выберите точку на схеме, чтобы ввести координаты или скруглить угол</span>
            )}
            <div className="flex flex-col gap-0.5 border-t border-line pt-3">
              <b className="text-sm">Подложка</b>
              <span className="text-xs text-muted">План БТИ или фото сверху — обведите по нему</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={uploadBg}
                className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-line bg-input text-[13px] font-bold disabled:opacity-60"
              >
                {uploading ? 'Загружаем…' : floor.bgKey ? 'Заменить подложку' : 'Загрузить план или фото'}
              </button>
              {floor.bgKey && (
                <Button variant="danger" className="h-11 text-[13px]" onClick={() => setFloor((f) => ({ ...f, bgKey: null, bgUrl: null }))}>
                  Убрать
                </Button>
              )}
            </div>
            {floor.bgKey && (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted">Прозрачность подложки · {floor.bgOpacity}%</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={floor.bgOpacity}
                  onPointerDown={doc.checkpoint}
                  onChange={(e) => setFloor((f) => ({ ...f, bgOpacity: Number(e.target.value) }), false)}
                  className="accent-[var(--acc-ink)]"
                />
              </label>
            )}
            <div className="flex flex-col gap-1.5 rounded-xl bg-input p-3 text-xs">
              {[
                ['Тяните', 'точку — сдвинуть угол'],
                ['Нажмите +', 'на стене — новая точка'],
                ['Shift', 'стены под 90° и 45°'],
                ['Alt', 'без привязки к сетке'],
                ['Клетка', '0,5 м · масштаб в метрах'],
                ['Ctrl + Z', 'отменить'],
              ].map(([k, v]) => (
                <span key={k} className="flex gap-2">
                  <b className="min-w-[74px]">{k}</b>
                  <span className="text-muted">{v}</span>
                </span>
              ))}
            </div>
            {draft.length > 1 && (
              <Button variant="danger" className="text-[13px]" onClick={removeFloor}>
                Удалить этаж «{floor.name}»
              </Button>
            )}
          </section>
        ) : selItem ? (
          <ItemPanel
            key={selItem.id}
            it={selItem}
            items={floor.items}
            outside={!itemInside(selItem, floor.outline)}
            wall={selItem.kind === 'entrance' || selItem.kind === 'window' ? (snapToWall(floor.outline, selItem, selItem.w)?.wall ?? null) : null}
            onPatch={(p) => patchItem(selItem.id, p)}
            onRotate={() => patchItem(selItem.id, { rot: (selItem.rot + 15) % 360 })}
            onCopy={() => duplicate(selItem.id)}
            onDelete={() => removeItem(selItem.id)}
          />
        ) : (
          <section className="flex flex-col gap-2 rounded-[18px] border border-line bg-panel p-[18px]">
            <h2 className="m-0 font-display text-[17px] font-medium">{floor.name}</h2>
            <span className="text-xs text-muted">
              Столов и мест: {seats.length} · гостей до {seats.reduce((n, i) => n + (i.maxGuests ?? 0), 0)}
            </span>
            <span className="border-t border-line pt-3 text-[13px] text-muted">Выберите предмет на схеме, чтобы задать номер, вместимость и депозит. Delete — удалить, Ctrl + D — копировать, стрелки — сдвинуть.</span>
          </section>
        )}
      </div>
    </div>
  );
}

function readDraft(key: string, base: string): Draft[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { base?: string; draft?: Draft[] };
    // схему успели поменять в другом месте — старый черновик уже не к месту
    if (v.base !== base || !Array.isArray(v.draft) || !v.draft.length) {
      localStorage.removeItem(key);
      return null;
    }
    return v.draft;
  } catch {
    return null;
  }
}

function PresetIcon({ points }: { points: [number, number][] }) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const w = Math.max(...xs), h = Math.max(...ys), k = Math.min(38 / w, 24 / h);
  const pts = points.map(([x, y]) => `${3 + x * k + (38 - w * k) / 2},${3 + y * k + (24 - h * k) / 2}`).join(' ');
  return (
    <svg width="44" height="30" viewBox="0 0 44 30" aria-hidden="true">
      <polygon points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function ItemPanel({ it, items, outside, wall, onPatch, onRotate, onCopy, onDelete }: { it: FloorItem; items: FloorItem[]; outside: boolean; wall: number | null; onPatch: (p: Partial<FloorItem>) => void; onRotate: () => void; onCopy: () => void; onDelete: () => void }) {
  const k = FLOOR_KIND[it.kind];
  const seat = isSeatKind(it.kind);
  const title = seat ? `${it.kind === 'bar_seat' ? 'Место' : 'Стол'} ${it.label}` : it.label || k.title;
  if (it.kind === 'window')
    return (
      <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
        <span className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 font-display text-[17px] font-medium">Окно</h2>
          {wall != null && <span className="shrink-0 text-xs text-muted">на стене {wall + 1}</span>}
        </span>
        <NumField label="Ширина" unit="м" value={it.w / 100} step={0.1} min={0.4} max={30} onCommit={(v) => onPatch({ w: Math.round(v * 100) })} />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Вид</span>
          <Segmented
            label="Вид окна"
            block
            value={it.windowType ?? 'window'}
            onChange={(windowType) => onPatch({ windowType })}
            options={[
              { value: 'window', label: 'Окно' },
              { value: 'panoramic', label: 'Панорамное' },
              { value: 'showcase', label: 'Витрина' },
            ]}
          />
        </div>
        <div className="flex items-center gap-3 border-t border-line pt-3">
          <span className="flex flex-1 flex-col gap-0.5">
            <b className="text-sm">Отмечать столы «у окна»</b>
            <span className="text-xs text-muted">
              Столы ближе 1,5 м получат метку — её видят гости при брони. Сейчас: {items.filter((i) => isSeatKind(i.kind) && nearWindow(i, [it])).length}
            </span>
          </span>
          <Toggle label="Отмечать столы у окна" checked={it.markNear !== false} onChange={(v) => onPatch({ markNear: v })} />
        </div>
        <span className="rounded-xl bg-input p-3 text-xs text-muted">Окно прилипает к ближайшей стене и двигается вдоль неё. Ширину меняйте ручками на краях.</span>
        <Button variant="ghost" className="h-[38px] text-[13px]" onClick={onCopy}>
          Копировать
        </Button>
        <Button variant="danger" onClick={onDelete}>
          Удалить со схемы
        </Button>
      </section>
    );
  if (it.kind === 'zone') return <ZonePanel it={it} items={items} onPatch={onPatch} onCopy={onCopy} onDelete={onDelete} />;
  if (it.kind === 'wall')
    return (
      <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
        <span className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 font-display text-[17px] font-medium">Стена</h2>
          <span className="shrink-0 text-xs text-muted">{toM(it.w)} м</span>
        </span>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Тип</span>
          <Segmented
            label="Тип стены"
            block
            value={it.wallType ?? 'solid'}
            onChange={(wallType) => onPatch({ wallType })}
            options={[
              { value: 'solid', label: 'Глухая' },
              { value: 'glass', label: 'Стекло' },
              { value: 'rail', label: 'Перила' },
            ]}
          />
          <span className="text-xs text-muted">Стекло и перила гости видят тонкой линией</span>
        </div>
        <NumField label="Длина" unit="м" value={it.w / 100} step={0.5} min={0.5} max={200} onCommit={(v) => {
          // начало стены остаётся на месте
          const r = (it.rot * Math.PI) / 180, a = { x: it.x - (Math.cos(r) * it.w) / 2, y: it.y - (Math.sin(r) * it.w) / 2 };
          const len = Math.round(v * 100);
          onPatch(wallFromEnds(a, { x: a.x + Math.cos(r) * len, y: a.y + Math.sin(r) * len }));
        }} />
        <span className="rounded-xl bg-input p-3 text-xs text-muted">Толщина — одна клетка, 0,5 м. Тяните концы — стена удлиняется и прилипает к стенам зала. Shift — строго по 90° и 45°. Чтобы нарисовать новую, нажмите «Стена, перегородка» и кликните начало и конец.</span>
        <Button variant="ghost" className="h-[38px] text-[13px]" onClick={onCopy}>
          Копировать
        </Button>
        <Button variant="danger" onClick={onDelete}>
          Удалить со схемы
        </Button>
      </section>
    );
  if (it.kind === 'entrance')
    return (
      <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
        <span className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 truncate font-display text-[17px] font-medium">Вход</h2>
          {wall != null && <span className="shrink-0 text-xs text-muted">на стене {wall + 1}</span>}
        </span>
        <TextField label="Название" value={it.label} max={FLOOR_LIMITS.label} placeholder="Главный вход" onCommit={(v) => onPatch({ label: v.trim() })} />
        <span className="-mt-1.5 text-xs text-muted">Гости увидят на схеме, откуда заходить</span>
        <NumField label="Ширина проёма" unit="м" value={it.w / 100} step={0.1} min={0.6} max={10} onCommit={(v) => onPatch({ w: Math.round(v * 100) })} />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Дверь открывается</span>
          <Segmented
            label="Дверь открывается"
            block
            value={it.door ?? 'in'}
            onChange={(door) => onPatch({ door })}
            options={[
              { value: 'in', label: 'Внутрь' },
              { value: 'out', label: 'Наружу' },
              { value: 'none', label: 'Без двери' },
            ]}
          />
        </div>
        <span className="rounded-xl bg-input p-3 text-xs text-muted">Вход прилипает к ближайшей стене и двигается вдоль неё. Можно добавить несколько — например, запасной выход.</span>
        <div className="flex gap-2">
          <Button variant="ghost" className="h-[38px] flex-1 text-[13px]" onClick={() => onPatch({ flip: !it.flip })}>
            Развернуть дверь
          </Button>
          <Button variant="ghost" className="h-[38px] flex-1 text-[13px]" onClick={onCopy}>
            Копировать
          </Button>
        </div>
        <Button variant="danger" onClick={onDelete}>
          Удалить со схемы
        </Button>
      </section>
    );
  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
      <span className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 truncate font-display text-[17px] font-medium">{title}</h2>
        <span className="shrink-0 text-xs text-muted">{k.title.toLowerCase()}</span>
      </span>
      {outside && <span className="rounded-lg bg-bad-bg px-2.5 py-2 text-xs font-bold text-bad">Стоит за стеной — перетащите внутрь зала</span>}
      <TextField label={seat ? 'Номер на схеме' : 'Название'} value={it.label} max={FLOOR_LIMITS.label} onCommit={(v) => onPatch({ label: v.trim() })} />
      {seat ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <NumField label="Гостей от" value={it.minGuests ?? 1} step={1} min={1} max={FLOOR_LIMITS.maxGuests} onCommit={(v) => onPatch({ minGuests: Math.round(v), maxGuests: Math.max(Math.round(v), it.maxGuests ?? 1) })} />
            <NumField label="до" value={it.maxGuests ?? 1} step={1} min={1} max={FLOOR_LIMITS.maxGuests} onCommit={(v) => onPatch({ maxGuests: Math.round(v), minGuests: Math.min(Math.round(v), it.minGuests ?? 1) })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-bold">Зона</span>
            <span className="flex h-11 items-center rounded-xl border border-line bg-input px-3 text-sm font-semibold">{zoneOf(it, items)?.label || 'Без зоны'}</span>
            <span className="text-xs text-muted">Определяется по положению стола на схеме{nearWindow(it, items) ? ' · стол у окна' : ''}</span>
          </div>
          <NumField label="Депозит" unit="₽" value={(it.deposit ?? 0) / 100} step={500} min={0} max={FLOOR_LIMITS.maxDepositRub} hint="Гость платит при брони, сумма идёт в счёт заказа" onCommit={(v) => onPatch({ deposit: Math.round(v) * 100 })} />
          <TextField label="Описание для гостей" value={it.description ?? ''} max={FLOOR_LIMITS.description} placeholder="Например, у окна" onCommit={(v) => onPatch({ description: v.trim() })} />
          <div className="flex items-center gap-3 border-t border-line pt-3">
            <span className="flex flex-1 flex-col gap-0.5">
              <b className="text-sm">Можно бронировать</b>
              <span className="text-xs text-muted">Выключите — стол останется на схеме, но будет «только живая очередь»</span>
            </span>
            <Toggle label="Можно бронировать" checked={it.bookable !== false} onChange={(v) => onPatch({ bookable: v })} />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <NumField label="Ширина" unit="м" value={it.w / 100} step={0.1} min={0.1} max={200} onCommit={(v) => onPatch({ w: Math.max(10, Math.round(v * 100)) })} />
          <NumField label="Глубина" unit="м" value={it.h / 100} step={0.1} min={0.1} max={200} onCommit={(v) => onPatch({ h: Math.max(10, Math.round(v * 100)) })} />
        </div>
      )}
      <span className="text-xs text-muted">
        {toM(it.w)} × {toM(it.h)} м · поворот {it.rot}°
      </span>
      <div className="flex gap-2">
        <Button variant="ghost" className="h-[38px] flex-1 text-[13px]" onClick={onRotate}>
          Повернуть на 15°
        </Button>
        <Button variant="ghost" className="h-[38px] flex-1 text-[13px]" onClick={onCopy}>
          Копировать
        </Button>
      </div>
      <Button variant="danger" onClick={onDelete}>
        Удалить со схемы
      </Button>
    </section>
  );
}

function FieldShell({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-bold">{label}</span>
      <span className="flex h-11 items-center gap-1.5 rounded-xl border border-line bg-input px-3 focus-within:border-text">{children}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

/** Текстовое поле: применяется по Enter и при уходе с поля */
function TextField({ label, value, max, placeholder, onCommit }: { label: string; value: string; max: number; placeholder?: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <FieldShell label={label}>
      <input
        value={v}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onCommit(v)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
      />
    </FieldShell>
  );
}

function NumField({ label, value, unit, step, min, max, hint, onCommit }: { label: string; value: number; unit?: string; step: number; min?: number; max?: number; hint?: string; onCommit: (v: number) => void }) {
  const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
  const [v, setV] = useState(fmt(value));
  useEffect(() => setV(fmt(value)), [value]);
  const commit = () => {
    const n = Number(v.replace(',', '.').replace(/\s/g, ''));
    if (!Number.isFinite(n)) return setV(fmt(value));
    const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
    if (c !== value) onCommit(c);
    setV(fmt(c));
  };
  return (
    <FieldShell label={label} hint={hint}>
      <input
        inputMode="decimal"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = Number(v.replace(',', '.')) || 0;
            setV(fmt(n + (e.key === 'ArrowUp' ? step : -step)));
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
      />
      {unit && <span className="text-muted">{unit}</span>}
    </FieldShell>
  );
}

function ZonePanel({ it, items, onPatch, onCopy, onDelete }: { it: FloorItem; items: FloorItem[]; onPatch: (p: Partial<FloorItem>) => void; onCopy: () => void; onDelete: () => void }) {
  const pts = zonePoints(it);
  const aud = it.audience ?? [];
  const [custom, setCustom] = useState<string | null>(null);
  const inside = items.filter((i) => isSeatKind(i.kind) && zoneOf(i, items)?.id === it.id);
  const toggle = (a: string) => onPatch({ audience: aud.includes(a) ? aud.filter((x) => x !== a) : [...aud, a].slice(0, 8) });
  const chips = [...ZONE_AUDIENCES, ...aud.filter((a) => !(ZONE_AUDIENCES as readonly string[]).includes(a))];
  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
      <span className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 font-display text-[17px] font-medium">Зона</h2>
        <span className="shrink-0 text-xs text-muted">
          {outlineArea(pts).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} м² · {pts.length} точек
        </span>
      </span>
      <TextField label="Название" value={it.label} max={FLOOR_LIMITS.label} placeholder="VIP" onCommit={(v) => onPatch({ label: v.trim() })} />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Для кого</span>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={aud.includes(a)}
              onClick={() => toggle(a)}
              className={cn('h-8 cursor-pointer rounded-full border px-3 text-[13px] font-bold', aud.includes(a) ? 'border-text bg-text text-bg' : 'border-line bg-input text-text')}
            >
              {a}
            </button>
          ))}
          {custom === null ? (
            <button type="button" onClick={() => setCustom('')} className="h-8 cursor-pointer rounded-full border border-dashed border-line px-3 text-[13px] font-bold text-muted hover:text-text">
              + Своё
            </button>
          ) : (
            <input
              autoFocus
              value={custom}
              maxLength={30}
              placeholder="Например, некурящие"
              onChange={(e) => setCustom(e.target.value)}
              onBlur={() => {
                const v = custom.trim();
                if (v && !aud.includes(v)) onPatch({ audience: [...aud, v].slice(0, 8) });
                setCustom(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setCustom(null);
              }}
              className="h-8 w-44 rounded-full border border-text bg-input px-3 text-[13px] font-bold outline-none"
            />
          )}
        </div>
        <span className="text-xs text-muted">Гости увидят метку на схеме. Можно выбрать несколько</span>
      </div>
      <NumField label="Депозит от" unit="₽" value={(it.deposit ?? 0) / 100} step={500} min={0} max={FLOOR_LIMITS.maxDepositRub} hint="Подставится столам зоны, если у них депозит меньше" onCommit={(v) => onPatch({ deposit: Math.round(v) * 100 })} />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Цвет на схеме</span>
        <div className="flex gap-2">
          {(Object.keys(ZONE_COLORS) as ZoneColor[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={ZONE_COLORS[c]}
              aria-pressed={(it.color ?? 'lime') === c}
              onClick={() => onPatch({ color: c })}
              className={cn('size-7 cursor-pointer rounded-full border-[3px] ring-1 ring-line', (it.color ?? 'lime') === c ? 'border-text' : 'border-panel')}
              style={{ background: ZONE_COLOR_HEX[c] }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-0.5 border-t border-line pt-3">
        <b className="text-sm">Столы в зоне · {inside.length}</b>
        <span className="text-xs text-muted">{inside.length ? `${inside.map((i) => i.label).join(', ')} — попадают автоматически, если стоят внутри` : 'Поставьте столы внутрь зоны — они попадут в неё автоматически'}</span>
      </div>
      <span className="rounded-xl bg-input p-3 text-xs text-muted">Форма — любая: тяните точки, + на границе добавит точку, Delete — удалить выбранную точку.</span>
      <Button variant="ghost" className="h-[38px] text-[13px]" onClick={onCopy}>
        Копировать
      </Button>
      <Button variant="danger" onClick={onDelete}>
        Удалить зону
      </Button>
    </section>
  );
}
