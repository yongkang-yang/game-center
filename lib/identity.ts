// Pairing codes for signing a new device into an existing player (see api/identity.ts).
// Codes are short-lived, single-use and stored only as SHA-256 hashes.

/** No 0/O, 1/I/L: easy to read out and retype. */
export const PAIR_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const PAIR_LENGTH = 8;
export const PAIR_TTL_MS = 10 * 60_000;
/** Non-revoked devices a player may keep; pairing one more revokes the least recently seen inactive one. */
export const MAX_DEVICES = 10;
/** Failed redeems allowed per client IP within the window before answering 429. */
export const PAIR_FAIL_LIMIT = 10;
export const PAIR_FAIL_WINDOW_MS = 15 * 60_000;

/** A uniformly random code from a CSPRNG (rejection sampling avoids modulo bias). */
export function newPairCode() {
  const n = PAIR_ALPHABET.length, cap = 256 - (256 % n);
  let out = '';
  while (out.length < PAIR_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < cap && out.length < PAIR_LENGTH) out += PAIR_ALPHABET[b % n];
    }
  }
  return out;
}

/** Upper-cases and drops everything outside the alphabet (spaces, dashes, look-alikes). */
export const normalizePairCode = (input: unknown) =>
  String(input ?? '').toUpperCase().split('').filter((c) => PAIR_ALPHABET.includes(c)).join('');

export const formatPairCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** The client IP as seen by Vercel's edge, for rate limiting only (hashed before it is stored). */
export function clientIp(req: Request) {
  const fwd = req.headers.get('x-forwarded-for') ?? '';
  return fwd.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}
