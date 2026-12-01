import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Button, Field, useToast } from '@shot/ui';
import { PASSWORD_MIN_LENGTH, type OrgLoginResponse, type OrgTokenResponse } from '@shot/shared';
import { lastVenueId, useSession } from '@/app/session';
import { ApiError, post } from '@/lib/api';
import { Logo } from '@/layout/Logo';

type Step = 'login' | 'code' | 'forgot';

/** Ошибка сервера → заголовок и пояснение для тоста */
const toastFor = (e: unknown): [string, string?] => {
  if (!(e instanceof ApiError)) return ['Что-то пошло не так', 'Попробуйте ещё раз'];
  if (e.status === 0) return ['Нет связи с сервером', 'Проверьте интернет и попробуйте ещё раз'];
  if (e.status >= 500) return ['Сервер не отвечает', 'Мы уже разбираемся, попробуйте через минуту'];
  return [e.message];
};

export function LoginPage() {
  const { status, session, signIn, reload } = useSession();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; phoneMask: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  if (status === 'loading') return <div className="min-h-dvh bg-bg" />;
  if (session && !session.member.mustChangePassword) return <Navigate to="/" replace />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(...toastFor(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = async (accessToken: string) => {
    const s = await signIn(accessToken);
    if (!s.member.mustChangePassword) navigate('/', { replace: true });
  };

  const submitLogin = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<OrgLoginResponse>('/org/auth/login', { login, password, venueId: lastVenueId() });
      if (r.status === 'code_required') {
        setChallenge({ id: r.challengeId, phoneMask: r.phoneMask });
        setCode('');
        setStep('code');
      } else {
        await finish(r.accessToken);
      }
    });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    void run(async () => {
      const r = await post<OrgTokenResponse>('/org/auth/verify', { challengeId: challenge.id, code });
      await finish(r.accessToken);
    });
  };

  const back = () => setStep('login');

  if (session?.member.mustChangePassword) {
    return (
      <Layout>
        <NewPassword
          name={session.member.name}
          knownPassword={password}
          onDone={async () => {
            await reload();
            navigate('/', { replace: true });
          }}
        />
      </Layout>
    );
  }

  return (
    <Layout>
      {step === 'login' && (
        <form onSubmit={submitLogin} className="flex flex-col gap-7" noValidate>
          <Title title="Вход в кабинет" sub="Для владельцев и сотрудников заведений" />
          <div className="flex flex-col gap-4">
            <Field label="Логин" autoComplete="username" autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="nikita.polnoch" required />
            <Field label="Пароль" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" onClick={() => setStep('forgot')} className="cursor-pointer self-end text-[13px] font-bold text-acc-ink">
              Забыли пароль?
            </button>
            <Button type="submit" size="lg" block disabled={busy || !login || !password}>
              {busy ? 'Входим…' : 'Войти'}
            </Button>
          </div>
          <div className="flex flex-wrap justify-center gap-2 border-t border-line pt-5 text-sm">
            <span className="text-muted">Ещё не с нами?</span>
            <Link to="/join" className="font-bold text-acc-ink no-underline">
              Подключить заведение
            </Link>
          </div>
        </form>
      )}

      {step === 'code' && challenge && (
        <form onSubmit={submitCode} className="flex flex-col gap-6">
          <BackButton onClick={back} />
          <Title title="Подтвердите вход" sub={`Вы владелец — отправили код на ${challenge.phoneMask}`} />
          <Field
            label="Код из SMS"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            autoFocus
            required
          />
          <Button type="submit" size="lg" block disabled={busy || code.length !== 6}>
            {busy ? 'Проверяем…' : 'Подтвердить'}
          </Button>
        </form>
      )}

      {step === 'forgot' && (
        <div className="flex flex-col gap-5">
          <BackButton onClick={back} />
          <Title title="Восстановление пароля" />
          <p className="m-0 text-[15px] leading-relaxed text-muted">
            <b className="text-text">Владелец</b> — напишите в поддержку Shot, вход восстановим по телефону, указанному при подключении.
            <br />
            <b className="text-text">Сотрудник</b> — пароль сбрасывает владелец в разделе «Сотрудники».
          </p>
        </div>
      )}
    </Layout>
  );
}

function NewPassword({ name, knownPassword, onDone }: { name: string; knownPassword: string; onDone: () => Promise<void> }) {
  const [current, setCurrent] = useState(knownPassword);
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const mismatch = repeat.length > 0 && repeat !== next;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    post('/org/auth/password', { currentPassword: current, newPassword: next })
      .then(onDone)
      .then(() => toast.success('Пароль сохранён'))
      .catch((err: unknown) => toast.error(...toastFor(err)))
      .finally(() => setBusy(false));
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <Title title="Придумайте пароль" sub={`${name}, вы вошли по временному паролю. Задайте свой — его будете знать только вы.`} />
      <div className="flex flex-col gap-4">
        {!knownPassword && (
          <Field label="Временный пароль" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        )}
        <Field
          label="Новый пароль"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          hint={`Минимум ${PASSWORD_MIN_LENGTH} символов`}
          required
        />
        <Field
          label="Повторите пароль"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={mismatch ? 'Пароли не совпадают' : undefined}
          required
        />
        <Button type="submit" size="lg" block disabled={busy || !current || next.length < PASSWORD_MIN_LENGTH || next !== repeat}>
          {busy ? 'Сохраняем…' : 'Сохранить и войти'}
        </Button>
      </div>
    </form>
  );
}

/** Десктоп: бренд-панель слева. Планшет: форма карточкой на фоне бренда. Мобильный: только форма. */
function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-bg text-text md:max-lg:login-brand-bg md:max-lg:items-center md:max-lg:justify-center md:max-lg:p-12">
      <section className="login-brand-bg hidden flex-[1.1] flex-col justify-between gap-10 px-14 py-12 text-[#F4F4F1] lg:flex">
        <Logo />
        <div className="flex flex-col gap-4">
          <h2 className="m-0 max-w-[560px] font-display text-[44px] leading-[1.12] font-bold">Гости уже выбирают, куда пойти сегодня</h2>
          <p className="m-0 max-w-[440px] text-base leading-relaxed text-[#C9C9CF]">Меню, события, отзывы и выплаты — всё в одном кабинете.</p>
        </div>
      </section>
      <main className="flex flex-1 flex-col items-center justify-start gap-7 bg-bg px-5 pt-14 pb-7 md:max-lg:w-[520px] md:max-lg:flex-none md:max-lg:rounded-[28px] md:max-lg:px-12 md:max-lg:pt-11 md:max-lg:shadow-[0_30px_80px_rgb(0_0_0/0.45)] md:justify-center lg:p-12">
        <div className="flex w-full max-w-[420px] flex-col gap-6 md:gap-7">
          <div className="lg:hidden">
            <Logo />
          </div>
          {children}
        </div>
        <span className="text-xs text-muted">© 2026 Shot</span>
      </main>
    </div>
  );
}

function Title({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="m-0 font-display text-[26px] font-bold md:text-[30px]">{title}</h1>
      {sub && <span className="text-[15px] leading-relaxed text-muted">{sub}</span>}
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="cursor-pointer self-start text-sm font-bold text-muted">
      ← Назад
    </button>
  );
}
