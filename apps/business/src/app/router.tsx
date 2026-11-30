import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { AppShell } from '@/layout/AppShell';
import { LoginPage } from '@/pages/LoginPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { GiftsPage } from '@/pages/GiftsPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { SessionProvider, useSession } from './session';
import { NAV } from './nav';

function RequireAuth() {
  const { status, session } = useSession();
  if (status === 'loading') return <div className="min-h-dvh bg-bg" />;
  if (!session || session.member.mustChangePassword) return <Navigate to="/login" replace />;
  return <Outlet />;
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
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'gifts', element: <GiftsPage /> },
              ...NAV.filter((n) => n.to !== '/' && n.to !== '/gifts').map((n) => ({
                path: n.to.slice(1),
                element: <PlaceholderPage title={n.label} />,
              })),
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
