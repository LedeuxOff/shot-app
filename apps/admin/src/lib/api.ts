/** Клиент API админки: access-токен в памяти, refresh — httpOnly cookie на /api/v1/admin/auth */
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init.headers,
    },
  }).catch(() => {
    throw new ApiError(0, 'Нет связи с сервером');
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    throw new ApiError(res.status, (Array.isArray(body?.message) ? body.message[0] : body?.message) ?? 'Что-то пошло не так');
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

let refreshing: Promise<boolean> | null = null;
export function refreshAccess(): Promise<boolean> {
  refreshing ??= request<{ accessToken: string }>('/admin/auth/refresh', { method: 'POST' })
    .then((r) => ((accessToken = r.accessToken), true))
    .catch(() => ((accessToken = null), false))
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await request<T>(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !path.startsWith('/admin/auth/') && (await refreshAccess())) return request<T>(path, init);
    throw e;
  }
}

export const post = <T = void>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const patch = <T = void>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
