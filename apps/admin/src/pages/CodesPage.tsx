import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import {
  CAN_MOVE_MONEY,
  formatRub,
  PROMO_KIND_LABEL,
  PROMO_KINDS,
  PROMO_LIMITS,
  promoWhat,
  type AdminVenueList,
  type PromoAudience,
  type PromoInput,
  type PromoKind,
  type PromoList,
  type PromoRow,
  type PromoStatus,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, post } from '@/lib/api';
import { TONE } from './venue-ui';

const ST: Record<PromoStatus, [string, keyof typeof TONE]> = { on: ['Активен', 'ok'], off: ['Выключен', 'warn'], end: ['Закончился', 'mute'] };
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const day = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const input = 'h-11 w-full rounded-xl border border-line bg-input px-3 text-sm font-semibold text-text outline-none focus:border-acc-ink';
const HINT: Record<PromoKind, string> = {
  gift: 'Гость платит меньше, заведение получает полную долю — разницу покрывает Shot из комиссии. Заработает вместе с гостевым приложением.',
  pro: 'Подписка включится сразу после ввода кода в кабинете заведения, на странице «Тариф».',
  points: 'Очки начислятся сразу, не входят в дневной лимит. Заработает вместе с гостевым приложением.',
};
const VALUE: Record<PromoKind, [string, string, number]> = { gift: ['Скидка', '%', 25], pro: ['Срок', 'мес.', 1], points: ['Очки', '', 100] };

export function CodesPage() {
  const { me } = useSession();
  const canEdit = !!me && (CAN_MOVE_MONEY as readonly string[]).includes(me.role);
  const { data } = useQuery({ queryKey: ['codes'], queryFn: () => api<PromoList>('/admin/codes') });
  const k = data?.kpis;
  const delta = k && k.usedPrevMonth ? Math.round(((k.usedMonth - k.usedPrevMonth) / k.usedPrevMonth) * 100) : null;
  const month = new Date().toLocaleDateString('ru-RU', { month: 'long' });
  const kpis: [string, string, string][] = k
    ? [
        ['Активных кодов', String(k.active), k.expiringMonth ? `${k.expiringMonth} истекают в этом месяце` : 'в этом месяце не истекают'],
        [`Использовано · ${month}`, k.usedMonth.toLocaleString('ru-RU'), delta === null ? 'не с чем сравнить' : `${delta >= 0 ? '+' : '−'}${Math.abs(delta)}% к прошлому месяцу`],
        ['Стоимость для Shot', formatRub(k.costMonth), 'скидки за счёт комиссии'],
        ['Новых пользователей', k.newUsersMonth.toLocaleString('ru-RU'), 'пришли по промокодам'],
      ]
    : [];

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">Скидки гостям оплачивает Shot из комиссии — доля заведения не меняется</span>
        <h1 className="m-0 font-display text-[26px] font-bold">Промокоды</h1>
      </div>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([l, v, s]) => (
          <div key={l} className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-line bg-panel px-4 py-3.5">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-[22px] font-bold">{v}</span>
            <span className="text-xs text-muted">{s}</span>
          </div>
        ))}
      </section>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <CodesTable rows={data?.items} canEdit={canEdit} />
        {canEdit && <NewCode />}
      </div>
    </>
  );
}

function CodesTable({ rows, canEdit }: { rows?: PromoRow[]; canEdit: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (r: PromoRow) => post<PromoRow>(`/admin/codes/${r.id}/status`, { on: r.status !== 'on' }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['codes'] });
      toast.success(r.status === 'on' ? `${r.code} включён` : `${r.code} выключен`);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';
  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      {!rows ? (
        <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>
      ) : !rows.length ? (
        <div className="px-6 py-12 text-center">
          <b>Промокодов пока нет</b>
          <p className="m-0 mt-1 text-sm text-muted">Создайте первый — справа.</p>
        </div>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Код</th>
              <th className={th}>Что даёт</th>
              <th className={cn(th, 'hidden lg:table-cell')}>Использовано</th>
              <th className={cn(th, 'hidden lg:table-cell')}>До</th>
              <th className={th}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  <span className="inline-flex rounded-lg bg-acc-soft px-2 py-1 font-mono text-[13px] font-extrabold tracking-wider text-acc-ink">{r.code}</span>
                  <br />
                  <span className="text-xs text-muted">создал(а) {r.createdBy}</span>
                </td>
                <td className={td}>
                  <b className="text-sm">{r.venue ? <Link to={`/venues/${r.venue.id}`} className="text-text no-underline hover:underline">{r.what}</Link> : r.what}</b>
                  <br />
                  <span className="text-xs text-muted">{r.who}</span>
                </td>
                <td className={cn(td, 'hidden lg:table-cell')}>
                  <span className="text-[13px]">
                    {r.used.toLocaleString('ru-RU')} из {r.limit.toLocaleString('ru-RU')}
                  </span>
                  <span className="mt-1.5 block h-[5px] w-[110px] overflow-hidden rounded-[3px] bg-panel-2">
                    <span className="block h-full bg-acc" style={{ width: `${Math.min(100, Math.round((r.used / r.limit) * 100))}%` }} />
                  </span>
                </td>
                <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{day(r.until)}</td>
                <td className={td}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={pill(ST[r.status][1])}>{ST[r.status][0]}</span>
                    {canEdit && r.status !== 'end' && (
                      <button type="button" disabled={toggle.isPending} onClick={() => toggle.mutate(r)} className="cursor-pointer text-xs font-bold text-muted hover:text-text">
                        {r.status === 'on' ? 'Выключить' : 'Включить'}
                      </button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function NewCode() {
  const toast = useToast();
  const qc = useQueryClient();
  const [kind, setKind] = useState<PromoKind>('gift');
  const [value, setValue] = useState(String(VALUE.gift[2]));
  const [code, setCode] = useState(genCode);
  const [limit, setLimit] = useState('1000');
  const [until, setUntil] = useState(() => new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const [audience, setAudience] = useState<PromoAudience>('all');
  const [perUser, setPerUser] = useState('1');
  const [venueQ, setVenueQ] = useState('');
  const [venue, setVenue] = useState<{ id: string; name: string } | null>(null);
  const venues = useQuery({
    queryKey: ['venues-pick', venueQ],
    queryFn: () => api<AdminVenueList>(`/admin/venues?tab=active&size=30&q=${encodeURIComponent(venueQ)}`),
    enabled: kind === 'gift' && venueQ.trim().length >= 2 && !venue,
  });
  const create = useMutation({
    mutationFn: (b: PromoInput) => post<PromoRow>('/admin/codes', b),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['codes'] });
      toast.success(`Промокод ${r.code} создан`, r.what);
      setCode(genCode());
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const [vl, unit] = VALUE[kind];
  const lim = kind === 'gift' ? PROMO_LIMITS.giftPercent : kind === 'pro' ? PROMO_LIMITS.proMonths : PROMO_LIMITS.points;
  const v = Number(value);
  const preview = Number.isFinite(v) && v > 0 ? promoWhat(kind, v, venue?.name) : '';
  const chip = (on: boolean) => cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line bg-input hover:bg-panel-2');

  const submit = () => {
    const n = Math.round(v);
    if (!(n >= lim[0] && n <= lim[1])) return toast.error(`${vl} — от ${lim[0]} до ${lim[1]}`);
    const l = Math.round(Number(limit.replace(/\s/g, '')));
    if (!(l >= 1)) return toast.error('Укажите, сколько раз можно использовать код');
    create.mutate({
      kind,
      value: n,
      code: code.trim().toUpperCase(),
      limit: l,
      until: new Date(`${until}T23:59:59+03:00`).toISOString(),
      audience,
      perUser: Math.max(1, Math.round(Number(perUser)) || 1),
      venueId: kind === 'gift' ? (venue?.id ?? null) : null,
    });
  };

  return (
    <section className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px] lg:sticky lg:top-6">
      <h2 className="m-0 font-display text-[17px] font-medium">Новый промокод</h2>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Тип</span>
        <div className="flex flex-wrap gap-1.5">
          {PROMO_KINDS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={kind === t}
              onClick={() => {
                setKind(t);
                setValue(String(VALUE[t][2]));
                setVenue(null);
              }}
              className={chip(kind === t)}
            >
              {PROMO_KIND_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">
            {vl}
            {unit ? `, ${unit}` : ''}
          </span>
          <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))} className={input} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Код</span>
          <span className="flex h-11 items-center gap-1.5 rounded-xl border border-line bg-input px-3 focus-within:border-acc-ink">
            <input value={code} maxLength={20} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} className="w-full min-w-0 bg-transparent font-mono text-sm font-bold outline-none" />
            <button type="button" aria-label="Сгенерировать код" onClick={() => setCode(genCode())} className="cursor-pointer text-lg font-extrabold text-acc-ink">
              ↻
            </button>
          </span>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Всего использований</span>
          <input inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d]/g, ''))} className={input} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Действует до</span>
          <input type="date" value={until} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setUntil(e.target.value)} className={input} />
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Ограничения</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={audience === 'all'} onClick={() => setAudience('all')} className={chip(audience === 'all')}>
            {kind === 'pro' ? 'Любые заведения' : 'Все пользователи'}
          </button>
          <button type="button" aria-pressed={audience === 'new'} onClick={() => setAudience('new')} className={chip(audience === 'new')}>
            {kind === 'pro' ? 'Только новые' : 'Только новые'}
          </button>
          <span className="ml-1 flex items-center gap-1.5 text-[13px] font-semibold">
            <input aria-label="Раз на одного" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value.replace(/[^\d]/g, ''))} className="h-9 w-11 rounded-[10px] border border-line bg-input text-center outline-none focus:border-acc-ink" />
            раз на {kind === 'pro' ? 'заведение' : 'человека'}
          </span>
        </div>
      </div>
      {kind === 'gift' && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Заведение</span>
          {venue ? (
            <span className="flex h-11 items-center justify-between rounded-xl border border-line bg-input px-3 text-sm font-semibold">
              {venue.name}
              <button type="button" onClick={() => setVenue(null)} className="cursor-pointer text-xs font-bold text-muted hover:text-text">
                Все заведения
              </button>
            </span>
          ) : (
            <div className="relative">
              <input value={venueQ} onChange={(e) => setVenueQ(e.target.value)} placeholder="Все заведения · или найдите одно" className={input} />
              {venues.data && venueQ.trim().length >= 2 && (
                <div className="absolute inset-x-0 top-12 z-10 flex max-h-56 flex-col overflow-auto rounded-xl border border-line bg-panel p-1 shadow-lg">
                  {venues.data.items.length ? (
                    venues.data.items.map((x) => (
                      <button key={x.id} type="button" onClick={() => (setVenue({ id: x.id, name: x.name }), setVenueQ(''))} className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-panel-2">
                        {x.name}
                      </button>
                    ))
                  ) : (
                    <span className="px-3 py-2 text-sm text-muted">Не нашли</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <span className="rounded-xl bg-input p-3 text-xs leading-snug text-muted">
        {preview && <b className="mb-1 block text-[13px] text-text">{preview}</b>}
        {HINT[kind]}
      </span>
      <Button block size="lg" disabled={create.isPending || code.length < 4} onClick={submit}>
        {create.isPending ? 'Создаём…' : 'Создать промокод'}
      </Button>
    </section>
  );
}
