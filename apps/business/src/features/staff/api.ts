import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgStaffDetail, OrgStaffInput, OrgStaffMember, OrgStaffWithPassword } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const keys = {
  all: (venueId?: string) => ['staff', venueId] as const,
  detail: (venueId: string | undefined, id: string) => ['staff', venueId, id] as const,
};

export const useStaff = () => {
  const venueId = useSession().venue?.id;
  return useQuery({ queryKey: keys.all(venueId), queryFn: () => api<OrgStaffMember[]>('/org/staff') });
};

export const useStaffMember = (id: string | undefined) => {
  const venueId = useSession().venue?.id;
  return useQuery({
    queryKey: keys.detail(venueId, id ?? ''),
    queryFn: () => api<OrgStaffDetail>(`/org/staff/${id}`),
    enabled: Boolean(id),
  });
};

export function useStaffMutations() {
  const qc = useQueryClient();
  const venueId = useSession().venue?.id;
  const refresh = () => qc.invalidateQueries({ queryKey: keys.all(venueId) });

  return {
    create: useMutation({ mutationFn: (input: OrgStaffInput) => post<OrgStaffWithPassword>('/org/staff', input), onSettled: refresh }),
    update: useMutation({
      mutationFn: ({ id, ...input }: Partial<OrgStaffInput> & { id: string }) =>
        api<OrgStaffMember>(`/org/staff/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
      onSettled: refresh,
    }),
    reset: useMutation({ mutationFn: (id: string) => post<OrgStaffWithPassword>(`/org/staff/${id}/reset-password`), onSettled: refresh }),
    setDisabled: useMutation({
      mutationFn: ({ id, disabled }: { id: string; disabled: boolean }) => post<OrgStaffMember>(`/org/staff/${id}/${disabled ? 'disable' : 'enable'}`),
      onSettled: refresh,
    }),
  };
}
