import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, CodeInput, Field, cn, useToast } from '@shot/ui';
import { JOIN_STEPS, stepErrors, type Application, type ApplicationData, type JoinStep } from '@shot/shared';
import { Logo } from '@/layout/Logo';
import { ApiError } from '@/lib/api';
import { joinApi, joinToken } from '@/features/join/api';
import { CompanyStep, MenuStep, PayoutStep, ReviewStep, VenueStep } from '@/features/join/steps';
import { isPhoneComplete, PhoneField } from '@/components/PhoneField';

const STEP_INFO: Record<JoinStep, [string, string]> = {
  company: ['Компания', 'ИНН, юрлицо'],
  venue: ['Заведение', 'Адрес, часы, фото'],
  payout: ['Выплаты', 'Счёт и оферта'],
  menu: ['Меню', 'Что можно подарить'],
  review: ['Проверка', 'До 1 рабочего дня'],
};
const NEXT_LABEL: Record<JoinStep, string> = { company: 'Далее: заведение', venue: 'Далее: выплаты', payout: 'Далее: меню', menu: 'Далее: проверка', review: 'Отправить на проверку' };
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const FALLBACK = 'radial-gradient(circle at 25% 30%, #FF6A2B 0, transparent 45%), radial-gradient(circle at 75% 65%, #7A3CFF 0, transparent 50%), #1A1020';

/** /join — подключение заведения: вход по SMS → заявка из 5 шагов (макет Onboarding) */
export function JoinPage() {
  const [authed, setAuthed] = useState(() => Boolean(joinToken.get()));
  return (
    <div className="flex min-h-dvh justify-center bg-bg text-text">
      <div className="flex w-full max-w-[1280px] flex-col gap-4 px-4 pt-3.5 pb-6 md:gap-6 md:px-6 md:pt-5 md:pb-8 lg:px-8 lg:pt-6 lg:pb-10">
        {authed ? <Wizard onLogout={() => (joinToken.set(null), setAuthed(false))} /> : <JoinAuth onDone={() => setAuthed(true)} />}
      </div>
    </div>
  );
}

function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-2.5">
      <Logo />
      <span className="flex-1" />
      {children}
    </header>
  );
}

function JoinAuth({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [phone, setPhone] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; mask: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const start = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await joinApi.start(phone);
      setChallenge({ id: r.challengeId, mask: r.phoneMask });
      setCode('');
    });
  };
  const verify = (c: string) =>
    void run(async () => {
      if (!challenge) return;
      const r = await joinApi.verify(challenge.id, c);
      joinToken.set(r.token);
      onDone();
    });

  return (
    <>
      <TopBar>
        <Link to="/login" className="text-[13px] font-bold text-muted no-underline">
          Уже с нами? Войти
        </Link>
      </TopBar>
      <main className="flex flex-1 items-center justify-center py-10">
        <div className="flex w-full max-w-[420px] flex-col gap-6 rounded-[18px] border border-line bg-panel p-5 md:p-7">
          <div className="flex flex-col gap-2">
            <h1 className="m-0 font-display text-[26px] font-bold">Подключить заведение</h1>
            <span className="text-[15px] leading-[1.45] text-muted">
              Заявка займёт минут 10. Черновик сохраняется — можно вернуться позже с того же телефона.
            </span>
          </div>
          {!challenge ? (
            <form onSubmit={start} className="flex flex-col gap-4" noValidate>
              <PhoneField label="Телефон владельца" value={phone} onChange={setPhone} autoFocus />
              <Button type="submit" size="lg" block disabled={busy || !isPhoneComplete(phone)}>
                {busy ? 'Отправляем…' : 'Получить код'}
              </Button>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              <span className="text-sm text-muted">Код отправили на {challenge.mask}</span>
              <CodeInput label="Код из SMS" value={code} onChange={setCode} onComplete={verify} disabled={busy} autoFocus />
              <Button size="lg" block disabled={busy || code.length !== 6} onClick={() => verify(code)}>
                {busy ? 'Проверяем…' : 'Продолжить'}
              </Button>
              <button type="button" onClick={() => setChallenge(null)} className="cursor-pointer self-start text-[13px] font-bold text-muted">
                ← Другой номер
              </button>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function Wizard({ onLogout }: { onLogout: () => void }) {
  const toast = useToast();
  const [app, setApp] = useState<Application | null>(null);
  const [data, setData] = useState<ApplicationData | null>(null);
  const [step, setStep] = useState<JoinStep>('company');
  const [save, setSave] = useState<SaveState>('idle');
  const [submitting, setSubmitting] = useState(false);
  const dirty = useRef(false);

  useEffect(() => {
    joinApi
      .get()
      .then((a) => (setApp(a), setData(a.data), setStep(a.step)))
      .catch((e: unknown) => (e instanceof ApiError && e.status === 401 ? onLogout() : toast.error(errorText(e))));
  }, [onLogout, toast]);

  const persist = useCallback(
    async (s: JoinStep, d: ApplicationData) => {
      setSave('saving');
      try {
        const a = await joinApi.save(s, d);
        setApp(a);
        dirty.current = false;
        setSave('saved');
      } catch (e) {
        setSave('error');
        toast.error(errorText(e));
      }
    },
    [toast],
  );

  // автосохранение черновика
  useEffect(() => {
    if (!data || !dirty.current) return;
    const t = window.setTimeout(() => void persist(step, data), 800);
    return () => window.clearTimeout(t);
  }, [data, step, persist]);

  if (!app || !data) {
    return (
      <>
        <TopBar />
        <p className="m-0 py-16 text-center text-sm text-muted">Загружаем заявку…</p>
      </>
    );
  }

  if (app.status === 'submitted' || app.status === 'approved' || app.status === 'rejected') return <Status app={app} onLogout={onLogout} />;

  const set = (fn: (d: ApplicationData) => ApplicationData) => {
    dirty.current = true;
    setData((d) => (d ? fn(d) : d));
  };
  const index = JOIN_STEPS.indexOf(step);
  const go = (s: JoinStep) => {
    setStep(s);
    void persist(s, data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const next = async () => {
    const errors = stepErrors(step, data);
    if (errors.length) return toast.error(errors[0]!, errors.length > 1 ? `И ещё ${errors.length - 1}` : undefined);
    if (step !== 'review') return go(JOIN_STEPS[index + 1]!);
    setSubmitting(true);
    try {
      await joinApi.save(step, data);
      setApp(await joinApi.submit());
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSubmitting(false);
    }
  };
  // перейти можно назад и на уже пройденные шаги
  const reachable = (i: number) => i <= index || JOIN_STEPS.slice(0, i).every((s) => !stepErrors(s, data).length);

  const steps = JOIN_STEPS.map((s, i) => ({ s, i, state: i < index ? 'done' : i === index ? 'now' : 'next' }) as const);
  const dot = (state: string) =>
    cn('flex size-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold', state === 'done' ? 'bg-acc-soft text-acc-ink' : state === 'now' ? 'bg-acc text-on-acc' : 'bg-panel-2 text-muted');

  return (
    <>
      <TopBar>
        <span className="hidden items-center gap-2 text-[13px] text-muted md:inline-flex">
          <span className={cn('size-2 rounded-full', save === 'error' ? 'bg-bad' : save === 'saving' ? 'bg-warn' : 'bg-ok')} />
          {save === 'saving' ? 'Сохраняем…' : save === 'error' ? 'Не сохранилось' : 'Черновик сохранён'}
        </span>
        <Button variant="ghost" className="h-[38px] px-3.5 text-[13px]" onClick={onLogout}>
          Выйти
        </Button>
      </TopBar>

      {app.status === 'rework' && (
        <div className="rounded-[14px] border border-warn/30 bg-warn-bg px-4 py-3 text-sm leading-[1.45]">
          <b>Заявку вернули на доработку.</b> {app.rejectReason ?? 'Проверьте данные и отправьте снова.'}
        </div>
      )}

      <div className="flex flex-col gap-2 md:hidden">
        <span className="text-[11px] font-bold tracking-[0.06em] text-acc-ink uppercase">
          Шаг {index + 1} из {JOIN_STEPS.length}
        </span>
        <span className="relative block h-1.5 rounded-[3px] bg-panel-2">
          <span className="absolute inset-y-0 left-0 rounded-[3px] bg-acc" style={{ width: `${((index + 1) / JOIN_STEPS.length) * 100}%` }} />
        </span>
      </div>

      <ol className="m-0 hidden list-none gap-2 p-0 md:flex lg:hidden">
        {steps.map(({ s, i, state }) => (
          <li key={s} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <button type="button" disabled={!reachable(i)} onClick={() => go(s)} className={cn(dot(state), 'cursor-pointer disabled:cursor-default')}>
              {state === 'done' ? '✓' : i + 1}
            </button>
            <span className={cn('text-center text-xs font-bold', state === 'next' && 'text-muted')}>{STEP_INFO[s][0]}</span>
          </li>
        ))}
      </ol>

      <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[240px_minmax(0,1fr)_320px] lg:items-start lg:gap-6">
        <ol className="m-0 hidden list-none flex-col gap-1 p-0 lg:flex">
          {steps.map(({ s, i, state }) => (
            <li key={s}>
              <button
                type="button"
                disabled={!reachable(i)}
                onClick={() => go(s)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 rounded-[14px] border px-3 py-2.5 text-left disabled:cursor-default',
                  state === 'now' ? 'border-line bg-panel' : 'border-transparent',
                )}
              >
                <span className={dot(state)}>{state === 'done' ? '✓' : i + 1}</span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className={cn('text-sm font-bold', state === 'next' && 'text-muted')}>{STEP_INFO[s][0]}</span>
                  <span className="text-xs text-muted">{STEP_INFO[s][1]}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <section className="flex min-w-0 flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-4 md:gap-[22px] md:p-7">
          {step === 'company' && <CompanyStep d={data} set={set} />}
          {step === 'venue' && <VenueStep d={data} set={set} app={app} onUploaded={(a) => (setApp(a), setData(a.data))} />}
          {step === 'payout' && <PayoutStep d={data} set={set} />}
          {step === 'menu' && <MenuStep d={data} set={set} />}
          {step === 'review' && <ReviewStep d={data} />}

          <div className="mt-1 flex justify-between gap-2.5 border-t border-line pt-[18px]">
            <Button variant="ghost" disabled={index === 0} onClick={() => go(JOIN_STEPS[index - 1]!)}>
              Назад
            </Button>
            <Button className="flex-1 md:flex-none" disabled={submitting} onClick={() => void next()}>
              {submitting ? 'Отправляем…' : NEXT_LABEL[step]}
            </Button>
          </div>
        </section>

        <aside className="hidden min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-4 md:grid lg:flex lg:flex-col lg:items-stretch">
          <section className="flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-line bg-panel p-[18px]">
            <span className="text-[11px] font-bold tracking-[0.06em] text-acc-ink uppercase">Так увидят гости</span>
            <div className="overflow-hidden rounded-2xl border border-line bg-input">
              <div className="relative aspect-video bg-cover bg-center" style={{ background: app.coverUrl ? `center / cover url(${app.coverUrl})` : FALLBACK }}>
                <span className="absolute top-2.5 left-2.5 rounded-lg bg-acc px-2 py-1 text-[11px] font-extrabold text-on-acc">Новое</span>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5 px-3.5 pt-3 pb-3.5">
                <span className="truncate font-display text-[17px] font-bold">{data.venue.name || 'Название'}</span>
                <span className="line-clamp-2 text-xs break-words text-muted">
                  {[data.venue.formats.join(' · ') || 'Формат не выбран', data.venue.address.split(',').slice(1, 3).join(',').trim()].filter(Boolean).join(' · ')}
                </span>
                <span className="mt-1 block h-1.5 rounded-[3px] bg-panel-2">
                  <span className="block h-full w-[2%] rounded-[3px] bg-acc" />
                </span>
                <span className="text-xs text-muted">
                  Сейчас 0 / {data.venue.capacity ?? '—'}
                  {data.venue.hours[0]?.open && ` · откроется в ${data.venue.hours[0].from}`}
                </span>
              </div>
            </div>
          </section>
          <section className="flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-line bg-panel p-[18px]">
            <h2 className="m-0 font-display text-[17px] font-medium">Что ещё понадобится</h2>
            {(
              [
                [!stepErrors('company', data).length, 'ИНН и ОГРН компании'],
                [!stepErrors('payout', data).length, 'Расчётный счёт для выплат'],
                [!stepErrors('menu', data).length, '3–5 позиций меню для угощений'],
              ] as const
            ).map(([ok, label]) => (
              <span key={label} className="flex items-center gap-2.5 text-sm font-semibold">
                {ok ? (
                  <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-ok-bg text-xs font-extrabold text-ok">✓</span>
                ) : (
                  <span className="size-[22px] shrink-0 rounded-full border-[1.5px] border-line" />
                )}
                {label}
              </span>
            ))}
            <span className="text-xs leading-[1.4] text-muted">Проверка занимает до одного рабочего дня. После неё заведение появится на карте.</span>
          </section>
        </aside>
      </div>
    </>
  );
}

function Status({ app, onLogout }: { app: Application; onLogout: () => void }) {
  const approved = app.status === 'approved';
  const rejected = app.status === 'rejected';
  return (
    <>
      <TopBar>
        <Button variant="ghost" className="h-[38px] px-3.5 text-[13px]" onClick={onLogout}>
          Выйти
        </Button>
      </TopBar>
      <main className="flex flex-1 items-center justify-center py-10">
        <div className="flex w-full max-w-[480px] flex-col items-center gap-4 rounded-[18px] border border-line bg-panel p-7 text-center">
          <span
            className={cn(
              'flex size-14 items-center justify-center rounded-full text-2xl font-black',
              approved ? 'bg-ok text-bg' : rejected ? 'bg-bad-bg text-bad' : 'bg-acc-soft text-acc-ink',
            )}
          >
            {approved ? '✓' : rejected ? '✕' : '…'}
          </span>
          <h1 className="m-0 font-display text-2xl font-bold">{approved ? 'Заведение подключено' : rejected ? 'Заявка отклонена' : 'Заявка на проверке'}</h1>
          <p className="m-0 text-[15px] leading-[1.5] text-muted">
            {rejected
              ? (app.rejectReason ?? 'Если считаете, что это ошибка, напишите в поддержку Shot.')
              : approved
              ? 'Логин и временный пароль от кабинета отправили SMS на телефон владельца.'
              : `«${app.data.venue.name}» проверяем — обычно до одного рабочего дня. Пришлём SMS на ${app.phone.slice(0, 2)} ••• •••-••-${app.phone.slice(-2)}, когда всё будет готово.`}
          </p>
          {approved && (
            <Link to="/login" className="no-underline">
              <span className="inline-flex h-12 items-center rounded-xl bg-acc px-5 font-bold text-on-acc">Войти в кабинет</span>
            </Link>
          )}
        </div>
      </main>
    </>
  );
}
