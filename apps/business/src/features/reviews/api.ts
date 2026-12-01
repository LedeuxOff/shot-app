import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrgReview, OrgReviewSummary, Page, ReviewTab } from '@shot/shared';
import { api, post } from '@/lib/api';
import { useSession } from '@/app/session';

const keys = {
  all: (v?: string) => ['reviews', v] as const,
  summary: (v?: string) => ['reviews', v, 'summary'] as const,
  list: (v: string | undefined, tab: ReviewTab) => ['reviews', v, 'list', tab] as const,
};

export const useReviewSummary = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: keys.summary(v), queryFn: () => api<OrgReviewSummary>('/org/reviews/summary') });
};

export const useReviews = (tab: ReviewTab) => {
  const v = useSession().venue?.id;
  return useInfiniteQuery({
    queryKey: keys.list(v, tab),
    queryFn: ({ pageParam }) => api<Page<OrgReview>>(`/org/reviews?tab=${tab}${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
};

export function useReviewMutations() {
  const qc = useQueryClient();
  const v = useSession().venue?.id;
  const refresh = () => qc.invalidateQueries({ queryKey: keys.all(v) });
  return {
    reply: useMutation({
      mutationFn: ({ id, text }: { id: string; text: string }) => post<OrgReview>(`/org/reviews/${id}/reply`, { text }),
      onSettled: refresh,
    }),
    report: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => post(`/org/reviews/${id}/report`, { reason }),
      onSettled: refresh,
    }),
  };
}
