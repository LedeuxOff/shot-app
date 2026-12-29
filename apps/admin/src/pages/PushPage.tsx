import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import {
  PUSH_AUDIENCE_LABEL,
  PUSH_AUDIENCES,
  PUSH_LIMITS,
  PUSH_QUIET,
  PUSH_TARGET_LABEL,
  PUSH_TARGETS,
  type PushAudience,
  type PushInput,
  type PushList,
  type PushRow,
  type PushStatus,
  type PushTarget,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, post } from '@/lib/api';
import { TONE } from './venue-ui';

type Tab = 'all' | PushStatus;
const TABS: [Tab, string][] = [['all', 'Все'], ['planned', 'Запланированы'], ['sent', 'Отправлены'], ['draft', 'Черновики']];
const ST: Record<PushStatus, [string, keyof typeof TONE]> = { sent: ['Отправлена', 'ok'], planned: ['Запланирована', 'acc'], draft: ['Черновик', 'mute'], canceled: ['Отменена', 'mute'] };
const pill = (tone: keyof typeof TONE) => cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE[tone]);
const input = 'h-11 w-full rounded-xl border border-line bg-input px-3 text-sm font-semibold text-text outline-none focus:border-acc-ink';
const when = (iso: string) => {
  const s = new Date(iso).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)} тыс` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} тыс` : String(n));
/** ближайшая пятница/сегодня 19:00 по Москве — для поля «Когда» (локальное время браузера) */
const defaultAt = () => {
  const d = new Date();
  d.setHours(19, 0, 0, 0);
  if (d.getTime() < Date.now() + 30 * 60_000) d.setDate(d.getDate() + 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function PushPage() {
  const { me } = useSession();
  const canEdit = me?.role === 'superadmin' || me?.role === 'support';
  const { data } = useQuery({ queryKey: ['push'], queryFn: () => api<PushList>('/admin/push') });
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">
          Не чаще 1 рассылки в день · тихие часы {PUSH_QUIET[0]}:00–{PUSH_QUIET[1]}:00 не трогаем
        </span>
        <h1 className="m-0 font-display text-[26px] font-bold">Рассылки</h1>
      </div>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <PushListBox rows={data?.items} canEdit={canEdit} />
        {canEdit && data && <NewPush reach={data.reach} />}
      </div>
    </>
  );
}

function PushListBox({ rows, canEdit }: { rows?: PushRow[]; canEdit: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('all');
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/admin/push/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['push'] });
      toast.success('Рассылка отменена');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const list = (rows ?? []).filter((r) => tab === 'all' || r.status === tab);
  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex flex-wrap gap-2 px-4 py-3.5">
        {TABS.map(([t, l]) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold', tab === t ? 'border-text bg-text text-bg' : 'border-line hover:bg-panel-2')}>
            {l}
          </button>
        ))}
      </div>
      {!rows ? (
        <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">Загружаем…</p>
      ) : !list.length ? (
        <p className="m-0 border-t border-line py-10 text-center text-sm text-muted">{tab === 'all' ? 'Рассылок пока не было' : 'Здесь пусто'}</p>
      ) : (
        list.map((p) => (
          <div key={p.id} className="flex items-center gap-3 border-t border-line px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-acc-soft text-acc-ink">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 004 0" />
              </svg>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <b className="truncate text-sm">{p.title}</b>
              <span className="truncate text-xs text-muted">
                {p.audienceLabel} · {p.scheduledAt ? when(p.scheduledAt) : 'черновик'} · {p.createdBy}
              </span>
            </span>
            <span className="flex flex-col items-end gap-[3px]">
              <span className={pill(ST[p.status][1])}>{ST[p.status][0]}</span>
              <span className="text-xs whitespace-nowrap text-muted">
                {p.status === 'sent' ? `${k(p.recipients)}${p.recipients ? ` · открыли ${p.opened ? ((p.opened / p.recipients) * 100).toFixed(1).replace('.', ',') : 0}%` : ''}` : p.recipients ? `~${k(p.recipients)}` : ''}
                {canEdit && p.status !== 'sent' && (
                  <button type="button" onClick={() => window.confirm(`Отменить «${p.title}»?`) && cancel.mutate(p.id)} className="ml-2 cursor-pointer font-bold text-bad">
                    Отменить
                  </button>
                )}
              </span>
            </span>
          </div>
        ))
      )}
    </section>
  );
}

function NewPush({ reach }: { reach: PushList['reach'] }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<PushAudience>('active30');
  const [level, setLevel] = useState('50');
  const [at, setAt] = useState(defaultAt);
  const [target, setTarget] = useState<PushTarget>('map_hot');
  const lvl = Math.max(1, Math.round(Number(level)) || 1);
  const levelReach = useQuery({ queryKey: ['push-reach', lvl], queryFn: () => api<{ n: number }>(`/admin/push/reach?audience=level&level=${lvl}`), enabled: audience === 'level' });
  const n = audience === 'level' ? (levelReach.data?.n ?? 0) : reach[audience];
  const body_ = (scheduled: boolean): PushInput => ({ title: title.trim(), body: body.trim(), audience, level: audience === 'level' ? lvl : null, target, scheduledAt: scheduled && at ? new Date(at).toISOString() : null });
  const valid = title.trim().length >= 2 && body.trim().length >= 2;
  const create = useMutation({
    mutationFn: (scheduled: boolean) => post<PushRow>('/admin/push', body_(scheduled)),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['push'] });
      toast.success(r.status === 'planned' ? 'Рассылка запланирована' : 'Черновик сохранён', r.scheduledAt ? `${when(r.scheduledAt)} · ~${k(r.recipients)} человек` : undefined);
      setTitle('');
      setBody('');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const test = useMutation({
    mutationFn: () => post('/admin/push/test', body_(false)),
    onSuccess: () => toast.show({ tone: 'info', title: 'Тест не отправлен', text: 'Пуш-сервис подключим вместе с гостевым приложением — тогда тест придёт на ваш телефон' }),
    onError: (e) => toast.error(errorText(e)),
  });
  const chip = (on: boolean) => cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line bg-input hover:bg-panel-2');

  return (
    <section className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px] lg:sticky lg:top-6">
      <h2 className="m-0 font-display text-[17px] font-medium">Новая рассылка</h2>
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-[13px] font-bold">
          Заголовок
          <span className="font-semibold text-muted">
            {title.length}/{PUSH_LIMITS.title}
          </span>
        </span>
        <input value={title} maxLength={PUSH_LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="Пятница начинается 🔥" className={input} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-[13px] font-bold">
          Текст
          <span className="font-semibold text-muted">
            {body.length}/{PUSH_LIMITS.body}
          </span>
        </span>
        <textarea value={body} maxLength={PUSH_LIMITS.body} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Твои друзья уже отмечаются — посмотри, где сегодня HOT" className="w-full resize-none rounded-xl border border-line bg-input p-3 text-sm font-semibold text-text outline-none focus:border-acc-ink" />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Кому</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {PUSH_AUDIENCES.map((a) => (
            <button key={a} type="button" aria-pressed={audience === a} onClick={() => setAudience(a)} className={chip(audience === a)}>
              {PUSH_AUDIENCE_LABEL[a]}
            </button>
          ))}
          {audience === 'level' && <input aria-label="Минимальный уровень" inputMode="numeric" value={level} onChange={(e) => setLevel(e.target.value.replace(/[^\d]/g, ''))} className="h-9 w-16 rounded-[10px] border border-line bg-input text-center text-sm font-bold outline-none focus:border-acc-ink" />}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Когда</span>
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={cn(input, 'px-2')} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Открыть</span>
          <select value={target} onChange={(e) => setTarget(e.target.value as PushTarget)} className={cn(input, 'px-2')}>
            {PUSH_TARGETS.map((t) => (
              <option key={t} value={t}>
                {PUSH_TARGET_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rounded-[18px] bg-[linear-gradient(160deg,#1E1B2E,#0B0B0D)] p-3">
        <div className="flex gap-2.5 rounded-2xl bg-white/90 p-3 text-[#141416] backdrop-blur">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-acc font-display text-sm font-bold text-[#0B0B0D]">S</span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex justify-between gap-2">
              <b className="truncate text-[13px]">{title || 'Заголовок'}</b>
              <span className="text-[11px] opacity-60">сейчас</span>
            </span>
            <span className="text-[13px] leading-snug">{body || 'Текст уведомления'}</span>
          </span>
        </div>
      </div>
      <span className="rounded-xl bg-input p-3 text-xs text-muted">Получат ~{n.toLocaleString('ru-RU')} человек. Сам пуш-сервис подключим вместе с приложением — до этого рассылка отмечается отправленной без доставки.</span>
      <div className="flex gap-2">
        <Button variant="ghost" disabled={!valid || test.isPending} onClick={() => test.mutate()}>
          Тест себе
        </Button>
        <Button variant="ghost" disabled={!valid || create.isPending} onClick={() => create.mutate(false)}>
          В черновик
        </Button>
        <Button className="flex-1" disabled={!valid || !at || create.isPending} onClick={() => create.mutate(true)}>
          Запланировать
        </Button>
      </div>
    </section>
  );
}
