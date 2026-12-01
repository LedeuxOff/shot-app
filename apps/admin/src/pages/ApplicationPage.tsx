import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, cn, useToast } from '@shot/ui';
import {
  CAN_REVIEW_APPLICATIONS,
  formatRub,
  isValidAccount,
  isValidInn,
  isValidOgrn,
  MANUAL_CHECKS,
  MENU_CATEGORY_LABEL,
  type AdminApplicationDetail,
  type AdminApproveResult,
  type ApplicationStatus,
  type DayHours,
  type ManualCheck,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';
import { api, errorText, patch, post } from '@/lib/api';
import { colorFor, fmtDateTime } from '@/lib/format';

const MapPicker = lazy(() => import('@shot/ui/map'));

const STATUS: Record<ApplicationStatus, [string, string]> = {
  draft: ['Черновик', 'bg-panel-2 text-muted'],
  submitted: ['На проверке', 'bg-acc-soft text-acc-ink'],
  rework: ['На доработке', 'bg-warn-bg text-warn'],
  approved: ['Одобрена', 'bg-ok-bg text-ok'],
  rejected: ['Отклонена', 'bg-bad-bg text-bad'],
};
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/** «Пн–Чт 18:00–02:00, Пт–Сб 18:00–06:00, Вс — выходной» */
function hoursSummary(h: DayHours[]): string {
  const key = (d: DayHours) => (d.open ? `${d.from}–${d.to}` : 'выходной');
  const parts: string[] = [];
  for (let i = 0; i < h.length; ) {
    let j = i;
    while (j + 1 < h.length && key(h[j + 1]!) === key(h[i]!)) j++;
    parts.push(`${DAYS[i]}${j > i ? `–${DAYS[j]}` : ''} ${key(h[i]!)}`);
    i = j + 1;
  }
  return parts.join(', ');
}

export function ApplicationPage() {
  const { id = '' } = useParams();
  const { me } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const key = ['application', id];
  const { data: a, isPending } = useQuery({ queryKey: key, queryFn: () => api<AdminApplicationDetail>(`/admin/applications/${id}`) });
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [reason, setReason] = useState<{ kind: 'rework' | 'reject'; text: string } | null>(null);
  const [approved, setApproved] = useState<AdminApproveResult | null>(null);

  const done = (d: AdminApplicationDetail) => {
    qc.setQueryData(key, d);
    void qc.invalidateQueries({ queryKey: ['applications'] });
  };
  const onError = (e: unknown) => toast.error(errorText(e));
  const take = useMutation({ mutationFn: () => post<AdminApplicationDetail>(`/admin/applications/${id}/take`), onSuccess: done, onError });
  const checks = useMutation({ mutationFn: (c: ManualCheck[]) => patch<AdminApplicationDetail>(`/admin/applications/${id}/checks`, { checks: c }), onSuccess: done, onError });
  const decide = useMutation({
    mutationFn: (r: { kind: 'rework' | 'reject'; text: string }) => post<AdminApplicationDetail>(`/admin/applications/${id}/${r.kind}`, { reason: r.text }),
    onSuccess: (d) => (done(d), setReason(null), toast.success(d.status === 'rework' ? 'Вернули на доработку' : 'Заявка отклонена', 'Владелец получит SMS')),
    onError,
  });
  const approve = useMutation({
    mutationFn: () => post<AdminApproveResult>(`/admin/applications/${id}/approve`, point ? { location: point } : {}),
    onSuccess: (r) => {
      setApproved(r);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['applications'] });
    },
    onError,
  });

  if (isPending || !a) return <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>;

  const d = a.application.data;
  const canReview = Boolean(me && CAN_REVIEW_APPLICATIONS.includes(me.role));
  const pending = a.status === 'submitted' && canReview;
  const location = point ?? d.venue.location;
  const card = 'flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]';
  const h2 = 'm-0 font-display text-base font-medium';
  const autoDone = Object.values(a.autoChecks).filter((s) => s === 'ok').length + (point && a.autoChecks.location !== 'ok' ? 1 : 0);
  const total = 3 + MANUAL_CHECKS.length;

  return (
    <>
      <Link to="/applications" className="-mb-1.5 inline-flex items-center gap-2 self-start text-[13px] font-bold text-muted no-underline">
        ← Заявки заведений <span className="opacity-50">/</span> <span className="text-text">{a.venueName}</span>
      </Link>

      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-16 shrink-0 items-center justify-center rounded-[18px] bg-cover bg-center font-display text-[26px] font-bold text-white" style={{ background: a.application.logoUrl ? `center / cover url(${a.application.logoUrl})` : colorFor(a.id) }}>
          {!a.application.logoUrl && a.venueName.charAt(0).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h1 className="m-0 font-display text-[26px] font-bold">{a.venueName}</h1>
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-lg px-[9px] py-1 text-xs font-bold', STATUS[a.status][1])}>{STATUS[a.status][0]}</span>
            <span className="text-[13px] text-muted">
              заявка {a.number}
              {a.submittedAt && ` · подана ${fmtDateTime(a.submittedAt)}`}
              {a.assignee && ` · проверяет ${a.assignee.name}`}
              {a.reviewer && ` · решение: ${a.reviewer.name}, ${fmtDateTime(a.reviewer.at)}`}
            </span>
          </span>
        </div>
        {pending && !approved && (
          <div className="flex w-full flex-wrap gap-2 lg:w-auto">
            {a.assignee?.id !== me?.id && (
              <Button variant="ghost" disabled={take.isPending} onClick={() => take.mutate()}>
                Взять себе
              </Button>
            )}
            <Button variant="ghost" className="text-bad" onClick={() => setReason({ kind: 'reject', text: '' })}>
              Отклонить
            </Button>
            <Button variant="ghost" onClick={() => setReason({ kind: 'rework', text: '' })}>
              На доработку
            </Button>
            <Button disabled={approve.isPending || !location} title={!location ? 'Поставьте точку на карте' : undefined} onClick={() => approve.mutate()}>
              {approve.isPending ? 'Создаём…' : 'Одобрить и создать аккаунт'}
            </Button>
          </div>
        )}
      </div>

      {approved && (
        <div className="flex items-center gap-3.5 rounded-2xl border border-ok/30 bg-ok-bg px-[18px] py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-bg">
            <Icon name="check" size={16} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="text-[15px]">Аккаунт заведения создан</b>
            <span className="text-[13px] leading-[1.5]">
              {approved.existingAccount ? (
                <>
                  У владельца уже есть кабинет — заведение добавлено к логину <span className="font-mono">{approved.ownerLogin}</span>. SMS отправлено.
                </>
              ) : (
                <>
                  Логин владельца <span className="font-mono">{approved.ownerLogin}</span> · временный пароль отправлен SMS на {a.application.phone.slice(0, 2)} •••
                  •••-••-{a.application.phone.slice(-2)}.
                </>
              )}
            </span>
          </span>
        </div>
      )}

      {(a.status === 'rework' || a.status === 'rejected') && a.application.rejectReason && (
        <div className={cn('rounded-[14px] border px-4 py-3 text-sm leading-[1.5]', a.status === 'rework' ? 'border-warn/30 bg-warn-bg' : 'border-bad/30 bg-bad-bg')}>
          <b>{a.status === 'rework' ? 'Что исправить владельцу:' : 'Причина отказа:'}</b> {a.application.rejectReason}
        </div>
      )}

      {reason && (
        <div className={cn(card, reason.kind === 'rework' ? 'border-warn' : 'border-bad')}>
          <b className="text-sm">{reason.kind === 'rework' ? 'Что исправить владельцу' : 'Причина отказа — её увидит владелец'}</b>
          <textarea
            autoFocus
            rows={3}
            value={reason.text}
            onChange={(e) => setReason({ ...reason, text: e.target.value })}
            maxLength={1000}
            placeholder={reason.kind === 'rework' ? 'Например: обложка не читается, уточните вместимость' : 'Например: заведение не подходит под формат Shot'}
            className="w-full resize-none rounded-xl border-[1.5px] border-acc-ink bg-input px-3.5 py-3 text-sm leading-[1.5] text-text outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReason(null)}>
              Отмена
            </Button>
            <Button variant={reason.kind === 'reject' ? 'danger' : 'primary'} disabled={reason.text.trim().length < 5 || decide.isPending} onClick={() => decide.mutate(reason)}>
              {reason.kind === 'rework' ? 'Отправить владельцу' : 'Отклонить заявку'}
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <h2 className={h2}>Заведение</h2>
            <div className="flex flex-col gap-[18px] lg:flex-row lg:items-start">
              <div
                className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[14px] lg:w-[260px]"
                style={{
                  background: a.application.coverUrl
                    ? `center / cover url(${a.application.coverUrl})`
                    : 'radial-gradient(circle at 25% 30%, #FF6A2B 0, transparent 45%), radial-gradient(circle at 75% 65%, #7A3CFF 0, transparent 50%), #1A1020',
                }}
              >
                <span className="absolute bottom-2 left-2 rounded-md bg-black/45 px-1.5 py-0.5 text-[11px] font-extrabold text-white">{a.application.coverUrl ? '16:9' : 'нет обложки'}</span>
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-3.5">
                <Kv k="Формат" v={d.venue.formats.join(', ')} />
                <Kv k="Вместимость" v={d.venue.capacity ? `${d.venue.capacity} гостей` : ''} />
                <Kv k="Адрес" v={d.venue.address} wide />
                <Kv k="Часы" v={hoursSummary(d.venue.hours)} wide />
                <Kv k="Телефон" v={d.venue.phone} />
                <Kv k="Сайт" v={d.venue.link} />
              </div>
            </div>
            <span className="flex items-baseline justify-between gap-2 text-[13px] font-bold">
              Точка входа
              <span className={cn('text-xs font-semibold', location ? 'text-muted' : 'text-warn')}>
                {point ? 'Поправлено модератором' : location ? 'Поставил владелец' : 'Не поставлена — кликните по карте'}
              </span>
            </span>
            <Suspense fallback={<div className="h-[220px] rounded-[14px] border border-line bg-input" />}>
              <MapPicker value={location} onPick={pending ? setPoint : () => undefined} />
            </Suspense>
          </section>

          <section className={card}>
            <h2 className={h2}>Компания и выплаты</h2>
            <div className="grid grid-cols-2 gap-3.5">
              <Kv k="Юрлицо" v={d.company.legalName} />
              <Kv k="ИНН / ОГРН" v={`${d.company.inn} / ${d.company.ogrn}`} mono ok={isValidInn(d.company.inn) && isValidOgrn(d.company.ogrn)} />
              <Kv k="Владелец" v={d.company.ownerName} />
              <Kv k="Телефон и почта" v={`${a.application.phone} · ${d.company.email}`} />
              <Kv k="Получатель" v={d.payout.recipient} />
              <Kv k="БИК / счёт" v={`${d.payout.bik} / ${d.payout.account}`} mono ok={isValidAccount(d.payout.account, d.payout.bik)} />
              <Kv k="Оферта" v={d.payout.offerAccepted ? 'Принята' : 'Не принята'} ok={d.payout.offerAccepted} />
            </div>
          </section>

          <section className={card}>
            <h2 className={h2}>Меню для угощений</h2>
            {d.menu.filter((m) => m.title.trim()).map((m, i) => (
              <div key={i} className="flex items-center justify-between gap-3 border-t border-line pt-2.5 text-sm">
                <span className="flex flex-col gap-0.5">
                  <b>{m.title}</b>
                  <span className="text-xs text-muted">{MENU_CATEGORY_LABEL[m.category]}</span>
                </span>
                <b className="tabular-nums">{m.price ? formatRub(m.price) : '—'}</b>
              </div>
            ))}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <div className="flex items-baseline justify-between">
              <h2 className={h2}>Проверка</h2>
              <span className="text-xs text-muted">
                {autoDone + a.manualChecks.length} из {total}
              </span>
            </div>
            <CheckRow on={a.autoChecks.company === 'ok'} label="ИНН и ОГРН корректны" src="контрольные суммы ФНС" auto />
            <CheckRow on={a.autoChecks.account === 'ok'} label="Счёт сходится с БИК" src="контрольная сумма ЦБ" auto />
            <CheckRow on={Boolean(location)} label="Точка входа на карте" src={point ? 'поправлено вручную' : 'из заявки'} auto />
            {MANUAL_CHECKS.map(([k, label, src]) => {
              const on = a.manualChecks.includes(k);
              return (
                <CheckRow
                  key={k}
                  on={on}
                  label={label}
                  src={src}
                  onToggle={canReview && a.status === 'submitted' ? () => checks.mutate(on ? a.manualChecks.filter((x) => x !== k) : [...a.manualChecks, k]) : undefined}
                />
              );
            })}
            <span className="text-xs leading-[1.4] text-muted">Проверка статуса компании в ФНС и владельца счёта в банке появится вместе с платёжным провайдером.</span>
          </section>

          {a.status === 'submitted' && (
            <section className={card}>
              <h2 className={h2}>При одобрении</h2>
              <Step n={1}>Создастся заведение «{a.venueName}» на тарифе Базовый</Step>
              <Step n={2}>
                Владельцу — логин <span className="font-mono">{a.ownerLoginPreview}</span> и временный пароль по SMS (если у владельца уже есть кабинет — заведение добавится к нему)
              </Step>
              <Step n={3}>В меню заведения появятся позиции из заявки</Step>
              <Step n={4}>Обложка и логотип перенесутся в профиль заведения</Step>
            </section>
          )}

          <section className={card}>
            <h2 className={h2}>История</h2>
            {a.history.map((h, i) => (
              <div key={i} className="flex gap-2.5 text-[13px] leading-[1.45]">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-acc-ink" />
                <span className="flex-1">
                  <b>{h.who}</b> {h.text}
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

function Kv({ k, v, wide, mono, ok }: { k: string; v: string; wide?: boolean; mono?: boolean; ok?: boolean }) {
  return (
    <span className={cn('flex min-w-0 flex-col gap-[3px]', wide && 'col-span-2')}>
      <span className="text-xs text-muted">{k}</span>
      <span className={cn('text-sm font-semibold break-words', mono && 'font-mono text-[13px]', ok === true && 'text-ok', ok === false && 'text-bad')}>{v || '—'}</span>
    </span>
  );
}

function CheckRow({ on, label, src, auto, onToggle }: { on: boolean; label: string; src: string; auto?: boolean; onToggle?: () => void }) {
  return (
    <div className="flex items-center gap-3 border-t border-line py-2">
      <button
        type="button"
        aria-pressed={on}
        disabled={!onToggle}
        onClick={onToggle}
        className={cn(
          'flex size-[26px] shrink-0 items-center justify-center rounded-lg text-sm font-black enabled:cursor-pointer',
          on ? 'bg-ok text-bg' : 'border-[1.5px] border-line bg-input text-transparent',
        )}
      >
        ✓
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-sm font-semibold">{label}</span>
        <span className="text-xs text-muted">{src}</span>
      </span>
      {auto && <span className="rounded-lg bg-panel-2 px-[7px] py-0.5 text-[11px] font-bold text-muted">авто</span>}
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <span className="flex items-start gap-2.5 text-sm leading-[1.45]">
      <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-acc-soft text-xs font-extrabold text-acc-ink">{n}</span>
      <span>{children}</span>
    </span>
  );
}
