import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, Toggle, useToast } from '@shot/ui';
import { QUEST_LABEL, RATING_ACTION_LABEL, RATING_ACTIONS, type RatingConfig, type RatingView } from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText } from '@/lib/api';

const RANK_COLORS = ['#8A8A92', '#36C5F0', '#1F7A3A', '#FF9A2B', '#E0407B', '#7A3CFF', '#FF6A2B', '#D4FF3A', '#6D4BFF', '#C2410C', '#0EA5E9', '#14B8A6'];
const RANK_ICONS = ['☆', '♪', '★', '✦', '♥', '♛', '☾', 'S', '◆', '✸', '❖', '✺'];
const numIn = 'h-9 w-16 rounded-[10px] border border-line bg-input text-center text-sm font-bold outline-none focus:border-acc-ink disabled:opacity-60';
const plural = (n: number, a: string, b: string, c: string) => {
  const x = n % 10, y = n % 100;
  return `${n} ${x === 1 && y !== 11 ? a : x >= 2 && x <= 4 && (y < 12 || y > 14) ? b : c}`;
};

/** Сколько полей поменяли — для «N несохранённых изменений» */
function diffCount(a: unknown, b: unknown): number {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b ? 0 : 1;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let n = 0;
  for (const k of keys) n += diffCount((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
  return n;
}

function Num({ value, onChange, disabled, step = 1, label }: { value: number; onChange: (n: number) => void; disabled?: boolean; step?: number; label: string }) {
  const [v, setV] = useState(String(value).replace('.', ','));
  useEffect(() => setV(String(value).replace('.', ',')), [value]);
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      disabled={disabled}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = Number(v.replace(',', '.'));
        if (Number.isFinite(n)) onChange(step < 1 ? Math.round(n * 100) / 100 : Math.round(n));
        else setV(String(value));
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={numIn}
    />
  );
}

export function RatingPage() {
  const { data } = useQuery({ queryKey: ['rating'], queryFn: () => api<RatingView>('/admin/rating') });
  if (!data) return <h1 className="m-0 font-display text-[26px] font-bold">Рейтинг и задания</h1>;
  return <RatingForm view={data} />;
}

function RatingForm({ view }: { view: RatingView }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const canEdit = me?.role === 'superadmin';
  const [c, setC] = useState<RatingConfig>(view.config);
  const changes = diffCount(c, view.config);
  const dirty = changes > 0;
  const save = useMutation({
    mutationFn: () => api<RatingView>('/admin/rating', { method: 'PUT', body: JSON.stringify(c) }),
    onSuccess: (v) => {
      qc.setQueryData(['rating'], v);
      setC(v.config);
      toast.success('Правила рейтинга сохранены', 'Вступят в силу в 06:00 — вместе с обновлением заданий');
    },
    onError: (e) => toast.error(errorText(e)),
  });

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Есть несохранённые изменения. Уйти без сохранения?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  const set = (fn: (x: RatingConfig) => RatingConfig) => setC((x) => fn(structuredClone(x)));
  const pending = view.pendingFrom ? new Date(view.pendingFrom).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : null;
  const th = 'border-b border-line px-[18px] py-[11px] text-left text-xs font-bold whitespace-nowrap text-muted';
  const td = 'border-b border-line px-[18px] py-3 align-middle';

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{pending && !dirty ? `Сохранённые изменения вступят в силу ${pending}` : 'Изменения вступают в силу в 06:00 — вместе с обновлением заданий'}</span>
          <h1 className="m-0 font-display text-[26px] font-bold">Рейтинг и задания</h1>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2.5">
            {dirty && <span className="text-[13px] font-semibold text-warn">{plural(changes, 'несохранённое изменение', 'несохранённых изменения', 'несохранённых изменений')}</span>}
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <div className="px-[18px] pt-4 pb-2">
            <h2 className="m-0 font-display text-[17px] font-medium">Очки за действия</h2>
          </div>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={th}>Действие</th>
                <th className={th}>Очки</th>
                <th className={th}>Лимит в день</th>
              </tr>
            </thead>
            <tbody>
              {RATING_ACTIONS.map((a) => (
                <tr key={a}>
                  <td className={td}>
                    <b className="text-sm">{RATING_ACTION_LABEL[a][0]}</b>
                    <br />
                    <span className="text-xs text-muted">{RATING_ACTION_LABEL[a][1]}</span>
                  </td>
                  <td className={td}>
                    <Num label="Очки" disabled={!canEdit} value={c.actions[a].points} onChange={(n) => set((x) => ((x.actions[a].points = n), x))} />
                  </td>
                  <td className={td}>
                    <Num label="Лимит в день" disabled={!canEdit} value={c.actions[a].dailyLimit} onChange={(n) => set((x) => ((x.actions[a].dailyLimit = n), x))} />
                  </td>
                </tr>
              ))}
              <tr>
                <td className={td}>
                  <b className="text-sm">Серия дней</b>
                  <br />
                  <span className="text-xs text-muted">
                    множитель ×{1 + c.streak.step} за каждый день подряд, до ×{String(c.streak.max).replace('.', ',')}
                  </span>
                </td>
                <td className={td} colSpan={2}>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Toggle label="Серия дней" checked={c.streak.on} disabled={!canEdit} onChange={(v) => set((x) => ((x.streak.on = v), x))} />
                    шаг <Num label="Шаг множителя" step={0.01} disabled={!canEdit || !c.streak.on} value={c.streak.step} onChange={(n) => set((x) => ((x.streak.step = n), x))} />
                    до <Num label="Максимум множителя" step={0.01} disabled={!canEdit || !c.streak.on} value={c.streak.max} onChange={(n) => set((x) => ((x.streak.max = n), x))} />
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <div className="flex items-baseline justify-between gap-2 px-[18px] pt-4 pb-2">
            <h2 className="m-0 font-display text-[17px] font-medium">Ежедневные задания</h2>
            <span className="flex items-center gap-1.5 text-xs text-muted">
              показываем <Num label="Заданий в день" disabled={!canEdit} value={c.questsPerDay} onChange={(n) => set((x) => ((x.questsPerDay = n), x))} /> в день
            </span>
          </div>
          {c.quests.map((q, i) => (
            <div key={q.key} className="flex items-center gap-3 border-t border-line px-[18px] py-3">
              <Toggle label={QUEST_LABEL[q.key][0]} checked={q.on} disabled={!canEdit} onChange={(v) => set((x) => ((x.quests[i]!.on = v), x))} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <b className="text-sm">{QUEST_LABEL[q.key][0]}</b>
                <span className="text-xs text-muted">{QUEST_LABEL[q.key][1] || (q.on ? 'в ротации' : 'выключено')}</span>
              </span>
              <span className="flex items-center gap-1 text-sm font-bold text-acc-ink">
                + <Num label="Очки за задание" disabled={!canEdit} value={q.points} onChange={(n) => set((x) => ((x.quests[i]!.points = n), x))} />
              </span>
            </div>
          ))}
        </section>
      </div>

      <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-[18px] pt-4 pb-2">
          <h2 className="m-0 font-display text-[17px] font-medium">Ранги</h2>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Num label="Очков на уровень" disabled={!canEdit} value={c.pointsPerLevel} onChange={(n) => set((x) => ((x.pointsPerLevel = n), x))} /> очков на уровень
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 p-[18px] pt-2 md:grid-cols-4 xl:grid-cols-8">
          {c.ranks.map((rk, i) => {
            const next = c.ranks[i + 1];
            const color = RANK_COLORS[i % RANK_COLORS.length]!;
            return (
              <div key={i} className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-line bg-input p-3 text-center">
                <span className="flex size-10 items-center justify-center rounded-full text-lg font-black" style={{ background: `${color}26`, color: color === '#D4FF3A' ? 'var(--acc-ink)' : color }}>
                  {RANK_ICONS[i % RANK_ICONS.length]}
                </span>
                <input
                  aria-label="Название ранга"
                  value={rk.name}
                  disabled={!canEdit}
                  maxLength={30}
                  onChange={(e) => set((x) => ((x.ranks[i]!.name = e.target.value), x))}
                  className="w-full min-w-0 bg-transparent text-center text-[13px] font-bold outline-none focus:underline"
                />
                <span className="flex items-center gap-1 text-xs text-muted">
                  ур.{' '}
                  {i === 0 ? (
                    <b className="text-text">0</b>
                  ) : (
                    <Num label="С какого уровня" disabled={!canEdit} value={rk.fromLevel} onChange={(n) => set((x) => ((x.ranks[i]!.fromLevel = n), x))} />
                  )}
                  {next ? `–${next.fromLevel - 1}` : '+'}
                </span>
                <span className="text-xs text-muted">{(view.rankUsers[i] ?? 0).toLocaleString('ru-RU')} чел.</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]">
        <h2 className="m-0 font-display text-[17px] font-medium">Антиабьюз</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Row label="Не начислять очки за чек-ин без подтверждённой геопозиции" on={c.abuse.geoRequired} disabled={!canEdit} onChange={(v) => set((x) => ((x.abuse.geoRequired = v), x))} />
          <Row label="Сбрасывать серию, если подменено местоположение (mock location)" on={c.abuse.mockReset} disabled={!canEdit} onChange={(v) => set((x) => ((x.abuse.mockReset = v), x))} />
          <Row on={c.abuse.reviewDelayOn} disabled={!canEdit} onChange={(v) => set((x) => ((x.abuse.reviewDelayOn = v), x))}>
            Отзыв засчитывать не раньше, чем через <Num label="Минут после чек-ина" disabled={!canEdit} value={c.abuse.reviewDelayMin} onChange={(n) => set((x) => ((x.abuse.reviewDelayMin = n), x))} /> мин после чек-ина
          </Row>
          <Row on={c.abuse.manualReviewOn} disabled={!canEdit} onChange={(v) => set((x) => ((x.abuse.manualReviewOn = v), x))}>
            Ручная проверка, если больше <Num label="Очков за день" disabled={!canEdit} value={c.abuse.manualReviewOver} onChange={(n) => set((x) => ((x.abuse.manualReviewOver = n), x))} /> очков за день
          </Row>
        </div>
      </section>
      {!canEdit && <span className="text-xs text-muted">Менять правила рейтинга может суперадмин.</span>}
    </>
  );
}

function Row({ label, children, on, disabled, onChange }: { label?: string; children?: React.ReactNode; on: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={cn('flex items-center gap-3 rounded-[14px] border border-line bg-input p-3')}>
      <Toggle label={label ?? 'Правило'} checked={on} disabled={disabled} onChange={onChange} />
      <span className="flex flex-wrap items-center gap-1.5 text-sm leading-snug">{label ?? children}</span>
    </div>
  );
}
