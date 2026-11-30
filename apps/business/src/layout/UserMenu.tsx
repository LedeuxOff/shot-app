import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/app/session';
import { useTheme } from '@/app/theme';
import { Icon } from '@/components/Icon';
import { ROLE_LABEL } from './labels';

/** Аватар в шапке: профиль, тема, выход */
export function UserMenu() {
  const { session, venue, signOut } = useSession();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!session) return null;
  const { member } = session;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Профиль"
        onClick={() => setOpen((o) => !o)}
        className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-panel-2 font-bold"
      >
        {member.name.charAt(0)}
      </button>
      {open && (
        <div role="menu" className="absolute top-[calc(100%+8px)] right-0 z-30 flex w-72 flex-col gap-0.5 rounded-2xl border border-line bg-panel p-2 shadow-[0_18px_50px_rgb(0_0_0/0.35)]">
          <span className="flex flex-col gap-0.5 px-2.5 pt-2 pb-2.5">
            <b className="text-sm">{member.name}</b>
            <span className="text-xs text-muted">
              {member.login}
              {venue ? ` · ${ROLE_LABEL[venue.role]}` : ''}
            </span>
          </span>
          <span className="mx-1 mb-1 h-px bg-line" />
          <button type="button" role="menuitem" onClick={toggle} className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm font-semibold hover:bg-panel-2">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          </button>
          <button type="button" role="menuitem" onClick={() => void signOut()} className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm font-bold text-hot hover:bg-panel-2">
            Выйти
          </button>
        </div>
      )}
    </div>
  );
}
