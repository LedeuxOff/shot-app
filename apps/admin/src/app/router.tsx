import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { Shell, NAV } from '@/layout/Shell';
import { LoginPage } from '@/pages/LoginPage';
import { ApplicationsPage } from '@/pages/ApplicationsPage';
import { ApplicationPage } from '@/pages/ApplicationPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { VenuesPage } from '@/pages/VenuesPage';
import { VenuePage } from '@/pages/VenuePage';
import { UsersPage } from '@/pages/UsersPage';
import { UserPage } from '@/pages/UserPage';
import { ModerationPage } from '@/pages/ModerationPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { CodesPage } from '@/pages/CodesPage';
import { RatingPage } from '@/pages/RatingPage';
import { PromotionPage } from '@/pages/PromotionPage';
import { PushPage } from '@/pages/PushPage';
import { MoneyPage } from '@/pages/MoneyPage';
import { TeamPage } from '@/pages/TeamPage';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { SessionProvider, useSession } from './session';

function RequireAuth() {
  const { status, me } = useSession();
  if (status === 'loading') return <div className="min-h-dvh bg-bg" />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.mustChangePassword) return <ChangePasswordPage />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: (
      <SessionProvider>
        <Outlet />
      </SessionProvider>
    ),
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <Shell />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'applications', element: <ApplicationsPage /> },
              { path: 'applications/:id', element: <ApplicationPage /> },
              { path: 'settings', element: <SettingsPage /> },
              { path: 'venues', element: <VenuesPage /> },
              { path: 'venues/:id', element: <VenuePage /> },
              { path: 'users', element: <UsersPage /> },
              { path: 'users/:id', element: <UserPage /> },
              { path: 'moderation', element: <ModerationPage /> },
              { path: 'money', element: <MoneyPage /> },
              { path: 'codes', element: <CodesPage /> },
              { path: 'rating', element: <RatingPage /> },
              { path: 'promotion', element: <PromotionPage /> },
              { path: 'push', element: <PushPage /> },
              { path: 'team', element: <TeamPage /> },
              ...NAV.filter((n) => n.to !== '/' && !n.ready).map((n) => ({ path: n.to.slice(1), element: <PlaceholderPage title={n.label} /> })),
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
