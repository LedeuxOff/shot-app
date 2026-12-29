import { useState } from 'react';
import { Button, cn, useToast } from '@shot/ui';
import { formatRub, PRO_PERIOD_LABEL, type ProMethod, type ProPeriod, type TariffView } from '@shot/shared';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/app/session';
import { changeCard, redeemPromo, setAutoRenew, setNextPeriod, startPro, useTariff, useTariffAction } from '@/features/tariff/api';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'];
const dateLong = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const dateShort = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
};

type Cell = { v: string; strong?: boolean; yes?: boolean; no?: boolean };
const yes: Cell = { v: '✓', yes: true };
const no: Cell = { v: '—', no: true };

export function TariffPage() {
  const { data } = useTariff();
  if (!data) return <PageHeader title="Тариф" />;
  return <Tariff t={data} />;
}

function Tariff({ t }: { t: TariffView }) {
  const toast = useToast();
  const sub = t.subscription;
  const pro = t.plan === 'pro';
  const [period, setPeriod] = useState<ProPeriod>(sub?.nextPeriod ?? sub?.period ?? 'year');
  const [method, setMethod] = useState<ProMethod>('card');
  const start = useTariffAction(startPro);
  const renew = useTariffAction(setAutoRenew);
  const next = useTariffAction(setNextPeriod);
  const card = useTariffAction(changeCard);
  const fail = (e: unknown) => toast.error(errorText(e));

  const rows: [string, string, Cell, Cell][] = [
    ['Комиссия с угощения', 'с каждого проданного угощения', { v: `${t.commission.base}%` }, { v: `${t.commission.pro}%`, strong: true }],
    ['Выплаты', 'когда приходят деньги за угощения', { v: 'раз в неделю' }, { v: 'каждый день', strong: true }],
    ['Бронирование столов', 'брони из приложения по списку столов', yes, yes],
    ['Конструктор схемы зала', 'зал любой формы, гости выбирают место на схеме', no, yes],
    ['Продвижение', 'место в «Популярном» и поднятие на карте', no, yes],
    ['Статистика гостей', 'возраст, повторные визиты, топ угощений', { v: 'за 7 дней' }, { v: 'за всё время + Excel', strong: true }],
    ['Анимированная обложка и видео', 'в карточке заведения', no, yes],
    ['Пуши подписчикам о событиях', 'в месяц', { v: '2' }, { v: 'без лимита', strong: true }],
    ['Значок ✦ Pro', 'на карте и в карточке', no, yes],
  ];
  const cell = (c: Cell, isPro: boolean) => <span className={cn(c.yes ? cn('text-base font-black', isPro ? 'text-acc-ink' : 'text-ok') : c.no ? 'text-muted' : cn('text-sm', c.strong ? 'font-extrabold' : 'font-semibold'))}>{c.v}</span>;

  const monthly = t.prices.month, yearly = t.prices.year;
  const saveYear = monthly ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;
  const plans: { k: ProPeriod; name: string; price: number; sub: string; save?: string }[] = [
    { k: 'month', name: 'Месяц', price: monthly, sub: 'списание каждый месяц' },
    { k: 'year', name: 'Год', price: yearly, sub: `${formatRub(Math.round(yearly / 12))} в месяц`, save: saveYear > 0 ? `−${saveYear}%` : undefined },
  ];
  const priceNow = t.prices[period];
  const trial = !sub && t.trialAvailable && method === 'card';
  const trialEnd = new Date(Date.now() + t.trialDays * 86_400_000).toISOString();
  const opt = (on: boolean) => cn('flex w-full cursor-pointer items-center gap-3 rounded-[14px] p-3 px-3.5 text-left text-text', on ? 'border-[1.5px] border-acc-ink bg-acc-soft' : 'border border-line bg-input');
  const radio = (on: boolean) => cn('size-[18px] shrink-0 rounded-full', on ? 'border-[6px] border-acc-ink' : 'border-2 border-line');

  const onStart = () =>
    start.mutate(
      { period, method },
      {
        onSuccess: (r) =>
          toast.success(
            r.subscription?.status === 'awaiting_invoice' ? 'Счёт выставлен' : r.subscription?.status === 'trial' ? 'Shot Pro подключён' : 'Shot Pro оплачен',
            r.subscription?.status === 'awaiting_invoice' ? 'Pro включится после оплаты — счёт в истории ниже' : `Действует до ${dateLong(r.planUntil ?? new Date().toISOString())}`,
          ),
        onError: fail,
      },
    );

  const statusLine = () => {
    if (!sub) return t.manual ? 'Подключён командой Shot' : '';
    const p = `${sub.period === 'year' ? 'Годовой' : 'Месячный'} план`;
    if (sub.status === 'awaiting_invoice') return `${p} · ждём оплату счёта, Pro включится после неё`;
    if (sub.status === 'past_due') return `Списание не прошло — повторим через день. Смените карту, чтобы не потерять Pro`;
    const nextTxt = sub.nextCharge ? ` · следующее списание ${formatRub(sub.nextCharge.amount)} ${dateShort(sub.nextCharge.date)}${sub.card ? ` с карты •••• ${sub.card.last4}` : ''}` : ' · автопродление выключено';
    return `${sub.status === 'trial' ? 'Пробный период' : p}${nextTxt}`;
  };

  return (
    <>
      <PageHeader title="Тариф" />

      {pro || sub?.status === 'awaiting_invoice' ? (
        <section className="flex flex-col gap-2.5 rounded-[18px] bg-acc p-4 text-on-acc md:p-[22px]">
          <span className="self-start rounded-lg bg-[#0B0B0D] px-2.5 py-1 text-xs font-extrabold text-[#D4FF3A]">✦ Shot Pro</span>
          <span className="font-display text-xl font-bold md:text-[26px]">{pro ? (t.planUntil ? `Активен до ${dateLong(t.planUntil)}` : 'Активен') : 'Ждём оплату счёта'}</span>
          <span className="text-sm opacity-80">
            {statusLine()} · комиссия {t.commission.pro}%, выплаты каждый день
          </span>
          {sub?.method === 'card' && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={card.isPending} onClick={() => card.mutate(undefined, { onSuccess: () => toast.success('Карта обновлена'), onError: fail })} className="h-[42px] cursor-pointer rounded-xl bg-[#0B0B0D] px-4 text-sm font-bold text-[#F4F4F1] disabled:opacity-60">
                {card.isPending ? 'Меняем…' : 'Сменить карту'}
              </button>
              <button
                type="button"
                disabled={renew.isPending}
                onClick={() => renew.mutate(!sub.autoRenew, { onSuccess: (r) => toast.success(r.subscription?.autoRenew ? 'Автопродление включено' : 'Автопродление выключено', r.subscription?.autoRenew ? undefined : `Pro останется до ${dateLong(r.planUntil ?? sub.periodEnd)}`), onError: fail })}
                className="h-[42px] cursor-pointer rounded-xl border border-[rgba(11,11,13,0.3)] bg-transparent px-4 text-sm font-bold disabled:opacity-60"
              >
                {sub.autoRenew ? 'Отключить автопродление' : 'Включить автопродление'}
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="flex items-center gap-3.5 rounded-[18px] border border-acc-ink/20 bg-acc-soft p-3.5 md:p-[18px]">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-acc font-display text-lg font-bold text-on-acc">₽</span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="text-base">{t.savings.saved > 0 ? `С Pro за последние 30 дней вы бы сэкономили ${formatRub(t.savings.saved)} комиссии` : `С Pro комиссия — ${t.commission.pro}% вместо ${t.commission.base}%`}</b>
            <span className="text-[13px] text-muted">
              Продажи {formatRub(t.savings.sales30)} · комиссия {t.commission.base}% → {t.commission.pro}%
              {t.commission.base > t.commission.pro ? `. Годовая подписка окупается при обороте от ${formatRub(Math.ceil(yearly / 12 / ((t.commission.base - t.commission.pro) / 100)))} в месяц` : ''}
            </span>
          </span>
        </section>
      )}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="border-b border-line px-4 py-[11px] text-left text-xs font-bold text-muted" />
                <th className="w-[72px] border-b border-line px-2 py-[11px] text-center text-xs font-bold text-muted md:w-[140px]">Базовый</th>
                <th className="w-[86px] border-b border-line bg-acc-soft px-2 py-[11px] text-center text-xs font-bold text-acc-ink md:w-[160px]">✦ Shot Pro</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, hint, b, p]) => (
                <tr key={label}>
                  <td className="border-b border-line px-3 py-2.5 md:px-4 md:py-3">
                    <b className="text-sm">{label}</b>
                    <br />
                    <span className="text-xs text-muted">{hint}</span>
                  </td>
                  <td className="border-b border-line px-1.5 py-2.5 text-center md:px-4">{cell(b, false)}</td>
                  <td className="border-b border-line bg-acc-soft px-1.5 py-2.5 text-center md:px-4">{cell(p, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {sub?.status === 'awaiting_invoice' ? (
          <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-[18px] lg:sticky lg:top-6">
            <h2 className="m-0 font-display text-[17px] font-medium">Счёт выставлен</h2>
            <span className="text-sm text-muted">Оплатите его по реквизитам — Pro включится автоматически, как только деньги придут. Номер счёта — в истории ниже, документы — в «Финансах».</span>
          </section>
        ) : (
          <section className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px] lg:sticky lg:top-6">
            <h2 className="m-0 font-display text-[17px] font-medium">{sub ? 'Срок подписки' : 'Подключить Shot Pro'}</h2>
            <div role="radiogroup" aria-label="Срок подписки" className="flex flex-col gap-2">
              {plans.map((p) => (
                <button key={p.k} type="button" role="radio" aria-checked={period === p.k} onClick={() => setPeriod(p.k)} className={opt(period === p.k)}>
                  <span className={radio(period === p.k)} />
                  <span className="flex flex-1 flex-col gap-0.5">
                    <b className="text-[15px]">{p.name}</b>
                    <span className="text-xs text-muted">{p.sub}</span>
                  </span>
                  <span className="flex flex-col items-end gap-0.5">
                    <b className="font-display text-[17px]">{formatRub(p.price)}</b>
                    {p.save && <span className="rounded-md bg-acc px-[7px] py-0.5 text-[11px] font-extrabold text-on-acc">{p.save}</span>}
                  </span>
                </button>
              ))}
            </div>

            {sub ? (
              <>
                <span className="text-xs text-muted">
                  Сейчас — {PRO_PERIOD_LABEL[sub.period]}
                  {sub.nextPeriod ? `, со следующего продления — ${PRO_PERIOD_LABEL[sub.nextPeriod]}` : ''}. Новый срок начнётся со следующего списания, доплачивать сейчас не нужно.
                </span>
                <Button
                  block
                  size="lg"
                  disabled={next.isPending || period === (sub.nextPeriod ?? sub.period)}
                  onClick={() => next.mutate(period, { onSuccess: () => toast.success(`Со следующего продления — ${PRO_PERIOD_LABEL[period]}`), onError: fail })}
                >
                  {period === (sub.nextPeriod ?? sub.period) ? 'Этот срок уже выбран' : `Перейти на ${period === 'year' ? 'годовой' : 'месячный'} план`}
                </Button>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <span className="text-[13px] font-bold">Как платить</span>
                  {(
                    [
                      ['card', 'Картой', 'автосписание, привяжем карту при оплате'],
                      ['invoice', 'Счёт на юрлицо', t.legalName ? `${t.legalName} · Pro включится после оплаты` : 'нужны реквизиты в «Финансах»'],
                    ] as const
                  ).map(([k, name, s]) => (
                    <button key={k} type="button" onClick={() => setMethod(k)} className={opt(method === k)}>
                      <span className={radio(method === k)} />
                      <span className="flex flex-1 flex-col gap-0.5">
                        <b className="text-sm">{name}</b>
                        <span className="text-xs text-muted">{s}</span>
                      </span>
                    </button>
                  ))}
                </div>
                {trial && (
                  <span className="rounded-xl bg-ok-bg px-3 py-2.5 text-[13px] leading-snug">
                    Первые {t.trialDays} дней — бесплатно. Спишем {formatRub(priceNow)} {dateLong(trialEnd)}, отменить можно до этого дня.
                  </span>
                )}
                <Button block size="lg" disabled={start.isPending} onClick={onStart}>
                  {start.isPending ? 'Оформляем…' : method === 'invoice' ? `Выставить счёт на ${formatRub(priceNow)}` : trial ? `Попробовать ${t.trialDays} дней бесплатно` : `Оплатить ${formatRub(priceNow)}`}
                </Button>
                {t.manual && <span className="text-xs text-muted">Сейчас Pro подключён командой Shot — подписка начнётся, когда он закончится.</span>}
                <PromoField />
              </>
            )}
            <span className="text-xs text-muted">Подписка продлевается автоматически, отключить можно здесь в любой момент. Закрывающие документы — в «Финансах».</span>
          </section>
        )}
      </div>

      {t.charges.length > 0 && (
        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          <div className="px-4 pt-4 pb-1.5">
            <h2 className="m-0 font-display text-[17px] font-medium">История списаний</h2>
          </div>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {t.charges.map((c) => (
                <tr key={c.id}>
                  <td className="border-b border-line px-4 py-3 whitespace-nowrap">{dateShort(c.at)}</td>
                  <td className="border-b border-line px-4 py-3">
                    Shot Pro · {PRO_PERIOD_LABEL[c.period]}
                    {c.invoiceNumber ? <span className="text-muted"> · счёт {c.invoiceNumber}</span> : null}
                  </td>
                  <td className="border-b border-line px-4 py-3 text-right font-bold whitespace-nowrap">{formatRub(c.amount)}</td>
                  <td className="border-b border-line px-4 py-3">
                    <span className={cn('inline-flex rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', c.status === 'paid' ? 'bg-ok-bg text-ok' : c.status === 'pending' ? 'bg-warn-bg text-warn' : c.status === 'refunded' ? 'bg-panel-2 text-muted' : 'bg-bad-bg text-bad')}>
                      {c.status === 'paid' ? 'Оплачено' : c.status === 'pending' ? 'Ждём оплату' : c.status === 'refunded' ? 'Возвращено' : c.note ?? 'Не прошло'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function PromoField() {
  const toast = useToast();
  const qc = useQueryClient();
  const { venue, reload } = useSession();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const redeem = useMutation({
    mutationFn: () => redeemPromo(code),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tariff', venue?.id] });
      void qc.invalidateQueries({ queryKey: ['bookings', venue?.id] });
      void reload().catch(() => undefined);
      setCode('');
      setOpen(false);
      toast.success('Промокод применён', `Shot Pro действует до ${dateLong(r.until)}`);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="cursor-pointer self-center p-1 text-sm font-bold text-acc-ink">
        Есть промокод?
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) redeem.mutate();
      }}
      className="flex flex-col gap-2 rounded-[14px] border border-line bg-input p-3"
    >
      <label htmlFor="promo" className="text-[13px] font-bold">
        Промокод
      </label>
      <div className="flex gap-2">
        <input
          id="promo"
          autoFocus
          value={code}
          maxLength={30}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))}
          className="h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-line bg-panel px-3 font-mono font-bold tracking-wider outline-none focus:border-acc-ink"
        />
        <Button type="submit" variant="ghost" disabled={!code.trim() || redeem.isPending}>
          {redeem.isPending ? 'Проверяем…' : 'Применить'}
        </Button>
      </div>
      <span className="text-xs text-muted">Код на Shot Pro от команды Shot — подписка включится сразу, без оплаты</span>
    </form>
  );
}
