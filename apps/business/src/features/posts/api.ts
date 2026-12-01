import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { OrgPostDetail, OrgPostList, OrgStory, PostFilter } from '@shot/shared';
import { api } from '@/lib/api';
import { useSession } from '@/app/session';

const REFRESH = 60_000;

export const useStories = () => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: ['posts', v, 'stories'], queryFn: () => api<OrgStory[]>('/org/posts/stories'), refetchInterval: REFRESH });
};

export const usePosts = (filter: PostFilter) => {
  const v = useSession().venue?.id;
  return useInfiniteQuery({
    queryKey: ['posts', v, 'list', filter],
    queryFn: ({ pageParam }) => api<OrgPostList>(`/org/posts?filter=${filter}${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.page.nextCursor ?? undefined,
    refetchInterval: REFRESH,
  });
};

export const usePost = (id: string | null) => {
  const v = useSession().venue?.id;
  return useQuery({ queryKey: ['posts', v, 'detail', id], queryFn: () => api<OrgPostDetail>(`/org/posts/${id}`), enabled: Boolean(id) });
};
