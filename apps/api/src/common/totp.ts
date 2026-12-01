import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** TOTP по RFC 6238 (Google Authenticator, Яндекс Ключ и т. п.): 6 цифр, шаг 30 с, SHA-1 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('bad base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

function codeAt(secret: string, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = h[h.length - 1]! & 0xf;
  const bin = ((h[offset]! & 0x7f) << 24) | (h[offset + 1]! << 16) | (h[offset + 2]! << 8) | h[offset + 3]!;
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Допускаем расхождение часов ±30 с */
export function verifyTotp(secret: string, code: string, at = Date.now()): boolean {
  const counter = Math.floor(at / 30_000);
  return [-1, 0, 1].some((d) => {
    const expected = Buffer.from(codeAt(secret, counter + d));
    const got = Buffer.from(code.padStart(6, '0').slice(0, 6));
    return expected.length === got.length && timingSafeEqual(expected, got);
  });
}

export const otpauthUrl = (secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent(`Shot Admin:${account}`)}?secret=${secret}&issuer=${encodeURIComponent('Shot Admin')}&digits=6&period=30`;
