import { useState } from 'react';
import { Badge, Card, Segmented } from '@shot/ui';
import { DEFAULT_PLATFORM_SETTINGS, formatRub } from '@shot/shared';
import { useSession } from '@/app/session';
import { PageHeader } from '@/layout/PageHeader';
import { GUESTS_LAST_FRIDAY, GUESTS_TODAY, HOURS, OVERVIEW, RECENT_GIFTS, type Range } from '@/mocks/data';

const RANGES = [
  { value: 'today', label: 'Сегодня' },
  { value: 'week', label: '7 дней' },
  { value: 'month', label: '30 дней' },
] as const;

export function OverviewPage() {
  const [range, setRange] = useState<Range>('today');
  const { venue } = useSession();
  const d = OVERVIEW[range];
  const commission = venue?.plan === 'pro' ? DEFAULT_PLATFORM_SETTINGS.commissionProPercent : DEFAULT_PLATFORM_SETTINGS.commissionBasePercent;
  const payout = Math.round((d.sales * (100 - commission)) / 100);
  const load = d.present / d.capacity;
  const hot = load >= DEFAULT_PLATFORM_SETTINGS.hotThreshold;

  return (
    <>
      <PageHeader
        title="Обзор"
        actions={
          <div className="w-full md:w-auto">
            <Segmented label="Период" value={range} options={RANGES} onChange={setRange} block />
          </div>
        }
      />

      <section className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-4">
        <Card>
          <span className="flex items-center justify-between text-[13px] text-muted">
            Сейчас в заведении {hot && <Badge tone="bad">HOT</Badge>}
          </span>
          <span className="font-display text-2xl font-bold md:text-[28px]">
            {d.present}
            <span className="text-base text-muted"> / {d.capacity}</span>
          </span>
          <span className="block h-2 overflow-hidden rounded bg-panel-2">
            <span className="block h-full rounded bg-acc" style={{ width: `${Math.min(100, load * 100)}%` }} />
          </span>
        </Card>
        <Kpi label="Угощений продано" value={String(d.gifts)} sub={d.giftsDelta} good />
        <Kpi label="Выручка с угощений" value={formatRub(d.sales)} sub={`К выплате ${formatRub(payout)} · комиссия ${commission}%`} />
        <Kpi label="Рейтинг" value={String(d.rating).replace('.', ',')} sub={`${d.reviews} отзывов`} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <GuestsChart />
          <RecentGifts />
        </div>
        <Card>
          <h2 className="m-0 font-display text-base font-medium">Ближайшее событие</h2>
          <div className="aspect-video rounded-xl bg-[radial-gradient(circle_at_30%_30%,#7A3CFF_0,transparent_55%),#1A1020]" />
          <b>Ночной джаз-сет</b>
          <span className="text-sm text-muted">Сегодня, 23:00 · 31 пойдут</span>
        </Card>
      </div>
    </>
  );
}

function Kpi({ label, value, sub, good }: { label: string; value: string; sub: string; good?: boolean }) {
  return (
    <Card className="gap-1">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="font-display text-2xl font-bold md:text-[28px]">{value}</span>
      <span className={good ? 'text-xs font-bold text-ok' : 'text-xs text-muted'}>{sub}</span>
    </Card>
  );
}

function GuestsChart() {
  const max = Math.max(...GUESTS_LAST_FRIDAY, ...GUESTS_TODAY);
  const hotLine = 32;
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 font-display text-base font-medium">Гости по часам</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="size-2.5 rounded-sm bg-acc" /> сегодня
          <span className="ml-2 size-2.5 rounded-sm bg-ghost" /> прошлая пятница
        </span>
      </div>
      <div role="img" aria-label="Гости по часам сегодня и в прошлую пятницу" className="relative mt-2 flex h-44 items-end gap-1.5">
        <span className="absolute inset-x-0 border-t border-dashed border-hot" style={{ bottom: `${(hotLine / max) * 100}%` }} />
        {HOURS.map((h, i) => {
          const today = GUESTS_TODAY[i];
          const v = today ?? GUESTS_LAST_FRIDAY[i] ?? 0;
          return (
            <span key={h} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span
                className={today !== undefined ? 'w-full max-w-7 rounded-t bg-acc' : 'w-full max-w-7 rounded-t bg-ghost'}
                style={{ height: `${(v / max) * 100}%` }}
              />
              <span className="text-[11px] text-muted">{h}</span>
            </span>
          );
        })}
      </div>
    </Card>
  );
}

function RecentGifts() {
  return (
    <Card className="p-0 md:p-0">
      <h2 className="m-0 px-4 pt-4 font-display text-base font-medium md:px-5">Последние угощения</h2>
      <ul className="m-0 flex list-none flex-col p-0">
        {RECENT_GIFTS.map((g) => (
          <li key={g.id} className="flex items-center gap-3 border-t border-line px-4 py-3 md:px-5">
            <span className="w-12 shrink-0 text-sm text-muted tabular-nums">{g.time}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-sm">{g.item}</b>
              <span className="text-xs text-muted">
                {g.from} → {g.to}
              </span>
            </span>
            <span className="text-sm font-bold tabular-nums">{formatRub(g.price)}</span>
            <Badge tone={g.status === 'paid' ? 'warn' : 'ok'}>{g.status === 'paid' ? 'Ждёт' : 'Погашен'}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
