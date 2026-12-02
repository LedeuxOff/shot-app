import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn, Segmented } from '@shot/ui';
import { useQuery } from '@tanstack/react-query';
import { formatRub, type OrgOverview, type OverviewRange } from '@shot/shared';
import { useSession } from '@/app/session';
import { PageHeader } from '@/layout/PageHeader';
import { api } from '@/lib/api';
import { useVenueSettings } from '@/lib/settings';

const RANGES = [
  { value: 'today', label: 'Сегодня' },
  { value: 'week', label: '7 дней' },
  { value: 'month', label: '30 дней' },
] as const;

const card = 'flex min-w-0 flex-col gap-1.5 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2 md:p-[18px]';
const h2 = 'm-0 font-display text-[15px] font-medium md:text-base';
const kpiNum = 'font-display text-[22px] leading-[1.1] font-bold md:text-[28px]';

export function OverviewPage() {
  const [range, setRange] = useState<OverviewRange>('today');
  const venueId = useSession().venue?.id;
  const settings = useVenueSettings();
  const { data: o } = useQuery({
    queryKey: ['overview', venueId, range],
    queryFn: () => api<OrgOverview>(`/org/overview?range=${range}`),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });
  const capacity = Math.max(1, o?.now.capacity ?? 1);
  const present = o?.now.present ?? 0;
  const hotFrom = Math.ceil(capacity * settings.hotThreshold);
  const load = Math.round((present / capacity) * 100);

  return (
    <>
      <PageHeader
        title="Обзор"
        actions={<Segmented label="Период" value={range} options={RANGES} onChange={setRange} />}
        mobileActions={<Segmented label="Период" value={range} options={RANGES} onChange={setRange} block />}
      />

      <section aria-label="Ключевые показатели" className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-4">
        <div className={card}>
          <span className="text-[13px] text-muted">Сейчас в заведении</span>
          <span className={kpiNum}>
            {o ? present : '—'} <span className="text-sm text-muted md:text-base">/ {o?.now.capacity ?? '—'}</span>
          </span>
          <span className="relative h-2 rounded bg-panel-2">
            <span className="absolute inset-y-0 left-0 rounded bg-acc" style={{ width: `${Math.min(load, 100)}%` }} />
            <span className="absolute -inset-y-[3px] w-0.5 bg-hot" style={{ left: `${settings.hotThreshold * 100}%` }} />
          </span>
          <span className="text-xs text-muted">
            {load}% · HOT начнётся с {hotFrom}
          </span>
        </div>
        <Kpi label="Угощений продано" value={o ? String(o.sold) : '—'}>
          {o?.soldDelta == null ? (
            <span className="text-xs text-muted">{o ? `не с чем сравнить` : ''}</span>
          ) : (
            <span className={cn('text-xs font-bold', o.soldDelta >= 0 ? 'text-ok' : 'text-hot')}>
              {o.soldDelta >= 0 ? '+' : '−'}
              {Math.abs(o.soldDelta)}% {o.compareLabel}
            </span>
          )}
        </Kpi>
        {o?.money !== null ? (
          <Kpi label="Выручка с угощений" value={o ? formatRub(o.money!.gross) : '—'}>
            <span className="text-xs text-muted">{o && `К выплате ${formatRub(o.money!.net)} · комиссия ${o.money!.commissionPercent}%`}</span>
          </Kpi>
        ) : (
          <Kpi label="Ждут погашения" value={String(o.waiting)}>
            <span className="text-xs text-muted">угощений с QR прямо сейчас</span>
          </Kpi>
        )}
        <Kpi label="Рейтинг" value={o?.rating != null ? o.rating.toFixed(1).replace('.', ',') : '—'}>
          <span className="text-xs text-muted">{o && `${o.reviews} отзывов · ${o.unanswered} без ответа`}</span>
        </Kpi>
      </section>

      <div className="flex flex-col items-start gap-3.5 md:gap-5 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex w-full min-w-0 flex-col gap-3.5 md:gap-5">
          <GuestsChart o={o} capacity={capacity} hotFrom={hotFrom} />
          <RecentGifts rows={o?.recent ?? []} />
        </div>

        <div className="flex w-full min-w-0 flex-col gap-3.5 md:grid md:grid-cols-3 md:gap-4 lg:flex">
          <section className={card}>
            <span className="text-[11px] font-bold tracking-[0.06em] text-acc-ink uppercase">Ближайшее событие</span>
            {o?.nextEvent ? (
              <>
                <span className="text-[17px] font-bold">{o.nextEvent.title}</span>
                <span className="text-[13px] text-muted">{o.nextEvent.when}</span>
                <span className="mt-1 self-start rounded-[10px] bg-acc px-2.5 py-1.5 text-xs font-extrabold text-on-acc">
                  {o.nextEvent.going} человек нажали «Пойду»
                </span>
              </>
            ) : (
              <>
                <span className="text-sm text-muted">Пока ничего не запланировано.</span>
                <Link to="/events" className="text-sm font-bold text-acc-ink no-underline">
                  Создать событие
                </Link>
              </>
            )}
          </section>
          <section className={card}>
            <h2 className={h2}>Топ угощений · неделя</h2>
            {o && !o.top.length && <span className="text-sm text-muted">За неделю угощений не было.</span>}
            {(o?.top ?? []).map((t, _, top) => (
              <div key={t.name} className="flex flex-col gap-1">
                <span className="flex justify-between text-sm">
                  <b>{t.name}</b>
                  <span className="text-muted">{t.count}</span>
                </span>
                <span className="block h-1.5 overflow-hidden rounded-[3px] bg-panel-2">
                  <span className="block h-full rounded-[3px] bg-acc" style={{ width: `${Math.round((t.count / Math.max(1, top[0]!.count)) * 100)}%` }} />
                </span>
              </div>
            ))}
          </section>
          <section className={card}>
            <div className="flex items-baseline justify-between">
              <h2 className={h2}>Новые отзывы</h2>
              <Link to="/reviews" className="text-sm font-bold text-acc-ink no-underline">
                Ответить
              </Link>
            </div>
            {o?.lastReview ? (
              <span className="text-sm leading-[1.45]">
                <b>
                  {o.lastReview.author} · {o.lastReview.score}
                </b>{' '}
                — {o.lastReview.text}
              </span>
            ) : (
              <span className="text-sm text-muted">{o ? 'Отзывов пока нет.' : ''}</span>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className={card}>
      <span className="text-[13px] text-muted">{label}</span>
      <span className={kpiNum}>{value}</span>
      {children}
    </div>
  );
}

function GuestsChart({ o, capacity, hotFrom }: { o?: OrgOverview; capacity: number; hotFrom: number }) {
  const hours = o?.hours ?? [];
  const peak = Math.max(0, ...hours.map((h) => h.fact ?? 0));
  const scale = Math.max(capacity, ...hours.map((h) => Math.max(h.fact ?? 0, h.ref)));
  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={h2}>Гости по часам · сегодня</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="size-2.5 rounded-[3px] bg-acc" />
          факт
          <span className="ml-2 size-2.5 rounded-[3px] bg-ghost" />
          {o?.refLabel ?? ''}
        </span>
      </div>
      <div
        role="img"
        aria-label={`Гости по часам: пик пока ${peak} человек, порог HOT ${hotFrom}`}
        className="relative mt-1.5 flex h-[170px] items-end gap-1 pt-2 md:h-[210px] md:gap-2"
      >
        {/* 22px снизу — подписи часов, остальное — шкала до вместимости */}
        <span
          className="absolute inset-x-0 border-t-[1.5px] border-dashed border-hot"
          style={{ bottom: `calc(22px + (100% - 30px) * ${hotFrom / scale})` }}
        >
          <span className="absolute -top-5 right-0 text-[11px] font-extrabold text-hot">HOT · {hotFrom}</span>
        </span>
        {hours.map(({ hour: h, fact, ref }) => {
          const value = fact ?? ref;
          const current = h === o?.currentHour;
          return (
            <span key={h} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span
                className={cn(
                  'w-full max-w-11 rounded-[6px_6px_2px_2px]',
                  fact === null ? 'bg-ghost' : current ? 'bg-acc' : 'bg-[rgb(110_150_0/0.45)] dark:bg-[rgb(212_255_58/0.55)]',
                )}
                style={{ height: `calc((100% - 30px) * ${value / scale})` }}
              />
              <span className={cn('text-[10px] md:text-[11px]', current ? 'font-extrabold text-text' : 'font-medium text-muted')}>
                <span className="md:hidden">{h.replace(/^0/, '')}</span>
                <span className="hidden md:inline">{h}:00</span>
              </span>
            </span>
          );
        })}
      </div>
    </section>
  );
}

const STATUS = {
  paid: { label: 'Ждёт', cls: 'bg-warn-bg text-warn' },
  redeemed: { label: 'Погашен', cls: 'bg-ok-bg text-ok' },
  expired: { label: 'Сгорел', cls: 'bg-panel-2 text-muted' },
  refunded: { label: 'Возврат', cls: 'bg-panel-2 text-muted' },
} as const;

function RecentGifts({ rows }: { rows: OrgOverview['recent'] }) {
  const th = 'border-b border-line px-[18px] py-2.5 text-left text-xs font-bold text-muted';
  const td = 'border-b border-line px-[18px] py-3';
  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex items-baseline justify-between px-3.5 pt-3.5 pb-2 md:px-[18px] md:pt-[18px]">
        <h2 className={h2}>Последние угощения</h2>
        <Link to="/gifts" className="text-sm font-bold text-acc-ink no-underline">
          Все
        </Link>
      </div>

      {!rows.length && <p className="m-0 px-[18px] pb-5 text-sm text-muted">Угощений пока не было — гости увидят меню в приложении.</p>}
      <div className={cn('hidden overflow-x-auto', rows.length > 0 && 'md:block')}>
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Время</th>
              <th className={th}>Напиток</th>
              <th className={th}>Кто → кому</th>
              <th className={cn(th, 'text-right')}>Сумма</th>
              <th className={th}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.id}>
                <td className={td}>{g.time}</td>
                <td className={cn(td, 'font-bold')}>{g.item}</td>
                <td className={td}>
                  {g.from} → {g.to}
                </td>
                <td className={cn(td, 'text-right font-bold tabular-nums')}>{formatRub(g.amount)}</td>
                <td className={td}>
                  <Status s={g.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col md:hidden">
        {rows.map((g) => (
          <div key={g.id} className="flex items-center gap-2.5 border-t border-line px-3.5 py-3">
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-sm font-bold">
                {g.item} · {formatRub(g.amount)}
              </span>
              <span className="text-xs text-muted">
                {g.time} · {g.from} → {g.to}
              </span>
            </span>
            <Status s={g.status} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Status({ s }: { s: keyof typeof STATUS }) {
  return <span className={cn('inline-flex rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', STATUS[s].cls)}>{STATUS[s].label}</span>;
}
