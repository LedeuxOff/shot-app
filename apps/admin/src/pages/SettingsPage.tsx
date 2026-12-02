import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Toggle, cn, useToast } from '@shot/ui';
import {
  CAN_EDIT_SETTINGS,
  formatRub,
  OVERRIDABLE_SETTINGS,
  type AdminOverride,
  type AdminSettings,
  type OverridableSetting,
  type PlatformSettings,
} from '@shot/shared';
import { useSession } from '@/app/session';
import { api, errorText } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

const TTL_OPTIONS = [12, 24, 48, 72];
const TRIAL_DAYS = 14;
const OVERRIDE_LABEL: Record<OverridableSetting, [string, string]> = {
  commissionBasePercent: ['Комиссия без подписки', '%'],
  commissionProPercent: ['Комиссия с Pro', '%'],
  proPriceMonthly: ['Pro · месяц', '₽'],
  proPriceYearly: ['Pro · год', '₽'],
  giftTtlHours: ['Срок подарка', 'ч'],
};

const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));
const rub = (n: number) => formatRub(n * 100);

export function SettingsPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useSession();
  const canEdit = Boolean(me && CAN_EDIT_SETTINGS.includes(me.role));
  const { data } = useQuery({ queryKey: ['settings'], queryFn: () => api<AdminSettings>('/admin/settings') });
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (data && !draft) setDraft(data.values);
  }, [data, draft]);

  const dirty = useMemo(() => Boolean(data && draft && JSON.stringify(data.values) !== JSON.stringify(draft)), [data, draft]);
  const save = useMutation({
    mutationFn: (values: PlatformSettings) => api<AdminSettings>('/admin/settings', { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: (s) => {
      qc.setQueryData(['settings'], s);
      setDraft(s.values);
      setSavedAt(new Date().toISOString());
    },
    onError: (e) => toast.error(errorText(e)),
  });

  if (!draft) return <p className="m-0 py-10 text-center text-sm text-muted">Загружаем…</p>;
  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => (setDraft({ ...draft, [k]: v }), setSavedAt(null));
  const numField = (k: keyof PlatformSettings, label: string, unit: string) => (
    <Field
      label={label}
      inputMode="decimal"
      disabled={!canEdit}
      value={String(draft[k])}
      onChange={(e) => {
        const v = num(e.target.value);
        if (!Number.isNaN(v)) set(k, v as never);
      }}
      trailing={<span className="text-sm text-muted">{unit}</span>}
    />
  );
  const card = 'flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px]';

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">Значения по умолчанию для всех заведений. Изменения применяются к новым платежам и чек-инам.</span>
          <h1 className="m-0 font-display text-[26px] font-bold">Настройки</h1>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            {dirty && <span className="text-[13px] font-bold text-warn">Есть несохранённые изменения</span>}
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate(draft)}>
              {save.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          </div>
        )}
      </div>

      {savedAt && (
        <div className="rounded-xl bg-ok-bg px-4 py-3 text-sm">Сохранено. Новые условия действуют для платежей и чек-инов с {fmtDateTime(savedAt).split(', ')[1]} · записано в журнал.</div>
      )}
      {!canEdit && <div className="rounded-xl bg-panel-2 px-4 py-3 text-sm text-muted">Менять настройки могут суперадмин и финансы.</div>}
      {data?.updatedAt && (
        <span className="-mt-2 text-xs text-muted">
          Последнее изменение: {fmtDateTime(data.updatedAt)}
          {data.updatedBy && ` · ${data.updatedBy}`}
        </span>
      )}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
        <section className={card}>
          <SecHead icon="₽">Shot Pro и комиссия</SecHead>
          <div className="grid grid-cols-2 gap-3">
            {numField('proPriceMonthly', 'Pro · месяц', '₽')}
            {numField('proPriceYearly', 'Pro · год', '₽')}
            {numField('commissionBasePercent', 'Комиссия без подписки', '%')}
            {numField('commissionProPercent', 'Комиссия с Pro', '%')}
          </div>
          <Row title="Пробный период Pro" sub={draft.proTrialDays ? `Включён: ${draft.proTrialDays} дней бесплатно для новых заведений` : 'Выключен'}>
            <Toggle checked={draft.proTrialDays > 0} disabled={!canEdit} onChange={(on) => set('proTrialDays', on ? TRIAL_DAYS : 0)} label="Пробный период Pro" />
          </Row>
          <span className="text-xs leading-[1.45] text-muted">
            {draft.proPriceYearly < draft.proPriceMonthly * 12
              ? `Годовая подписка выгоднее на ${rub(draft.proPriceMonthly * 12 - draft.proPriceYearly)}. `
              : 'Годовая подписка сейчас не выгоднее помесячной — проверьте цены. '}
            Комиссия с Pro применяется со следующего платежа после оплаты подписки.
          </span>
        </section>

        <section className={card}>
          <SecHead icon="🎁">Подарки</SecHead>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-bold">Срок действия неиспользованного подарка</span>
            <div className="flex flex-wrap gap-1.5">
              {TTL_OPTIONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => set('giftTtlHours', h)}
                  className={cn('h-9 cursor-pointer rounded-[10px] border px-3 text-[13px] font-bold disabled:cursor-default', draft.giftTtlHours === h ? 'border-text bg-text text-bg' : 'border-line bg-input')}
                >
                  {h} ч{h === 24 && ' · по умолчанию'}
                </button>
              ))}
            </div>
          </div>
          <Row title="Автоматический возврат дарителю" sub="После истечения срока, полная сумма вместе с комиссией">
            <Toggle checked={draft.giftAutoRefund} disabled={!canEdit} onChange={(v) => set('giftAutoRefund', v)} label="Автоматический возврат" />
          </Row>
          <Row title="Напомнить получателю" sub={`Пуш за ${draft.giftReminderHoursBefore || 3} ч до сгорания подарка`}>
            <Toggle checked={draft.giftReminderHoursBefore > 0} disabled={!canEdit} onChange={(v) => set('giftReminderHoursBefore', v ? 3 : 0)} label="Напомнить получателю" />
          </Row>
        </section>

        <section className={card}>
          <SecHead icon="📍">Чек-ин</SecHead>
          <div className="grid grid-cols-3 gap-3">
            {numField('checkinDurationHours', 'Длительность', 'ч')}
            {numField('checkinExtendReminderMinutes', 'Напомнить до конца', 'мин')}
            {numField('checkinRadiusMeters', 'Радиус', 'м')}
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-input p-3 text-xs leading-[1.35] text-muted">
            <Flow t="0:00" text="Отметился" />
            <span className="h-0.5 w-[18px] shrink-0 bg-line" />
            <Flow t={hm(draft.checkinDurationHours * 60 - draft.checkinExtendReminderMinutes)} text="Геопозиция не подтверждена → пуш «продли»" />
            <span className="h-0.5 w-[18px] shrink-0 bg-line" />
            <Flow t={hm(draft.checkinDurationHours * 60)} text="Не продлил — отметка снята" bad />
          </div>
          <span className="text-xs leading-[1.45] text-muted">Если фоновая геопозиция подтверждает, что человек ещё в заведении, чек-ин продлевается сам, без пуша.</span>
          <div className="grid grid-cols-3 gap-3">
            <Field
              label="Метка HOT"
              inputMode="numeric"
              disabled={!canEdit}
              value={String(Math.round(draft.hotThreshold * 100))}
              onChange={(e) => {
                const v = num(e.target.value);
                if (!Number.isNaN(v)) set('hotThreshold', v / 100);
              }}
              trailing={<span className="text-sm text-muted">%</span>}
            />
          </div>
        </section>

        <Overrides canEdit={canEdit} defaults={draft} />
      </div>
    </>
  );
}

const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.max(0, min % 60)).padStart(2, '0')}`;

function Flow({ t, text, bad }: { t: string; text: string; bad?: boolean }) {
  return (
    <span className={cn('flex flex-1 flex-col gap-0.5', bad && 'text-bad')}>
      <b className="text-text">{t}</b>
      {text}
    </span>
  );
}

function SecHead({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-acc-soft font-extrabold text-acc-ink">{icon}</span>
      <h2 className="m-0 font-display text-base font-medium">{children}</h2>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-line pt-3">
      <span className="flex flex-1 flex-col gap-0.5">
        <b className="text-sm">{title}</b>
        <span className="text-xs text-muted">{sub}</span>
      </span>
      {children}
    </div>
  );
}

function Overrides({ canEdit, defaults }: { canEdit: boolean; defaults: PlatformSettings }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['overrides'], queryFn: () => api<AdminOverride[]>('/admin/settings/overrides') });
  const [edit, setEdit] = useState<{ venueId: string; venueName: string; values: Partial<Record<OverridableSetting, number>>; until: string; note: string } | null>(null);
  const [q, setQ] = useState('');
  const { data: found = [] } = useQuery({
    queryKey: ['venue-search', q],
    queryFn: () => api<{ id: string; name: string; address: string }[]>(`/admin/settings/venues?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
  });
  const onDone = (list: AdminOverride[]) => (qc.setQueryData(['overrides'], list), setEdit(null), setQ(''));
  const save = useMutation({
    mutationFn: () =>
      api<AdminOverride[]>(`/admin/settings/overrides/${edit!.venueId}`, {
        method: 'PUT',
        body: JSON.stringify({ values: edit!.values, until: edit!.until ? new Date(`${edit!.until}T23:59:59`).toISOString() : null, note: edit!.note || null }),
      }),
    onSuccess: (l) => (onDone(l), toast.success('Условия сохранены')),
    onError: (e) => toast.error(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<AdminOverride[]>(`/admin/settings/overrides/${id}`, { method: 'DELETE' }),
    onSuccess: (l) => (onDone(l), toast.success('Условия убраны')),
    onError: (e) => toast.error(errorText(e)),
  });

  const describe = (v: AdminOverride['values']) =>
    (Object.keys(v) as OverridableSetting[]).map((k) => `${OVERRIDE_LABEL[k][0]}: ${k.startsWith('pro') ? rub(v[k]!) : `${v[k]} ${OVERRIDE_LABEL[k][1]}`} вместо ${k.startsWith('pro') ? rub(defaults[k]) : `${defaults[k]} ${OVERRIDE_LABEL[k][1]}`}`).join('; ');
  const th = 'border-b border-line px-4 py-[11px] text-left text-xs font-bold text-muted';
  const td = 'border-b border-line px-4 py-3 align-top text-sm';

  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 px-[18px] pt-4 pb-2">
        <h2 className="m-0 font-display text-base font-medium">Индивидуальные условия</h2>
        {canEdit && !edit && (
          <button type="button" onClick={() => setEdit({ venueId: '', venueName: '', values: {}, until: '', note: '' })} className="cursor-pointer text-[13px] font-bold text-acc-ink">
            + Добавить заведение
          </button>
        )}
      </div>

      {edit && (
        <div className="m-3 flex flex-col gap-3 rounded-[14px] border-[1.5px] border-acc-ink p-3.5">
          {!edit.venueId ? (
            <>
              <Field label="Заведение" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Начните вводить название" autoFocus />
              {found.map((v) => (
                <button key={v.id} type="button" onClick={() => setEdit({ ...edit, venueId: v.id, venueName: v.name })} className="flex cursor-pointer flex-col items-start rounded-xl px-2 py-1.5 text-left hover:bg-panel-2">
                  <b className="text-sm">{v.name}</b>
                  <span className="text-xs text-muted">{v.address}</span>
                </button>
              ))}
            </>
          ) : (
            <>
              <b className="text-sm">{edit.venueName}</b>
              <span className="text-xs text-muted">Заполните только то, что отличается от общих условий</span>
              <div className="grid grid-cols-2 gap-3">
                {OVERRIDABLE_SETTINGS.map((k) => (
                  <Field
                    key={k}
                    label={OVERRIDE_LABEL[k][0]}
                    inputMode="decimal"
                    placeholder={String(defaults[k])}
                    value={edit.values[k] === undefined ? '' : String(edit.values[k])}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const values = { ...edit.values };
                      if (!raw) delete values[k];
                      else if (!Number.isNaN(num(raw))) values[k] = num(raw);
                      setEdit({ ...edit, values });
                    }}
                    trailing={<span className="text-sm text-muted">{OVERRIDE_LABEL[k][1]}</span>}
                  />
                ))}
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-bold">Действует до</span>
                  <input type="date" value={edit.until} onChange={(e) => setEdit({ ...edit, until: e.target.value })} className="h-12 rounded-xl border border-line bg-input px-3 text-[15px] text-text outline-none focus:border-acc-ink" />
                </label>
              </div>
              <Field label="Причина" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={200} placeholder="Партнёр запуска, крупный клуб…" />
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => (setEdit(null), setQ(''))}>
              Отмена
            </Button>
            {edit.venueId && (
              <Button disabled={!Object.keys(edit.values).length || save.isPending} onClick={() => save.mutate()}>
                Сохранить
              </Button>
            )}
          </div>
        </div>
      )}

      {data.length === 0 ? (
        <p className="m-0 px-[18px] pt-1 pb-4 text-sm text-muted">Пока у всех заведений общие условия.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>Заведение</th>
              <th className={th}>Условие</th>
              <th className={cn(th, 'hidden lg:table-cell')}>До</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {data.map((o) => {
              const expired = o.until && new Date(o.until) < new Date();
              return (
                <tr key={o.venueId} className={cn(expired && 'opacity-60')}>
                  <td className={td}>
                    <b>{o.venueName}</b>
                    <br />
                    <span className="text-xs text-muted">{[o.updatedBy, o.note].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className={td}>{describe(o.values)}</td>
                  <td className={cn(td, 'hidden whitespace-nowrap lg:table-cell')}>{o.until ? (expired ? 'истекло' : new Date(o.until).toLocaleDateString('ru-RU')) : 'бессрочно'}</td>
                  <td className={cn(td, 'whitespace-nowrap')}>
                    {canEdit && (
                      <span className="flex gap-3">
                        <button
                          type="button"
                          className="cursor-pointer text-[13px] font-bold text-acc-ink"
                          onClick={() => setEdit({ venueId: o.venueId, venueName: o.venueName, values: o.values, until: o.until?.slice(0, 10) ?? '', note: o.note ?? '' })}
                        >
                          Изменить
                        </button>
                        <button type="button" className="cursor-pointer text-[13px] font-bold text-bad" onClick={() => remove.mutate(o.venueId)}>
                          Убрать
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
