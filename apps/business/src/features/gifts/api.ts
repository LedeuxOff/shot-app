import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgGift, OrgGiftLookup, OrgGiftStats, OrgGiftTab, Page } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const REFRESH_MS = 30_000;

/** Ключи кеша включают заведение: при переключении данные не смешиваются */
export const giftKeys = {
  all: ['gifts'] as const,
  stats: (venueId?: string) => [...giftKeys.all, venueId, 'stats'] as const,
  list: (venueId: string | undefined, tab: OrgGiftTab, q: string) => [...giftKeys.all, venueId, 'list', tab, q] as const,
};

const useVenueId = () => useSession().venue?.id;

export const useGiftStats = () =>
  useQuery({ queryKey: giftKeys.stats(useVenueId()), queryFn: () => api<OrgGiftStats>('/org/gifts/stats'), refetchInterval: REFRESH_MS });

export const useGiftList = (tab: OrgGiftTab, q: string) =>
  useInfiniteQuery({
    queryKey: giftKeys.list(useVenueId(), tab, q),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ tab });
      if (q) params.set('q', q);
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<OrgGift>>(`/org/gifts?${params}`);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: REFRESH_MS,
  });

export const lookupGift = (body: OrgGiftLookup) => post<OrgGift>('/org/gifts/lookup', body);

export function useRedeemGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<OrgGift>(`/org/gifts/${id}/redeem`),
    onSettled: () => qc.invalidateQueries({ queryKey: giftKeys.all }),
  });
}
