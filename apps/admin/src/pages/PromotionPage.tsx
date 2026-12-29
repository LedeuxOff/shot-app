import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import {
  CAN_MOVE_MONEY,
  formatRub,
  PROMO_BUDGET,
  PROMO_FORMAT_LABEL,
  PROMO_FORMATS,
  PROMO_VIEWS_PER_RUB,
  type AdminVenueList,
  type CampaignInput,
  type CampaignList,
  type CampaignRow,
  type CampaignStatus,
  type PromoFormat,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, post } from '@/lib/api';
import { TONE } from './venue-ui';

const ST: Record<CampaignStatus, [string, keyof typeof TONE]> = { on: ['Идёт', 'ok'], plan: ['Запланирована', 'acc'], pause: ['Пауза', 'warn'], end: ['Завершена', 'mute'] };
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const input = 'h-11 w-full rounded-xl border border-line bg-input px-3 text-sm font-semibold text-text outline-none focus:border-acc-ink';
const short = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).replace('.', '');
const period = (a: string, b: string) => `${short(a)} – ${short(b)}`;
const big = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)} тыс` : n.toLocaleString('ru-RU'));
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const dateInput = (d: Date) => d.toISOString().slice(0, 10);

export function PromotionPage() {
  const { me } = useSession();
  const canEdit = !!me && (CAN_MOVE_MONEY as readonly string[]).includes(me.role);
  const { data } = useQuery({ queryKey: ['promotion'], queryFn: () => api<CampaignList>('/admin/promotion') });
  const k = data?.kpis;
  const month = new Date().toLocaleDateString('ru-RU', { month: 'long' });
  const cr = k && k.views7 ? `CTR ${((k.came7 / k.views7) * 100).toFixed(1).replace('.', ',')}%` : 'показов пока нет';
  const kpis: [string, string, string][] = k
    ? [
        ['Активных кампаний', String(k.active), k.venues ? `${k.venues} ${k.venues === 1 ? 'заведение' : k.venues < 5 ? 'заведения' : 'заведений'}` : 'сейчас ничего не идёт'],
        ['Показы · 7 дн', big(k.views7), cr],
        ['Пришли по рекламе', big(k.came7), 'чек-ин в течение 6 ч'],
        ['Выручка Shot', formatRub(k.revenueMonth), `за ${month}`],
      ]
    : [];

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">Платное продвижение заведений на Shot Pro · всегда с пометкой «Продвижение»</span>
        <h1 className="m-0 font-display text-[26px] font-bold">Продвижение</h1>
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
        <Campaigns rows={data?.items} canEdit={canEdit} />
        {canEdit && <NewCampaign />}
      </div>
    </>
  );
}

function Campaigns({ rows, canEdit }: { rows?: CampaignRow[]; canEdit: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const act = useMutation({
    mutationFn: ({ id, state }: { id: string; state: 'on' | 'pause' | 'cancel' }) => post<CampaignRow>(`/admin/promotion/${id}/state`, { state }),
    onSuccess: (r, v) => {
      void qc.invalidateQueries({ queryKey: ['promotion'] });
      toast.success(v.state === 'pause' ? 'Кампания на паузе' : v.state === 'on' ? 'Кампания возобновлена' : 'Кампания остановлена', r.venue.name);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';
  return (
    <section className="min-w-0 overflow-x-auto rounded-[18px] border border-line bg-panel">
      {!rows ? (
        <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>
      ) : !rows.length ? (
        <div className="px-6 py-12 text-center">
          <b>Кампаний пока нет</b>
          <p className="m-0 mt-1 text-sm text-muted">Продвижение доступно заведениям на Shot Pro.</p>
        </div>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Кампания</th>
              <th className={cn(th, 'hidden lg:table-cell')}>Период</th>
              <th className={cn(th, 'hidden text-right lg:table-cell')}>Показы</th>
              <th className={cn(th, 'text-right')}>Пришли</th>
              <th className={cn(th, 'hidden lg:table-cell')}>Бюджет</th>
              <th className={th}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  <Link to={`/venues/${r.venue.id}`} className="font-bold text-text no-underline hover:underline">
                    {r.venue.name}
                  </Link>
                  <br />
                  <span className="text-xs text-muted">
                    {PROMO_FORMAT_LABEL[r.format][0]} · {hh(r.hoursFrom)}–{hh(r.hoursTo)}
                  </span>
                </td>
                <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{period(r.startsAt, r.endsAt)}</td>
                <td className={cn(td, 'hidden text-right tabular-nums lg:table-cell')}>{r.views ? r.views.toLocaleString('ru-RU') : '—'}</td>
                <td className={cn(td, 'text-right tabular-nums')}>
                  <b>{r.came ? r.came.toLocaleString('ru-RU') : '—'}</b>
                  {r.views > 0 && (
                    <>
                      <br />
                      <span className="text-xs text-muted">{((r.came / r.views) * 100).toFixed(2).replace('.', ',')}%</span>
                    </>
                  )}
                </td>
                <td className={cn(td, 'hidden lg:table-cell')}>
                  <span className="text-[13px] whitespace-nowrap">
                    {formatRub(r.spent)} из {formatRub(r.budget)}
                  </span>
                  <span className="mt-1.5 block h-[5px] w-[110px] overflow-hidden rounded-[3px] bg-panel-2">
                    <span className="block h-full bg-acc" style={{ width: `${Math.min(100, Math.round((r.spent / r.budget) * 100))}%` }} />
                  </span>
                </td>
                <td className={td}>
                  <span className="flex flex-col items-start gap-1">
                    <span className={pill(ST[r.status][1])}>{ST[r.status][0]}</span>
                    {r.pauseReason && <span className="text-xs text-muted">{r.pauseReason}</span>}
                    {canEdit && r.status !== 'end' && (
                      <span className="flex gap-2.5">
                        {r.pauseReason !== 'заведение приостановлено' && (
                          <button type="button" disabled={act.isPending} onClick={() => act.mutate({ id: r.id, state: r.status === 'pause' ? 'on' : 'pause' })} className="cursor-pointer text-xs font-bold text-muted hover:text-text">
                            {r.status === 'pause' ? 'Возобновить' : 'Пауза'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={act.isPending}
                          onClick={() => window.confirm(`Остановить кампанию «${r.venue.name}» насовсем?`) && act.mutate({ id: r.id, state: 'cancel' })}
                          className="cursor-pointer text-xs font-bold text-bad"
                        >
                          Остановить
                        </button>
                      </span>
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

function NewCampaign() {
  const toast = useToast();
  const qc = useQueryClient();
  const [venue, setVenue] = useState<{ id: string; name: string } | null>(null);
  const [venueQ, setVenueQ] = useState('');
  const [format, setFormat] = useState<PromoFormat>('top');
  const [from, setFrom] = useState(() => dateInput(new Date(Date.now() + 86_400_000)));
  const [to, setTo] = useState(() => dateInput(new Date(Date.now() + 8 * 86_400_000)));
  const [budget, setBudget] = useState('30000');
  const [hFrom, setHFrom] = useState(18);
  const [hTo, setHTo] = useState(4);
  const venues = useQuery({
    queryKey: ['venues-pick-pro', venueQ],
    queryFn: () => api<AdminVenueList>(`/admin/venues?tab=pro&size=30&q=${encodeURIComponent(venueQ)}`),
    enabled: !venue,
  });
  const create = useMutation({
    mutationFn: (b: CampaignInput) => post<CampaignRow>('/admin/promotion', b),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['promotion'] });
      toast.success('Кампания запущена', `${r.venue.name} · ${PROMO_FORMAT_LABEL[r.format][0]}`);
      setVenue(null);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const rub = Math.round(Number(budget.replace(/\s/g, '')) || 0);
  const forecast = Math.round((rub * PROMO_VIEWS_PER_RUB[format]) / 1000) * 1000;
  const chip = (on: boolean) => cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line bg-input hover:bg-panel-2');
  const hours = Array.from({ length: 24 }, (_, i) => i);

  const submit = () => {
    if (!venue) return toast.error('Выберите заведение');
    if (rub < PROMO_BUDGET.min) return toast.error(`Бюджет — от ${PROMO_BUDGET.min.toLocaleString('ru-RU')} ₽`);
    create.mutate({
      venueId: venue.id,
      format,
      startsAt: new Date(`${from}T00:00:00+03:00`).toISOString(),
      endsAt: new Date(`${to}T23:59:59+03:00`).toISOString(),
      budget: rub * 100,
      hoursFrom: hFrom,
      hoursTo: hTo,
    });
  };

  return (
    <section className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px] lg:sticky lg:top-6">
      <h2 className="m-0 font-display text-[17px] font-medium">Новая кампания</h2>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Заведение</span>
        {venue ? (
          <span className="flex h-11 items-center justify-between rounded-xl border border-line bg-input px-3 text-sm font-semibold">
            {venue.name}
            <button type="button" onClick={() => setVenue(null)} className="cursor-pointer text-xs font-bold text-muted hover:text-text">
              Другое
            </button>
          </span>
        ) : (
          <div className="relative">
            <input value={venueQ} onChange={(e) => setVenueQ(e.target.value)} placeholder="Заведения на Shot Pro" className={input} />
            {venues.data && (
              <div className="absolute inset-x-0 top-12 z-10 flex max-h-56 flex-col overflow-auto rounded-xl border border-line bg-panel p-1 shadow-lg">
                {venues.data.items.length ? (
                  venues.data.items.map((x) => (
                    <button key={x.id} type="button" onClick={() => (setVenue({ id: x.id, name: x.name }), setVenueQ(''))} className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-panel-2">
                      {x.name}
                    </button>
                  ))
                ) : (
                  <span className="px-3 py-2 text-sm text-muted">Заведений на Pro не нашли</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Где показывать</span>
        <div className="flex flex-wrap gap-1.5">
          {PROMO_FORMATS.map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={chip(format === f)}>
              {PROMO_FORMAT_LABEL[f][0]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">С</span>
          <input type="date" value={from} min={dateInput(new Date())} onChange={(e) => setFrom(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">По</span>
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={input} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Бюджет, ₽</span>
          <input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))} className={input} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Часы показа</span>
          <span className="flex items-center gap-1">
            <select aria-label="С какого часа" value={hFrom} onChange={(e) => setHFrom(Number(e.target.value))} className={cn(input, 'px-2')}>
              {hours.map((h) => (
                <option key={h} value={h}>
                  {hh(h)}
                </option>
              ))}
            </select>
            –
            <select aria-label="До какого часа" value={hTo} onChange={(e) => setHTo(Number(e.target.value))} className={cn(input, 'px-2')}>
              {hours.map((h) => (
                <option key={h} value={h}>
                  {hh(h)}
                </option>
              ))}
            </select>
          </span>
        </div>
      </div>
      <div className="overflow-hidden rounded-[14px] border border-line">
        <span className="relative block h-24 bg-[linear-gradient(135deg,#2A1E3B,#120F18)]">
          <span className="absolute top-2 left-2 rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">Продвижение</span>
        </span>
        <span className="flex flex-col gap-0.5 px-3 py-2.5">
          <b className="text-sm">{venue?.name ?? 'Название заведения'}</b>
          <span className="text-xs text-muted">{PROMO_FORMAT_LABEL[format][1]}</span>
        </span>
      </div>
      <span className="rounded-xl bg-input p-3 text-xs leading-snug text-muted">
        Прогноз: ~{forecast.toLocaleString('ru-RU')} показов. При приостановке заведения кампания встаёт на паузу. Показы и приходы начнут считаться вместе с гостевым приложением.
      </span>
      <Button block size="lg" disabled={create.isPending} onClick={submit}>
        {create.isPending ? 'Запускаем…' : 'Запустить'}
      </Button>
    </section>
  );
}
