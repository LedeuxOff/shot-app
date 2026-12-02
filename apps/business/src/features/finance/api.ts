import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FinanceDocument, FinancePayout, FinanceRequisites, FinanceSummary, Page } from '@shot/shared';
import { api } from '@/lib/api';
import { useSession } from '@/app/session';

const keys = {
  all: (v?: string) => ['finance', v] as const,
  summary: (v: string | undefined, m: string) => ['finance', v, 'summary', m] as const,
  payouts: (v?: string) => ['finance', v, 'payouts'] as const,
  docs: (v?: string) => ['finance', v, 'docs'] as const,
  requisites: (v?: string) => ['finance', v, 'requisites'] as const,
};

export const useFinanceSummary = (month: string) => {
  const v = useSession().venue?.id;
  return useQuery({
    queryKey: keys.summary(v, month),
    queryFn: () => api<FinanceSummary>(`/org/finance/summary${month ? `?month=${month}` : ''}`),
    placeholderData: (prev) => prev,
  });
};

export const usePayouts = () => {
  const v = useSession().venue?.id;
  return useInfiniteQuery({
    queryKey: keys.payouts(v),
    queryFn: ({ pageParam }) => api<Page<FinancePayout>>(`/org/finance/payouts${pageParam ? `?cursor=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
};

export const useFinanceDocs = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: keys.docs(v), queryFn: () => api<FinanceDocument[]>('/org/finance/documents') });
};

export const useRequisites = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: keys.requisites(v), queryFn: async () => (await api<{ requisites: FinanceRequisites | null }>('/org/finance/requisites')).requisites });
};

export type RequisitesForm = Pick<FinanceRequisites, 'legalName' | 'inn' | 'ogrn' | 'bik' | 'account'>;

export function useSaveRequisites() {
  const qc = useQueryClient();
  const v = useSession().venue?.id;
  return useMutation({
    mutationFn: (body: RequisitesForm) => api<FinanceRequisites>('/org/finance/requisites', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (r) => {
      qc.setQueryData(keys.requisites(v), r);
      void qc.invalidateQueries({ queryKey: keys.docs(v) });
    },
  });
}
