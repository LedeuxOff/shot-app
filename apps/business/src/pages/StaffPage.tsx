import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, cn } from '@shot/ui';
import type { VenueRole } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/layout/PageHeader';
import { useStaff } from '@/features/staff/api';
import { RoleTag, seenText, StaffAvatar, StatusPill } from '@/features/staff/shared';

type Filter = 'all' | VenueRole;
const FILTERS: [Filter, string][] = [
  ['all', 'Все'],
  ['owner', 'Владельцы'],
  ['admin', 'Администраторы'],
  ['bartender', 'Бармены'],
];

export function StaffPage() {
  const navigate = useNavigate();
  const { data, isPending, isError } = useStaff();
  const [filter, setFilter] = useState<Filter>('all');
  const staff = data ?? [];
  const rows = staff.filter((m) => filter === 'all' || m.role === filter);

  return (
    <>
      <PageHeader
        title="Сотрудники"
        actions={
          <Button onClick={() => navigate('/staff/new')}>
            <Icon name="plus" size={18} />
            Новый сотрудник
          </Button>
        }
        mobileActions={
          <Button block onClick={() => navigate('/staff/new')}>
            <Icon name="plus" size={18} />
            Новый сотрудник
          </Button>
        }
      />

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="overflow-x-auto px-3.5 py-3 md:px-[18px] md:py-3.5">
          <div role="tablist" aria-label="Роль" className="flex gap-1.5">
            {FILTERS.map(([f, label]) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  'h-[34px] shrink-0 cursor-pointer rounded-[17px] border px-3 text-[13px] font-bold whitespace-nowrap',
                  filter === f ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2',
                )}
              >
                {label} <span className="opacity-60">{staff.filter((m) => f === 'all' || m.role === f).length}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-3 border-t border-line px-[18px] py-2.5 text-xs font-bold text-muted md:flex">
          <span className="flex-1">Сотрудник</span>
          <span className="w-[120px] shrink-0 lg:w-[140px]">Роль</span>
          <span className="hidden w-[170px] shrink-0 lg:block">Логин</span>
          <span className="w-[160px] shrink-0 lg:w-[200px]">Последняя активность</span>
          <span className="w-[110px] shrink-0">Статус</span>
          <span className="w-[18px]" />
        </div>

        {isPending ? (
          <p className="m-0 border-t border-line py-8 text-center text-sm text-muted">Загружаем…</p>
        ) : isError ? (
          <p className="m-0 border-t border-line py-8 text-center text-sm text-muted">Не удалось загрузить сотрудников</p>
        ) : (
          rows.map((m) => (
            <Link
              key={m.id}
              to={`/staff/${m.id}`}
              className="flex items-center gap-3 border-t border-line px-3.5 py-3 text-sm text-text no-underline hover:bg-panel-2 md:px-[18px]"
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <StaffAvatar m={m} />
                <span className="flex min-w-0 flex-col gap-[3px]">
                  <b className="truncate text-[15px]">
                    {m.name}
                    {m.isSelf && <span className="font-semibold text-muted"> · вы</span>}
                  </b>
                  <span className="truncate text-xs text-muted md:hidden">
                    {m.login} · {seenText(m)}
                  </span>
                </span>
              </span>
              <span className="hidden w-[120px] shrink-0 md:block lg:w-[140px]">
                <RoleTag role={m.role} />
              </span>
              <span className="hidden w-[170px] shrink-0 truncate font-mono text-[13px] text-muted lg:block">{m.login}</span>
              <span className="hidden w-[160px] shrink-0 truncate text-[13px] text-muted md:block lg:w-[200px]">{seenText(m)}</span>
              <span className="hidden w-[110px] shrink-0 md:block">
                <StatusPill status={m.status} />
              </span>
              <span className="md:hidden">
                <StatusPill status={m.status} />
              </span>
              <Icon name="chevronRight" size={18} className="shrink-0 opacity-40" />
            </Link>
          ))
        )}
      </section>
    </>
  );
}
