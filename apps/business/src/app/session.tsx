import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  VENUE_ROLE_PERMISSIONS,
  type OrgMe,
  type OrgMeVenue,
  type OrgTokenResponse,
  type VenuePermission,
  type VenuePlan,
  type VenueRestriction,
  type VenueRole,
} from '@shot/shared';
import { api, post, refreshAccess, setAccessToken } from '@/lib/api';

/**
 * Сессия кабинета. Access-токен выписан на одно заведение (venueId + роль),
 * переключение в сайдбаре берёт новый токен. Владелец сети видит все свои заведения.
 */
export interface SessionVenue {
  id: string;
  name: string;
  initial: string;
  role: VenueRole;
  plan: VenuePlan;
  now: string;
  color: string;
  logoUrl: string | null;
  loginSuffix: string | null;
  restriction: VenueRestriction | null;
}

/** API ответило «заведение заблокировано» — перечитать профиль, чтобы показать экран блокировки */
export const VENUE_BANNED_EVENT = 'shot:venue-banned';

export interface Session {
  member: { id: string; name: string; login: string; mustChangePassword: boolean };
  venues: SessionVenue[];
}

type Status = 'loading' | 'guest' | 'ready';

interface SessionCtx {
  status: Status;
  session: Session | null;
  venue: SessionVenue | null;
  setVenueId: (id: string) => Promise<void>;
  can: (permission: VenuePermission) => boolean;
  /** После успешного входа: сохранить токен и загрузить профиль */
  signIn: (accessToken: string) => Promise<Session>;
  signOut: () => Promise<void>;
  reload: () => Promise<Session>;
}

const VENUE_KEY = 'shot-venue';
export const lastVenueId = (): string | undefined => {
  try {
    return localStorage.getItem(VENUE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};
const rememberVenue = (id: string) => {
  try {
    localStorage.setItem(VENUE_KEY, id);
  } catch {
    /* приватный режим */
  }
};

const COLORS = ['#D4FF3A', '#7A3CFF', '#FF6A2B', '#2BD9FF', '#FF3A8C'];
const colorFor = (id: string) => COLORS[[...id].reduce((h, c) => h + c.charCodeAt(0), 0) % COLORS.length] ?? COLORS[0]!;

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

const toVenue = (v: OrgMeVenue): SessionVenue => ({
  id: v.id,
  name: v.name,
  initial: v.name.trim().charAt(0).toUpperCase(),
  role: v.role,
  plan: v.plan,
  now: v.guestsNow ? `${v.guestsNow} ${plural(v.guestsNow, 'гость', 'гостя', 'гостей')} сейчас` : 'сейчас нет гостей',
  color: colorFor(v.id),
  logoUrl: v.logoUrl,
  loginSuffix: v.loginSuffix,
  restriction: v.restriction,
});

const toSession = (me: OrgMe): Session => ({ member: { ...me.account }, venues: me.venues.map(toVenue) });

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [venueId, setVenue] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const me = await api<OrgMe>('/org/me');
    const s = toSession(me);
    setSession(s);
    setVenue(me.venueId);
    rememberVenue(me.venueId);
    setStatus('ready');
    return s;
  }, []);

  // Восстановление сессии по refresh-cookie при открытии кабинета
  useEffect(() => {
    void (async () => {
      if (await refreshAccess()) {
        try {
          await reload();
          return;
        } catch {
          /* упадём в гостя */
        }
      }
      setStatus('guest');
    })();
  }, [reload]);

  useEffect(() => {
    const onBanned = () => void reload().catch(() => undefined);
    window.addEventListener(VENUE_BANNED_EVENT, onBanned);
    return () => window.removeEventListener(VENUE_BANNED_EVENT, onBanned);
  }, [reload]);

  const value = useMemo<SessionCtx>(() => {
    const venue = session?.venues.find((v) => v.id === venueId) ?? session?.venues[0] ?? null;
    return {
      status,
      session,
      venue,
      reload,
      setVenueId: async (id) => {
        if (id === venue?.id) return;
        const { accessToken } = await post<OrgTokenResponse>('/org/auth/venue', { venueId: id });
        setAccessToken(accessToken);
        rememberVenue(id);
        setVenue(id);
        queryClient.clear();
      },
      can: (p) => (venue ? VENUE_ROLE_PERMISSIONS[venue.role].includes(p) : false),
      signIn: async (accessToken) => {
        setAccessToken(accessToken);
        return reload();
      },
      signOut: async () => {
        await post('/org/auth/logout').catch(() => undefined);
        setAccessToken(null);
        setSession(null);
        setStatus('guest');
        queryClient.clear();
      },
    };
  }, [status, session, venueId, reload, queryClient]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
