import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@shot/ui';
import { ADMIN_RANGES, formatRub, type AdminOverviewData, type AdminRange } from '@shot/shared';
import { Icon, type IconName } from '@/components/Icon';
import { api } from '@/lib/api';
import { colorFor } from '@/lib/format';

const RANGE_LABEL: Record<AdminRange, string> = { today: 'Сегодня', week: '7 дней', month: '30 дней' };
const ADDED: Record<AdminRange, string> = { today: 'сегодня', week: 'за неделю', month: 'за месяц' };
const COMPARE: Record<AdminRange, string> = { today: 'к прошлой неделе', week: 'к прошлой неделе', month: 'к прошлому месяцу' };
const num = (n: number) => n.toLocaleString('ru-RU');
/** Крупные суммы короче: 2,41 млн ₽ */
const money = (kop: number) => {
  const r = kop / 100;
  if (r >= 1_000_000) return `${(r / 1_000_000).toFixed(2).replace('.', ',').replace(/,?0+$/, '')} млн ₽`;
  if (r >= 100_000) return `${Math.round(r / 1000)} тыс ₽`;
  return formatRub(kop);
};
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'сейчас';
  if (m < 60) return `${m} мин`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч`;
  return h < 48 ? 'вчера' : new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
};
const today = () => {
  const s = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} · Москва`;
};

export function OverviewPage() {
  const [range, setRange] = useState<AdminRange>('today');
  const { data: d, isPlaceholderData } = useQuery({
    queryKey: ['overview', range],
    queryFn: () => api<AdminOverviewData>(`/admin/overview?range=${range}`),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });

  const k = d?.kpis;
  const delta = k && k.checkIns.prev ? Math.round(((k.checkIns.n - k.checkIns.prev) / k.checkIns.prev) * 100) : null;
  const kpis: [string, string, string, boolean][] = k
    ? [
        ['Пользователи', num(k.users.total), `+${num(k.users.added)} ${ADDED[range]}`, k.users.added > 0],
        ['Чек-ины', num(k.checkIns.n), delta === null ? 'не с чем сравнить' : `${delta >= 0 ? '+' : '−'}${Math.abs(delta)}% ${COMPARE[range]}`, delta !== null && delta >= 0],
        ['Продажи угощений', money(k.sales.gross), `комиссия Shot ${money(k.sales.commission)}`, false],
        ['Активные заведения', num(k.venues.active), `+${k.venues.added} ${ADDED[range]}${k.venues.suspended ? ` · ${k.venues.suspended} приостановлены` : ''}`, false],
      ]
    : [];
  const q = d?.queues;
  const queues: { label: string; n: number; sub: string; icon: IconName; to: string; tone: string }[] = q
    ? [
        { label: 'Заявки заведений', n: q.applications.n, sub: q.applications.overdue ? `${q.applications.overdue} ждёт дольше 24 ч` : 'в срок', icon: 'requests', to: '/applications', tone: 'bg-acc-soft text-acc-ink' },
        { label: 'Жалобы', n: q.reports.n, sub: q.reports.n ? `${q.reports.cases} ${q.reports.cases === 1 ? 'случай' : 'случаев'} в очереди` : 'очередь пуста', icon: 'moderation', to: '/moderation', tone: 'bg-bad-bg text-bad' },
        { label: 'Выплаты с ошибкой', n: q.payoutsFailed, sub: q.payoutsFailed ? 'нужно повторить' : 'всё прошло', icon: 'money', to: '/money?tab=payout', tone: 'bg-warn-bg text-warn' },
        { label: 'Shot Pro: не прошло', n: q.subsFailed, sub: q.subsFailed ? 'списания по подпискам' : 'все списания прошли', icon: 'money', to: '/money?tab=subs', tone: 'bg-panel-2 text-text' },
      ]
    : [];
  const max = Math.max(1, ...(d?.chart ?? []).flatMap((c) => [c.checkIns, c.gifts]));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{today()}</span>
          <h1 className="m-0 font-display text-[26px] font-bold">Обзор</h1>
        </div>
        <div role="radiogroup" aria-label="Период" className="flex gap-0.5 rounded-xl border border-line bg-panel p-[3px]">
          {ADMIN_RANGES.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cn('h-9 cursor-pointer rounded-[9px] px-3.5 text-[13px] font-bold', range === r ? 'bg-text text-bg' : 'text-muted hover:text-text')}>
              {RANGE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>

      <section className={cn('grid grid-cols-2 gap-4 transition-opacity lg:grid-cols-4', isPlaceholderData && 'opacity-60')}>
        {(kpis.length ? kpis : Array.from({ length: 4 }, () => ['', '—', '', false] as [string, string, string, boolean])).map(([l, v, sub, up], i) => (
          <div key={i} className="flex min-w-0 flex-col gap-1.5 rounded-[18px] border border-line bg-panel p-[18px]">
            <span className="text-[13px] text-muted">{l || ' '}</span>
            <span className="font-display text-[26px] leading-[1.1] font-bold">{v}</span>
            <span className={cn('text-xs font-bold', up ? 'text-ok' : 'text-muted')}>{sub || ' '}</span>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {queues.map((x) => (
          <Link key={x.label} to={x.to} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-3.5 text-text no-underline hover:bg-panel-2">
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', x.tone)}>
              <Icon name={x.icon} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <b className="text-sm">{x.label}</b>
              <span className="truncate text-xs text-muted">{x.sub}</span>
            </span>
            <span className={cn('font-display text-xl font-bold', !x.n && 'text-muted')}>{x.n}</span>
          </Link>
        ))}
      </section>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <section className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="m-0 font-display text-[17px] font-medium">Активность · 14 дней</h2>
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className="size-2.5 rounded-[3px] bg-acc" />
              чек-ины
              <span className="ml-2 size-2.5 rounded-[3px] bg-[#7FA800] dark:bg-[#D4FF3A]" style={{ opacity: 0.55 }} />
              угощения
            </span>
          </div>
          <div role="img" aria-label="Чек-ины и угощения по дням за 14 дней" className="mt-1 flex h-[196px] items-end gap-1.5">
            {(d?.chart ?? []).map((c, i, all) => (
              <span key={c.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${new Date(`${c.date}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}: ${num(c.checkIns)} чек-инов, ${num(c.gifts)} угощений`}>
                <span className="flex w-full items-end justify-center gap-[3px]">
                  <span className="w-[40%] max-w-3.5 rounded-t bg-acc" style={{ height: Math.max(2, Math.round((c.checkIns / max) * 170)) }} />
                  <span className="w-[40%] max-w-3.5 rounded-t bg-[#7FA800] opacity-55" style={{ height: Math.max(2, Math.round((c.gifts / max) * 170)) }} />
                </span>
                <span className={cn('text-[11px]', i === all.length - 1 ? 'font-bold text-text' : 'text-muted')}>{Number(c.date.slice(8))}</span>
              </span>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 font-display text-[17px] font-medium">Требует внимания</h2>
            <span className="text-xs text-muted">{d?.alerts.length ?? ''}</span>
          </div>
          {d && !d.alerts.length && <span className="text-sm text-muted">Всё спокойно — срочного ничего нет.</span>}
          {d?.alerts.map((a) => (
            <div key={a.text} className="flex gap-3 border-t border-line pt-3 first-of-type:border-0 first-of-type:pt-0">
              <span className={cn('mt-[5px] size-2.5 shrink-0 rounded-full', a.tone === 'bad' ? 'bg-bad' : 'bg-warn')} />
              <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <b className="text-sm leading-snug">{a.text}</b>
                <span className="text-xs text-muted">{a.sub}</span>
              </span>
              <Link to={a.href} className="text-sm font-bold text-acc-ink no-underline">
                Открыть
              </Link>
            </div>
          ))}
        </section>
      </div>

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex items-baseline justify-between px-[18px] pt-4 pb-1.5">
          <h2 className="m-0 font-display text-[17px] font-medium">Действия команды</h2>
        </div>
        {d && !d.log.length && <p className="m-0 px-[18px] pb-4 text-sm text-muted">Пока ничего не происходило.</p>}
        {d?.log.map((l) => (
          <div key={l.id} className="flex items-center gap-3 border-t border-line px-[18px] py-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white" style={{ background: colorFor(l.whoId) }}>
              {l.who.charAt(0)}
            </span>
            <span className="min-w-0 flex-1 text-sm leading-snug">
              <b>{l.who}</b>{' '}
              {l.href ? (
                <Link to={l.href} className="text-text no-underline hover:underline">
                  {l.what}
                </Link>
              ) : (
                l.what
              )}
            </span>
            <span className="shrink-0 text-xs text-muted">{ago(l.at)}</span>
          </div>
        ))}
      </section>
    </>
  );
}
