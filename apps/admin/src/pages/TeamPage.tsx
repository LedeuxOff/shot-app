import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, cn, useToast } from '@shot/ui';
import {
  STAFF_PERMISSIONS,
  STAFF_ROLE_LABEL,
  TEAM_LOG_KINDS,
  type AdminLogEntry,
  type AdminTeamMember,
  type Page,
  type StaffRole,
  type TeamLogKind,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, patch, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';

const ROLES: StaffRole[] = ['superadmin', 'moderator', 'support', 'finance'];
const ROLE_TONE: Record<StaffRole, string> = {
  superadmin: 'bg-acc-soft text-acc-ink',
  moderator: 'bg-panel-2 text-muted',
  support: 'bg-panel-2 text-muted',
  finance: 'bg-warn-bg text-warn',
};
const LOG_LABEL: Record<TeamLogKind, string> = { all: 'Все', money: 'Деньги', mod: 'Модерация', access: 'Доступы' };
const KIND_LABEL: Record<AdminLogEntry['kind'], string> = { money: 'Деньги', mod: 'Модерация', access: 'Доступы' };

type WithPassword = { tempPassword: string; team: AdminTeamMember[] };

export function TeamPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const isSuper = me?.role === 'superadmin';
  const { data: team = [] } = useQuery({ queryKey: ['team'], queryFn: () => api<AdminTeamMember[]>('/admin/team') });
  const [add, setAdd] = useState<{ name: string; email: string; role: StaffRole } | null>(null);
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  const setTeam = (t: AdminTeamMember[]) => {
    qc.setQueryData(['team'], t);
    void qc.invalidateQueries({ queryKey: ['team-log'] });
  };
  const onError = (e: unknown) => toast.error(errorText(e));
  const create = useMutation({
    mutationFn: () => post<WithPassword>('/admin/team', add),
    onSuccess: (r) => (setTeam(r.team), setIssued({ name: add!.name, email: add!.email, password: r.tempPassword }), setAdd(null)),
    onError,
  });
  const action = useMutation({
    mutationFn: ({ id, kind, role }: { id: string; kind: 'reset-2fa' | 'reset-password' | 'disable' | 'enable' | 'role'; role?: StaffRole }) =>
      kind === 'role' ? patch<AdminTeamMember[]>(`/admin/team/${id}`, { role }) : post<AdminTeamMember[] | WithPassword>(`/admin/team/${id}/${kind}`),
    onSuccess: (r, v) => {
      setMenu(null);
      if (Array.isArray(r)) return setTeam(r);
      setTeam(r.team);
      const m = team.find((x) => x.id === v.id)!;
      setIssued({ name: m.name, email: m.email, password: r.tempPassword });
    },
    onError,
  });

  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-4 py-3 align-middle text-sm';

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{team.filter((m) => !m.disabled).length} человек · вход только с 2FA и через VPN</span>
          <h1 className="m-0 font-display text-[26px] font-bold">Команда Shot</h1>
        </div>
        {isSuper && !add && <Button onClick={() => setAdd({ name: '', email: '', role: 'moderator' })}>+ Добавить сотрудника</Button>}
      </div>

      {issued && (
        <div className="flex flex-col gap-2 rounded-2xl border border-ok/30 bg-ok-bg px-[18px] py-4">
          <b>Временный пароль для {issued.name}</b>
          <span className="text-sm">
            Почта <span className="font-mono">{issued.email}</span> · пароль{' '}
            <span className="rounded-md bg-panel px-2 py-0.5 font-mono tracking-[0.04em] select-all">{issued.password}</span>
          </span>
          <span className="text-xs text-muted">Передайте лично или в защищённом мессенджере — больше мы его не покажем. При первом входе сотрудник задаст свой пароль и подключит аутентификатор.</span>
          <button type="button" onClick={() => setIssued(null)} className="cursor-pointer self-start text-[13px] font-bold text-acc-ink">
            Готово
          </button>
        </div>
      )}

      {add && (
        <section className="flex flex-col gap-3.5 rounded-[18px] border-[1.5px] border-acc-ink bg-panel p-[18px]">
          <h2 className="m-0 font-display text-base font-medium">Новый сотрудник</h2>
          <div className="grid gap-3.5 lg:grid-cols-[1fr_1fr_1.4fr]">
            <Field label="Имя" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} autoFocus />
            <Field label="Рабочая почта" type="email" value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} placeholder="name@shot-app.ru" />
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-bold">Роль</span>
              <div className="flex flex-wrap gap-1.5">
                {ROLES.map((r) => (
                  <button key={r} type="button" onClick={() => setAdd({ ...add, role: r })} className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', add.role === r ? 'border-text bg-text text-bg' : 'border-line bg-input')}>
                    {STAFF_ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <span className="text-[13px] text-muted">Выдадим временный пароль — при первом входе сотрудник задаст свой и подключит аутентификатор. Без 2FA войти нельзя.</span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAdd(null)}>
              Отмена
            </Button>
            <Button disabled={add.name.trim().length < 2 || !add.email.includes('@') || create.isPending} onClick={() => create.mutate()}>
              Создать доступ
            </Button>
          </div>
        </section>
      )}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <section className="min-w-0 overflow-visible rounded-[18px] border border-line bg-panel">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Сотрудник</th>
                <th className={th}>Роль</th>
                <th className={cn(th, 'hidden lg:table-cell')}>2FA</th>
                <th className={th}>Последний вход</th>
                {isSuper && <th className={th} />}
              </tr>
            </thead>
            <tbody>
              {team.map((m) => (
                <tr key={m.id} className={cn(m.disabled && 'opacity-50')}>
                  <td className={td}>
                    <span className="flex items-center gap-2.5">
                      <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full font-extrabold text-white" style={{ background: colorFor(m.id) }}>
                        {m.name.charAt(0)}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <b>
                          {m.name}
                          {m.isSelf && <span className="font-semibold text-muted"> · вы</span>}
                        </b>
                        <span className="truncate text-xs text-muted">{m.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className={td}>
                    <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', ROLE_TONE[m.role])}>{STAFF_ROLE_LABEL[m.role]}</span>
                  </td>
                  <td className={cn(td, 'hidden lg:table-cell')}>
                    <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', m.totpEnabled ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn')}>
                      {m.totpEnabled ? 'Включена' : 'Не настроена'}
                    </span>
                  </td>
                  <td className={td}>
                    <span className="text-[13px]">{m.disabled ? 'доступ отключён' : m.lastSeenAt ? fmtDateTime(m.lastSeenAt) : 'ещё не входил(а)'}</span>
                    <br />
                    <span className="text-xs text-muted">{m.lastIp ?? ''}</span>
                  </td>
                  {isSuper && (
                    <td className={cn(td, 'relative text-right')}>
                      {!m.isSelf && (
                        <button type="button" aria-label="Действия" onClick={() => setMenu(menu === m.id ? null : m.id)} className="cursor-pointer rounded-lg px-2 py-1 text-lg leading-none text-muted hover:bg-panel-2">
                          ⋯
                        </button>
                      )}
                      {menu === m.id && (
                        <div className="absolute top-[calc(100%-6px)] right-3 z-20 flex w-60 flex-col gap-0.5 rounded-2xl border border-line bg-panel p-2 text-left shadow-[0_18px_50px_rgb(0_0_0/0.35)]">
                          <span className="px-2.5 pt-1 pb-1 text-xs font-bold text-muted">Роль</span>
                          {ROLES.map((r) => (
                            <MenuItem key={r} active={m.role === r} onClick={() => action.mutate({ id: m.id, kind: 'role', role: r })}>
                              {STAFF_ROLE_LABEL[r]}
                            </MenuItem>
                          ))}
                          <span className="mx-1 my-1 h-px bg-line" />
                          <MenuItem onClick={() => action.mutate({ id: m.id, kind: 'reset-2fa' })}>Сбросить 2FA</MenuItem>
                          <MenuItem onClick={() => action.mutate({ id: m.id, kind: 'reset-password' })}>Сбросить пароль</MenuItem>
                          <MenuItem danger={!m.disabled} onClick={() => action.mutate({ id: m.id, kind: m.disabled ? 'enable' : 'disable' })}>
                            {m.disabled ? 'Вернуть доступ' : 'Отключить доступ'}
                          </MenuItem>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <div className="px-[18px] pt-4 pb-2">
            <h2 className="m-0 font-display text-base font-medium">Права ролей</h2>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th} />
                {ROLES.map((r) => (
                  <th key={r} className={cn(th, 'px-2 text-center')}>
                    {STAFF_ROLE_LABEL[r].slice(0, 6)}
                    {STAFF_ROLE_LABEL[r].length > 6 && '.'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {STAFF_PERMISSIONS.map(([label, roles]) => (
                <tr key={label}>
                  <td className={cn(td, 'text-[13px] font-semibold')}>{label}</td>
                  {ROLES.map((r) => (
                    <td key={r} className={cn(td, 'px-2 text-center')}>
                      {roles[r] ? <span className="inline-flex size-6 items-center justify-center rounded-full bg-ok-bg text-xs font-black text-ok">✓</span> : <span className="text-muted">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <TeamLog />
    </>
  );
}

function MenuItem({ children, onClick, active, danger }: { children: React.ReactNode; onClick: () => void; active?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={active}
      className={cn('flex h-9 cursor-pointer items-center justify-between rounded-xl px-2.5 text-sm font-semibold hover:bg-panel-2 disabled:cursor-default', danger && 'text-bad', active && 'text-acc-ink')}
    >
      {children}
      {active && '✓'}
    </button>
  );
}

function TeamLog() {
  const [kind, setKind] = useState<TeamLogKind>('all');
  const log = useInfiniteQuery({
    queryKey: ['team-log', kind],
    queryFn: ({ pageParam }) => api<Page<AdminLogEntry>>(`/admin/team/log?kind=${kind}${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const rows = log.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3.5">
        <h2 className="m-0 font-display text-base font-medium">Журнал действий</h2>
        <span className="flex-1" />
        {TEAM_LOG_KINDS.map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn('h-8 cursor-pointer rounded-2xl border px-3 text-xs font-bold', kind === k ? 'border-text bg-text text-bg' : 'border-line')}>
            {LOG_LABEL[k]}
          </button>
        ))}
      </div>
      {rows.map((l) => (
        <div key={l.id} className="flex items-center gap-3 border-t border-line px-4 py-[11px]">
          <span className="w-[92px] shrink-0 text-xs font-bold text-muted tabular-nums">{fmtDateTime(l.at)}</span>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white" style={{ background: colorFor(l.staff.id) }}>
            {l.staff.name.charAt(0)}
          </span>
          <span className="min-w-0 flex-1 text-sm leading-[1.4]">
            <b>{l.staff.name}</b> {l.text}
          </span>
          <span className="hidden rounded-lg bg-panel-2 px-[9px] py-1 text-xs font-bold text-muted lg:inline">{KIND_LABEL[l.kind]}</span>
        </div>
      ))}
      {!rows.length && <p className="m-0 border-t border-line py-8 text-center text-sm text-muted">Пока пусто</p>}
      {log.hasNextPage && (
        <div className="border-t border-line p-3">
          <Button variant="ghost" block onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
            Показать ещё
          </Button>
        </div>
      )}
    </section>
  );
}
