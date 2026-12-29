import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import { CAN_BAN_USERS, CAN_SEE_PHONE, CAN_WARN_USERS, formatRub, REPORT_REASON_LABEL, REPORT_REASONS, USER_BAN_TERMS, type AdminUser, type ReportReason } from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';
import { TONE } from './venue-ui';

const card = 'flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]';
const h2 = 'm-0 font-display text-base font-medium';
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const longDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
const plural = (x: number, one: string, few: string, many: string) => {
  const a = x % 10, b = x % 100;
  return `${x} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};
const chip = (on: boolean) => cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold', on ? 'border-bad bg-bad text-white' : 'border-line bg-transparent hover:bg-panel-2');

export function UserPage() {
  const { id = '' } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const { data: u } = useQuery({ queryKey: ['user', id], queryFn: () => api<AdminUser>(`/admin/users/${id}`) });
  const [panel, setPanel] = useState<'ban' | 'warn' | null>(null);
  const [days, setDays] = useState<number | null>(7);
  const [reason, setReason] = useState<ReportReason>('abuse');
  const [phone, setPhone] = useState<string | null>(null);

  const done = (next: AdminUser, msg: string) => {
    qc.setQueryData(['user', id], next);
    void qc.invalidateQueries({ queryKey: ['users'] });
    setPanel(null);
    toast.success(msg);
  };
  const onError = (e: unknown) => toast.error(errorText(e));
  const ban = useMutation({ mutationFn: () => post<AdminUser>(`/admin/users/${id}/ban`, { reason, days }), onSuccess: (n) => done(n, 'Пользователь заблокирован'), onError });
  const warn = useMutation({ mutationFn: () => post<AdminUser>(`/admin/users/${id}/warn`, { reason }), onSuccess: (n) => done(n, 'Предупреждение отправлено'), onError });
  const unban = useMutation({ mutationFn: () => post<AdminUser>(`/admin/users/${id}/unban`), onSuccess: (n) => done(n, 'Блокировка снята'), onError });
  const reveal = useMutation({ mutationFn: () => post<{ phone: string }>(`/admin/users/${id}/phone`), onSuccess: (r) => setPhone(r.phone), onError });

  if (!u) return <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>;
  const role = me?.role;
  const canWarn = Boolean(role && CAN_WARN_USERS.includes(role));
  const canBan = Boolean(role && CAN_BAN_USERS.includes(role));
  const canPhone = Boolean(role && CAN_SEE_PHONE.includes(role));
  const handle = u.nick ? `@${u.nick}` : u.name;
  const k = u.kpis;
  const kpis: [string, string, string][] = [
    ['Чек-ины · 30 дн', String(k.checkIns30), k.venues30 ? `в ${plural(k.venues30, 'заведении', 'заведениях', 'заведениях')}` : 'не отмечался'],
    ['Подарил', String(k.giftsSent), k.giftsSent ? `на ${formatRub(k.giftsSentAmount)}` : '—'],
    ['Получил', String(k.giftsReceived), k.giftsReceived ? `${k.giftsRedeemed} погашены` : '—'],
    ['Жалобы на него', String(k.reports), k.reports ? `от ${plural(k.reporters, 'человека', 'разных людей', 'разных людей')}` : 'нет'],
  ];
  const info: [string, string][] = [
    ['Телефон', phone ?? u.info.phoneMasked],
    ['Дата рождения', `${u.info.birthDate.split('-').reverse().join('.')} · ${plural(u.age, 'год', 'года', 'лет')}`],
    ['Вход', u.info.auth || '—'],
    ['Город', u.info.city ?? '—'],
    ['Последний вход', u.info.lastSeenAt ? fmtDateTime(u.info.lastSeenAt) : '—'],
    ['Видимость чек-инов', u.info.visibility],
  ];
  const AGE = { verified: ['Возраст подтверждён', 'ok'], pending: ['Возраст на проверке', 'warn'], rejected: ['Возраст не подтверждён', 'bad'], unverified: ['Возраст не проверен', 'mute'] } as const;

  return (
    <>
      <Link to="/users" className="-mb-1.5 inline-flex items-center gap-2 self-start text-[13px] font-bold text-muted no-underline">
        ← Пользователи <span className="opacity-50">/</span> <span>{handle}</span>
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-16 shrink-0 items-center justify-center rounded-full text-[24px] font-extrabold text-white" style={{ background: colorFor(u.id) }}>
          {u.name.charAt(0).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h1 className="m-0 font-display text-[26px] font-bold">
            {u.name}, {u.age}
          </h1>
          <span className="flex flex-wrap items-center gap-2">
            <span className={pill(u.state.tone)}>{u.state.label}</span>
            <span className={pill(AGE[u.ageStatus][1])}>{AGE[u.ageStatus][0]}</span>
            <span className="text-[13px] text-muted">{[u.nick && `@${u.nick}`, `ур. ${u.level}`, `с ${longDate(u.registeredAt)}`, `ID ${u.id}`].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWarn && !u.ban && (
            <Button variant="ghost" onClick={() => setPanel(panel === 'warn' ? null : 'warn')}>
              Предупредить
            </Button>
          )}
          {canBan &&
            (u.ban ? (
              <Button variant="ghost" onClick={() => unban.mutate()} disabled={unban.isPending}>
                Разблокировать
              </Button>
            ) : (
              <button type="button" onClick={() => setPanel(panel === 'ban' ? null : 'ban')} className="h-[42px] cursor-pointer rounded-xl border border-line bg-panel px-4 text-sm font-bold text-bad">
                Заблокировать
              </button>
            ))}
        </div>
      </div>

      {u.ban && (
        <div className="rounded-[14px] border border-bad bg-bad-bg px-4 py-3.5 text-sm leading-[1.5]">
          <b>Заблокирован {u.ban.until ? `до ${longDate(u.ban.until)}` : 'навсегда'}</b> — с {fmtDateTime(u.ban.at)}. Причина: {u.ban.reason}.
        </div>
      )}

      {panel && (
        <section className={cn(card, 'gap-3.5 border-[1.5px]', panel === 'ban' ? 'border-bad' : 'border-warn')}>
          <h2 className={h2}>
            {panel === 'ban' ? 'Блокировка' : 'Предупреждение'} {handle}
          </h2>
          {panel === 'ban' && (
            <div className="flex flex-wrap gap-2">
              {USER_BAN_TERMS.map((d) => (
                <button key={String(d)} type="button" onClick={() => setDays(d)} className={chip(days === d)}>
                  {d === null ? 'Навсегда' : plural(d, 'день', 'дня', 'дней')}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {REPORT_REASONS.filter((r) => r !== 'other').map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className={chip(reason === r)}>
                {REPORT_REASON_LABEL[r]}
              </button>
            ))}
          </div>
          <span className="text-[13px] text-muted">
            {panel === 'ban'
              ? 'Пользователь увидит причину и срок. Чек-ины скроются, переписки заморозятся, неиспользованные подарки останутся у получателей.'
              : 'Пользователь увидит предупреждение с причиной в приложении. Оно останется в истории санкций.'}
          </span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPanel(null)}>
              Отмена
            </Button>
            {panel === 'ban' ? (
              <button type="button" disabled={ban.isPending} onClick={() => ban.mutate()} className="h-11 cursor-pointer rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-50">
                Заблокировать
              </button>
            ) : (
              <Button disabled={warn.isPending} onClick={() => warn.mutate()}>
                Предупредить
              </Button>
            )}
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([l, v, s]) => (
          <div key={l} className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-line bg-panel px-4 py-3.5">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-xl font-bold">{v}</span>
            <span className="text-xs text-muted">{s}</span>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <div className="flex items-baseline justify-between">
              <h2 className={h2}>Жалобы на пользователя</h2>
              <span className="text-xs text-muted">{k.reports || ''}</span>
            </div>
            {!u.reports.length && <span className="text-sm text-muted">Жалоб нет</span>}
            <div className="flex flex-col">
              {u.reports.map((r) => (
                <div key={r.key} className="flex items-center gap-3 border-t border-line py-2.5">
                  <span className={cn(pill('mute'), 'w-[72px] justify-center')}>{r.type}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="text-sm">{r.title}</b>
                    <span className="text-xs text-muted">
                      {plural(r.count, 'жалоба', 'жалобы', 'жалоб')} · {r.reasons.join(', ').toLowerCase()}
                      {r.status !== 'open' && ` · ${r.status === 'resolved' ? 'решено' : 'отклонено'}`}
                    </span>
                  </span>
                  {r.status === 'open' && (
                    <Link to={`/moderation?case=${encodeURIComponent(r.key)}`} className="text-[13px] font-bold text-acc-ink no-underline">
                      В модерацию
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>
          <section className={card}>
            <h2 className={h2}>Последние чек-ины</h2>
            {!u.checkIns.length && <span className="text-sm text-muted">Ещё не отмечался</span>}
            <div className="flex flex-col">
              {u.checkIns.map((c, i) => (
                <div key={i} className="flex items-center gap-3 border-t border-line py-2.5">
                  <b className="flex-1 text-sm">{c.venue}</b>
                  <span className="text-xs text-muted">{fmtDateTime(c.at)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <h2 className={h2}>Данные</h2>
            <div className="grid grid-cols-2 gap-3.5">
              {info.map(([key, val]) => (
                <span key={key} className="flex min-w-0 flex-col gap-[3px]">
                  <span className="text-xs text-muted">{key}</span>
                  <span className="text-sm font-semibold">
                    {val}
                    {key === 'Телефон' && canPhone && !phone && (
                      <button type="button" onClick={() => reveal.mutate()} className="ml-2 cursor-pointer text-xs font-bold text-acc-ink">
                        Показать
                      </button>
                    )}
                  </span>
                </span>
              ))}
            </div>
            <span className="text-xs text-muted">Номер телефона целиком видят только Суперадмин и Поддержка, просмотр пишется в журнал.</span>
          </section>
          <section className={card}>
            <h2 className={h2}>Санкции</h2>
            {!u.sanctions.length && <span className="text-sm text-muted">Не было</span>}
            {u.sanctions.map((h, i) => (
              <div key={i} className="flex gap-2.5 text-[13px] leading-[1.45]">
                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', h.kind === 'unban' ? 'bg-ok' : 'bg-bad')} />
                <span className="flex-1">
                  <b>{h.what}</b> · {h.who}
                  <br />
                  <span className="text-xs text-muted">{fmtDateTime(h.at)}</span>
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
