import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useSession } from '@/app/session';
import { useTheme } from '@/app/theme';
import { Icon } from '@/components/Icon';
import { Logo } from './Logo';
import { ShellContext } from './shell';
import { SideNav } from './SideNav';
import { VenueSwitcher } from './VenueSwitcher';

/**
 * Каркас кабинета.
 * ≥1024px — полный сайдбар 248px; 768–1023px — полоса иконок 76px; <768px — шторка по бургеру.
 */
export function AppShell() {
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  useEffect(() => setDrawer(false), [location.pathname]);

  return (
    <ShellContext.Provider value={{ openDrawer: () => setDrawer(true) }}>
      <div className="relative flex min-h-dvh bg-bg text-text">
        {/* Десктоп */}
        <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col gap-5 border-r border-line bg-side px-4 py-5 lg:flex">
          <div className="px-2"><Logo /></div>
          <VenueSwitcher />
          <SideNav />
          <SideFooter />
        </aside>
        {/* Планшет */}
        <aside className="sticky top-0 hidden h-dvh w-19 shrink-0 flex-col items-stretch gap-5 border-r border-line bg-side px-3 py-5 md:flex lg:hidden">
          <div className="flex justify-center"><Logo withText={false} /></div>
          <VenueSwitcher compact />
          <SideNav compact />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:gap-5 md:p-6 lg:p-8">
          <Outlet />
        </main>

        {/* Телефон: шторка */}
        {drawer && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/55" onClick={() => setDrawer(false)} />
            <aside aria-label="Меню кабинета" className="absolute inset-y-0 left-0 flex w-78 max-w-[85vw] flex-col gap-4 overflow-y-auto border-r border-line bg-side px-3.5 py-4 shadow-2xl">
              <div className="flex items-center gap-2.5">
                <span className="flex-1"><Logo /></span>
                <button type="button" aria-label="Закрыть меню" onClick={() => setDrawer(false)} className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-panel">
                  <Icon name="close" />
                </button>
              </div>
              <VenueSwitcher />
              <SideNav onNavigate={() => setDrawer(false)} />
              <SideFooter />
            </aside>
          </div>
        )}
      </div>
    </ShellContext.Provider>
  );
}

function SideFooter() {
  const { session, venue, signOut } = useSession();
  const { theme, toggle } = useTheme();
  if (!session) return null;
  return (
    <div className="mt-auto flex flex-col gap-2">
      <button type="button" onClick={toggle} className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-panel-2 hover:text-text">
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
      </button>
      <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-input p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel-2 font-bold">{session.member.name[0]}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate text-sm">{session.member.name}</b>
          <span className="truncate text-xs text-muted">{session.member.login}{venue?.role === 'owner' ? ' · Владелец' : ''}</span>
        </span>
        <button type="button" onClick={signOut} className="cursor-pointer text-[13px] font-bold text-hot">Выйти</button>
      </div>
    </div>
  );
}
