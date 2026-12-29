import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@shot/ui';
import { ADMIN_FLOOR_FILTERS, ADMIN_VENUE_TABS, formatRub, type AdminFloorFilter, type AdminVenueList, type AdminVenueTab } from '@shot/shared';
import { api } from '@/lib/api';
import { useTableParams } from '@/lib/useTableParams';
import { Pagination } from '@/components/Pagination';
import { colorFor } from '@/lib/format';
import { TONE } from './venue-ui';

const FLOOR_LABEL: Record<AdminFloorFilter, string> = { all: 'все', yes: 'есть', no: 'нет' };
const seatsLabel = (n: number) => {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? 'стол' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'стола' : 'столов'}`;
};

const TAB_LABEL: Record<AdminVenueTab, string> = { all: 'Все', active: 'Активные', blocked: 'Приостановлены', banned: 'Заблокированы', pro: 'Shot Pro' };

export function VenuesPage() {
  const navigate = useNavigate();
  const { tab, setTab, page, setPage, size, setSize, q, setQ, query } = useTableParams(ADMIN_VENUE_TABS, 'all');
  const [params, setParams] = useSearchParams();
  const floor = (ADMIN_FLOOR_FILTERS as readonly string[]).includes(params.get('floor') ?? '') ? (params.get('floor') as AdminFloorFilter) : 'all';
  const setFloor = (f: AdminFloorFilter) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (f === 'all') next.delete('floor');
        else next.set('floor', f);
        next.delete('page');
        return next;
      },
      { replace: true },
    );
  const list = useQuery({
    queryKey: ['venues', tab, query, page, size, floor],
    queryFn: () => api<AdminVenueList>(`/admin/venues?tab=${tab}&page=${page}&size=${size}&floor=${floor}${query ? `&q=${encodeURIComponent(query)}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const first = list.data;
  const rows = list.data?.items ?? [];
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">{first ? `${first.counts.active} подключено · ${first.counts.pro} на Shot Pro` : ' '}</span>
        <h1 className="m-0 font-display text-[26px] font-bold">Заведения</h1>
      </div>

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
          {ADMIN_VENUE_TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold whitespace-nowrap', tab === t ? 'border-text bg-text text-bg' : 'border-line hover:bg-panel-2')}
            >
              {TAB_LABEL[t]} <span className="opacity-60">{first?.counts[t] ?? ''}</span>
            </button>
          ))}
          <span className="flex-1" />
          <label className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-input px-3 text-[13px] font-semibold">
            <span className="text-muted">Схема зала:</span>
            <select value={floor} onChange={(e) => setFloor(e.target.value as AdminFloorFilter)} aria-label="Фильтр по схеме зала" className="cursor-pointer bg-transparent font-bold text-text outline-none">
              {ADMIN_FLOOR_FILTERS.map((f) => (
                <option key={f} value={f}>
                  {FLOOR_LABEL[f]}
                </option>
              ))}
            </select>
          </label>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Название, адрес или ИНН"
            aria-label="Поиск заведения"
            className="h-9 w-full rounded-[10px] border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-acc-ink md:w-64"
          />
        </div>

        {list.isPending ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
        ) : !rows.length ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{query ? 'Ничего не нашли' : 'Пусто'}</p>
        ) : (
          <table className={cn('w-full border-collapse text-sm transition-opacity', list.isPlaceholderData && 'opacity-60')}>
            <thead>
              <tr>
                <th className={th}>Заведение</th>
                <th className={th}>Тариф</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Схема зала</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Сейчас</th>
                <th className={th}>Продажи · 30 дн</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Рейтинг</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Жалобы</th>
                <th className={th}>Статус</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/venues/${r.id}`)} className="cursor-pointer hover:bg-panel-2">
                  <td className={td}>
                    <span className="flex items-center gap-3">
                      {r.logoUrl ? (
                        <img src={r.logoUrl} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl font-display font-bold text-white" style={{ background: colorFor(r.id) }}>
                          {r.name.charAt(0)}
                        </span>
                      )}
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <b>{r.name}</b>
                        <span className="truncate text-xs text-muted">
                          {r.kind} · {r.owner}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className={td}>
                    <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', r.plan === 'pro' ? TONE.acc : TONE.mute)}>{r.plan === 'pro' ? 'Pro' : 'Базовый'}</span>
                  </td>
                  <td className={cn(td, 'hidden lg:table-cell')}>
                    {r.floorSeats > 0 ? <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE.ok)}>{seatsLabel(r.floorSeats)}</span> : <span className="text-muted">{r.hasFloor ? 'Без столов' : 'Нет'}</span>}
                  </td>
                  <td className={cn(td, 'hidden tabular-nums lg:table-cell')}>
                    {r.present ? (
                      <span className={cn(r.hot && cn('rounded-lg px-[9px] py-1 text-xs font-bold', TONE.bad))}>
                        {r.present} / {r.capacity}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className={cn(td, 'font-bold tabular-nums')}>{formatRub(r.sales30)}</td>
                  <td className={cn(td, 'hidden lg:table-cell')}>{r.rating === null ? '—' : r.rating.toFixed(1).replace('.', ',')}</td>
                  <td className={cn(td, 'hidden lg:table-cell')}>
                    {r.reports >= 4 ? <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold', TONE.bad)}>{r.reports}</span> : <span className="text-muted">{r.reports}</span>}
                  </td>
                  <td className={td}>
                    <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[r.state.tone])}>{r.state.label}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {first && <Pagination page={page} size={size} total={first.found} onPage={setPage} onSize={setSize} />}
      </section>
    </>
  );
}
