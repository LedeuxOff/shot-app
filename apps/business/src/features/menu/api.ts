import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgMenu, OrgMenuItem, OrgMenuItemInput } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

export const menuKey = (venueId?: string) => ['menu', venueId] as const;

export const useMenu = () => {
  const venueId = useSession().venue?.id;
  return useQuery({ queryKey: menuKey(venueId), queryFn: () => api<OrgMenu>('/org/menu') });
};

/** Создание, правка и удаление с оптимистичным обновлением списка */
export function useMenuMutations() {
  const qc = useQueryClient();
  const key = menuKey(useSession().venue?.id);

  const patchCache = (fn: (items: OrgMenuItem[]) => OrgMenuItem[]) =>
    qc.setQueryData<OrgMenu>(key, (old) => (old ? { ...old, items: fn(old.items) } : old));
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: (input: OrgMenuItemInput) => post<OrgMenuItem>('/org/menu', input),
    onSuccess: (item) => patchCache((items) => [...items, item]),
    onSettled: refresh,
  });

  const update = useMutation({
    mutationFn: ({ id, ...input }: Partial<OrgMenuItemInput> & { id: string }) =>
      api<OrgMenuItem>(`/org/menu/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
    onMutate: async ({ id, ...input }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<OrgMenu>(key);
      patchCache((items) => items.map((i) => (i.id === id ? { ...i, ...input } : i)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/org/menu/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => patchCache((items) => items.filter((i) => i.id !== id)),
    onSettled: refresh,
  });

  return { create, update, remove };
}
