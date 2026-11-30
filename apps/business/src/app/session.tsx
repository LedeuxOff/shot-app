import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { VENUE_ROLE_PERMISSIONS, type VenuePermission, type VenueRole, type VenuePlan } from '@shot/shared';

/**
 * Сессия сотрудника. После входа по логину токен несёт venueId, memberId и role.
 * Владелец сети видит несколько заведений — для каждого свой членский профиль.
 */
export interface SessionVenue {
  id: string;
  name: string;
  initial: string;
  role: VenueRole;
  plan: VenuePlan;
  now: string;
  color: string;
}

export interface Session {
  member: { id: string; name: string; login: string };
  venues: SessionVenue[];
}

interface SessionCtx {
  session: Session | null;
  venue: SessionVenue | null;
  setVenueId: (id: string) => void;
  can: (permission: VenuePermission) => boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
}

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  // TODO: восстанавливать сессию по refresh-токену (POST /org/auth/refresh)
  const [session, setSession] = useState<Session | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);

  const value = useMemo<SessionCtx>(() => {
    const venue = session?.venues.find((v) => v.id === venueId) ?? session?.venues[0] ?? null;
    return {
      session,
      venue,
      setVenueId,
      can: (p) => (venue ? VENUE_ROLE_PERMISSIONS[venue.role].includes(p) : false),
      signIn: (s) => {
        setSession(s);
        setVenueId(s.venues[0]?.id ?? null);
      },
      signOut: () => setSession(null),
    };
  }, [session, venueId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
