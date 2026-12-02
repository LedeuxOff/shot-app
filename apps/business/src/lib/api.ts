import { VENUE_BANNED, type OrgTokenResponse } from '@shot/shared';

/** Клиент API кабинета. Access-токен живёт только в памяти, refresh — в httpOnly cookie. */
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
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
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string | string[]; code?: string } | null;
    if (body?.code === VENUE_BANNED) window.dispatchEvent(new Event('shot:venue-banned'));
    const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
    throw new ApiError(res.status, message ?? 'Что-то пошло не так');
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

let refreshing: Promise<boolean> | null = null;

/** Один refresh на все параллельные запросы (иначе ротация токена выбьет сессию) */
export function refreshAccess(): Promise<boolean> {
  refreshing ??= request<OrgTokenResponse>('/org/auth/refresh', { method: 'POST' })
    .then((r) => {
      accessToken = r.accessToken;
      return true;
    })
    .catch(() => {
      accessToken = null;
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await request<T>(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !path.startsWith('/org/auth/') && (await refreshAccess())) {
      return request<T>(path, init);
    }
    throw e;
  }
}

export const post = <T = void>(path: string, body?: unknown) =>
  api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

/** Скачать файл (CSV и т. п.) с авторизацией */
export async function download(path: string, filename: string): Promise<void> {
  const go = () =>
    fetch(`${BASE}${path}`, { credentials: 'include', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} }).catch(() => {
      throw new ApiError(0, 'Нет связи с сервером');
    });
  let res = await go();
  if (res.status === 401 && (await refreshAccess())) res = await go();
  if (!res.ok) throw new ApiError(res.status, 'Не удалось выгрузить файл');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
