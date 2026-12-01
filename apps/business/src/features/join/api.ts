import { UPLOAD_MAX_BYTES, UPLOAD_TYPES, type Application, type ApplicationData, type JoinStep, type UploadTicket } from '@shot/shared';
import { ApiError } from '@/lib/api';

/** Отдельный клиент для заявки: свой токен заявителя, не связанный с сессией кабинета */
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';
const KEY = 'shot-join-token';

export const joinToken = {
  get: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(KEY, t);
      else localStorage.removeItem(KEY);
    } catch {
      /* приватный режим */
    }
  },
};

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = joinToken.get();
  const res = await fetch(`${BASE}/join${path}`, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, 'Нет связи с сервером');
  });
  if (!res.ok) {
    const b = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    if (res.status === 401 && path !== '/auth/verify') joinToken.set(null);
    throw new ApiError(res.status, (Array.isArray(b?.message) ? b.message[0] : b?.message) ?? 'Что-то пошло не так');
  }
  return (await res.json()) as T;
}

export const joinApi = {
  start: (phone: string) => call<{ challengeId: string; phoneMask: string }>('/auth/start', 'POST', { phone }),
  verify: (challengeId: string, code: string) => call<{ token: string }>('/auth/verify', 'POST', { challengeId, code }),
  get: () => call<Application>('/application'),
  save: (step: JoinStep, data: ApplicationData) => call<Application>('/application', 'PUT', { step, data }),
  submit: () => call<Application>('/application/submit', 'POST'),
  async upload(kind: 'cover' | 'logo', file: File): Promise<UploadTicket> {
    if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) throw new ApiError(400, 'Подойдут JPG, PNG или WebP');
    if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(400, 'Файл больше 10 МБ');
    const t = await call<UploadTicket>('/uploads', 'POST', { kind, contentType: file.type, size: file.size });
    const res = await fetch(t.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }).catch(() => null);
    if (!res?.ok) throw new ApiError(res?.status ?? 0, 'Не удалось загрузить файл');
    return t;
  },
};
