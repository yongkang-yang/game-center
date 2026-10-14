// Seeded randomness, the game code, and the bomb's outside ("edgework") that the rules refer to.

export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Rng = () => number;
export const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export function shuffle<T>(r: Rng, xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- game code ----------
// 6 characters from an alphabet without look-alikes (no 0/O, 1/I). 5 characters carry 25 bits — 4 bits of
// rule version and 21 bits of bomb seed — and the 6th is a checksum so a mistyped code is caught.
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RULE_VERSIONS = 16; // 0 = standard (fixed) rules, 1–15 = variants

export interface GameCode { version: number; seed: number }

function checksum(s: string) {
  let h = 7;
  for (const ch of s) h = (h * 31 + ALPHA.indexOf(ch) + 3) % 32;
  return ALPHA[h];
}

export function encodeCode({ version, seed }: GameCode): string {
  let n = ((version & 15) << 21) | (seed & 0x1fffff);
  let s = '';
  for (let i = 0; i < 5; i++) { s = ALPHA[n & 31] + s; n >>>= 5; }
  return s + checksum(s);
}

export function decodeCode(raw: string): GameCode | null {
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.length !== 6 || [...s].some((c) => !ALPHA.includes(c))) return null;
  if (checksum(s.slice(0, 5)) !== s[5]) return null;
  let n = 0;
  for (const c of s.slice(0, 5)) n = n * 32 + ALPHA.indexOf(c);
  return { version: (n >>> 21) & 15, seed: n & 0x1fffff };
}

export const formatCode = (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`;

// ---------- edgework ----------
export const INDICATOR_LABELS = ['PWR', 'NAV', 'SIG', 'AUX', 'LNK', 'CTL', 'DAT', 'REF'] as const;
export const PORTS = ['USB', 'HDMI', '网口', '音频'] as const;
export type Port = (typeof PORTS)[number];
export interface Indicator { label: string; lit: boolean }
export interface Edgework { serial: string; batteries: number; indicators: Indicator[]; ports: Port[] }

const SERIAL_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXZ0123456789';
export function makeEdgework(r: Rng): Edgework {
  let serial = '';
  for (let i = 0; i < 5; i++) serial += pick(r, [...SERIAL_CHARS]);
  serial += String(int(r, 0, 9)); // always ends in a digit
  if (!/[A-Z]/.test(serial)) serial = pick(r, [...'ABCDEFGHJKLMNPQRSTUVWXZ']) + serial.slice(1);
  const labels = shuffle(r, [...INDICATOR_LABELS]).slice(0, int(r, 0, 3));
  return {
    serial,
    batteries: int(r, 0, 4),
    indicators: labels.map((label) => ({ label, lit: r() < 0.55 })),
    ports: shuffle(r, [...PORTS]).slice(0, int(r, 0, 3)),
  };
}

export const serialLastDigit = (e: Edgework) => Number(e.serial[e.serial.length - 1]);
export const serialDigitSum = (e: Edgework) => [...e.serial].reduce((s, c) => s + (/\d/.test(c) ? Number(c) : 0), 0);
export const hasLit = (e: Edgework, label: string) => e.indicators.some((i) => i.label === label && i.lit);
