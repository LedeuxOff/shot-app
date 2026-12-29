import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, Field, useToast } from '@shot/ui';
import { CAN_BAN_VENUES, CAN_BLOCK_VENUES, CAN_EDIT_PLAN, formatRub, VENUE_ROLE_LABEL, type AdminOverride, type AdminVenue } from '@shot/shared';
import { useSession } from '@/app/session';
import { Dialog } from '@/components/Dialog';
import { api, errorText, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';
import { TONE } from './venue-ui';

const date = (iso: string, year = false) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: year ? 'long' : 'short', ...(year && { year: 'numeric' }) }).replace('.', '');
const dayIso = (iso: string) => date(`${iso}T12:00:00`);
const endOfDay = (d: string) => new Date(`${d}T23:59:59`).toISOString();
const card = 'flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]';
const h2 = 'm-0 font-display text-base font-medium';
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);

export function VenuePage() {
  const { id = '' } = useParams();
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const { data: v } = useQuery({ queryKey: ['venue', id], queryFn: () => api<AdminVenue>(`/admin/venues/${id}`) });
  const [dialog, setDialog] = useState<'block' | 'ban' | 'plan' | 'commission' | null>(null);
  const done = (next: AdminVenue, msg: string) => {
    qc.setQueryData(['venue', id], next);
    void qc.invalidateQueries({ queryKey: ['venues'] });
    setDialog(null);
    toast.success(msg);
  };
  const unban = useMutation({ mutationFn: () => post<AdminVenue>(`/admin/venues/${id}/unban`), onSuccess: (n) => done(n, 'Блокировка снята'), onError: (e) => toast.error(errorText(e)) });
  const unblock = useMutation({ mutationFn: () => post<AdminVenue>(`/admin/venues/${id}/unblock`), onSuccess: (n) => done(n, 'Заведение снова на карте'), onError: (e) => toast.error(errorText(e)) });

  if (!v) return <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>;
  const canBlock = Boolean(me && CAN_BLOCK_VENUES.includes(me.role));
  const canPlan = Boolean(me && CAN_EDIT_PLAN.includes(me.role));
  const canBan = Boolean(me && CAN_BAN_VENUES.includes(me.role));
  const k = v.kpis;
  const kpis: [string, string, string][] = [
    ['Продажи · 30 дн', formatRub(k.sales30), k.salesDelta === null ? 'не с чем сравнить' : `${k.salesDelta >= 0 ? '+' : '−'}${Math.abs(k.salesDelta)}% к прошлым 30 дням`],
    ['Комиссия Shot', formatRub(k.commission30), `${v.tariff.commissionPercent}% · ${v.plan === 'pro' ? 'Pro' : 'базовый'}`],
    ['Возвраты', `${String(k.refundRate).replace('.', ',')}%`, `${k.refunds30} из ${k.gifts30}`],
    ['Чек-ины · 30 дн', k.checkIns30.toLocaleString('ru-RU'), `${k.guests30.toLocaleString('ru-RU')} уникальных гостей`],
  ];
  const info: [string, string][] = [
    ['Формат', v.profile.formats.join(' · ') || '—'],
    ['Адрес', v.profile.address],
    ['Вместимость', `${v.profile.capacity} · HOT с ${v.profile.hotFrom}`],
    ['Схема зала', v.profile.floorSeats > 0 ? `${v.profile.floors} эт. · ${v.profile.floorSeats} столов` : v.profile.floors ? 'нарисована, без столов' : 'не нарисована'],
    ['Рейтинг', v.profile.rating === null ? 'нет отзывов' : `${v.profile.rating.toFixed(1).replace('.', ',')} · ${v.profile.reviews} отзывов`],
    ['Публикации', String(v.profile.posts)],
    ['События', String(v.profile.events)],
  ];

  return (
    <>
      <Link to="/venues" className="-mb-1.5 inline-flex items-center gap-2 self-start text-[13px] font-bold text-muted no-underline">
        ← Заведения <span className="opacity-50">/</span> <span>{v.name}</span>
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        {v.logoUrl ? (
          <img src={v.logoUrl} alt="" className="size-16 shrink-0 rounded-[18px] object-cover" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-[18px] font-display text-[26px] font-bold text-white" style={{ background: colorFor(v.id) }}>
            {v.name.charAt(0)}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h1 className="m-0 font-display text-[26px] font-bold">{v.name}</h1>
          <span className="flex flex-wrap items-center gap-2">
            <span className={pill(v.status === 'active' ? 'ok' : v.status === 'pending' ? 'warn' : 'bad')}>
              {{ active: 'Активно', pending: 'Ожидает', blocked: 'Приостановлено', banned: 'Заблокировано' }[v.status]}
            </span>
            {v.plan === 'pro' && <span className={pill('acc')}>✦ Shot Pro</span>}
            <span className="text-[13px] text-muted">{[v.legalName, v.inn && `ИНН ${v.inn}`, `с ${date(v.createdAt, true)}`].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {v.status === 'banned'
            ? canBan && (
                <Button onClick={() => unban.mutate()} disabled={unban.isPending}>
                  Снять блокировку
                </Button>
              )
            : canBlock &&
              (v.status === 'blocked' ? (
                <Button onClick={() => unblock.mutate()} disabled={unblock.isPending}>
                  Возобновить
                </Button>
              ) : (
                <button type="button" onClick={() => setDialog('block')} className="h-[42px] cursor-pointer rounded-xl border border-line bg-panel px-4 text-sm font-bold text-bad">
                  Приостановить
                </button>
              ))}
          {canBan && v.status !== 'banned' && (
            <button type="button" onClick={() => setDialog('ban')} className="h-[42px] cursor-pointer rounded-xl bg-bad px-4 text-sm font-bold text-white">
              Заблокировать
            </button>
          )}
        </div>
      </div>

      {v.ban && (
        <div className="rounded-[14px] border border-bad bg-bad-bg px-4 py-3.5 text-sm leading-[1.5]">
          <b>Заведение заблокировано {v.ban.until ? `до ${date(v.ban.until)}` : 'навсегда'}</b> — с {date(v.ban.at, true).replace(/ \d{4}.*$/, '')}
          {v.ban.by && `, ${v.ban.by}`}. Кабинет закрыт для любых действий,{' '}
          {v.ban.refunded ? `${v.ban.refunded} непогашенных угощений на ${formatRub(v.ban.refundedAmount)} вернули гостям` : 'непогашенных угощений не было'}, выплаты заморожены. Причина: {v.ban.reason}.
        </div>
      )}
      {v.block && (
        <div className="rounded-[14px] border border-bad bg-bad-bg px-4 py-3.5 text-sm leading-[1.5]">
          <b>Заведение приостановлено</b> — скрыто с карты, новые угощения не продаются, купленные можно погасить. Причина: {v.block.reason}
          {v.block.until && `, проверка до ${date(v.block.until)}`}.
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([l, val, s]) => (
          <div key={l} className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-line bg-panel px-4 py-3.5">
            <span className="text-xs text-muted">{l}</span>
            <span className="font-display text-xl font-bold">{val}</span>
            <span className="text-xs text-muted">{s}</span>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <h2 className={h2}>Профиль</h2>
            <div className="flex flex-wrap items-start gap-4">
              <div
                className="aspect-video w-[200px] shrink-0 rounded-xl bg-cover bg-center lg:w-[220px]"
                style={{ background: v.coverUrl ? `center / cover url(${v.coverUrl})` : 'radial-gradient(circle at 20% 30%, #FF6A2B 0, transparent 40%), radial-gradient(circle at 70% 70%, #7A3CFF 0, transparent 45%), #1A1020' }}
              />
              <div className="grid min-w-[220px] flex-1 grid-cols-2 gap-3">
                {info.map(([key, val]) => (
                  <span key={key} className="flex min-w-0 flex-col gap-[3px]">
                    <span className="text-xs text-muted">{key}</span>
                    <span className="text-sm font-semibold">{val}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
          <section className={card}>
            <div className="flex items-baseline justify-between">
              <h2 className={h2}>Сотрудники</h2>
              <span className="text-xs text-muted">{v.staff.length} логинов</span>
            </div>
            <div className="flex flex-col">
              {v.staff.map((p) => (
                <div key={p.id} className="flex items-center gap-3 border-t border-line py-2.5">
                  <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white" style={{ background: colorFor(p.id) }}>
                    {p.name.charAt(0)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="text-sm">{p.name}</b>
                    <span className="font-mono text-xs text-muted">{p.login}</span>
                  </span>
                  <span className="text-xs text-muted">{VENUE_ROLE_LABEL[p.role]}</span>
                  <span className={pill(p.state.tone)}>{p.state.label}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <h2 className={h2}>Тариф и комиссия</h2>
            <div className="grid grid-cols-2 gap-3.5">
              <Kv k="Тариф" v={v.plan === 'pro' ? `Shot Pro${v.planUntil ? ` до ${date(v.planUntil)}` : ''}` : 'Базовый'} />
              <Kv k="Комиссия" v={`${v.tariff.commissionPercent}% · ${v.tariff.custom ? 'индивидуальная' : `стандарт ${v.plan === 'pro' ? 'Pro' : 'базового'}`}`} />
              <Kv k="Выплаты" v={v.tariff.payoutsStopped ? 'Стоят — счёт не проверен' : v.tariff.schedule === 'daily' ? 'Ежедневно' : 'По понедельникам'} />
              <Kv k="Следующая" v={v.tariff.next ? `${dayIso(v.tariff.next.date)} · ${formatRub(Math.max(0, v.tariff.next.amount))}` : '—'} />
            </div>
            {canPlan && (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setDialog('commission')}>
                  Изменить комиссию
                </Button>
                <Button variant="ghost" onClick={() => setDialog('plan')}>
                  {v.plan === 'pro' ? 'Продлить Pro' : 'Включить Pro'}
                </Button>
              </div>
            )}
          </section>
          <Notes v={v} onDone={(n) => qc.setQueryData(['venue', id], n)} />
          <section className={card}>
            <h2 className={h2}>История</h2>
            {!v.history.length && <span className="text-sm text-muted">Пока пусто</span>}
            {v.history.map((h, i) => (
              <div key={i} className="flex gap-2.5 text-[13px] leading-[1.45]">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-acc-ink" />
                <span className="flex-1">
                  <b>{h.who}</b> {h.what}
                  <br />
                  <span className="text-xs text-muted">{fmtDateTime(h.at)}</span>
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>

      {dialog === 'block' && <BlockDialog id={id} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Заведение приостановлено')} />}
      {dialog === 'ban' && <BanDialog v={v} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Заведение заблокировано')} />}
      {dialog === 'plan' && <PlanDialog v={v} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Тариф обновлён')} />}
      {dialog === 'commission' && <CommissionDialog v={v} onClose={() => setDialog(null)} onDone={() => (void qc.invalidateQueries({ queryKey: ['venue', id] }), setDialog(null), toast.success('Комиссия сохранена'))} />}
    </>
  );
}

const Kv = ({ k, v }: { k: string; v: ReactNode }) => (
  <span className="flex min-w-0 flex-col gap-[3px] text-sm">
    <span className="text-xs text-muted">{k}</span>
    <b>{v}</b>
  </span>
);

function Notes({ v, onDone }: { v: AdminVenue; onDone: (n: AdminVenue) => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const add = useMutation({
    mutationFn: () => post<AdminVenue>(`/admin/venues/${v.id}/notes`, { text }),
    onSuccess: (n) => (onDone(n), setText(''), setOpen(false)),
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <section className={card}>
      <h2 className={h2}>Внутренние заметки</h2>
      {v.notes.map((n) => (
        <span key={n.id} className="rounded-xl bg-warn-bg px-3.5 py-3 text-[13px] leading-[1.5] whitespace-pre-line">
          <b>
            {n.author.split(' ')[0]}, {date(n.at)}:
          </b>{' '}
          {n.text}
        </span>
      ))}
      {open ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={1000}
            autoFocus
            aria-label="Текст заметки"
            className="resize-y rounded-xl border border-line bg-input px-3 py-2.5 text-sm text-text outline-none focus:border-acc-ink"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button disabled={text.trim().length < 2 || add.isPending} onClick={() => add.mutate()}>
              Сохранить
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="cursor-pointer rounded-xl border border-dashed border-line px-3.5 py-3 text-left text-[13px] text-muted hover:text-text">
          Добавить заметку — видна только команде Shot
        </button>
      )}
    </section>
  );
}

function BlockDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (n: AdminVenue) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const m = useMutation({
    mutationFn: () => post<AdminVenue>(`/admin/venues/${id}/block`, { reason, until: until ? endOfDay(until) : null }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog title="Приостановить заведение" onClose={onClose}>
      <span className="text-sm leading-[1.5] text-muted">Заведение пропадёт с карты, новые угощения продаваться не будут. Уже купленные можно погасить.</span>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Причина</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus className="resize-y rounded-xl border border-line bg-input px-3 py-2.5 text-sm text-text outline-none focus:border-acc-ink" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Проверка до · необязательно</span>
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="h-12 rounded-xl border border-line bg-input px-3 text-[15px] text-text outline-none focus:border-acc-ink" />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <button type="button" disabled={reason.trim().length < 5 || m.isPending} onClick={() => m.mutate()} className="h-11 cursor-pointer rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-50">
          Приостановить
        </button>
      </div>
    </Dialog>
  );
}

function BanDialog({ v, onClose, onDone }: { v: AdminVenue; onClose: () => void; onDone: (n: AdminVenue) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [term, setTerm] = useState<'7' | '30' | 'date' | 'forever'>('forever');
  const [until, setUntil] = useState('');
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const end = term === 'forever' ? null : term === 'date' ? until : inDays(Number(term));
  const m = useMutation({
    mutationFn: () => post<AdminVenue>(`/admin/venues/${v.id}/ban`, { reason, until: end ? endOfDay(end) : null }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorText(e)),
  });
  const terms = [['7', '7 дней'], ['30', '30 дней'], ['date', 'До даты'], ['forever', 'Навсегда']] as const;
  return (
    <Dialog title={`Заблокировать «${v.name}»`} onClose={onClose}>
      <div className="flex flex-col gap-1.5 rounded-xl bg-bad-bg px-3.5 py-3 text-[13px] leading-[1.5]">
        <span>Заведение пропадёт из Shot, сотрудники увидят экран блокировки и не смогут ничего делать в кабинете. Выплаты заморозятся.</span>
        <b>
          {v.waiting.count
            ? `Сразу вернём гостям ${v.waiting.count} непогашенных угощений на ${formatRub(v.waiting.amount)} — их QR перестанут работать.`
            : 'Непогашенных угощений нет — возвращать нечего.'}
        </b>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Причина — её увидят владелец и сотрудники</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus className="resize-y rounded-xl border border-line bg-input px-3 py-2.5 text-sm text-text outline-none focus:border-acc-ink" />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Срок</span>
        <div className="flex flex-wrap gap-1.5">
          {terms.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTerm(k)} className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', term === k ? 'border-text bg-text text-bg' : 'border-line bg-input')}>
              {label}
            </button>
          ))}
        </div>
        {term === 'date' && <input type="date" value={until} min={inDays(1)} onChange={(e) => setUntil(e.target.value)} aria-label="Блокировка до" className="h-12 rounded-xl border border-line bg-input px-3 text-[15px] text-text outline-none focus:border-acc-ink" />}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <button
          type="button"
          disabled={reason.trim().length < 5 || (term === 'date' && !until) || m.isPending}
          onClick={() => m.mutate()}
          className="h-11 cursor-pointer rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-50"
        >
          {m.isPending ? 'Блокируем…' : 'Заблокировать'}
        </button>
      </div>
    </Dialog>
  );
}

function PlanDialog({ v, onClose, onDone }: { v: AdminVenue; onClose: () => void; onDone: (n: AdminVenue) => void }) {
  const toast = useToast();
  const base = v.planUntil && new Date(v.planUntil) > new Date() ? new Date(v.planUntil) : new Date();
  const plus = (months: number) => {
    const d = new Date(base);
    d.setMonth(d.getMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  const [until, setUntil] = useState(plus(1));
  const m = useMutation({
    mutationFn: (plan: 'pro' | 'basic') => post<AdminVenue>(`/admin/venues/${v.id}/plan`, { plan, until: plan === 'pro' ? endOfDay(until) : null }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog title={v.plan === 'pro' ? 'Продлить Shot Pro' : 'Включить Shot Pro'} onClose={onClose}>
      <span className="text-sm leading-[1.5] text-muted">Без оплаты — например, для партнёров запуска или после оплаты по счёту. Записывается в историю заведения.</span>
      <div className="flex flex-wrap gap-1.5">
        {[1, 3, 12].map((n) => (
          <button key={n} type="button" onClick={() => setUntil(plus(n))} className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', until === plus(n) ? 'border-text bg-text text-bg' : 'border-line bg-input')}>
            +{n === 12 ? 'год' : `${n} мес`}
          </button>
        ))}
      </div>
      <Field label="Действует до" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
      <div className="flex flex-wrap justify-end gap-2">
        {v.plan === 'pro' && (
          <button type="button" onClick={() => m.mutate('basic')} disabled={m.isPending} className="mr-auto cursor-pointer text-[13px] font-bold text-bad">
            Перевести на базовый
          </button>
        )}
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <Button disabled={!until || m.isPending} onClick={() => m.mutate('pro')}>
          Сохранить
        </Button>
      </div>
    </Dialog>
  );
}

function CommissionDialog({ v, onClose, onDone }: { v: AdminVenue; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const key = v.plan === 'pro' ? 'commissionProPercent' : 'commissionBasePercent';
  const { data: overrides } = useQuery({ queryKey: ['overrides'], queryFn: () => api<AdminOverride[]>('/admin/settings/overrides') });
  const current = overrides?.find((o) => o.venueId === v.id);
  const [value, setValue] = useState(String(v.tariff.commissionPercent));
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () =>
      api(`/admin/settings/overrides/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ values: { ...current?.values, [key]: Number(value.replace(',', '.')) }, until: current?.until ?? null, note: note || current?.note || null }),
      }),
    onSuccess: onDone,
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Dialog title="Комиссия заведения" onClose={onClose}>
      <span className="text-sm leading-[1.5] text-muted">
        Для тарифа «{v.plan === 'pro' ? 'Pro' : 'Базовый'}». Действует со следующего платежа. Все индивидуальные условия — в «Настройках».
      </span>
      <Field label="Комиссия" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} trailing={<span className="text-sm text-muted">%</span>} autoFocus />
      <Field label="Причина" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Партнёр запуска, крупный клуб…" maxLength={200} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <Button disabled={!overrides || Number.isNaN(Number(value.replace(',', '.'))) || m.isPending} onClick={() => m.mutate()}>
          Сохранить
        </Button>
      </div>
    </Dialog>
  );
}
