import { createPublicKey, createVerify, type JsonWebKey } from 'node:crypto';

/** Проверка identityToken от Sign in with Apple: подпись RS256 по ключам Apple, iss и aud */
let cache: { keys: (JsonWebKey & { kid: string })[]; at: number } | null = null;

async function keys() {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.keys;
  const res = await fetch('https://appleid.apple.com/auth/keys');
  if (!res.ok) throw new Error(`Apple keys ${res.status}`);
  const json = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
  cache = { keys: json.keys, at: Date.now() };
  return json.keys;
}

const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export async function verifyAppleToken(token: string, audience: string): Promise<{ sub: string; email?: string }> {
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) throw new Error('bad token');
  const header = JSON.parse(b64(h).toString()) as { kid: string; alg: string };
  const payload = JSON.parse(b64(p).toString()) as { iss: string; aud: string; exp: number; sub: string; email?: string };
  if (header.alg !== 'RS256') throw new Error('bad alg');
  const jwk = (await keys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown key');
  const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), b64(sig));
  if (!ok) throw new Error('bad signature');
  if (payload.iss !== 'https://appleid.apple.com' || payload.aud !== audience) throw new Error('bad claims');
  if (payload.exp * 1000 < Date.now()) throw new Error('expired');
  return { sub: payload.sub, email: payload.email };
}
