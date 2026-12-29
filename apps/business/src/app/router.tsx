import type { ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { AppShell } from '@/layout/AppShell';
import { LoginPage } from '@/pages/LoginPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { GiftsPage } from '@/pages/GiftsPage';
import { MenuPage } from '@/pages/MenuPage';
import { StaffPage } from '@/pages/StaffPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { EventsPage } from '@/pages/EventsPage';
import { ReviewsPage } from '@/pages/ReviewsPage';
import { PostsPage } from '@/pages/PostsPage';
import { FinancePage } from '@/pages/FinancePage';
import { BookingsPage } from '@/pages/BookingsPage';
import { TariffPage } from '@/pages/TariffPage';
import { JoinPage } from '@/pages/JoinPage';
import { StaffDetailPage } from '@/pages/StaffDetailPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { SessionProvider, useSession } from './session';
import { NAV } from './nav';

function RequireAuth() {
  const { status, session } = useSession();
  if (status === 'loading') return <div className="min-h-dvh bg-bg" />;
  if (!session || session.member.mustChangePassword) return <Navigate to="/login" replace />;
  return <Outlet />;
}

/** Раздел недоступен роли — уводим на «Обзор» (пункт и так скрыт в меню) */
function RequirePermission({ path, children }: { path: string; children: ReactNode }) {
  const { can } = useSession();
  const permission = NAV.find((n) => n.to === path)?.permission;
  if (permission && !can(permission)) return <Navigate to="/" replace />;
  return children;
}

function Root() {
  return (
    <SessionProvider>
      <Outlet />
    </SessionProvider>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/join', element: <JoinPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'gifts', element: <RequirePermission path="/gifts"><GiftsPage /></RequirePermission> },
              { path: 'menu', element: <RequirePermission path="/menu"><MenuPage /></RequirePermission> },
              { path: 'posts', element: <RequirePermission path="/posts"><PostsPage /></RequirePermission> },
              { path: 'reviews', element: <RequirePermission path="/reviews"><ReviewsPage /></RequirePermission> },
              { path: 'finance', element: <RequirePermission path="/finance"><FinancePage /></RequirePermission> },
              { path: 'tariff', element: <RequirePermission path="/finance"><TariffPage /></RequirePermission> },
              { path: 'bookings', element: <RequirePermission path="/bookings"><BookingsPage /></RequirePermission> },
              { path: 'events', element: <RequirePermission path="/events"><EventsPage /></RequirePermission> },
              { path: 'profile', element: <RequirePermission path="/profile"><ProfilePage /></RequirePermission> },
              { path: 'staff', element: <RequirePermission path="/staff"><StaffPage /></RequirePermission> },
              { path: 'staff/:id', element: <RequirePermission path="/staff"><StaffDetailPage /></RequirePermission> },
              ...NAV.filter((n) => !['/', '/gifts', '/menu', '/staff', '/profile', '/events', '/reviews', '/posts', '/finance', '/bookings'].includes(n.to)).map((n) => ({
                path: n.to.slice(1),
                element: (
                  <RequirePermission path={n.to}>
                    <PlaceholderPage title={n.label} />
                  </RequirePermission>
                ),
              })),
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
