import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import { MODERATION_TAB_LABEL, MODERATION_TABS, type ModerationDecisionKind, type ModerationDetail, type ModerationPost, type ModerationQueue, type ModerationResult, type ModerationTab } from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';
import { TONE } from './venue-ui';

const card = 'flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]';
const h2 = 'm-0 font-display text-base font-medium';
const REASON_TONE = { bad: 'text-bad', warn: 'text-warn', mute: 'text-muted' } as const;
const since = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const plural = (x: number, one: string, few: string, many: string) => {
  const a = x % 10, b = x % 100;
  return `${x} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};

export function ModerationPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = (MODERATION_TABS.includes(params.get('tab') as ModerationTab) ? params.get('tab') : 'all') as ModerationTab;
  const { data: queue } = useQuery({ queryKey: ['moderation', tab], queryFn: () => api<ModerationQueue>(`/admin/moderation?tab=${tab}`), refetchInterval: 30_000 });
  const selected = params.get('case') ?? queue?.items[0]?.id ?? null;
  const [done, setDone] = useState<ModerationResult | null>(null);
  const select = (id: string | null, t: ModerationTab = tab) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (t === 'all') n.delete('tab');
        else n.set('tab', t);
        if (id) n.set('case', id);
        else n.delete('case');
        return n;
      },
      { replace: true },
    );

  const detail = useQuery({
    queryKey: ['moderation-case', selected],
    queryFn: () => api<ModerationDetail>(`/admin/moderation/${encodeURIComponent(selected!)}`),
    enabled: Boolean(selected) && !done,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: (action: ModerationDecisionKind) => post<ModerationResult>(`/admin/moderation/${encodeURIComponent(selected!)}/decide`, { action, tab }),
    onSuccess: (r) => {
      setDone(r);
      void qc.invalidateQueries({ queryKey: ['moderation'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const undo = useMutation({
    mutationFn: () => post<{ id: string }>(`/admin/moderation/decisions/${done!.decisionId}/undo`),
    onSuccess: (r) => {
      setDone(null);
      select(r.id);
      void qc.invalidateQueries({ queryKey: ['moderation'] });
      void qc.invalidateQueries({ queryKey: ['moderation-case', r.id] });
      toast.success('Решение отменено');
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const d = detail.data;
  const isSuper = me?.role === 'superadmin';
  const locked = Boolean(d?.escalated && !isSuper);
  const acts: { key: string; action: ModerationDecisionKind; label: string; sub: string; bad?: boolean }[] = d
    ? [
        { key: 'K', action: 'keep', label: 'Оставить', sub: 'Жалобы необоснованны, вернуть в ленту' },
        { key: 'D', action: 'remove', label: d.type === 'profile' || d.type === 'chat' ? 'Предупредить автора' : 'Удалить', sub: d.author?.kind === 'user' ? 'Автор получит предупреждение' : 'Контент скроется у всех' },
        ...(d.canBan ? [{ key: 'B', action: 'remove_ban' as const, label: d.type === 'profile' || d.type === 'chat' ? 'Заблокировать на 7 дней' : 'Удалить и заблокировать на 7 дней', sub: 'Чек-ины скроются, чаты заморозятся', bad: true }] : []),
        ...(!d.escalated && !isSuper ? [{ key: 'E', action: 'escalate' as const, label: 'Передать старшему', sub: 'Решит Суперадмин' }] : []),
      ]
    : [];

  // K / D / B / E — решения без мышки
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || done || locked || decide.isPending) return;
      const el = e.target as HTMLElement;
      // Открыто окно поверх (просмотр публикации) — горячие клавиши не трогаем
      if (el.closest('input, textarea, select, [contenteditable]') || document.querySelector('[aria-modal="true"]')) return;
      const a = acts.find((x) => x.key === e.key.toUpperCase() || (x.key === 'K' && e.code === 'KeyK') || e.code === `Key${x.key}`);
      if (a) {
        e.preventDefault();
        decide.mutate(a.action);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const next = () => {
    const id = done?.next ?? null;
    setDone(null);
    select(id);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">
            {queue ? `${queue.counts.all} в очереди${queue.avgMinutes != null ? ` · среднее время решения ${queue.avgMinutes} мин` : ''}` : ' '}
          </span>
          <h1 className="m-0 font-display text-[26px] font-bold">Модерация</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {MODERATION_TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => (setDone(null), select(null, t))}
              className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold whitespace-nowrap', tab === t ? 'border-text bg-text text-bg' : 'border-line bg-panel hover:bg-panel-2')}
            >
              {MODERATION_TAB_LABEL[t]} <span className="opacity-60">{queue?.counts[t] ?? ''}</span>
            </button>
          ))}
        </div>
      </div>

      {queue && !queue.items.length && !done ? (
        <div className="rounded-[18px] border border-line bg-panel py-16 text-center">
          <b className="text-base">Очередь пуста</b>
          <p className="m-0 mt-1 text-sm text-muted">Новые жалобы появятся здесь — страница обновляется сама.</p>
        </div>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[300px_minmax(0,1fr)_320px]">
          <section className="hidden min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel lg:block">
            {queue?.items.map((q) => {
              const on = q.id === selected && !done;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => (setDone(null), select(q.id))}
                  className={cn('flex w-full cursor-pointer items-center gap-2.5 border-b border-line px-3 py-2.5 text-left', on ? 'bg-acc-soft shadow-[inset_3px_0_0_var(--acc-ink)]' : 'hover:bg-panel-2')}
                >
                  <Thumb src={q.thumb} id={q.id} />
                  <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <b className="text-[13px]">{q.kind}</b>
                      <span className="truncate text-xs text-muted">{q.author}</span>
                    </span>
                    <span className={cn('text-xs font-bold', REASON_TONE[q.tone])}>
                      {q.reason}
                      {q.escalated && <span className="font-semibold text-muted"> · у старшего</span>}
                    </span>
                  </span>
                  <span className={cn('rounded-lg px-2 py-0.5 text-xs font-bold', TONE[q.tone])}>{q.count}</span>
                </button>
              );
            })}
          </section>

          <section className={cn(card, 'gap-3.5')}>
            {done ? (
              <p className="m-0 py-10 text-center text-sm text-muted">Решение принято</p>
            ) : !d ? (
              <p className="m-0 py-10 text-center text-sm text-muted">{detail.isError ? errorText(detail.error) : 'Загружаем…'}</p>
            ) : (
              <Preview d={d} />
            )}
          </section>

          <aside className="flex min-w-0 flex-col gap-4 md:col-start-2 lg:col-start-3">
            {d && !done && (
              <>
                <section className={card}>
                  <div className="flex items-baseline justify-between">
                    <h2 className={h2}>Жалобы</h2>
                    <span className="text-xs text-muted">{d.reporters > 1 ? `${d.reporters} от разных людей` : 'от 1 человека'}</span>
                  </div>
                  {d.reasons.map((r) => (
                    <div key={r.label} className="flex flex-col gap-[5px]">
                      <span className="flex justify-between text-[13px]">
                        <b>{r.label}</b>
                        <span className="text-xs text-muted">{r.count}</span>
                      </span>
                      <span className="block h-1.5 overflow-hidden rounded-[3px] bg-panel-2">
                        <span className={cn('block h-full rounded-[3px]', { bad: 'bg-bad', warn: 'bg-warn', mute: 'bg-muted/50' }[r.tone])} style={{ width: `${Math.round((r.count / Math.max(...d.reasons.map((x) => x.count))) * 100)}%` }} />
                      </span>
                    </div>
                  ))}
                  <span className="my-0.5 block h-px bg-line" />
                  <span className="text-[13px] font-bold">Кто пожаловался</span>
                  {d.reportersList.map((p, i) => (
                    <div key={i} className="flex items-start gap-2.5 border-t border-line pt-2.5">
                      <span
                        className={cn('flex size-8 shrink-0 items-center justify-center text-xs font-extrabold text-white', p.kind === 'venue' ? 'rounded-[10px]' : 'rounded-full')}
                        style={{ background: colorFor(p.id) }}
                      >
                        {p.name.replace(/^@/, '').charAt(0).toUpperCase()}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                        <span className="flex flex-wrap items-baseline gap-1.5">
                          <Link to={p.kind === 'user' ? `/users/${p.id}` : `/venues/${p.id}`} className="text-[13px] font-bold text-text no-underline hover:underline">
                            {p.name}
                          </Link>
                          <span className="text-xs text-muted">
                            {p.kind === 'venue' && 'жалоба из кабинета · '}
                            {fmtDateTime(p.at)}
                          </span>
                        </span>
                        <span className={cn('text-xs font-bold', REASON_TONE[p.tone])}>{p.reason}</span>
                        {p.text && <span className="text-xs leading-[1.45]">«{p.text}»</span>}
                      </span>
                      {p.trust ? (
                        p.trust.total ? (
                          <span
                            title="Сколько прошлых жалоб подтвердилось"
                            className={cn('shrink-0 rounded-lg px-[7px] py-0.5 text-[11px] font-bold whitespace-nowrap', p.trust.confirmed / p.trust.total >= 0.5 ? TONE.ok : p.trust.confirmed === 0 && p.trust.total >= 3 ? TONE.bad : TONE.warn)}
                          >
                            {p.trust.confirmed} из {p.trust.total} подтв.
                          </span>
                        ) : (
                          <span className={cn('shrink-0 rounded-lg px-[7px] py-0.5 text-[11px] font-bold whitespace-nowrap', TONE.mute)}>первая жалоба</span>
                        )
                      ) : (
                        <span className={cn('shrink-0 rounded-lg px-[7px] py-0.5 text-[11px] font-bold whitespace-nowrap', TONE.mute)}>заведение</span>
                      )}
                    </div>
                  ))}
                  <span className="text-xs leading-[1.45] text-muted">Авторы жалоб видны только команде Shot — автору контента их не показываем. Рядом — сколько их прошлых жалоб подтвердилось.</span>
                </section>
                {d.author && (
                  <section className={card}>
                    <h2 className={h2}>Автор</h2>
                    {d.author.kind === 'user' ? (
                      <>
                        <span className="text-[13px] leading-[1.6]">
                          Ур. {d.author.level} · на Shot с {since(d.author.since)}
                          <br />
                          Санкции: {d.author.sanctions ?? 'не было'}
                          <br />
                          Другие жалобы за неделю: {d.author.otherReportsWeek}
                        </span>
                        <Link to={`/users/${d.author.id}`} className="text-[13px] font-bold text-acc-ink no-underline">
                          Профиль в админке
                        </Link>
                      </>
                    ) : (
                      <>
                        <span className="text-[13px]">Заведение «{d.author.name}»</span>
                        <Link to={`/venues/${d.author.id}`} className="text-[13px] font-bold text-acc-ink no-underline">
                          Карточка заведения
                        </Link>
                      </>
                    )}
                  </section>
                )}
                <section className={card}>
                  <h2 className={h2}>Решение</h2>
                  {locked ? (
                    <span className="text-[13px] text-muted">Передано старшему — решение примет суперадмин.</span>
                  ) : (
                    acts.map((a) => (
                      <button
                        key={a.key}
                        type="button"
                        disabled={decide.isPending}
                        onClick={() => decide.mutate(a.action)}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left disabled:opacity-60',
                          a.bad ? 'border-transparent bg-bad-bg text-bad' : 'border-line bg-input hover:bg-panel-2',
                        )}
                      >
                        <span className="flex flex-1 flex-col gap-0.5">
                          <b className="text-sm">{a.label}</b>
                          <span className="text-xs font-medium text-muted">{a.sub}</span>
                        </span>
                        <kbd className="rounded-md border border-line px-[7px] py-[3px] font-sans text-[11px] font-extrabold text-muted">{a.key}</kbd>
                      </button>
                    ))
                  )}
                </section>
              </>
            )}
            {done && (
              <section className={cn(card, 'border-ok/30 bg-ok-bg')}>
                <b className="text-[15px]">{done.text}</b>
                <span className="text-[13px] leading-[1.5]">Решение записано в журнал.{done.next ? '' : ' Очередь разобрана.'}</span>
                <div className="flex flex-wrap gap-2">
                  {done.decisionId && (
                    <Button variant="ghost" onClick={() => undo.mutate()} disabled={undo.isPending}>
                      Отменить решение
                    </Button>
                  )}
                  {done.next && <Button onClick={next}>Следующая жалоба</Button>}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

const hm = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

/** Был ли автор в заведении — чтобы жалобу «гость у нас не был» проверять за секунду */
function CheckInBox({ ci }: { ci: NonNullable<ModerationDetail['content']['checkIn']> }) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-xl px-3.5 py-3', ci.found ? 'bg-ok-bg' : 'bg-bad-bg')}>
      <span className={cn('size-2.5 shrink-0 rounded-full', ci.found ? 'bg-ok' : 'bg-bad')} />
      <span className="flex flex-1 flex-col gap-0.5">
        <b className="text-[13px]">{ci.found ? `Был в «${ci.venue}» в это время` : `Чек-ина в «${ci.venue}» не было`}</b>
        <span className="text-xs text-muted">
          {ci.found
            ? `Чек-ин по геолокации: ${fmtDateTime(ci.from!)}–${hm(ci.to!)} · всего визитов сюда: ${ci.visits}`
            : `Ни одной отметки в этом заведении за сутки до публикации${ci.visits ? ` · раньше бывал ${ci.visits} раз` : ''}`}
        </span>
      </span>
    </div>
  );
}

const linkCls = 'font-bold text-text underline decoration-line underline-offset-2 hover:text-acc-ink hover:decoration-acc-ink';

/** «Комментарий @night.max к публикации «Полночь · Покровка»» — ник и заведение ссылками */
function Subject({ d, userHref, onPost }: { d: ModerationDetail; userHref: string | null; onPost: () => void }) {
  const c = d.content;
  const handle = c.authorLine.split(' · ')[0] ?? '';
  const venue = c.venue ? `«${c.venue.name}»` : null;
  // Слово «публикации» / «Публикация» / «Сторис» открывает окно просмотра
  const postWord = c.postId ? (['публикации', 'Публикация', 'Сторис'].find((w) => c.subject.includes(w)) ?? null) : null;
  const tokens = [handle && userHref ? handle : null, venue, postWord].filter((x): x is string => Boolean(x));
  if (!tokens.length) return <b className="text-text">{c.subject}</b>;
  const re = new RegExp(`(${tokens.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
  return (
    <b className="text-text">
      {c.subject.split(re).map((part, i) =>
        part === handle && userHref ? (
          <Link key={i} to={userHref} className={linkCls}>
            {part}
          </Link>
        ) : part === postWord ? (
          <button key={i} type="button" onClick={onPost} className={cn(linkCls, 'cursor-pointer')}>
            {part}
          </button>
        ) : part === venue && c.venue ? (
          <Link key={i} to={`/venues/${c.venue.id}`} className={linkCls}>
            {part}
          </Link>
        ) : (
          part
        ),
      )}
    </b>
  );
}

/** Публикация целиком поверх модерации: медиа, подпись, комментарии; тот, на который жалуются, выделен */
function PostModal({ id, highlight, onClose }: { id: string; highlight: string | null; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [show, setShow] = useState(false);
  const { data: p, isError, error } = useQuery({ queryKey: ['moderation-post', id], queryFn: () => api<ModerationPost>(`/admin/moderation/posts/${id}`) });
  const hide = useMutation({
    mutationFn: (hidden: boolean) => post<ModerationPost>(`/admin/moderation/posts/${id}/hidden`, { hidden }),
    onSuccess: (n) => (qc.setQueryData(['moderation-post', id], n), toast.success(n.hidden ? 'Публикация скрыта' : 'Публикация возвращена')),
    onError: (e) => toast.error(errorText(e)),
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const plural = (x: number) => (x % 10 >= 2 && x % 10 <= 4 && (x % 100 < 12 || x % 100 > 14) ? 'раза' : 'раз');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-8" role="dialog" aria-modal="true" aria-label="Публикация">
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative flex h-[640px] max-h-full w-[980px] max-w-full overflow-hidden rounded-[20px] border border-line bg-panel">
        {!p ? (
          <p className="m-auto text-sm text-muted">{isError ? errorText(error) : 'Загружаем…'}</p>
        ) : (
          <>
            <div className="relative flex w-[420px] shrink-0 items-center justify-center bg-[#1A1020]">
              {p.mediaType === 'video' ? (
                <video src={p.mediaUrl} controls={show} className={cn('max-h-full w-full object-contain', !show && 'blur-2xl')} />
              ) : (
                <img src={p.mediaUrl} alt="Публикация" className={cn('max-h-full w-full object-contain', !show && 'blur-2xl')} />
              )}
              {!show && (
                <button type="button" onClick={() => setShow(true)} className="absolute h-10 cursor-pointer rounded-xl border border-white/20 bg-black/55 px-4 text-sm font-bold text-white">
                  Показать содержимое
                </button>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3.5 overflow-hidden p-5">
              <div className="flex items-center gap-2.5">
                {p.venue.logoUrl ? (
                  <img src={p.venue.logoUrl} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl font-display font-bold text-white" style={{ background: colorFor(p.venue.id) }}>
                    {p.venue.name.charAt(0)}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link to={`/venues/${p.venue.id}`} className={cn(linkCls, 'text-sm')}>
                    {p.venue.name}
                  </Link>
                  <span className="text-xs text-muted">
                    {p.kind === 'story' ? 'Сторис' : 'Публикация'} · {p.mediaType === 'video' ? 'видео' : 'фото'} · {fmtDateTime(p.createdAt)} · {p.views.toLocaleString('ru-RU')} просмотров
                    {p.hidden && ' · скрыта'}
                  </span>
                </span>
                <button type="button" onClick={onClose} aria-label="Закрыть" className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-line text-lg">
                  ✕
                </button>
              </div>
              {p.caption && <p className="m-0 text-sm leading-[1.5]">{p.caption}</p>}
              <span className="text-[13px] font-bold">Комментарии · {p.commentsTotal}</span>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
                {!p.comments.length && <span className="text-sm text-muted">Комментариев нет</span>}
                {p.comments.map((c) => {
                  const target = c.id === highlight || Boolean(c.reports);
                  return (
                    <div key={c.id} className={cn('flex gap-2.5 rounded-xl px-3 py-2.5', target ? 'border-[1.5px] border-bad bg-bad-bg' : 'border border-line bg-input', c.hidden && 'opacity-60')}>
                      <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white" style={{ background: colorFor(c.user.id) }}>
                        {c.user.handle.replace(/^@/, '').charAt(0).toUpperCase()}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                        <span className="flex flex-wrap items-baseline gap-1.5">
                          <Link to={`/users/${c.user.id}`} className={cn(linkCls, 'text-sm')}>
                            {c.user.handle}
                          </Link>
                          <span className="text-xs text-muted">
                            {fmtDateTime(c.at)}
                            {c.hidden && ' · скрыт'}
                          </span>
                        </span>
                        <span className="text-[13px] leading-[1.45]">{c.text}</span>
                        {c.reports && (
                          <span className="text-[11px] font-extrabold text-bad">
                            На этот комментарий пожаловались {c.reports.count} {plural(c.reports.count)} · {c.reports.reasons.join(', ')}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                {p.hidden ? (
                  <Button variant="ghost" onClick={() => hide.mutate(false)} disabled={hide.isPending}>
                    Вернуть публикацию
                  </Button>
                ) : (
                  <button type="button" onClick={() => hide.mutate(true)} disabled={hide.isPending} className="h-[42px] cursor-pointer rounded-xl border border-line bg-panel px-4 text-sm font-bold text-bad">
                    Скрыть публикацию
                  </button>
                )}
                <Button variant="ghost" onClick={onClose}>
                  Закрыть
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Миниатюра поста; файла нет или не загрузился — цветная заглушка */
function Thumb({ src, id }: { src: string | null; id: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="size-10 shrink-0 rounded-[10px]" style={{ background: colorFor(id) }} />;
  return <img src={src} alt="" onError={() => setBroken(true)} className="size-10 shrink-0 rounded-[10px] object-cover blur-[2px]" />;
}

function Preview({ d }: { d: ModerationDetail }) {
  const [show, setShow] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const c = d.content;
  const href = d.author ? (d.author.kind === 'user' ? `/users/${d.author.id}` : `/venues/${d.author.id}`) : null;
  return (
    <>
      <span className="-mb-1 text-[13px] text-muted">
        На что жалуются: <Subject d={d} userHref={d.author?.kind === 'user' ? `/users/${d.author.id}` : null} onPost={() => setPostOpen(true)} />
      </span>
      <div className="flex items-center gap-2.5">
        {href ? (
          <Link to={href} aria-label="Профиль автора" className="flex size-10 shrink-0 items-center justify-center rounded-full font-extrabold text-white no-underline" style={{ background: colorFor(d.id) }}>
            {(c.authorLine.replace(/^@/, '').charAt(0) || '?').toUpperCase()}
          </Link>
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full font-extrabold text-white" style={{ background: colorFor(d.id) }}>
            {(c.authorLine.replace(/^@/, '').charAt(0) || '?').toUpperCase()}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {href ? (
            <Link to={href} className="text-sm font-bold text-text no-underline hover:text-acc-ink hover:underline">
              {c.authorLine}
            </Link>
          ) : (
            <b className="text-sm">{c.authorLine}</b>
          )}
          <span className="text-xs text-muted">{c.meta}</span>
        </span>
        {c.hidden && <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE.warn)}>Скрыт</span>}
        {d.escalated && <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', TONE.acc)}>У старшего</span>}
      </div>
      {c.mediaUrl && (
        <div className="relative flex max-h-[520px] items-center justify-center overflow-hidden rounded-[14px] bg-[#1A1020]">
          {c.mediaType === 'video' ? (
            <video src={c.mediaUrl} controls={show} className={cn('max-h-[520px] w-full object-contain', !show && 'blur-2xl')} />
          ) : (
            <img src={c.mediaUrl} alt="Содержимое жалобы" className={cn('max-h-[520px] w-full object-contain', !show && 'blur-2xl')} />
          )}
          {!show && (
            <button type="button" onClick={() => setShow(true)} className="absolute h-10 cursor-pointer rounded-xl border border-white/20 bg-black/55 px-4 text-sm font-bold text-white">
              Показать содержимое
            </button>
          )}
        </div>
      )}
      {c.text ? <p className="m-0 text-[15px] leading-[1.5] whitespace-pre-line">«{c.text}»</p> : !c.mediaUrl && <p className="m-0 text-sm text-muted">Текста нет</p>}
      {c.checkIn && <CheckInBox ci={c.checkIn} />}
      {postOpen && c.postId && <PostModal id={c.postId} highlight={d.type === 'comment' ? d.id.slice(d.id.indexOf(':') + 1) : null} onClose={() => setPostOpen(false)} />}
      {c.missing && (
        <div className="rounded-xl bg-panel-2 px-3.5 py-3 text-[13px] leading-[1.5] text-muted">
          {d.type === 'chat' ? 'Переписки модераторы не читают — только то, что приложил пожаловавшийся.' : 'Контент уже удалён автором или недоступен.'}
        </div>
      )}
    </>
  );
}
