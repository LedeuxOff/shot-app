import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@shot/ui';
import { ADMIN_APPLICATION_TABS, type AdminApplicationList, type AdminApplicationTab, type CheckState } from '@shot/shared';
import { api } from '@/lib/api';
import { colorFor, waiting } from '@/lib/format';

const TAB_LABEL: Record<AdminApplicationTab, string> = { new: 'Новые', rework: 'На доработке', approved: 'Одобренные', rejected: 'Отклонённые' };
const CHECK: Record<CheckState, [string, string]> = { ok: ['✓', 'bg-ok-bg text-ok'], warn: ['!', 'bg-warn-bg text-warn'], bad: ['✕', 'bg-bad-bg text-bad'] };
const CHECK_TITLE = { company: 'ИНН и ОГРН', account: 'Расчётный счёт и БИК', location: 'Точка на карте' } as const;
const TONE = { bad: 'bg-bad-bg text-bad', warn: 'bg-warn-bg text-warn', muted: 'bg-panel-2 text-muted' } as const;

export function ApplicationsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminApplicationTab>('new');
  const [mine, setMine] = useState(false);
  const { data, isPending } = useQuery({
    queryKey: ['applications', tab, mine],
    queryFn: () => api<AdminApplicationList>(`/admin/applications?tab=${tab}${mine ? '&mine=1' : ''}`),
    refetchInterval: 60_000,
  });
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle';

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">Проверка за 24 часа{data ? ` · сегодня одобрено ${data.approvedToday}` : ''}</span>
        <h1 className="m-0 font-display text-[26px] font-bold">Заявки заведений</h1>
      </div>

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
          {ADMIN_APPLICATION_TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold whitespace-nowrap', tab === t ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2')}
            >
              {TAB_LABEL[t]} <span className="opacity-60">{data?.tabs[t] ?? ''}</span>
            </button>
          ))}
          <span className="flex-1" />
          <button
            type="button"
            aria-pressed={mine}
            onClick={() => setMine((m) => !m)}
            className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', mine ? 'border-acc-ink bg-acc-soft text-acc-ink' : 'border-line')}
          >
            Только мои
          </button>
        </div>

        {isPending ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
        ) : !data?.items.length ? (
          <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{tab === 'new' ? 'Новых заявок нет 🎉' : 'Пусто'}</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={th}>Заведение</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Компания</th>
                <th className={th}>{tab === 'new' ? 'Ждёт' : 'Подана'}</th>
                <th className={th}>Автопроверки</th>
                <th className={th}>Проверяет</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => {
                const w = waiting(r.submittedAt);
                return (
                  <tr key={r.id} onClick={() => navigate(`/applications/${r.id}`)} className="cursor-pointer hover:bg-panel-2">
                    <td className={td}>
                      <span className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl font-display font-bold text-white" style={{ background: colorFor(r.id) }}>
                          {r.venueName.replace(/^[«"]/, '').charAt(0).toUpperCase()}
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <b>{r.venueName}</b>
                          <span className="truncate text-xs text-muted">{[r.formats[0], r.address.split(',').slice(1, 2).join('').trim()].filter(Boolean).join(' · ')}</span>
                        </span>
                      </span>
                    </td>
                    <td className={cn(td, 'hidden lg:table-cell')}>
                      <span className="flex flex-col gap-0.5">
                        <span>{r.legalName}</span>
                        <span className="font-mono text-xs text-muted">ИНН {r.inn}</span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className={cn('inline-flex rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', tab === 'new' ? TONE[w.tone] : TONE.muted)}>{w.text}</span>
                    </td>
                    <td className={td}>
                      <span className="flex gap-1">
                        {(Object.keys(CHECK_TITLE) as (keyof typeof CHECK_TITLE)[]).map((k) => (
                          <span key={k} title={CHECK_TITLE[k]} className={cn('flex size-[26px] items-center justify-center rounded-lg text-xs font-black', CHECK[r.autoChecks[k]][1])}>
                            {CHECK[r.autoChecks[k]][0]}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className={td}>
                      {r.assignee ? (
                        <span className="flex items-center gap-2">
                          <span className="flex size-[26px] items-center justify-center rounded-full text-[11px] font-extrabold text-white" style={{ background: colorFor(r.assignee.id) }}>
                            {r.assignee.name.charAt(0)}
                          </span>
                          <span className="text-[13px]">{r.assignee.name}</span>
                        </span>
                      ) : (
                        <span className="inline-flex h-[30px] items-center rounded-[9px] bg-acc-soft px-3 text-[13px] font-bold text-acc-ink">Взять</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
