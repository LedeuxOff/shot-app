import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { VenuePermission } from '@shot/shared';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';
import { ROLE_LABEL } from './labels';
import { Logo } from './Logo';
import { ShellContext } from './shell';
import { SideNav } from './SideNav';
import { VenueSwitcher } from './VenueSwitcher';
import { BannedScreen, BlockedBanner } from './Restriction';

/**
 * Каркас кабинета (макет Dashboard).
 * ≥1024px — сайдбар 248px; 768–1023px — полоса иконок 76px; <768px — шторка по бургеру.
 */
export function AppShell() {
  const { venue } = useSession();
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  useEffect(() => setDrawer(false), [location.pathname]);

  return (
    <ShellContext.Provider value={{ openDrawer: () => setDrawer(true) }}>
      <div className="relative flex min-h-dvh bg-bg text-text">
        <aside className="sticky top-0 z-20 hidden h-dvh w-62 shrink-0 flex-col gap-5 border-r border-line bg-side px-4 py-5 lg:flex">
          <div className="px-2 py-1">
            <Logo />
          </div>
          <VenueSwitcher />
          <SideNav />
          <ProCard />
        </aside>
        <aside className="sticky top-0 z-20 hidden h-dvh w-19 shrink-0 flex-col gap-5 border-r border-line bg-side px-3 py-5 md:flex lg:hidden">
          <div className="flex justify-center px-1 py-1">
            <Logo withText={false} />
          </div>
          <VenueSwitcher compact />
          <SideNav variant="compact" />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col gap-3.5 p-4 md:gap-5 md:p-6 lg:p-8">
          {venue?.restriction?.kind === 'blocked' && <BlockedBanner r={venue.restriction} />}
          {/* при смене заведения страница монтируется заново: сбрасываются формы и локальное состояние */}
          {venue?.restriction?.kind === 'banned' ? null : <Outlet key={venue?.id} />}
        </main>

        {drawer && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/55" onClick={() => setDrawer(false)} />
            <aside
              aria-label="Меню кабинета"
              className="absolute inset-y-0 left-0 flex w-78 max-w-[85vw] flex-col gap-[18px] overflow-y-auto border-r border-line bg-side px-3.5 pt-[18px] pb-5 shadow-[20px_0_60px_rgb(0_0_0/0.35)]"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex-1">
                  <Logo />
                </span>
                <button
                  type="button"
                  aria-label="Закрыть меню"
                  onClick={() => setDrawer(false)}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-panel"
                >
                  <Icon name="close" />
                </button>
              </div>
              <VenueSwitcher />
              <SideNav variant="drawer" onNavigate={() => setDrawer(false)} />
              <DrawerFooter />
            </aside>
          </div>
        )}
      </div>
      {venue?.restriction?.kind === 'banned' && <BannedScreen />}
    </ShellContext.Provider>
  );
}

function ProCard() {
  const { venue, can } = useSession();
  if (!venue) return null;
  const pro = venue.plan === 'pro';
  const body = (
    <>
      <span className="text-[13px] font-bold">{pro ? '✦ Shot Pro активен' : 'Базовый тариф'}</span>
      <span className="text-xs text-muted">{pro ? 'Конструктор зала, продвижение и анимации' : 'Подключите Pro — комиссия ниже, выплаты каждый день'}</span>
    </>
  );
  // тарифом управляет владелец
  if (!can(VenuePermission.Finance)) return pro ? <div className="mt-auto flex flex-col gap-1 rounded-[14px] bg-acc-soft p-3.5">{body}</div> : null;
  return (
    <Link to="/tariff" className="mt-auto flex flex-col gap-1 rounded-[14px] bg-acc-soft p-3.5 text-text no-underline hover:brightness-95">
      {body}
    </Link>
  );
}

function DrawerFooter() {
  const { session, venue, signOut } = useSession();
  if (!session) return null;
  return (
    <div className="mt-auto flex items-center gap-2.5 rounded-[14px] border border-line bg-input p-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-panel-2 font-bold">{session.member.name.charAt(0)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <b className="truncate text-sm">{session.member.name}</b>
        <span className="truncate text-xs text-muted">
          {session.member.login}
          {venue ? ` · ${ROLE_LABEL[venue.role]}` : ''}
        </span>
      </span>
      <button type="button" onClick={() => void signOut()} className="cursor-pointer text-[13px] font-bold text-hot">
        Выйти
      </button>
    </div>
  );
}
