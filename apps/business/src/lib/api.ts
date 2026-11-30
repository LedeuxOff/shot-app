/** Тонкий клиент API. Позже заменим на клиент, сгенерированный из OpenAPI (openapi-typescript). */
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}
