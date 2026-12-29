import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import {
  CAN_MOVE_MONEY,
  formatRub,
  MONEY_TABS,
  REFUND_REASON_LABEL,
  REFUND_REASONS,
  type MoneyPayment,
  type MoneyPayments,
  type MoneyPayouts,
  type MoneyPeriod,
  type MoneySummary,
  type MoneyTab,
  type PaymentState,
  type PaymentStateFilter,
  type RefundReason,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { Pagination } from '@/components/Pagination';
import { api, errorText, post } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { TONE } from './venue-ui';
import { MoneySubsTab } from './MoneySubs';

const TAB_LABEL: Record<MoneyTab, string> = { pay: 'Платежи', subs: 'Подписки', payout: 'Выплаты', refund: 'Возвраты', dispute: 'Споры' };
const STATE: Record<PaymentState, [string, keyof typeof TONE]> = {
  paid: ['Оплачен', 'acc'],
  redeemed: ['Погашен', 'ok'],
  expired: ['Сгорел', 'warn'],
  refunded: ['Возврат', 'mute'],
  pending: ['Не оплачен', 'mute'],
};
const PERIODS: [MoneyPeriod, string][] = [['today', 'Сегодня'], ['week', '7 дней'], ['month', '30 дней']];
const STATES: [PaymentStateFilter, string][] = [['all', 'Все статусы'], ['paid', 'Оплачен'], ['redeemed', 'Погашен'], ['expired', 'Сгорел'], ['refunded', 'Возврат']];
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const time = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dayShort = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
const comma = (n: number) => String(n).replace('.', ',');
const select = 'h-[38px] cursor-pointer rounded-[10px] border border-line bg-input px-3 text-[13px] font-bold text-text outline-none focus:border-acc-ink';

export function MoneyPage() {
  const [params, setParams] = useSearchParams();
  const tab = (MONEY_TABS.includes(params.get('tab') as MoneyTab) ? params.get('tab') : 'pay') as MoneyTab;
  const setTab = (t: MoneyTab) => setParams(t === 'pay' ? {} : { tab: t }, { replace: true });
  const { data: s } = useQuery({ queryKey: ['money-summary'], queryFn: () => api<MoneySummary>('/admin/money/summary'), refetchInterval: 60_000 });
  const k = s?.kpis;
  const kpis: [string, string, string, string][] = k
    ? [
        ['Оборот сегодня', formatRub(k.turnoverToday), k.turnoverDelta === null ? 'не с чем сравнить' : `${k.turnoverDelta >= 0 ? '+' : '−'}${Math.abs(k.turnoverDelta)}% ${k.compareLabel}`, k.turnoverDelta !== null && k.turnoverDelta < 0 ? 'text-bad' : 'text-ok'],
        ['Комиссия Shot', formatRub(k.commissionToday), k.commissionAvgPercent === null ? '—' : `средняя ${comma(k.commissionAvgPercent)}%`, 'text-muted'],
        ['Возвраты', formatRub(k.refundsToday), k.refundsShare === null ? '—' : `${comma(k.refundsShare)}% оборота`, 'text-muted'],
        ['Выплаты в очереди', String(k.payoutsQueued), k.payoutsFailed ? `${k.payoutsFailed} с ошибкой` : 'без ошибок', k.payoutsFailed ? 'text-bad' : 'text-muted'],
      ]
    : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{s ? `${s.provider} · сплит-платежи · обновлено ${time(new Date().toISOString())}` : ' '}</span>
          <h1 className="m-0 font-display text-[26px] font-bold">Деньги</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {MONEY_TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold whitespace-nowrap', tab === t ? 'border-text bg-text text-bg' : 'border-line bg-panel hover:bg-panel-2')}
            >
              {TAB_LABEL[t]} <span className="opacity-60">{s ? s.counts[t].toLocaleString('ru-RU') : ''}</span>
            </button>
          ))}
        </div>
      </div>

      {tab !== 'subs' && <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([l, v, sub, tone]) => (
          <div key={l} className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-line bg-panel px-4 py-3.5">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-[22px] font-bold">{v}</span>
            <span className={cn('text-xs font-bold', tone)}>{sub}</span>
          </div>
        ))}
      </section>}

      {tab === 'subs' && <MoneySubsTab />}
      {(tab === 'pay' || tab === 'refund') && <Payments refunds={tab === 'refund'} key={tab} />}
      {tab === 'payout' && <Payouts />}
      {tab === 'dispute' && (
        <div className="rounded-[18px] border border-line bg-panel py-14 text-center">
          <b>Споров нет</b>
          <p className="m-0 mx-auto mt-1 max-w-md text-sm text-muted">Споры — это оспоренные гостями платежи через банк. Они появятся, когда подключим настоящего платёжного провайдера.</p>
        </div>
      )}
    </>
  );
}

function Payments({ refunds }: { refunds: boolean }) {
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState<MoneyPeriod>('today');
  const [state, setState] = useState<PaymentStateFilter>('all');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(30);
  const [sel, setSel] = useState<string | null>(null);
  const query = q.trim().length >= 2 ? q.trim() : '';
  const list = useQuery({
    queryKey: ['money-payments', refunds, query, period, state, page, size],
    queryFn: () =>
      api<MoneyPayments>(`/admin/money/payments?period=${period}&state=${state}&page=${page}&size=${size}${refunds ? '&refunds=1' : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const rows = list.data?.items ?? [];
  const selected = sel ?? rows[0]?.id ?? null;
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex flex-wrap gap-2 px-3.5 py-3">
          <input
            type="search"
            value={q}
            onChange={(e) => (setQ(e.target.value), setPage(1))}
            placeholder="ID платежа, телефон или заведение"
            aria-label="Поиск платежа"
            className="h-[38px] min-w-[200px] flex-1 rounded-[10px] border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-acc-ink"
          />
          <select value={period} onChange={(e) => (setPeriod(e.target.value as MoneyPeriod), setPage(1))} aria-label="Период" className={select}>
            {PERIODS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          {!refunds && (
            <select value={state} onChange={(e) => (setState(e.target.value as PaymentStateFilter), setPage(1))} aria-label="Статус" className={select}>
              {STATES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </div>
        {list.isPending ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
        ) : !rows.length ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{refunds ? 'Возвратов за период нет' : 'Платежей не нашли'}</p>
        ) : (
          <table className={cn('w-full border-collapse text-sm transition-opacity', list.isPlaceholderData && 'opacity-60')}>
            <thead>
              <tr>
                <th className={th}>Платёж</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Заведение</th>
                <th className={cn(th, 'text-right')}>Сумма</th>
                <th className={th}>Статус</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} onClick={() => setSel(p.id)} className={cn('cursor-pointer', p.id === selected ? 'bg-acc-soft shadow-[inset_3px_0_0_var(--acc-ink)]' : 'hover:bg-panel-2')}>
                  <td className={td}>
                    <span className="flex flex-col gap-0.5">
                      <b className="font-mono text-[13px]">{p.number}</b>
                      <span className="text-xs text-muted">
                        {fmtDateTime(p.at)} · {p.who} · {p.method}
                      </span>
                    </span>
                  </td>
                  <td className={cn(td, 'hidden lg:table-cell')}>{p.venue.name}</td>
                  <td className={cn(td, 'text-right font-bold whitespace-nowrap tabular-nums')}>{formatRub(p.amount)}</td>
                  <td className={td}>
                    <span className={pill(STATE[p.state][1])}>{STATE[p.state][0]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list.data && <Pagination page={page} size={size} total={list.data.found} onPage={setPage} onSize={(n) => (setSize(n), setPage(1))} />}
      </section>
      {selected && <PaymentDetail id={selected} />}
    </div>
  );
}

function PaymentDetail({ id }: { id: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const { data: p } = useQuery({ queryKey: ['money-payment', id], queryFn: () => api<MoneyPayment>(`/admin/money/payments/${id}`) });
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(true);
  const [sum, setSum] = useState('');
  const [reason, setReason] = useState<RefundReason>('venue');
  const refund = useMutation({
    mutationFn: () => post<MoneyPayment>(`/admin/money/payments/${id}/refund`, { amount: full ? null : Math.round(Number(sum.replace(',', '.')) * 100), reason }),
    onSuccess: (n) => {
      qc.setQueryData(['money-payment', id], n);
      void qc.invalidateQueries({ queryKey: ['money-payments'] });
      void qc.invalidateQueries({ queryKey: ['money-summary'] });
      setOpen(false);
      toast.success('Возврат отправлен');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!p) return <aside className="rounded-[18px] border border-line bg-panel p-[18px] text-sm text-muted">Загружаем…</aside>;
  const partial = Number(sum.replace(',', '.'));
  const amount = full ? p.amount : Math.round(partial * 100);
  const valid = full || (partial > 0 && amount <= p.amount);
  const chip = (on: boolean) => cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line bg-input');

  return (
    <aside className="flex min-w-0 flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px]">
      <div className="flex items-center justify-between gap-2">
        <b className="font-mono text-[15px]">{p.number}</b>
        <span className={pill(STATE[p.state][1])}>{STATE[p.state][0]}</span>
      </div>
      <span className="font-display text-[30px] font-bold">{formatRub(p.amount)}</span>
      <span className="text-[13px] text-muted">
        {p.item} ·{' '}
        <Link to={`/users/${p.sender.id}`} className="font-bold text-text no-underline hover:underline">
          {p.sender.handle}
        </Link>{' '}
        →{' '}
        <Link to={`/users/${p.recipient.id}`} className="font-bold text-text no-underline hover:underline">
          {p.recipient.handle}
        </Link>{' '}
        ·{' '}
        <Link to={`/venues/${p.venue.id}`} className="font-bold text-text no-underline hover:underline">
          {p.venue.name}
        </Link>
      </span>
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-input px-3.5 py-3 text-[13px]">
        <span className="flex justify-between">
          <span>Заведению</span>
          <b>{formatRub(p.amount - p.commission)}</b>
        </span>
        <span className="flex justify-between">
          <span>Комиссия Shot · {p.commissionPercent}%</span>
          <b>{formatRub(p.commission)}</b>
        </span>
        <span className="flex justify-between">
          <span>Способ</span>
          <b>{p.method}</b>
        </span>
      </div>
      <div className="flex flex-col">
        {p.timeline.map((e, i) => (
          <div key={i} className="flex gap-2.5 py-1.5">
            <span className={cn('mt-1 size-2.5 shrink-0 rounded-full', i === p.timeline.length - 1 ? 'bg-acc-ink' : 'bg-muted')} />
            <span className="flex-1 text-[13px] leading-[1.4]">
              <b>{e.what}</b>
              <br />
              <span className="text-xs text-muted">{fmtDateTime(e.at)}</span>
            </span>
          </div>
        ))}
      </div>

      {p.canRefund && !open && (
        <Button variant="ghost" block onClick={() => setOpen(true)}>
          Оформить возврат
        </Button>
      )}
      {!p.canRefund && !p.refund && me && !CAN_MOVE_MONEY.includes(me.role) && <span className="text-xs text-muted">Возвраты оформляют суперадмин и финансы.</span>}
      {open && (
        <div className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-acc-ink bg-acc-soft p-3.5">
          <b className="text-sm">Возврат гостю</b>
          <div className="flex flex-wrap gap-2">
            {full ? (
              <span className="flex h-9 items-center rounded-[10px] border border-line bg-input px-3 font-bold">{formatRub(p.amount)}</span>
            ) : (
              <input
                value={sum}
                onChange={(e) => setSum(e.target.value)}
                inputMode="decimal"
                placeholder="Сумма, ₽"
                aria-label="Сумма возврата"
                autoFocus
                className="h-9 w-28 rounded-[10px] border border-line bg-input px-3 font-bold text-text outline-none focus:border-acc-ink"
              />
            )}
            <button type="button" onClick={() => setFull(true)} className={chip(full)}>
              Полный
            </button>
            <button type="button" onClick={() => setFull(false)} className={chip(!full)}>
              Частичный
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REFUND_REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className={cn('h-8 cursor-pointer rounded-2xl border px-3 text-xs font-bold', reason === r ? 'border-text bg-text text-bg' : 'border-line')}>
                {REFUND_REASON_LABEL[r]}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">Доля заведения спишется из ближайшей выплаты, комиссия Shot вернётся гостю полностью. QR-подарок аннулируется.</span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button disabled={!valid || refund.isPending} onClick={() => refund.mutate()}>
              Вернуть {formatRub(valid ? amount : p.amount)}
            </Button>
          </div>
        </div>
      )}
      {p.refund && (
        <div className="flex flex-col gap-1 rounded-xl bg-ok-bg px-3.5 py-3">
          <b>Возврат {formatRub(p.refund.amount)} отправлен</b>
          <span className="text-[13px]">
            Деньги придут гостю за 1–3 дня.{p.refund.by ? ` Записано в журнал: ${p.refund.by}, ${fmtDateTime(p.refund.at)}.` : ''}
          </span>
        </div>
      )}
    </aside>
  );
}

function Payouts() {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const canRetry = Boolean(me && CAN_MOVE_MONEY.includes(me.role));
  const [status, setStatus] = useState<'all' | 'processing' | 'paid' | 'failed'>('all');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(30);
  const list = useQuery({
    queryKey: ['money-payouts', status, page, size],
    queryFn: () => api<MoneyPayouts>(`/admin/money/payouts?status=${status}&page=${page}&size=${size}`),
    placeholderData: (prev) => prev,
  });
  const retry = useMutation({
    mutationFn: (id: string) => post(`/admin/money/payouts/${id}/retry`),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ['money-payouts'] }), void qc.invalidateQueries({ queryKey: ['money-summary'] }), toast.success('Выплата отправлена повторно')),
    onError: (e) => toast.error(errorText(e)),
  });
  const ST = { processing: ['В обработке', 'warn'], paid: ['Выплачено', 'ok'], failed: ['Ошибка', 'bad'] } as const;
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';
  const rows = list.data?.items ?? [];

  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex flex-wrap gap-2 px-3.5 py-3">
        <select value={status} onChange={(e) => (setStatus(e.target.value as typeof status), setPage(1))} aria-label="Статус выплаты" className={select}>
          <option value="all">Все статусы</option>
          <option value="processing">В обработке</option>
          <option value="failed">С ошибкой</option>
          <option value="paid">Выплачено</option>
        </select>
      </div>
      {!rows.length ? (
        <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{list.isPending ? 'Загружаем…' : 'Выплат нет'}</p>
      ) : (
        <table className={cn('w-full border-collapse text-sm transition-opacity', list.isPlaceholderData && 'opacity-60')}>
          <thead>
            <tr>
              <th className={th}>Заведение</th>
              <th className={cn(th, 'hidden lg:table-cell')}>Период</th>
              <th className={cn(th, 'text-right')}>Продажи</th>
              <th className={cn(th, 'text-right')}>К выплате</th>
              <th className={th}>Статус</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td className={td}>
                  <Link to={`/venues/${o.venue.id}`} className="font-bold text-text no-underline hover:underline">
                    {o.venue.name}
                  </Link>
                  <br />
                  <span className="text-xs text-muted">{o.schedule}</span>
                </td>
                <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{o.periodFrom === o.periodTo ? dayShort(o.periodFrom) : `${dayShort(o.periodFrom)}–${dayShort(o.periodTo)}`}</td>
                <td className={cn(td, 'text-right whitespace-nowrap tabular-nums')}>{formatRub(o.gross)}</td>
                <td className={cn(td, 'text-right font-bold whitespace-nowrap tabular-nums')}>{formatRub(Math.max(0, o.net))}</td>
                <td className={td}>
                  <span className={pill(ST[o.status][1])}>{o.status === 'failed' && o.failReason ? `Ошибка: ${o.failReason}` : ST[o.status][0]}</span>
                </td>
                <td className={td}>
                  {o.status === 'failed' && canRetry && (
                    <button type="button" disabled={retry.isPending} onClick={() => retry.mutate(o.id)} className="cursor-pointer text-[13px] font-bold text-acc-ink">
                      Повторить
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list.data && <Pagination page={page} size={size} total={list.data.found} onPage={setPage} onSize={(n) => (setSize(n), setPage(1))} />}
    </section>
  );
}
