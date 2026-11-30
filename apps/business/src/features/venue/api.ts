import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgVenuePatch, OrgVenueProfile } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const key = (venueId?: string) => ['venue', venueId] as const;

export const useVenueProfile = () => {
  const venueId = useSession().venue?.id;
  return useQuery({ queryKey: key(venueId), queryFn: () => api<OrgVenueProfile>('/org/venue') });
};

export function useVenueMutations() {
  const qc = useQueryClient();
  const { venue, reload } = useSession();
  const set = (p: OrgVenueProfile) => qc.setQueryData(key(venue?.id), p);

  return {
    update: useMutation({
      mutationFn: (patch: OrgVenuePatch) => api<OrgVenueProfile>('/org/venue', { method: 'PATCH', body: JSON.stringify(patch) }),
      onSuccess: (p, patch) => {
        set(p);
        // название и логотип видны в сайдбаре
        if (patch.name !== undefined || patch.logoKey !== undefined) void reload();
      },
    }),
    addPhoto: useMutation({ mutationFn: (k: string) => post<OrgVenueProfile>('/org/venue/photos', { key: k }), onSuccess: set }),
    removePhoto: useMutation({ mutationFn: (id: string) => api<OrgVenueProfile>(`/org/venue/photos/${id}`, { method: 'DELETE' }), onSuccess: set }),
  };
}
