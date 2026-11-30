import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventTab, OrgEvent, OrgEventInput, OrgEventList } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const keys = {
  all: (venueId?: string) => ['events', venueId] as const,
  list: (venueId: string | undefined, tab: EventTab) => ['events', venueId, tab] as const,
};

export const useEvents = (tab: EventTab) => {
  const venueId = useSession().venue?.id;
  return useQuery({ queryKey: keys.list(venueId, tab), queryFn: () => api<OrgEventList>(`/org/events?tab=${tab}`) });
};

export function useEventMutations() {
  const qc = useQueryClient();
  const venueId = useSession().venue?.id;
  const refresh = () => qc.invalidateQueries({ queryKey: keys.all(venueId) });
  return {
    save: useMutation({
      mutationFn: ({ id, ...input }: OrgEventInput & { id?: string }) =>
        id ? api<OrgEvent>(`/org/events/${id}`, { method: 'PUT', body: JSON.stringify(input) }) : post<OrgEvent>('/org/events', input),
      onSettled: refresh,
    }),
    cancel: useMutation({ mutationFn: (id: string) => post<OrgEvent>(`/org/events/${id}/cancel`), onSettled: refresh }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/org/events/${id}`, { method: 'DELETE' }), onSettled: refresh }),
  };
}
