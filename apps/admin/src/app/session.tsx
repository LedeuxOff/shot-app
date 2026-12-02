import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminMe } from '@shot/shared';
import { api, post, refreshAccess, setAccessToken } from '@/lib/api';

type Status = 'loading' | 'guest' | 'ready';

interface Ctx {
  status: Status;
  me: AdminMe | null;
  signIn: (accessToken: string) => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
}

const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<AdminMe | null>(null);

  const load = useCallback(async () => {
    setMe(await api<AdminMe>('/admin/auth/me'));
    setStatus('ready');
  }, []);

  useEffect(() => {
    void (async () => {
      if (await refreshAccess()) {
        try {
          return await load();
        } catch {
          /* гость */
        }
      }
      setStatus('guest');
    })();
  }, [load]);

  const value = useMemo<Ctx>(
    () => ({
      status,
      me,
      reload: load,
      signIn: async (token) => {
        setAccessToken(token);
        await load();
      },
      signOut: async () => {
        await post('/admin/auth/logout').catch(() => undefined);
        setAccessToken(null);
        setMe(null);
        setStatus('guest');
        qc.clear();
      },
    }),
    [status, me, load, qc],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error('useSession outside SessionProvider');
  return c;
}
