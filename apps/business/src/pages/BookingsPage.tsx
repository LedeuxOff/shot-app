import { useEffect, useState } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router';
import { Button, cn, Toggle, useToast } from '@shot/ui';
import {
  BOOKING_TABLES_MAX,
  BOOKINGS_NOT_READY,
  FLOOR_LIMITS,
  VenuePermission,
  bookingsReady,
  type BookingSettings,
  type BookingSettingsView,
  type BookingSource,
  type BookingTable,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { useBookingSettings, useSaveBookingSettings } from '@/features/bookings/api';
import { uid } from '@/features/bookings/geometry';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};

const RULES: { key: keyof BookingSettings; label: string; hint: string; options: [number | string, string][] }[] = [
  { key: 'durationMin', label: 'Длительность брони', hint: 'потом стол освобождается', options: [[60, '1 час'], [90, '1,5 часа'], [120, '2 часа'], [180, '3 часа'], [240, '4 часа'], [360, '6 часов']] },
  { key: 'holdMin', label: 'Держим стол после начала', hint: 'дальше бронь — «не пришли»', options: [[0, 'Не держим'], [10, '10 минут'], [15, '15 минут'], [20, '20 минут'], [30, '30 минут'], [60, '1 час']] },
  { key: 'confirm', label: 'Подтверждение', hint: 'или автоматически для свободных', options: [['manual', 'Вручную'], ['auto', 'Автоматически']] },
  { key: 'freeCancelHours', label: 'Бесплатная отмена', hint: 'позже — депозит не возвращается', options: [[0, 'В любой момент'], [1, 'за 1 час'], [2, 'за 2 часа'], [3, 'за 3 часа'], [6, 'за 6 часов'], [24, 'за сутки']] },
];

const pick = (v: BookingSettingsView): BookingSettings => ({
  enabled: v.enabled,
  durationMin: v.durationMin,
  holdMin: v.holdMin,
  confirm: v.confirm,
  freeCancelHours: v.freeCancelHours,
  source: v.source,
  tables: v.tables,
});

export function BookingsPage() {
  const settings = useBookingSettings();
  if (!settings.data) return <PageHeader title="Бронирования" />;
  return <BookingsForm view={settings.data} />;
}

function BookingsForm({ view }: { view: BookingSettingsView }) {
  const toast = useToast();
  const { can } = useSession();
  const saveSettings = useSaveBookingSettings();
  const saved = pick(view);
  const [draft, setDraft] = useState<BookingSettings>(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // свежие данные с сервера (сохранили схему, выключились брони) — подтягиваем, если своих правок нет
  useEffect(() => {
    if (!dirty) setDraft(pick(view));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Есть несохранённые изменения. Уйти без сохранения?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const patch = (p: Partial<BookingSettings>) => setDraft((d) => ({ ...d, ...p }));
  const ready = bookingsReady(draft, view.planSeats, view.pro);
  const s: BookingSettingsView = { ...view, ...draft };

  const save = () => {
    if (draft.enabled && !ready) return toast.error('Брони выключены', BOOKINGS_NOT_READY);
    saveSettings.mutate(draft, {
      onSuccess: (r) => {
        setDraft(pick(r));
        toast.success('Настройки брони сохранены', r.enabled ? 'Гости могут бронировать в приложении' : undefined);
      },
      onError: (e) => toast.error(errorText(e)),
    });
  };

  const actions = (
    <>
      {dirty && <span className="hidden text-[13px] font-semibold text-warn lg:inline">Есть несохранённые изменения</span>}
      <label className="flex items-center gap-2.5 rounded-[14px] border border-line bg-panel px-3 py-2">
        <span className="text-[13px] font-bold">Принимать брони</span>
        <Toggle
          label="Принимать брони"
          checked={draft.enabled}
          onChange={(v) => {
            if (v && !ready) return toast.error('Брони выключены', BOOKINGS_NOT_READY);
            patch({ enabled: v });
          }}
        />
      </label>
      <Button onClick={save} disabled={!dirty || saveSettings.isPending}>
        {saveSettings.isPending ? 'Сохраняем…' : 'Сохранить'}
      </Button>
    </>
  );

  return (
    <>
      <PageHeader title="Бронирования" actions={actions} mobileActions={<div className="flex flex-wrap items-center gap-2">{actions}</div>} />

      <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
        <h2 className="m-0 font-display text-[17px] font-medium">Правила брони</h2>
        <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-4">
          {RULES.map((r) => (
            <label key={r.key} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[13px] font-bold">{r.label}</span>
              <select
                value={String(draft[r.key])}
                onChange={(e) => {
                  const opt = r.options.find(([v]) => String(v) === e.target.value);
                  if (opt) patch({ [r.key]: opt[0] } as Partial<BookingSettings>);
                }}
                className="h-11 rounded-xl border border-line bg-input px-3 text-sm font-semibold"
              >
                {r.options.map(([v, l]) => (
                  <option key={String(v)} value={String(v)}>
                    {l}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted">{r.hint}</span>
            </label>
          ))}
        </div>
      </section>

      {!draft.enabled && !ready && (
        <div className="flex flex-col gap-1 rounded-[14px] bg-warn-bg px-4 py-3.5 text-warn">
          <b className="text-sm">Брони выключены</b>
          <span className="text-[13px]">Чтобы гости могли бронировать в приложении, нарисуйте схему зала или добавьте столы списком.</span>
        </div>
      )}

      <TablesSource s={s} canPlan={can(VenuePermission.Team)} onPatch={patch} />

      <section className="flex flex-col items-start gap-2 rounded-[18px] border border-line bg-panel p-6">
        <h2 className="m-0 font-display text-[17px] font-medium">Броней пока нет</h2>
        <span className="max-w-[560px] text-sm text-muted">Гости смогут бронировать столы в приложении Shot, когда вы включите «Принимать брони». Новые брони появятся здесь.</span>
      </section>
    </>
  );
}

function TablesSource({ s, canPlan, onPatch }: { s: BookingSettingsView; canPlan: boolean; onPatch: (p: Partial<BookingSettings>) => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [bulk, setBulk] = useState<{ count: string; guests: string } | null>(null);
  const tables = s.tables;
  const bookable = tables.filter((t) => t.bookable);
  const total = tables.reduce((n, t) => n + t.count, 0);
  const bookableCount = bookable.reduce((n, t) => n + t.count, 0);
  const setTables = (next: BookingTable[]) => onPatch({ tables: next });
  const patchTable = (id: string, p: Partial<BookingTable>) => setTables(tables.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const nextNum = () => {
    const nums = tables.map((t) => Number(t.label.replace(/\D/g, ''))).filter((n) => Number.isFinite(n) && n > 0);
    return (nums.length ? Math.max(...nums) : 0) + 1;
  };
  const addTables = (count: number, guests: number) => {
    if (tables.length >= BOOKING_TABLES_MAX) return toast.error(`До ${BOOKING_TABLES_MAX} строк`);
    // одинаковые столы — одной строкой с количеством
    setTables([...tables, { id: uid(), label: `Стол на ${guests}`, count, minGuests: Math.min(2, guests), maxGuests: guests, deposit: 0, description: '', bookable: true }]);
  };

  const sources: { key: BookingSource; title: string; sub: string; pill: string; ok: boolean; pro?: boolean }[] = [
    s.pro
      ? {
          key: 'plan',
          title: 'По схеме зала',
          sub: 'Гость видит зал и выбирает место',
          pill: s.planSeats ? `Нарисована · ${plural(s.planSeats, 'стол', 'стола', 'столов')}` : s.planFloors ? 'Нет столов' : 'Не нарисована',
          ok: s.planSeats > 0,
        }
      : { key: 'plan', title: 'По схеме зала', sub: 'Конструктор зала доступен в Shot Pro', pill: '✦ Pro', ok: true, pro: true },
    { key: 'list', title: 'Списком', sub: 'Без схемы: номер стола, гостей, депозит', pill: total ? plural(total, 'стол', 'стола', 'столов') : 'Пусто', ok: bookable.length > 0 },
  ];

  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
      <span className="flex flex-col gap-0.5">
        <h2 className="m-0 font-display text-[17px] font-medium">Столы для брони</h2>
        <span className="text-xs text-muted">Из них гости выбирают в приложении</span>
      </span>
      <div role="radiogroup" aria-label="Откуда гости выбирают стол" className="flex flex-col gap-2.5 sm:flex-row">
        {sources.map((o) => {
          const on = s.source === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                if (o.pro) return canPlan ? navigate('/tariff') : toast.show({ tone: 'info', title: 'Конструктор зала — в Shot Pro', text: 'Подключить Pro может владелец' });
                if (!on) onPatch({ source: o.key });
              }}
              className={cn('flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-[14px] border-[1.5px] p-3.5 text-left', on ? 'border-acc-ink bg-acc-soft' : 'border-line bg-input')}
            >
              <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-acc-ink' : 'border-line')}>
                <span className={cn('size-2.5 rounded-full', on && 'bg-acc-ink')} />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="text-sm">{o.title}</b>
                  <span className={cn('rounded-lg px-2 py-0.5 text-xs font-bold', o.pro ? 'bg-acc text-on-acc' : o.ok ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn')}>{o.pill}</span>
                </span>
                <span className="text-xs text-muted">{o.sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      {s.source === 'plan' ? (
        <div className="flex flex-col gap-2 rounded-[14px] border border-line bg-input p-3.5 sm:flex-row sm:items-center sm:gap-3.5">
          <span className="flex flex-1 flex-col gap-0.5">
            <b className="text-sm">{s.planSeats ? `Схема зала · ${plural(s.planFloors, 'этаж', 'этажа', 'этажей')}, ${plural(s.planSeats, 'стол', 'стола', 'столов')}` : s.planFloors ? 'На схеме зала нет столов — расставьте их, чтобы гости могли выбрать место' : 'Схема зала ещё не нарисована'}</b>
            <span className="text-xs text-muted">Редактируется в профиле заведения</span>
          </span>
          {canPlan ? (
            <Link to="/profile?tab=plan" className="text-sm font-bold text-acc-ink no-underline">
              {s.planFloors ? 'Открыть схему' : 'Нарисовать схему'}
            </Link>
          ) : (
            <span className="text-xs text-muted">Изменить схему может владелец</span>
          )}
        </div>
      ) : (
        <>
          {tables.length > 0 && (
            <div className="overflow-x-auto rounded-[14px] border border-line">
              <div className="grid min-w-[860px] grid-cols-[130px_96px_150px_220px_minmax(0,1fr)_60px_40px] items-center gap-3 bg-input px-3.5 py-2.5 text-xs font-bold text-muted">
                <span>Стол</span>
                <span>Сколько</span>
                <span>Гостей за столом</span>
                <span>Депозит</span>
                <span>Описание для гостей</span>
                <span>Бронь</span>
                <span />
              </div>
              {tables.map((t) => (
                <TableRow key={t.id} t={t} onPatch={(p) => patchTable(t.id, p)} onDelete={() => setTables(tables.filter((x) => x.id !== t.id))} />
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" className="h-[38px] px-3 text-[13px]" onClick={() => setTables([...tables, { id: uid(), label: `Стол ${nextNum()}`, count: 1, minGuests: 2, maxGuests: 4, deposit: 0, description: '', bookable: true }])}>
              + Добавить стол
            </Button>
            {bulk ? (
              <span className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                <input aria-label="Сколько столов" inputMode="numeric" value={bulk.count} onChange={(e) => setBulk({ ...bulk, count: e.target.value })} className="h-[38px] w-14 rounded-[10px] border border-line bg-input text-center outline-none focus:border-text" />
                столов на
                <input aria-label="Сколько гостей" inputMode="numeric" value={bulk.guests} onChange={(e) => setBulk({ ...bulk, guests: e.target.value })} className="h-[38px] w-14 rounded-[10px] border border-line bg-input text-center outline-none focus:border-text" />
                гостей
                <Button
                  className="h-[38px] px-3 text-[13px]"
                  onClick={() => {
                    const c = Math.round(Number(bulk.count)), g = Math.round(Number(bulk.guests));
                    if (!(c >= 1 && c <= 50) || !(g >= 1 && g <= FLOOR_LIMITS.maxGuests)) return toast.error('Проверьте числа', `Столов — от 1 до 50, гостей — от 1 до ${FLOOR_LIMITS.maxGuests}`);
                    addTables(c, g);
                    setBulk(null);
                  }}
                >
                  Добавить
                </Button>
                <button type="button" onClick={() => setBulk(null)} className="cursor-pointer text-muted hover:text-text">
                  Отмена
                </button>
              </span>
            ) : (
              <Button variant="ghost" className="h-[38px] px-3 text-[13px]" onClick={() => setBulk({ count: '5', guests: '4' })}>
                + Несколько сразу
              </Button>
            )}
            <span className="flex-1" />
            {tables.length > 0 && <span className="text-xs text-muted">{plural(bookableCount, 'стол', 'стола', 'столов')} для брони · до {bookable.reduce((n, t) => n + t.maxGuests * t.count, 0)} гостей одновременно</span>}
          </div>
        </>
      )}
    </section>
  );
}

const cell = 'h-9 min-w-0 rounded-[10px] border border-line bg-input px-2.5 text-sm font-semibold outline-none focus:border-text';

function TableRow({ t, onPatch, onDelete }: { t: BookingTable; onPatch: (p: Partial<BookingTable>) => void; onDelete: () => void }) {
  const [v, setV] = useState({ count: String(t.count), label: t.label, min: String(t.minGuests), max: String(t.maxGuests), dep: String(t.deposit / 100), desc: t.description });
  useEffect(() => setV({ count: String(t.count), label: t.label, min: String(t.minGuests), max: String(t.maxGuests), dep: String(t.deposit / 100), desc: t.description }), [t]);
  const num = (x: string, lo: number, hi: number, fb: number) => {
    const n = Math.round(Number(x.replace(',', '.').replace(/\s/g, '')));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
  };
  const commit = () => {
    const minGuests = num(v.min, 1, FLOOR_LIMITS.maxGuests, t.minGuests);
    const maxGuests = Math.max(minGuests, num(v.max, 1, FLOOR_LIMITS.maxGuests, t.maxGuests));
    const next = {
      count: num(v.count, 1, 100, t.count),
      label: v.label.trim() || t.label,
      minGuests,
      maxGuests,
      deposit: t.deposit ? num(v.dep, 0, FLOOR_LIMITS.maxDepositRub, t.deposit / 100) * 100 : 0,
      description: v.desc.trim(),
    };
    if (next.count !== t.count || next.label !== t.label || next.minGuests !== t.minGuests || next.maxGuests !== t.maxGuests || next.deposit !== t.deposit || next.description !== t.description) onPatch(next);
    else setV({ count: String(t.count), label: t.label, min: String(t.minGuests), max: String(t.maxGuests), dep: String(t.deposit / 100), desc: t.description });
  };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  return (
    <div className="grid min-w-[860px] grid-cols-[130px_96px_150px_220px_minmax(0,1fr)_60px_40px] items-center gap-3 border-t border-line px-3.5 py-2.5">
      <span className={cn(cell, 'flex items-center gap-1 focus-within:border-text')}>
        <input aria-label="Название или номер стола" value={v.label} maxLength={FLOOR_LIMITS.label} onChange={(e) => setV({ ...v, label: e.target.value })} onBlur={commit} onKeyDown={enter} className="w-full min-w-0 bg-transparent outline-none" />
      </span>
      <span className={cn(cell, 'flex w-[84px] items-center gap-1 focus-within:border-text')}>
        <input aria-label="Сколько таких столов" inputMode="numeric" value={v.count} onChange={(e) => setV({ ...v, count: e.target.value })} onBlur={commit} onKeyDown={enter} className="w-full min-w-0 bg-transparent text-center outline-none" />
        <span className="text-muted">шт</span>
      </span>
      <span className="flex items-center gap-1.5">
        <input aria-label="Гостей от" inputMode="numeric" value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })} onBlur={commit} onKeyDown={enter} className={cn(cell, 'w-11 text-center')} />
        <span className="text-muted">–</span>
        <input aria-label="Гостей до" inputMode="numeric" value={v.max} onChange={(e) => setV({ ...v, max: e.target.value })} onBlur={commit} onKeyDown={enter} className={cn(cell, 'w-11 text-center')} />
      </span>
      <span className="flex items-center gap-2">
        <Toggle label="Депозит" checked={t.deposit > 0} onChange={(on) => onPatch({ deposit: on ? 300_000 : 0 })} />
        {t.deposit > 0 ? (
          <span className={cn(cell, 'flex w-[110px] items-center gap-1 focus-within:border-text')}>
            <input aria-label="Сумма депозита" inputMode="numeric" value={v.dep} onChange={(e) => setV({ ...v, dep: e.target.value })} onBlur={commit} onKeyDown={enter} className="w-full min-w-0 bg-transparent outline-none" />
            <span className="text-muted">₽</span>
          </span>
        ) : (
          <span className="text-[13px] text-muted">Без депозита</span>
        )}
      </span>
      <input aria-label="Описание для гостей" placeholder="Например, у окна" value={v.desc} maxLength={FLOOR_LIMITS.description} onChange={(e) => setV({ ...v, desc: e.target.value })} onBlur={commit} onKeyDown={enter} className={cell} />
      <Toggle label="Можно бронировать" checked={t.bookable} onChange={(b) => onPatch({ bookable: b })} />
      <button type="button" aria-label={`Удалить стол ${t.label}`} onClick={onDelete} className="flex size-9 cursor-pointer items-center justify-center rounded-[10px] border border-line text-bad hover:bg-bad-bg">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
