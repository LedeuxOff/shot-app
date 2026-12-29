import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BookingSettings, BookingSettingsView, FloorPlan, FloorPlanInput } from '@shot/shared';
import { api } from '@/lib/api';
import { useSession } from '@/app/session';

const keys = {
  floors: (v?: string) => ['bookings', v, 'floors'] as const,
  settings: (v?: string) => ['bookings', v, 'settings'] as const,
};

export const useFloors = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: keys.floors(v), queryFn: async () => (await api<{ floors: FloorPlan[] }>('/org/bookings/floors')).floors, staleTime: Infinity });
};

export const useSaveFloors = () => {
  const v = useSession().venue?.id;
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (floors: FloorPlanInput[]) =>
      (await api<{ floors: FloorPlan[] }>('/org/bookings/floors', { method: 'PUT', body: JSON.stringify({ floors }) })).floors,
    onSuccess: (floors) => {
      qc.setQueryData(keys.floors(v), floors);
      void qc.invalidateQueries({ queryKey: keys.settings(v) });
    },
  });
};

export const useBookingSettings = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: keys.settings(v), queryFn: () => api<BookingSettingsView>('/org/bookings/settings') });
};

export const useSaveBookingSettings = () => {
  const v = useSession().venue?.id;
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<BookingSettings>) => api<BookingSettingsView>('/org/bookings/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: (s) => qc.setQueryData(keys.settings(v), s),
  });
};
