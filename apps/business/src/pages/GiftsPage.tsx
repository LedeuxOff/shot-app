import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Button, CodeInput, cn, useToast } from '@shot/ui';
import { formatRub, ORG_GIFT_TABS, type OrgGift, type OrgGiftTab } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError, download } from '@/lib/api';
import { lookupGift, useGiftList, useGiftStats, useRedeemGift } from '@/features/gifts/api';
import { fmtAgo, fmtTime, fmtWhen, giftNote, giftTitle, STATE_CLASS, STATE_LABEL } from '@/features/gifts/format';

const QrScannerDialog = lazy(() => import('@/features/gifts/QrScannerDialog'));

const TAB_LABEL: Record<OrgGiftTab, string> = { all: 'Все', waiting: 'Ждут', redeemed: 'Погашены', expired: 'Сгорели', refunded: 'Возвраты' };
const card = 'flex min-w-0 flex-col rounded-[18px] border border-line bg-panel';

const errorText = (e: unknown) => (e instanceof ApiError ? (e.status === 0 ? 'Нет связи с сервером' : e.message) : 'Что-то пошло не так');

type Step = { kind: 'idle' } | { kind: 'found'; gift: OrgGift } | { kind: 'done'; gift: OrgGift };

export function GiftsPage() {
  const toast = useToast();
  const [scanOpen, setScanOpen] = useState(false);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const redeem = useRedeemGift();

  const check = useCallback(
    async (input: { qr?: string; code?: string }) => {
      setChecking(true);
      try {
        setStep({ kind: 'found', gift: await lookupGift(input) });
      } catch (e) {
        toast.error(errorText(e));
        setCode('');
      } finally {
        setChecking(false);
      }
    },
    [toast],
  );

  const onScan = useCallback(
    (qr: string) => {
      setScanOpen(false);
      setCode('');
      void check({ qr });
    },
    [check],
  );
  const closeScanner = useCallback(() => setScanOpen(false), []);

  const reset = () => {
    setStep({ kind: 'idle' });
    setCode('');
  };

  const confirm = (gift: OrgGift) =>
    redeem.mutate(gift.id, {
      onSuccess: (g) => setStep({ kind: 'done', gift: g }),
      onError: (e) => {
        toast.error(errorText(e));
        void check({ code: code || undefined });
      },
    });

  const exportCsv = () => download('/org/gifts/export', 'shot-угощения.csv').catch((e: unknown) => toast.error(errorText(e)));

  return (
    <>
      <PageHeader
        title="Угощения и QR"
        actions={
          <>
            <Button onClick={() => setScanOpen(true)}>
              <Icon name="scan" size={18} />
              Сканировать QR
            </Button>
            <Button variant="ghost" onClick={exportCsv}>
              <Icon name="download" size={18} />
              Выгрузить
            </Button>
          </>
        }
      />

      <Stats />

      <div className="flex flex-col gap-3.5 md:gap-4 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-5">
        <section className={cn(card, 'gap-4 border-acc-ink/35 p-4 md:p-[22px]')}>
          <div className="flex flex-col gap-1">
            <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Погасить угощение</h2>
            <span className="text-[13px] text-muted">Наведите камеру на QR в приложении гостя. Если не считывается — введите 6 цифр под кодом.</span>
          </div>

          {step.kind === 'idle' && (
            <>
              <Button size="lg" block onClick={() => setScanOpen(true)}>
                <Icon name="scan" size={22} />
                Сканировать QR камерой
              </Button>
              <span className="flex items-center gap-2.5 text-xs font-semibold text-muted">
                <span className="h-px flex-1 bg-line" />
                или введите код
                <span className="h-px flex-1 bg-line" />
              </span>
              <CodeInput label="Код угощения" value={code} onChange={setCode} onComplete={(c) => void check({ code: c })} disabled={checking} />
              <Button variant="ghost" block className="h-12" disabled={code.length !== 6 || checking} onClick={() => void check({ code })}>
                {checking ? 'Проверяем…' : 'Проверить код'}
              </Button>
            </>
          )}

          {step.kind === 'found' && (
            <>
              <GiftCard gift={step.gift} />
              {step.gift.state === 'waiting' ? (
                <div className="flex gap-2">
                  <Button variant="ghost" className="h-12" onClick={reset}>
                    Отмена
                  </Button>
                  <Button className="h-12 flex-1" disabled={redeem.isPending} onClick={() => confirm(step.gift)}>
                    {redeem.isPending ? 'Гасим…' : 'Выдать и погасить'}
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" block onClick={reset}>
                  Следующий код
                </Button>
              )}
            </>
          )}

          {step.kind === 'done' && (
            <>
              <div className="flex items-center gap-3 rounded-[14px] bg-ok-bg p-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ok font-black text-bg">✓</span>
                <span className="flex flex-col gap-0.5">
                  <b>Погашено в {step.gift.redeemedAt ? fmtTime(step.gift.redeemedAt) : ''}</b>
                  <span className="text-xs text-muted">
                    {giftTitle(step.gift)} для {step.gift.to}
                    {step.gift.redeemedBy ? ` · выдал(а) ${step.gift.redeemedBy}` : ''}
                  </span>
                </span>
              </div>
              <Button variant="ghost" block onClick={reset} autoFocus>
                Следующий код
              </Button>
            </>
          )}
        </section>

        <GiftList />
      </div>

      {scanOpen && (
        <Suspense fallback={null}>
          <QrScannerDialog onResult={onScan} onClose={closeScanner} />
        </Suspense>
      )}
    </>
  );
}

function GiftCard({ gift }: { gift: OrgGift }) {
  const status =
    gift.state === 'waiting'
      ? { text: 'Код верный, ещё не выдан', cls: 'text-ok' }
      : gift.state === 'redeemed'
        ? { text: `Уже погашен${gift.redeemedAt ? ` в ${fmtTime(gift.redeemedAt)}` : ''}${gift.redeemedBy ? ` · ${gift.redeemedBy}` : ''}`, cls: 'text-bad' }
        : gift.state === 'expired'
          ? { text: 'Срок истёк — выдавать нельзя, деньги вернутся гостю', cls: 'text-bad' }
          : { text: 'Оформлен возврат — выдавать нельзя', cls: 'text-bad' };
  return (
    <div className="flex items-center gap-3 rounded-[14px] border border-line bg-input p-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#FF6A2B,#7A3CFF)] text-white">
        <Icon name="glass" size={22} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="text-[15px]">
          {giftTitle(gift)} · {formatRub(gift.amount)}
        </b>
        <span className="text-xs text-muted">
          Для {gift.to} · от {gift.from} · оплачено в {fmtTime(gift.paidAt)}
        </span>
        <span className={cn('text-xs font-extrabold', status.cls)}>{status.text}</span>
      </span>
    </div>
  );
}

function Stats() {
  const { data } = useGiftStats();
  const stat = 'flex min-w-0 flex-col gap-0.5 rounded-[18px] border border-line bg-panel p-3 md:px-[18px] md:py-3.5';
  const num = 'font-display text-xl font-bold md:text-[26px]';
  return (
    <div className="grid grid-cols-3 gap-2 md:gap-4">
      <div className={stat}>
        <span className="text-[13px] text-muted">Ждут выдачи</span>
        <span className={cn(num, 'text-warn')}>{data?.waiting.count ?? '—'}</span>
        <span className="text-xs text-muted">{data ? `на ${formatRub(data.waiting.amount)}` : ' '}</span>
      </div>
      <div className={stat}>
        <span className="text-[13px] text-muted">Погашено сегодня</span>
        <span className={num}>{data?.redeemedToday.count ?? '—'}</span>
        <span className="text-xs text-muted">{data?.redeemedToday.lastAt ? `последнее — ${fmtAgo(data.redeemedToday.lastAt)}` : 'пока не было'}</span>
      </div>
      <div className={stat}>
        <span className="text-[13px] text-muted">Сгорают сегодня</span>
        <span className={num}>{data?.expiringToday.count ?? '—'}</span>
        <span className="text-xs text-muted">{data ? `до ${fmtTime(data.expiringToday.until)}` : ' '}</span>
      </div>
    </div>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

function GiftList() {
  const [tab, setTab] = useState<OrgGiftTab>('all');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const stats = useGiftStats();
  const list = useGiftList(tab, q);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  const th = 'border-b border-line px-[18px] py-3 text-left text-xs font-bold text-muted';
  const td = 'border-b border-line px-[18px] py-3';

  return (
    <section className={cn(card, 'overflow-hidden')}>
      <div className="flex items-center gap-3 border-b border-line px-3.5 py-3 md:px-[18px] md:py-4">
        <div role="tablist" aria-label="Статус угощений" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {ORG_GIFT_TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'h-9 shrink-0 cursor-pointer rounded-[18px] border px-3 text-[13px] font-bold whitespace-nowrap',
                tab === t ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2',
              )}
            >
              {TAB_LABEL[t]} <span className="opacity-60">{stats.data?.tabs[t] ?? ''}</span>
            </button>
          ))}
        </div>
        <label className="hidden h-10 w-[180px] shrink-0 items-center gap-2 rounded-xl border border-line bg-input px-3.5 text-muted focus-within:border-acc-ink md:flex lg:w-60">
          <Icon name="search" size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Имя или код"
            aria-label="Поиск по имени или коду"
            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text outline-none placeholder:text-muted"
          />
        </label>
      </div>

      {list.isPending ? (
        <p className="m-0 px-[18px] py-8 text-center text-sm text-muted">Загружаем…</p>
      ) : list.isError ? (
        <p className="m-0 px-[18px] py-8 text-center text-sm text-muted">Не удалось загрузить список</p>
      ) : rows.length === 0 ? (
        <p className="m-0 px-[18px] py-8 text-center text-sm text-muted">{q ? 'Ничего не нашли' : 'Здесь пока пусто'}</p>
      ) : (
        <>
          <table className="hidden w-full border-collapse text-sm md:table">
            <thead>
              <tr>
                <th className={th}>Куплено</th>
                <th className={th}>Позиция</th>
                <th className={th}>От → кому</th>
                <th className={cn(th, 'text-right')}>Сумма</th>
                <th className={th}>Статус</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.id}>
                  <td className={cn(td, 'whitespace-nowrap text-muted')}>{fmtWhen(g.paidAt)}</td>
                  <td className={cn(td, 'font-bold')}>
                    <span className="flex flex-col gap-0.5">
                      {giftTitle(g)}
                      <span className="text-xs font-medium text-muted">{giftNote(g)}</span>
                    </span>
                  </td>
                  <td className={td}>
                    {g.from} → {g.to}
                  </td>
                  <td className={cn(td, 'text-right font-bold whitespace-nowrap tabular-nums')}>{formatRub(g.amount)}</td>
                  <td className={td}>
                    <StateBadge g={g} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col md:hidden">
            {rows.map((g) => (
              <div key={g.id} className="flex items-center gap-2.5 border-b border-line px-3.5 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b className="text-sm">
                    {giftTitle(g)} · {formatRub(g.amount)}
                  </b>
                  <span className="text-xs text-muted">
                    {fmtWhen(g.paidAt)} · {g.from} → {g.to}
                  </span>
                  <span className="text-xs text-muted">{giftNote(g)}</span>
                </span>
                <StateBadge g={g} />
              </div>
            ))}
          </div>

          {list.hasNextPage && (
            <div className="p-3">
              <Button variant="ghost" block disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {list.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StateBadge({ g }: { g: OrgGift }) {
  return (
    <span className={cn('inline-flex shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', STATE_CLASS[g.state])}>
      {STATE_LABEL[g.state]}
    </span>
  );
}
