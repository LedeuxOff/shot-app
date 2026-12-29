import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProMethod, ProPeriod, TariffView } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const key = (v?: string) => ['tariff', v] as const;

export const useTariff = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: key(v), queryFn: () => api<TariffView>('/org/subscription') });
};

/** Все действия с подпиской возвращают свежий тариф; тариф в сессии (бейдж Pro) обновляем перезапросом */
export const useTariffAction = <A,>(fn: (a: A) => Promise<TariffView>) => {
  const { venue, reload } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (t) => {
      qc.setQueryData(key(venue?.id), t);
      void qc.invalidateQueries({ queryKey: ['bookings', venue?.id] });
      if ((t.plan === 'pro') !== (venue?.plan === 'pro')) void reload().catch(() => undefined);
    },
  });
};

export const startPro = (b: { period: ProPeriod; method: ProMethod }) => post<TariffView>('/org/subscription', b);
export const setAutoRenew = (on: boolean) => post<TariffView>('/org/subscription/auto-renew', { on });
export const setNextPeriod = (period: ProPeriod) => post<TariffView>('/org/subscription/period', { period });
export const changeCard = () => post<TariffView>('/org/subscription/card');

export const redeemPromo = (code: string) => post<{ until: string; months: number }>('/org/promo', { code });
