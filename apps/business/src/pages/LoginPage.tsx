import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button, Field } from '@shot/ui';
import { useSession } from '@/app/session';
import { Logo } from '@/layout/Logo';
import { MOCK_SESSION } from '@/mocks/data';

type Step = 'login' | 'code' | 'forgot';

export function LoginPage() {
  const [step, setStep] = useState<Step>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const { signIn } = useSession();
  const navigate = useNavigate();

  const submitLogin = (e: FormEvent) => {
    e.preventDefault();
    // TODO: POST /org/auth/login → если роль owner, сервер требует SMS-код
    setStep('code');
  };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    signIn(MOCK_SESSION);
    navigate('/', { replace: true });
  };

  return (
    <div className="flex min-h-dvh bg-bg text-text">
      <section className="hidden flex-[1.1] flex-col justify-between gap-10 bg-[radial-gradient(circle_at_18%_22%,rgb(255_106_43/0.55)_0,transparent_42%),radial-gradient(circle_at_80%_70%,rgb(122_60_255/0.6)_0,transparent_48%),#0E0A14] p-14 text-[#F4F4F1] lg:flex">
        <Logo />
        <div className="flex flex-col gap-4">
          <h2 className="m-0 max-w-xl font-display text-[44px] leading-tight font-bold">Гости уже выбирают, куда пойти сегодня</h2>
          <p className="m-0 max-w-md text-base leading-relaxed text-[#C9C9CF]">Меню, события, отзывы и выплаты — всё в одном кабинете.</p>
        </div>
      </section>

      <main className="flex flex-1 flex-col items-center justify-center gap-7 px-5 py-12 md:px-12">
        <div className="flex w-full max-w-[420px] flex-col gap-7">
          <div className="lg:hidden"><Logo /></div>

          {step === 'login' && (
            <form onSubmit={submitLogin} className="flex flex-col gap-7">
              <div className="flex flex-col gap-2">
                <h1 className="m-0 font-display text-[26px] font-bold md:text-[30px]">Вход в кабинет</h1>
                <span className="text-[15px] text-muted">Для владельцев и сотрудников заведений</span>
              </div>
              <div className="flex flex-col gap-4">
                <Field label="Логин" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="nikita.polnoch" required />
                <Field label="Пароль" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setStep('forgot')} className="cursor-pointer self-end text-[13px] font-bold text-acc-ink">
                  Забыли пароль?
                </button>
                <Button type="submit" size="lg" block>Войти</Button>
              </div>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={submitCode} className="flex flex-col gap-6">
              <button type="button" onClick={() => setStep('login')} className="cursor-pointer self-start text-sm font-bold text-muted">← Назад</button>
              <div className="flex flex-col gap-2">
                <h1 className="m-0 font-display text-[26px] font-bold md:text-[30px]">Подтвердите вход</h1>
                <span className="text-[15px] text-muted">Вы владелец — поэтому вход подтверждается кодом из SMS.</span>
              </div>
              <Field label="Код из SMS" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
              <Button type="submit" size="lg" block disabled={code.length !== 6}>Подтвердить</Button>
            </form>
          )}

          {step === 'forgot' && (
            <div className="flex flex-col gap-5">
              <button type="button" onClick={() => setStep('login')} className="cursor-pointer self-start text-sm font-bold text-muted">← Назад</button>
              <h1 className="m-0 font-display text-[26px] font-bold">Восстановление пароля</h1>
              <p className="m-0 text-[15px] leading-relaxed text-muted">
                <b className="text-text">Владелец</b> — получите код на телефон, указанный при подключении.
                <br />
                <b className="text-text">Сотрудник</b> — пароль сбрасывает владелец в разделе «Сотрудники».
              </p>
              <Field label="Телефон владельца" type="tel" inputMode="tel" placeholder="+7" />
              <Button size="lg" block>Получить код</Button>
            </div>
          )}
        </div>
        <span className="text-xs text-muted">© 2026 Shot</span>
      </main>
    </div>
  );
}
