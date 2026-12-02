import { useState, type FormEvent } from 'react';
import { Button, Field, useToast } from '@shot/ui';
import { useSession } from '@/app/session';
import { Logo } from '@/layout/Logo';
import { errorText, post } from '@/lib/api';

/** После временного пароля — сразу свой, без этого в админку не пускаем */
export function ChangePasswordPage() {
  const toast = useToast();
  const { me, reload, signOut } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    post('/admin/auth/password', { currentPassword: current, newPassword: next })
      .then(() => (toast.success('Пароль сохранён'), reload()))
      .catch((err: unknown) => toast.error(errorText(err)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-text">
      <form onSubmit={submit} className="flex w-full max-w-[440px] flex-col gap-5 rounded-[18px] border border-line bg-panel p-6 md:p-8" noValidate>
        <Logo />
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 font-display text-[26px] font-bold">Придумайте пароль</h1>
          <span className="text-sm text-muted">{me?.name}, вы вошли по временному паролю. Новый — минимум 12 символов.</span>
        </div>
        <Field label="Временный пароль" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label="Новый пароль" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <Field label="Повторите пароль" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} error={repeat && repeat !== next ? 'Пароли не совпадают' : undefined} />
        <Button type="submit" size="lg" block disabled={busy || next.length < 12 || next !== repeat || !current}>
          Сохранить
        </Button>
        <button type="button" onClick={() => void signOut()} className="cursor-pointer self-start text-[13px] font-bold text-muted">
          Выйти
        </button>
      </form>
    </div>
  );
}
