import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@shot/ui';
import { ADMIN_USER_TABS, type AdminUserList, type AdminUserTab } from '@shot/shared';
import { api } from '@/lib/api';
import { useTableParams } from '@/lib/useTableParams';
import { Pagination } from '@/components/Pagination';
import { colorFor } from '@/lib/format';
import { TONE } from './venue-ui';

const TAB_LABEL: Record<AdminUserTab, string> = { all: 'Все', flag: 'С жалобами', age: 'Ждут проверки возраста', ban: 'Заблокированы' };
const n = (x: number) => x.toLocaleString('ru-RU');
export const regDate = (iso: string) => {
  const d = new Date(iso);
  if (new Date().toDateString() === d.toDateString()) return 'сегодня';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
};

export function UsersPage() {
  const navigate = useNavigate();
  const { tab, setTab, page, setPage, size, setSize, q, setQ, query } = useTableParams(ADMIN_USER_TABS, 'all');
  const list = useQuery({
    queryKey: ['users', tab, query, page, size],
    queryFn: () => api<AdminUserList>(`/admin/users?tab=${tab}&page=${page}&size=${size}${query ? `&q=${encodeURIComponent(query)}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const first = list.data;
  const rows = list.data?.items ?? [];
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">{first ? `${n(first.total)} зарегистрировано · ${n(first.ageVerified)} подтвердили возраст` : ' '}</span>
        <h1 className="m-0 font-display text-[26px] font-bold">Пользователи</h1>
      </div>

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
          {ADMIN_USER_TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold whitespace-nowrap', tab === t ? 'border-text bg-text text-bg' : 'border-line hover:bg-panel-2')}
            >
              {TAB_LABEL[t]} <span className="opacity-60">{first ? n(first.counts[t]) : ''}</span>
            </button>
          ))}
          <span className="flex-1" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Имя, @ник, телефон или ID"
            aria-label="Поиск пользователя"
            className="h-9 w-full rounded-[10px] border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-acc-ink md:w-64"
          />
        </div>

        {list.isPending ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
        ) : !rows.length ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{query ? 'Никого не нашли' : 'Пусто'}</p>
        ) : (
          <table className={cn('w-full border-collapse text-sm transition-opacity', list.isPlaceholderData && 'opacity-60')}>
            <thead>
              <tr>
                <th className={th}>Пользователь</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Телефон</th>
                <th className={th}>Уровень</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Чек-ины · 30 дн</th>
                <th className={th}>Жалобы</th>
                <th className={th}>Статус</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/users/${r.id}`)} className="cursor-pointer hover:bg-panel-2">
                  <td className={td}>
                    <span className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full font-extrabold text-white" style={{ background: colorFor(r.id) }}>
                        {r.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <b>
                          {r.name}, {r.age}
                        </b>
                        <span className="truncate text-xs text-muted">
                          {r.nick ? `@${r.nick}` : 'без ника'} · {regDate(r.registeredAt)}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className={cn(td, 'hidden font-mono text-xs text-muted lg:table-cell')}>{r.phoneMasked}</td>
                  <td className={td}>ур. {r.level}</td>
                  <td className={cn(td, 'hidden lg:table-cell')}>{r.checkIns30}</td>
                  <td className={td}>{r.reports30 >= 3 ? <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold', TONE.bad)}>{r.reports30}</span> : <span className="text-muted">{r.reports30}</span>}</td>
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
