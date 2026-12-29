import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import { CAN_MOVE_MONEY, formatRub, PRO_FOREVER, PRO_PERIOD_LABEL, type MoneySub, type MoneySubRow, type MoneySubs, type SubKind, type SubStatusFilter, type SubscriptionStatus } from '@shot/shared';
import { useSession } from '@/app/session';
import { Dialog } from '@/components/Dialog';
import { Pagination } from '@/components/Pagination';
import { api, errorText, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';
import { TONE } from './venue-ui';

const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const date = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace(' г.', '').replace('.', '');
const select = 'h-[38px] cursor-pointer rounded-[10px] border border-line bg-input px-3 text-[13px] font-bold text-text outline-none focus:border-acc-ink';
const STATUS: Record<SubscriptionStatus, [string, keyof typeof TONE]> = {
  active: ['Активна', 'ok'],
  trial: ['Пробный период', 'warn'],
  past_due: ['Не прошло списание', 'bad'],
  awaiting_invoice: ['Ждём оплату счёта', 'warn'],
  canceled: ['Отменена', 'mute'],
};
const forever = (iso: string) => iso >= PRO_FOREVER;
const statusLabel = (r: MoneySubRow) => (r.method === 'manual' && r.status === 'active' ? 'Выдан командой Shot' : r.status === 'active' && !r.autoRenew ? `Не продлится · до ${date(r.periodEnd)}` : STATUS[r.status][0]);
const statusTone = (r: MoneySubRow): keyof typeof TONE => (r.method === 'manual' && r.status === 'active' ? 'acc' : r.status === 'active' && !r.autoRenew ? 'mute' : STATUS[r.status][1]);
const STATUSES: [SubStatusFilter, string][] = [['all', 'Все статусы'], ['active', 'Активна'], ['trial', 'Пробный период'], ['past_due', 'Не прошло списание'], ['awaiting_invoice', 'Ждём оплату счёта'], ['canceled', 'Отменена']];
const method = (r: MoneySubRow) => (r.method === 'manual' ? 'Без оплаты' : r.method === 'invoice' ? 'Счёт на юрлицо' : (r.card ?? 'Карта'));
const nextLine = (r: MoneySubRow) => (r.status === 'canceled' ? '—' : r.method === 'manual' ? (forever(r.periodEnd) ? 'бессрочно' : `без списания · до ${date(r.periodEnd)}`) : r.status === 'awaiting_invoice' ? 'после оплаты счёта' : r.autoRenew && r.method === 'card' ? date(r.periodEnd) : `не продлится · ${date(r.periodEnd)}`);

function Ava({ r, size = 36 }: { r: Pick<MoneySubRow, 'name' | 'logoUrl' | 'venueId'>; size?: number }) {
  return r.logoUrl ? (
    <img src={r.logoUrl} alt="" className="shrink-0 rounded-[11px] object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-[11px] text-sm font-extrabold text-white" style={{ width: size, height: size, background: colorFor(r.venueId) }}>
      {r.name.charAt(0)}
    </span>
  );
}

export function MoneySubsTab() {
  const [kind, setKind] = useState<SubKind>('all');
  const [status, setStatus] = useState<SubStatusFilter>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(30);
  const [sel, setSel] = useState<string | null>(null);
  const query = q.trim().length >= 2 ? q.trim() : '';
  const list = useQuery({
    queryKey: ['money-subs', status, query, page, size],
    queryFn: () => api<MoneySubs>(`/admin/money/subs?status=${status}&page=${page}&size=${size}${query ? `&q=${encodeURIComponent(query)}` : ''}`),
    placeholderData: (prev) => prev,
    enabled: kind !== 'plus',
  });
  const rows = kind === 'plus' ? [] : (list.data?.items ?? []);
  const selected = sel ?? rows[0]?.venueId ?? null;
  const k = list.data?.kpis;
  const kpis: [string, string, string, string][] = k
    ? [
        ['Активные подписки', String(k.active + k.trial + k.manual), `${k.active} оплачено · ${k.trial} на пробном${k.manual ? ` · ${k.manual} вручную` : ''}`, 'text-muted'],
        ['Выручка за месяц', formatRub(k.revenueMonth), 'Shot Pro заведений', 'text-ok'],
        ['Списаний за месяц', String(k.paidMonth), k.failedMonth ? `${k.failedMonth} не прошло` : 'все прошли', k.failedMonth ? 'text-bad' : 'text-muted'],
        ['Отмены за месяц', String(k.canceledMonth), 'закончились без продления', 'text-muted'],
      ]
    : [];
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';
  const chip = (on: boolean) => cn('h-[38px] cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line bg-transparent hover:bg-panel-2');

  return (
    <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([l, v, sub, tone]) => (
          <div key={l} className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-line bg-panel px-4 py-3.5">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-[22px] font-bold">{v}</span>
            <span className={cn('text-xs font-bold', tone)}>{sub}</span>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <div className="flex flex-wrap gap-2 px-3.5 py-3">
            <input
              type="search"
              value={q}
              onChange={(e) => (setQ(e.target.value), setPage(1))}
              placeholder="Название заведения"
              aria-label="Поиск подписки"
              className="h-[38px] min-w-[200px] flex-1 rounded-[10px] border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-acc-ink"
            />
            {(
              [
                ['all', 'Все'],
                ['pro', 'Shot Pro'],
                ['plus', 'Shot+'],
              ] as const
            ).map(([kk, l]) => (
              <button key={kk} type="button" aria-pressed={kind === kk} onClick={() => (setKind(kk), setSel(null))} className={chip(kind === kk)}>
                {l}
              </button>
            ))}
            <select value={status} onChange={(e) => (setStatus(e.target.value as SubStatusFilter), setPage(1), setSel(null))} aria-label="Статус" className={select}>
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {kind === 'plus' ? (
            <div className="border-t border-line px-6 py-12 text-center">
              <b>Shot+ ещё не продаётся</b>
              <p className="m-0 mx-auto mt-1 max-w-md text-sm text-muted">Подписки гостей появятся вместе с гостевым приложением. Оплаты через App Store и Google Play будут здесь же.</p>
            </div>
          ) : list.isPending ? (
            <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
          ) : !rows.length ? (
            <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{query || status !== 'all' ? 'Ничего не нашли' : 'Подписок пока нет'}</p>
          ) : (
            <table className={cn('w-full border-collapse text-sm transition-opacity', list.isPlaceholderData && 'opacity-60')}>
              <thead>
                <tr>
                  <th className={th}>Кто</th>
                  <th className={th}>План</th>
                  <th className={cn(th, 'text-right')}>Сумма</th>
                  <th className={cn(th, 'hidden lg:table-cell')}>Следующее списание</th>
                  <th className={th}>Статус</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.venueId} onClick={() => setSel(r.venueId)} className={cn('cursor-pointer', r.venueId === selected ? 'bg-acc-soft shadow-[inset_3px_0_0_var(--acc-ink)]' : 'hover:bg-panel-2')}>
                    <td className={td}>
                      <span className="flex items-center gap-2.5">
                        <Ava r={r} />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <b className="truncate">{r.name}</b>
                          <span className="truncate text-xs text-muted">Заведение · {method(r)}</span>
                        </span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className={pill('acc')}>Shot Pro · {PRO_PERIOD_LABEL[r.period]}</span>
                    </td>
                    <td className={cn(td, 'text-right font-bold whitespace-nowrap tabular-nums')}>{r.method === 'manual' ? '—' : formatRub(r.amount)}</td>
                    <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{nextLine(r)}</td>
                    <td className={td}>
                      <span className={pill(statusTone(r))}>{statusLabel(r)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {kind !== 'plus' && list.data && <Pagination page={page} size={size} total={list.data.found} onPage={setPage} onSize={(n) => (setSize(n), setPage(1))} />}
        </section>

        {selected && kind !== 'plus' ? <SubDetail key={selected} venueId={selected} /> : null}
      </div>
    </>
  );
}

type Act = 'extend' | 'refund' | 'cancel' | null;

function SubDetail({ venueId }: { venueId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const canMove = !!me && (CAN_MOVE_MONEY as readonly string[]).includes(me.role);
  const { data: d } = useQuery({ queryKey: ['money-sub', venueId], queryFn: () => api<MoneySub>(`/admin/money/subs/${venueId}`) });
  const [act, setAct] = useState<Act>(null);
  const [days, setDays] = useState(30);
  const run = useMutation({
    mutationFn: (a: Exclude<Act, null>) => post<MoneySub>(`/admin/money/subs/${venueId}/${a}`, a === 'extend' ? { days } : undefined),
    onSuccess: (n, a) => {
      qc.setQueryData(['money-sub', venueId], n);
      void qc.invalidateQueries({ queryKey: ['money-subs'] });
      void qc.invalidateQueries({ queryKey: ['money-summary'] });
      setAct(null);
      toast.success(a === 'extend' ? `Продлено на ${days} дн.` : a === 'refund' ? 'Деньги возвращены, Pro выключен' : 'Автопродление отменено');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!d) return <aside className="rounded-[18px] border border-line bg-panel p-[18px] text-sm text-muted">Загружаем…</aside>;
  const paidLast = d.charges.find((c) => c.status === 'paid' && c.amount > 0);
  const rows: [string, string][] = [
    ['Сумма', d.method === 'manual' ? 'бесплатно' : `${formatRub(d.amount)} · ${PRO_PERIOD_LABEL[d.period]}`],
    ['Способ', method(d)],
    ['Подписан с', date(d.since)],
    ['Pro действует до', d.planUntil ? (forever(d.planUntil) ? 'бессрочно' : date(d.planUntil)) : d.method === 'manual' && d.status !== 'canceled' ? 'бессрочно' : '—'],
    ['Следующее списание', nextLine(d)],
  ];

  return (
    <aside className="flex min-w-0 flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px]">
      <div className="flex items-center gap-2.5">
        <Ava r={d} size={40} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link to={`/venues/${d.venueId}`} className="truncate text-[15px] font-bold text-text no-underline hover:underline">
            {d.name}
          </Link>
          <span className="truncate text-xs text-muted">{d.legalName ?? 'Заведение'} · Shot Pro</span>
        </span>
        <span className={pill(statusTone(d))}>{statusLabel(d)}</span>
      </div>
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-input px-3.5 py-3 text-[13px]">
        {rows.map(([l, v]) => (
          <span key={l} className="flex justify-between gap-3">
            <span className="text-muted">{l}</span>
            <b className="text-right">{v}</b>
          </span>
        ))}
      </div>
      <b className="text-[13px]">Списания</b>
      <div className="flex flex-col">
        {d.charges.length ? (
          d.charges.map((c) => (
            <div key={c.id} className="flex items-center gap-2.5 border-b border-line py-2 last:border-0">
              <span className="flex flex-1 flex-col gap-px">
                <b className="text-[13px]">
                  {c.status === 'paid' ? (c.amount ? `Оплачено · ${PRO_PERIOD_LABEL[c.period]}` : (c.note ?? 'Продлено')) : c.status === 'pending' ? `Счёт ${c.invoiceNumber ?? ''} · ждём оплату` : c.status === 'refunded' ? `Возврат · ${c.note ?? ''}` : `Не прошло: ${c.note ?? ''}`}
                </b>
                <span className="text-xs text-muted">{fmtDateTime(c.at)}</span>
              </span>
              <b className={cn('text-[13px] whitespace-nowrap', c.status === 'refunded' && 'text-muted line-through', c.status === 'failed' && 'text-muted')}>{c.amount ? formatRub(c.amount) : '—'}</b>
            </div>
          ))
        ) : (
          <span className="text-xs text-muted">Списаний ещё не было</span>
        )}
      </div>
      {canMove && d.status !== 'canceled' && (
        <div className="flex flex-col gap-2">
          <Button variant="ghost" block onClick={() => setAct('extend')}>
            Продлить бесплатно
          </Button>
          {paidLast && (
            <Button variant="ghost" block onClick={() => setAct('refund')}>
              Вернуть последнее списание
            </Button>
          )}
          {d.autoRenew && d.method === 'card' && (
            <Button variant="danger" block onClick={() => setAct('cancel')}>
              Отменить автопродление
            </Button>
          )}
        </div>
      )}
      {canMove && d.status === 'canceled' && (
        <Button variant="ghost" block onClick={() => setAct('extend')}>
          Включить Pro бесплатно
        </Button>
      )}

      {act === 'extend' && (
        <Dialog title={`Продлить Shot Pro · ${d.name}`} onClose={() => setAct(null)}>
          <span className="text-sm text-muted">Бесплатно, без списания. Срок добавится к текущему окончанию Pro.</span>
          <div className="flex flex-wrap gap-2">
            {[7, 14, 30, 90].map((n) => (
              <button key={n} type="button" onClick={() => setDays(n)} className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', days === n ? 'border-text bg-text text-bg' : 'border-line bg-input')}>
                {n} дней
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAct(null)}>
              Отмена
            </Button>
            <Button disabled={run.isPending} onClick={() => run.mutate('extend')}>
              Продлить на {days} дн.
            </Button>
          </div>
        </Dialog>
      )}
      {act === 'refund' && paidLast && (
        <Dialog title="Вернуть последнее списание?" onClose={() => setAct(null)}>
          <span className="text-sm text-muted">
            {formatRub(paidLast.amount)} вернутся {paidLast.method === 'card' ? 'на карту' : 'на расчётный счёт'}. Shot Pro у «{d.name}» выключится сразу, брони по схеме зала — тоже. Действие нельзя отменить.
          </span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAct(null)}>
              Отмена
            </Button>
            <Button variant="danger" disabled={run.isPending} onClick={() => run.mutate('refund')}>
              Вернуть {formatRub(paidLast.amount)}
            </Button>
          </div>
        </Dialog>
      )}
      {act === 'cancel' && (
        <Dialog title="Отменить автопродление?" onClose={() => setAct(null)}>
          <span className="text-sm text-muted">Pro доработает оплаченный срок до {date(d.periodEnd)} и не продлится. Заведение сможет включить продление снова в «Тарифе».</span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAct(null)}>
              Не отменять
            </Button>
            <Button variant="danger" disabled={run.isPending} onClick={() => run.mutate('cancel')}>
              Отменить автопродление
            </Button>
          </div>
        </Dialog>
      )}
    </aside>
  );
}
