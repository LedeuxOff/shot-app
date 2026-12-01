import { useState } from 'react';
import { Button, cn, useToast } from '@shot/ui';
import { REVIEW_REPLY_EDIT_HOURS, REVIEW_REPLY_MAX, REVIEW_TABS, type OrgReview, type ReviewTab } from '@shot/shared';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { fmtAgo, fmtTime, fmtWhen } from '@/features/gifts/format';
import { useReviewMutations, useReviews, useReviewSummary } from '@/features/reviews/api';
import { initials } from '@/features/staff/shared';

const TAB_LABEL: Record<ReviewTab, string> = { all: 'Все', unanswered: 'Без ответа', low: 'Низкие 0–4', high: 'Высокие 9–10' };
const DIST_LABEL = ['9–10', '7–8', '5–6', '3–4', '0–2'];
const COLORS = ['#7A3CFF', '#FF6A2B', '#36C5F0', '#E0407B'];

const comma = (n: number, digits = 1) => n.toFixed(digits).replace('.', ',');
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const when = (iso: string) => (fmtWhen(iso) === fmtTime(iso) ? `сегодня, ${fmtTime(iso)}` : fmtWhen(iso));

function replyTime(min: number | null) {
  if (min === null) return '—';
  if (min < 60) return `${min} мин`;
  if (min < 48 * 60) return `${Math.round(min / 60)} ч`;
  return `${Math.round(min / 1440)} дн`;
}

export function ReviewsPage() {
  const [tab, setTab] = useState<ReviewTab>('all');
  const summary = useReviewSummary().data;
  const list = useReviews(tab);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const maxBucket = Math.max(1, ...(summary?.distribution ?? [1]));

  return (
    <>
      <PageHeader title="Отзывы" />

      <div className="flex flex-col gap-3.5 md:gap-5 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <aside className="flex min-w-0 flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-4 md:grid md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-x-7 md:p-5 lg:sticky lg:top-6 lg:flex lg:items-stretch">
          <div className="flex items-center gap-3.5 md:row-span-2">
            <span className="font-display text-[44px] leading-none font-bold text-acc-ink md:text-[56px]">{summary?.rating ? comma(summary.rating) : '—'}</span>
            <span className="flex flex-col gap-0.5">
              <b className="text-[15px]">из 10</b>
              <span className="text-xs text-muted">{summary ? `${summary.total} отзывов` : ''}</span>
              {summary?.ratingDelta ? (
                <span className={cn('text-xs font-bold', summary.ratingDelta > 0 ? 'text-ok' : 'text-hot')}>
                  {summary.ratingDelta > 0 ? '+' : '−'}
                  {comma(Math.abs(summary.ratingDelta))} за месяц
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {DIST_LABEL.map((label, i) => {
              const n = summary?.distribution[i] ?? 0;
              return (
                <div key={label} className="flex items-center gap-2.5 text-[13px]">
                  <span className="w-10 font-bold tabular-nums">{label}</span>
                  <span className="block h-2 flex-1 overflow-hidden rounded bg-panel-2">
                    <span className={cn('block h-full rounded', i >= 3 ? 'bg-hot' : 'bg-acc')} style={{ width: `${Math.round((n / maxBucket) * 100)}%` }} />
                  </span>
                  <span className="w-8 text-right text-muted tabular-nums">{n}</span>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2.5 md:col-start-2">
            <Fact v={String(summary?.unanswered ?? '—')} l="без ответа" />
            <Fact v={replyTime(summary?.avgReplyMinutes ?? null)} l="среднее время ответа" />
          </div>
          <span className="text-xs leading-[1.4] text-muted md:col-span-2 lg:col-span-1">
            Оставить отзыв можно только после отметки «Я здесь» — накрутить рейтинг не получится.
          </span>
        </aside>

        <section className="flex min-w-0 flex-col gap-3 md:gap-3.5">
          <div role="tablist" aria-label="Фильтр отзывов" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {REVIEW_TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'h-[38px] shrink-0 cursor-pointer rounded-[19px] border px-3.5 text-[13px] font-bold whitespace-nowrap',
                  tab === t ? 'border-text bg-text text-bg' : 'border-line bg-panel text-text hover:bg-panel-2',
                )}
              >
                {TAB_LABEL[t]} <span className="opacity-60">{summary?.tabs[t] ?? ''}</span>
              </button>
            ))}
          </div>

          {list.isPending ? (
            <p className="m-0 py-8 text-center text-sm text-muted">Загружаем…</p>
          ) : list.isError ? (
            <p className="m-0 py-8 text-center text-sm text-muted">Не удалось загрузить отзывы</p>
          ) : rows.length === 0 ? (
            <p className="m-0 rounded-[18px] border border-dashed border-line py-10 text-center text-sm text-muted">
              {tab === 'unanswered' ? 'На все отзывы есть ответ 👌' : 'Отзывов пока нет'}
            </p>
          ) : (
            rows.map((r, i) => <ReviewCard key={r.id} r={r} color={COLORS[i % COLORS.length]!} />)
          )}

          {list.hasNextPage && (
            <Button variant="ghost" block disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {list.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
            </Button>
          )}
        </section>
      </div>
    </>
  );
}

function Fact({ v, l }: { v: string; l: string }) {
  return (
    <span className="flex flex-col gap-0.5 rounded-xl border border-line bg-input p-3 text-lg">
      <b>{v}</b>
      <span className="text-xs text-muted">{l}</span>
    </span>
  );
}

function ReviewCard({ r, color }: { r: OrgReview; color: string }) {
  const toast = useToast();
  const { reply, report } = useReviewMutations();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(r.reply?.text ?? '');
  const [confirmReport, setConfirmReport] = useState(false);

  const tone = r.score >= 8 ? 'bg-ok-bg text-ok' : r.score >= 5 ? 'bg-warn-bg text-warn' : 'bg-hot/15 text-hot';

  const send = () =>
    reply.mutate(
      { id: r.id, text },
      {
        onSuccess: () => (toast.success(r.reply ? 'Ответ изменён' : 'Ответ опубликован'), setEditing(false)),
        onError: (e) => toast.error(errorText(e)),
      },
    );

  const doReport = () => {
    if (!confirmReport) return setConfirmReport(true);
    report.mutate({ id: r.id }, { onSuccess: () => toast.success('Жалоба отправлена', 'Модераторы Shot проверят отзыв'), onError: (e) => toast.error(errorText(e)) });
  };

  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-4 md:p-5">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white" style={{ background: color }}>
          {initials(r.author.replace('.', ''))}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <b className="text-[15px]">{r.author}</b>
            {r.visits > 1 && <span className="rounded-[7px] bg-panel-2 px-[7px] py-0.5 text-[11px] font-extrabold text-muted">{r.visits} визитов</span>}
          </span>
          <span className="text-xs text-muted">
            {when(r.createdAt)}
            {r.visitedAt && ` · отметился ${fmtWhen(r.visitedAt)}`}
          </span>
        </span>
        <span className={cn('flex h-9 min-w-10 items-center justify-center rounded-[11px] px-2 font-display text-base font-bold', tone)}>{r.score}</span>
      </div>

      {r.text && <p className="m-0 text-[15px] leading-[1.55]">{r.text}</p>}

      {r.reply && !editing && (
        <div className="flex flex-col gap-1 rounded-xl border-l-[3px] border-acc-ink bg-input px-3.5 py-3">
          <span className="flex items-center justify-between gap-2 text-xs font-extrabold text-acc-ink">
            <span>
              Ответ заведения · {when(r.reply.at)}
              {r.reply.by && <span className="font-semibold text-muted"> · {r.reply.by}</span>}
            </span>
            {r.reply.editable && (
              <button type="button" onClick={() => (setText(r.reply!.text), setEditing(true))} className="cursor-pointer font-bold">
                Изменить
              </button>
            )}
          </span>
          <span className="text-sm leading-[1.5] whitespace-pre-wrap">{r.reply.text}</span>
        </div>
      )}

      {editing && (
        <div className="flex flex-col gap-2.5 rounded-[14px] border-[1.5px] border-acc-ink bg-input p-3 shadow-[0_0_0_4px_var(--acc-soft)]">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={REVIEW_REPLY_MAX}
            rows={3}
            placeholder={`${r.author.split(' ')[0]}, спасибо, что написали!`}
            aria-label="Ответ на отзыв"
            className="min-h-11 w-full resize-none bg-transparent text-sm leading-[1.5] text-text outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs text-muted">Ответ увидят все. Изменить можно в течение {REVIEW_REPLY_EDIT_HOURS} часов.</span>
            <span className="flex gap-2">
              <Button variant="ghost" className="h-[38px] px-3.5 text-[13px]" onClick={() => setEditing(false)}>
                Отмена
              </Button>
              <Button className="h-[38px] px-3.5 text-[13px]" disabled={text.trim().length < 2 || reply.isPending} onClick={send}>
                {reply.isPending ? 'Публикуем…' : 'Опубликовать'}
              </Button>
            </span>
          </div>
        </div>
      )}

      {!r.reply && !editing && (
        <div className="flex flex-wrap items-center gap-2">
          <Button className="h-[38px] px-3.5 text-[13px]" onClick={() => setEditing(true)}>
            Ответить
          </Button>
          <span className="text-xs font-bold text-warn">Без ответа {fmtAgo(r.createdAt).replace(' назад', '')}</span>
          <span className="flex-1" />
          {r.reported ? (
            <span className="text-[13px] font-semibold text-muted">Жалоба на проверке</span>
          ) : (
            <button type="button" onClick={doReport} onBlur={() => setConfirmReport(false)} className={cn('cursor-pointer text-[13px] font-semibold', confirmReport ? 'text-hot' : 'text-muted')}>
              {confirmReport ? 'Отправить жалобу модераторам?' : 'Пожаловаться'}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
