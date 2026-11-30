import type { ReactNode } from 'react';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';
import { useShell } from './shell';
import { UserMenu } from './UserMenu';

/**
 * Шапка страницы: [бургер] название заведения + заголовок · действия · аватар.
 * mobileActions — отдельной строкой под шапкой на телефоне (например, период на всю ширину).
 */
export function PageHeader({ title, actions, mobileActions }: { title: string; actions?: ReactNode; mobileActions?: ReactNode }) {
  const { venue } = useSession();
  const { openDrawer } = useShell();
  return (
    <>
      <header className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Открыть меню"
          onClick={openDrawer}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-line bg-panel md:hidden"
        >
          <Icon name="burger" size={22} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[13px] text-muted">{venue?.name}</span>
          <h1 className="m-0 font-display text-[22px] font-bold md:text-[28px]">{title}</h1>
        </div>
        {actions && <div className="hidden items-center gap-2 md:flex">{actions}</div>}
        <UserMenu />
      </header>
      {mobileActions && <div className="md:hidden">{mobileActions}</div>}
    </>
  );
}
