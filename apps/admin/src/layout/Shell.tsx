import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { cn, useTheme } from '@shot/ui';
import { STAFF_ROLE_LABEL, type AdminApplicationList } from '@shot/shared';
import { useSession } from '@/app/session';
import { Icon, type IconName } from '@/components/Icon';
import { api } from '@/lib/api';
import { Logo } from './Logo';

export const NAV: { to: string; label: string; icon: IconName; ready?: boolean }[] = [
  { to: '/', label: 'Обзор', icon: 'overview', ready: true },
  { to: '/applications', label: 'Заявки заведений', icon: 'requests', ready: true },
  { to: '/venues', label: 'Заведения', icon: 'venues', ready: true },
  { to: '/users', label: 'Пользователи', icon: 'users', ready: true },
  { to: '/moderation', label: 'Модерация', icon: 'moderation', ready: true },
  { to: '/money', label: 'Деньги', icon: 'money', ready: true },
  { to: '/promotion', label: 'Продвижение', icon: 'promo', ready: true },
  { to: '/push', label: 'Рассылки', icon: 'push', ready: true },
  { to: '/rating', label: 'Рейтинг и задания', icon: 'rating', ready: true },
  { to: '/codes', label: 'Промокоды', icon: 'codes', ready: true },
  { to: '/team', label: 'Команда Shot', icon: 'team', ready: true },
  { to: '/settings', label: 'Настройки', icon: 'settings', ready: true },
];

const ENV = (import.meta.env.MODE === 'production' ? 'prod' : 'dev') as 'prod' | 'dev';

/** Каркас админки (макет Admin*): сайдбар 248px, на планшете — полоса иконок 76px */
export function Shell() {
  // счётчик новых заявок в меню
  const { data } = useQuery({ queryKey: ['applications', 'new'], queryFn: () => api<AdminApplicationList>('/admin/applications?tab=new'), refetchInterval: 60_000 });
  const badge: Record<string, number | undefined> = { '/applications': data?.tabs.new || undefined };

  return (
    <div className="flex min-h-dvh bg-bg text-text">
      <aside className="sticky top-0 z-20 flex h-dvh w-19 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-side px-3 py-5 lg:w-62 lg:px-4">
        <div className="flex justify-center px-1 py-1 lg:justify-start lg:px-2">
          <span className="lg:hidden">
            <Logo withText={false} />
          </span>
          <span className="hidden lg:inline">
            <Logo />
          </span>
        </div>
        <nav aria-label="Разделы админки" className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              title={n.label}
              aria-label={n.label}
              className={({ isActive }) =>
                cn(
                  'relative flex h-[38px] items-center justify-center gap-3 rounded-xl text-sm font-semibold no-underline lg:justify-start lg:px-3',
                  isActive ? 'bg-acc-soft text-acc-ink' : 'text-muted hover:bg-panel-2 hover:text-text',
                )
              }
            >
              <Icon name={n.icon} className="shrink-0" />
              <span className="hidden flex-1 lg:inline">{n.label}</span>
              {badge[n.to] && (
                <span className="absolute top-1 right-1 rounded-lg bg-acc-soft px-[7px] py-0.5 text-[11px] font-bold text-acc-ink lg:static">{badge[n.to]}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className={cn('mt-auto flex items-center justify-center gap-2.5 rounded-[14px] py-3 lg:justify-start lg:px-3', ENV === 'prod' ? 'bg-bad-bg' : 'bg-warn-bg')}>
          <span className={cn('size-2.5 shrink-0 rounded-full', ENV === 'prod' ? 'bg-bad shadow-[0_0_0_4px_var(--bad-bg)]' : 'bg-warn')} />
          <span className="hidden flex-col gap-px lg:flex">
            <b className="text-[13px]">{ENV === 'prod' ? 'Продакшн' : 'Разработка'}</b>
            <span className="text-xs text-muted">{ENV === 'prod' ? 'admin.shot-app.ru · VPN' : location.host}</span>
          </span>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-side px-6 py-3.5 lg:px-8">
          <label className="flex h-[42px] w-[360px] max-w-full items-center gap-2.5 rounded-xl border border-line bg-input px-3 text-sm text-muted lg:w-[440px]">
            <Icon name="search" size={18} />
            <input disabled placeholder="Поиск: телефон, @ник, ИНН, ID платежа — скоро" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
          </label>
          <span className="flex-1" />
          <MeMenu />
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-5 p-6 lg:px-8 lg:pt-7 lg:pb-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function MeMenu() {
  const { me, signOut } = useSession();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!me) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex cursor-pointer items-center gap-2.5 text-left" aria-haspopup="menu" aria-expanded={open}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#E0407B] font-extrabold text-white">{me.name.charAt(0)}</span>
        <span className="hidden flex-col gap-px lg:flex">
          <b className="text-[13px]">{me.name}</b>
          <span className="text-xs text-muted">{STAFF_ROLE_LABEL[me.role]}</span>
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute top-[calc(100%+8px)] right-0 z-30 flex w-64 flex-col gap-0.5 rounded-2xl border border-line bg-panel p-2 shadow-[0_18px_50px_rgb(0_0_0/0.35)]">
          <span className="px-2.5 pt-2 pb-2 text-xs text-muted">{me.email}</span>
          <button type="button" onClick={toggle} className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm font-semibold hover:bg-panel-2">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          </button>
          <button type="button" onClick={() => void signOut()} className="flex h-10 cursor-pointer items-center rounded-xl px-2.5 text-sm font-bold text-bad hover:bg-panel-2">
            Выйти
          </button>
        </div>
      )}
    </div>
  );
}
