import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { Button, CodeInput, Field, useToast, QrCode } from '@shot/ui';
import type { AdminLoginResponse } from '@shot/shared';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';
import { Logo } from '@/layout/Logo';
import { errorText, post } from '@/lib/api';

/** Вход команды Shot: почта и пароль → код из приложения-аутентификатора (при первом входе — привязка) */
export function LoginPage() {
  const toast = useToast();
  const { status, me, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<Exclude<AdminLoginResponse, { status: 'ok' }> | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'loading') return <div className="min-h-dvh bg-bg" />;
  if (me) return <Navigate to="/" replace />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(errorText(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<AdminLoginResponse>('/admin/auth/login', { email, password });
      // Локально без 2FA (ADMIN_2FA=off) — сразу внутрь
      if (r.status === 'ok') await signIn(r.accessToken);
      else setChallenge(r);
    });
  };
  const verify = (c: string) =>
    void run(async () => {
      if (!challenge) return;
      const r = await post<{ accessToken: string }>('/admin/auth/totp', { challengeId: challenge.challengeId, code: c });
      await signIn(r.accessToken);
    });

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-4 py-10 text-text">
      <div className="flex w-full max-w-[440px] flex-col gap-6 rounded-[18px] border border-line bg-panel p-6 md:p-8">
        <Logo />
        {!challenge ? (
          <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-1.5">
              <h1 className="m-0 font-display text-[26px] font-bold">Вход для команды</h1>
              <span className="text-sm text-muted">Рабочая почта Shot и пароль</span>
            </div>
            <Field label="Почта" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@shot-app.ru" autoFocus />
            <Field label="Пароль" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" size="lg" block disabled={busy || !email || !password}>
              {busy ? 'Проверяем…' : 'Продолжить'}
            </Button>
          </form>
        ) : (
          <div className="flex flex-col gap-5">
            {challenge.status === 'enroll' ? (
              <div className="flex flex-col gap-3">
                <h1 className="m-0 font-display text-[26px] font-bold">Подключите 2FA</h1>
                <span className="text-sm leading-[1.5] text-muted">Первый вход: отсканируйте код в приложении-аутентификаторе (Яндекс Ключ, Google Authenticator).</span>
                <div className="flex justify-center rounded-2xl border border-line bg-panel-2 p-4">
                  <QrCode value={challenge.otpauthUrl} label="QR-код для подключения аутентификатора" />
                </div>
                <span className="text-[13px] text-muted">Не сканируется? Выберите «Ввести ключ вручную» и вставьте:</span>
                <span className="rounded-xl border border-dashed border-acc-ink bg-acc-soft px-3.5 py-3 text-center font-mono text-[15px] tracking-[0.12em] break-all select-all">
                  {challenge.secret.match(/.{1,4}/g)?.join(' ')}
                </span>
                <a href={challenge.otpauthUrl} className="text-[13px] font-bold text-acc-ink no-underline">
                  Открыть в приложении на этом устройстве
                </a>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <h1 className="m-0 font-display text-[26px] font-bold">Код из приложения</h1>
                <span className="text-sm text-muted">Откройте приложение-аутентификатор и введите 6 цифр для Shot Admin</span>
              </div>
            )}
            <CodeInput label="Код из аутентификатора" value={code} onChange={setCode} onComplete={verify} disabled={busy} autoFocus />
            <Button size="lg" block disabled={busy || code.length !== 6} onClick={() => verify(code)}>
              {busy ? 'Проверяем…' : 'Войти'}
            </Button>
            <span className="text-[13px] text-muted">Нет доступа к аутентификатору? Обратитесь к суперадмину.</span>
          </div>
        )}
        <div className="flex items-center gap-2.5 rounded-xl bg-panel-2 px-3.5 py-3 text-[13px] leading-[1.45] text-muted">
          <Icon name="shield" size={18} className="shrink-0" />
          <span>Доступ только из сети Shot (VPN). Все входы и действия записываются в журнал.</span>
        </div>
      </div>
    </div>
  );
}
