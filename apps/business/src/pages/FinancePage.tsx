import { useState, type FormEvent } from 'react';
import { Button, cn, Field, Segmented, useToast } from '@shot/ui';
import { formatRub, PAYOUT_STATUS_LABEL, type FinancePayout, type FinanceRequisites, type PayoutStatus } from '@shot/shared';
import { PageHeader } from '@/layout/PageHeader';
import { Sheet } from '@/components/Sheet';
import { ApiError, download } from '@/lib/api';
import { useFinanceDocs, useFinanceSummary, usePayouts, useRequisites, useSaveRequisites, type RequisitesForm } from '@/features/finance/api';

const MONTH_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'нояб', 'дек'];
const BANKS: Record<string, string> = { '044525225': 'Сбербанк', '044525974': 'Т-Банк', '044525593': 'Альфа-Банк', '044525187': 'ВТБ', '044525411': 'ВТБ' };
const STATUS_TONE: Record<PayoutStatus, string> = { planned: 'bg-panel-2 text-muted', processing: 'bg-warn-bg text-warn', paid: 'bg-ok-bg text-ok', failed: 'bg-bad-bg text-bad' };

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  return `${n.toLocaleString('ru-RU')} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};
const day = (iso: string) => `${Number(iso.slice(8))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;
const relDay = (iso: string) => {
  const t = new Date();
  const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (iso === local(t)) return `сегодня, ${day(iso)}`;
  if (iso === local(new Date(t.getTime() + 86_400_000))) return `завтра, ${day(iso)}`;
  return day(iso);
};

export function FinancePage() {
  const [month, setMonth] = useState('');
  const { data: s } = useFinanceSummary(month);
  const months = s?.months.map((m) => ({ value: m.key, label: m.label })) ?? [];
  const seg = (block?: boolean) => s && <Segmented label="Месяц" value={s.month} options={months} onChange={setMonth} block={block} />;

  return (
    <>
      <PageHeader title="Финансы" actions={seg()} mobileActions={seg(true)} />

      <section className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-acc bg-acc p-3.5 text-on-acc md:gap-2.5 md:p-[18px]">
          <span className="text-[13px] font-bold opacity-75">{s?.next ? `Следующая выплата · ${relDay(s.next.date)}` : 'Следующая выплата'}</span>
          <span className="font-display text-[22px] leading-[1.1] font-bold md:text-[28px]">{s ? formatRub(Math.max(0, s.next?.amount ?? 0)) : '—'}</span>
          <span className="text-xs font-semibold opacity-75">{s?.schedule === 'daily' ? 'Выплаты каждый день · Shot Pro' : 'Выплаты по понедельникам · с Pro — каждый день'}</span>
        </div>
        <Kpi title="Продано угощений" value={s && formatRub(s.gross)} sub={s && plural(s.count, 'угощение', 'угощения', 'угощений')} />
        <Kpi
          title={`Комиссия Shot · ${s?.commissionPercent ?? ''}%`}
          value={s && formatRub(s.commission)}
          sub={s && (s.schedule === 'daily' ? `на базовом было бы ${formatRub(s.commissionOtherPlan)}` : `с Pro было бы ${formatRub(s.commissionOtherPlan)}`)}
        />
        <Kpi title="Возвраты гостям" value={s && formatRub(s.refunds)} sub={s && (s.refundsCount ? `${plural(s.refundsCount, 'угощение', 'угощения', 'угощений')} — сгорели или закончились` : 'Возвратов не было')} />
      </section>

      <div className="flex flex-col gap-3.5 md:gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3.5 md:gap-5">
          <Chart days={s?.days ?? []} />
          <Payouts />
        </div>
        <div className="flex flex-col gap-3.5 md:grid md:grid-cols-3 md:items-start md:gap-4 lg:flex lg:items-stretch">
          <Requisites />
          <Documents />
          <section className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2.5 md:p-[18px]">
            <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Как считается</h2>
            <Calc percent={s?.commissionPercent ?? 8} />
          </section>
        </div>
      </div>
    </>
  );
}

function Kpi({ title, value, sub }: { title: string; value?: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2.5 md:p-[18px]">
      <span className="text-[13px] text-muted">{title}</span>
      <span className="font-display text-xl leading-[1.1] font-bold md:text-[26px]">{value ?? '—'}</span>
      <span className="text-xs text-muted">{sub}</span>
    </div>
  );
}

function Chart({ days }: { days: { date: string; net: number; commission: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.net + d.commission));
  const mid = days[Math.floor(days.length / 2)];
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2.5 md:p-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Продажи по дням</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="size-2.5 rounded-[3px] bg-acc" />
          вам
          <span className="ml-2 size-2.5 rounded-[3px] bg-muted/45" />
          комиссия
        </span>
      </div>
      <div role="img" aria-label="Продажи угощений по дням месяца" className="mt-2 flex h-[120px] items-end gap-0.5 md:h-40 md:gap-1">
        {days.map((d) => {
          const total = d.net + d.commission;
          return (
            <span key={d.date} title={total ? `${day(d.date)}: ${formatRub(total)}, вам ${formatRub(d.net)}` : day(d.date)} className="flex h-full flex-1 flex-col justify-end">
              {total > 0 && (
                <>
                  <span className="block rounded-t-[3px] bg-muted/45" style={{ height: `${Math.max(2, (d.commission / max) * 100)}%` }} />
                  <span className="block rounded-b-[2px] bg-acc" style={{ height: `${(d.net / max) * 100}%` }} />
                </>
              )}
            </span>
          );
        })}
      </div>
      {days.length > 0 && (
        <div className="flex justify-between text-[11px] text-muted">
          <span>{day(days[0]!.date)}</span>
          <span>{mid && day(mid.date)}</span>
          <span>{day(days.at(-1)!.date)}</span>
        </div>
      )}
    </section>
  );
}

function Payouts() {
  const toast = useToast();
  const list = usePayouts();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const period = (p: FinancePayout) => (p.periodFrom === p.periodTo ? `за ${day(p.periodFrom)}` : `за ${day(p.periodFrom)} – ${day(p.periodTo)}`);
  const th = 'border-b border-line px-[18px] py-2.5 text-xs font-bold text-muted';
  const td = 'border-b border-line px-[18px] py-3 whitespace-nowrap tabular-nums';
  const exportCsv = () => download('/org/finance/payouts.csv', 'shot-payouts.csv').catch((e: unknown) => toast.error(errorText(e)));

  return (
    <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
      <div className="flex items-baseline justify-between px-3.5 pt-3.5 pb-2 md:px-[18px] md:pt-[18px]">
        <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Выплаты</h2>
        {rows.some((r) => r.id !== 'next') && (
          <button type="button" onClick={() => void exportCsv()} className="cursor-pointer text-sm font-bold text-acc-ink">
            Выгрузить
          </button>
        )}
      </div>
      {!rows.length && !list.isPending && <p className="m-0 px-[18px] pb-5 text-sm text-muted">Первая выплата появится после первого проданного угощения.</p>}

      <table className="hidden w-full border-collapse text-sm md:table">
        <thead>
          <tr>
            <th className={cn(th, 'text-left')}>Дата</th>
            <th className={cn(th, 'text-right')}>Продажи</th>
            <th className={cn(th, 'text-right')}>Комиссия</th>
            <th className={cn(th, 'text-right')}>Возвраты</th>
            <th className={cn(th, 'text-right')}>К выплате</th>
            <th className={cn(th, 'text-left')}>Статус</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td className={td} title={period(p)}>
                {day(p.date)}
              </td>
              <td className={cn(td, 'text-right')}>{formatRub(p.gross)}</td>
              <td className={cn(td, 'text-right text-muted')}>−{formatRub(p.commission)}</td>
              <td className={cn(td, 'text-right text-muted')}>{p.refunds ? `−${formatRub(p.refunds)}` : '—'}</td>
              <td className={cn(td, 'text-right font-extrabold')}>{formatRub(Math.max(0, p.net))}</td>
              <td className={td}>
                <Status s={p.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col md:hidden">
        {rows.map((p) => (
          <div key={p.id} className="flex items-center gap-2.5 border-t border-line px-3.5 py-3">
            <span className="flex flex-1 flex-col gap-0.5">
              <b className="text-[15px]">{formatRub(Math.max(0, p.net))}</b>
              <span className="text-xs text-muted">
                {day(p.date)}, продажи {formatRub(p.gross)}, комиссия {formatRub(p.commission)}
              </span>
            </span>
            <Status s={p.status} />
          </div>
        ))}
      </div>

      {list.hasNextPage && (
        <div className="border-t border-line p-3">
          <Button variant="ghost" block onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
            Показать ещё
          </Button>
        </div>
      )}
    </section>
  );
}

const Status = ({ s }: { s: PayoutStatus }) => (
  <span className={cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', STATUS_TONE[s])}>{PAYOUT_STATUS_LABEL[s]}</span>
);

function Requisites() {
  const { data: r, isPending } = useRequisites();
  const [edit, setEdit] = useState(false);
  const kv = (label: string, value: string) => (
    <span className="flex flex-col gap-0.5 text-sm">
      <span className="text-xs text-muted">{label}</span>
      <b>{value}</b>
    </span>
  );
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2.5 md:p-[18px]">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Реквизиты</h2>
        {(r?.canEdit || (!r && !isPending)) && (
          <button type="button" onClick={() => setEdit(true)} className="cursor-pointer text-sm font-bold text-acc-ink">
            {r ? 'Изменить' : 'Добавить'}
          </button>
        )}
      </div>
      {!r && !isPending && <span className="text-sm text-muted">Укажите счёт, чтобы получать выплаты.</span>}
      {r && (
        <>
          {kv('Получатель', r.legalName)}
          {kv('ИНН', r.inn)}
          {kv('Счёт', `•••• ${r.account.slice(-4)}${BANKS[r.bik] ? ` · ${BANKS[r.bik]}` : ` · БИК ${r.bik}`}`)}
          {r.verified ? (
            <span className="inline-flex items-center gap-2 text-[13px] font-bold text-ok">
              <span className="size-2 rounded-full bg-ok" />
              Счёт проверен
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-[13px] font-bold text-warn">
              <span className="size-2 rounded-full bg-warn" />
              Счёт на проверке — выплаты начнутся после неё
            </span>
          )}
        </>
      )}
      {edit && <RequisitesSheet initial={r ?? null} onClose={() => setEdit(false)} />}
    </section>
  );
}

function RequisitesSheet({ initial, onClose }: { initial: FinanceRequisites | null; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveRequisites();
  const [f, setF] = useState<RequisitesForm>({
    legalName: initial?.legalName ?? '',
    inn: initial?.inn ?? '',
    ogrn: initial?.ogrn ?? '',
    bik: initial?.bik ?? '',
    account: initial?.account ?? '',
  });
  const set = (k: keyof RequisitesForm) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(f, {
      onSuccess: (r) => {
        toast.success(r.verified ? 'Реквизиты сохранены, счёт проверен' : 'Реквизиты сохранены, проверяем счёт');
        onClose();
      },
      onError: (err) => toast.error(errorText(err)),
    });
  };
  return (
    <Sheet title="Реквизиты для выплат" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
        <Field label="Получатель" value={f.legalName} onChange={set('legalName')} placeholder="ООО «Полночь»" autoFocus />
        <div className="grid grid-cols-2 gap-3">
          <Field label="ИНН" inputMode="numeric" maxLength={12} value={f.inn} onChange={set('inn')} />
          <Field label="ОГРН" inputMode="numeric" maxLength={15} value={f.ogrn} onChange={set('ogrn')} />
        </div>
        <Field label="БИК банка" inputMode="numeric" maxLength={9} value={f.bik} onChange={set('bik')} />
        <Field label="Расчётный счёт" inputMode="numeric" maxLength={20} value={f.account} onChange={set('account')} />
        <span className="text-xs leading-[1.45] text-muted">Новый счёт проверит платёжный провайдер. До проверки выплаты копятся и придут на него после.</span>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function Documents() {
  const toast = useToast();
  const { data: docs = [] } = useFinanceDocs();
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-[18px] border border-line bg-panel p-3.5 md:gap-2.5 md:p-[18px]">
      <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Документы</h2>
      {!docs.length && <span className="text-sm text-muted">Появятся после первых продаж.</span>}
      {docs.map((d) => {
        const body = (
          <>
            <span className="flex size-[38px] shrink-0 items-center justify-center rounded-[10px] bg-panel-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" />
              </svg>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-px text-left">
              <b className="text-sm">{d.title}</b>
              <span className="text-xs text-muted">{d.meta}</span>
            </span>
          </>
        );
        return d.month ? (
          <button
            key={d.title}
            type="button"
            onClick={() => void download(`/org/finance/statement.csv?month=${d.month}`, `shot-${d.month}.csv`).catch((e: unknown) => toast.error(errorText(e)))}
            className="flex cursor-pointer items-center gap-3 rounded-xl text-text"
          >
            {body}
          </button>
        ) : (
          <div key={d.title} className="flex items-center gap-3">
            {body}
          </div>
        );
      })}
    </section>
  );
}

function Calc({ percent }: { percent: number }) {
  const price = 65_000;
  const fee = Math.round((price * percent) / 100);
  return (
    <>
      <span className="flex justify-between text-sm">
        <span>Гость платит</span>
        <b>{formatRub(price)}</b>
      </span>
      <span className="flex justify-between text-sm text-muted">
        <span>Комиссия Shot {percent}%</span>
        <span>−{formatRub(fee)}</span>
      </span>
      <span className="flex justify-between border-t border-line pt-2.5 text-[15px]">
        <span>Вам</span>
        <b>{formatRub(price - fee)}</b>
      </span>
      <span className="text-xs leading-[1.4] text-muted">Деньги делятся при оплате у платёжного провайдера. Shot их не хранит; эквайринг включён в комиссию.</span>
    </>
  );
}
