import { useQuery } from '@tanstack/react-query';
import { DEFAULT_PLATFORM_SETTINGS, type PlatformSettings } from '@shot/shared';
import { useSession } from '@/app/session';
import { api } from './api';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';
const FIVE_MIN = 5 * 60_000;

/** Условия текущего заведения (комиссия, HOT…) с учётом индивидуальных — меняются в админке Shot */
export function useVenueSettings(): PlatformSettings {
  const venueId = useSession().venue?.id;
  const { data } = useQuery({ queryKey: ['settings', venueId], queryFn: () => api<PlatformSettings>('/org/settings'), staleTime: FIVE_MIN, enabled: Boolean(venueId) });
  return data ?? DEFAULT_PLATFORM_SETTINGS;
}

/** Общие условия — для заявки на подключение, где входа ещё нет */
export function usePlatformSettings(): PlatformSettings {
  const { data } = useQuery({
    queryKey: ['settings', 'platform'],
    queryFn: async () => (await (await fetch(`${BASE}/settings/platform`)).json()) as PlatformSettings,
    staleTime: FIVE_MIN,
  });
  return data ?? DEFAULT_PLATFORM_SETTINGS;
}
