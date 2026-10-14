// The rulebook: generated from a rule version, read by the manual page and checked by the bomb.
// Every rule is data (condition + action), so the same object both renders the manual text and decides
// what the correct move is — the two can never disagree.
import {
  Rng, mulberry32, pick, int, shuffle, Edgework, INDICATOR_LABELS, PORTS, Port, makeEdgework,
  serialLastDigit, serialDigitSum, hasLit,
} from './core';

// ---------- shared vocabulary ----------
export const WIRE_COLORS = ['红', '蓝', '黄', '白', '黑', '绿'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];
export const BUTTON_COLORS = ['红', '蓝', '白', '黄'] as const;
export const BUTTON_LABELS = ['启动', '停止', '按住', '引爆'] as const;
export const STRIP_COLORS = ['蓝', '白', '黄', '红'] as const;
export const PAD_COLORS = ['红', '蓝', '绿', '黄'] as const;
export type PadColor = (typeof PAD_COLORS)[number];

// ---------- conditions ----------
export type EdgeCond =
  | { k: 'serialOdd' } | { k: 'serialEven' }
  | { k: 'batteriesGe'; n: number } | { k: 'batteriesLe'; n: number }
  | { k: 'lit'; label: string } | { k: 'port'; port: Port };

export type WireCond =
  | { k: 'none'; c: WireColor } | { k: 'atLeast2'; c: WireColor } | { k: 'exactly1'; c: WireColor }
  | { k: 'lastIs'; c: WireColor } | { k: 'firstIs'; c: WireColor };

export type WireAction = { k: 'pos'; i: number } | { k: 'last' } | { k: 'firstOf'; c: WireColor } | { k: 'lastOf'; c: WireColor };
export interface WireRule { wire?: WireCond; edge?: EdgeCond; act: WireAction }

export type ButtonCond =
  | { k: 'color'; c: string } | { k: 'label'; l: string } | { k: 'colorLabel'; c: string; l: string }
  | { k: 'edge'; e: EdgeCond } | { k: 'labelEdge'; l: string; e: EdgeCond };
export interface ButtonRule { cond: ButtonCond | null; act: 'tap' | 'hold' }

export interface Rulebook {
  version: number;
  wires: Record<number, WireRule[]>;          // keyed by wire count 3..6; last rule has no condition
  button: ButtonRule[];                       // last rule has no condition
  strip: Record<string, number>;              // strip colour -> digit to release on ('其他' = default)
  simon: PadColor[][][];                      // [parity 0 even / 1 odd][strikes 0..2] -> mapping indexed by flashed pad
}

export function edgeHolds(c: EdgeCond, e: Edgework): boolean {
  switch (c.k) {
    case 'serialOdd': return serialLastDigit(e) % 2 === 1;
    case 'serialEven': return serialLastDigit(e) % 2 === 0;
    case 'batteriesGe': return e.batteries >= c.n;
    case 'batteriesLe': return e.batteries <= c.n;
    case 'lit': return hasLit(e, c.label);
    case 'port': return e.ports.includes(c.port);
  }
}

function wireHolds(c: WireCond, w: WireColor[]): boolean {
  const n = w.filter((x) => x === c.c).length;
  switch (c.k) {
    case 'none': return n === 0;
    case 'atLeast2': return n >= 2;
    case 'exactly1': return n === 1;
    case 'lastIs': return w[w.length - 1] === c.c;
    case 'firstIs': return w[0] === c.c;
  }
}

// ---------- generation ----------
function randomEdge(r: Rng): EdgeCond {
  switch (int(r, 0, 5)) {
    case 0: return { k: 'serialOdd' };
    case 1: return { k: 'serialEven' };
    case 2: return { k: 'batteriesGe', n: int(r, 2, 3) };
    case 3: return { k: 'batteriesLe', n: int(r, 0, 1) };
    case 4: return { k: 'lit', label: pick(r, INDICATOR_LABELS) };
    default: return { k: 'port', port: pick(r, PORTS) };
  }
}

function randomWireRule(r: Rng, n: number): WireRule {
  const c = pick(r, WIRE_COLORS);
  const kinds: WireCond['k'][] = ['none', 'atLeast2', 'exactly1', 'lastIs', 'firstIs'];
  const wire: WireCond = { k: pick(r, kinds), c };
  const edge = r() < 0.35 ? randomEdge(r) : undefined;
  // Colour-based actions only when the condition guarantees that colour is present.
  const colourOk = wire.k !== 'none';
  const roll = r();
  let act: WireAction;
  if (colourOk && roll < 0.35) act = { k: r() < 0.5 ? 'firstOf' : 'lastOf', c };
  else if (roll < 0.5) act = { k: 'last' };
  else act = { k: 'pos', i: int(r, 1, n) };
  return { wire, edge, act };
}

function randomButtonCond(r: Rng): ButtonCond {
  switch (int(r, 0, 4)) {
    case 0: return { k: 'color', c: pick(r, BUTTON_COLORS) };
    case 1: return { k: 'label', l: pick(r, BUTTON_LABELS) };
    case 2: return { k: 'colorLabel', c: pick(r, BUTTON_COLORS), l: pick(r, BUTTON_LABELS) };
    case 3: return { k: 'edge', e: randomEdge(r) };
    default: return { k: 'labelEdge', l: pick(r, BUTTON_LABELS), e: randomEdge(r) };
  }
}

// Random rule lists are often lopsided (one rule nearly always fires). Each section is therefore chosen
// from many candidates by simulating random bombs: every rule must fire reasonably often, and the answers
// should be spread out (highest entropy wins).
const SAMPLES = 300;
function entropy(counts: number[]) {
  const t = counts.reduce((a, b) => a + b, 0);
  return counts.reduce((h, c) => (c ? h - (c / t) * Math.log2(c / t) : h), 0);
}
function samples(n: number) {
  const r = mulberry32(0xabc + n);
  const out: { w: WireColor[]; e: Edgework }[] = [];
  for (let k = 0; k < SAMPLES; k++) {
    const w: WireColor[] = [];
    for (let i = 0; i < n; i++) w.push(pick(r, WIRE_COLORS));
    out.push({ w, e: makeEdgework(r) });
  }
  return out;
}
const WIRE_SAMPLES: Record<number, { w: WireColor[]; e: Edgework }[]> = { 3: samples(3), 4: samples(4), 5: samples(5), 6: samples(6) };
const BUTTON_SAMPLES = (() => {
  const r = mulberry32(0xb077);
  return Array.from({ length: SAMPLES }, () => ({
    m: { kind: 'button' as const, color: pick(r, BUTTON_COLORS), label: pick(r, BUTTON_LABELS), strip: '蓝' },
    e: makeEdgework(r),
  }));
})();

/** Which rule fires and what it answers, for one wire set. */
function evalWires(rules: WireRule[], w: WireColor[], e: Edgework): { rule: number; cut: number } {
  for (let k = 0; k < rules.length; k++) {
    const rule = rules[k];
    if (rule.wire && !wireHolds(rule.wire, w)) continue;
    if (rule.edge && !edgeHolds(rule.edge, e)) continue;
    const a = rule.act;
    const cut = a.k === 'pos' ? a.i - 1 : a.k === 'last' ? w.length - 1 : a.k === 'firstOf' ? w.indexOf(a.c) : w.lastIndexOf(a.c);
    return { rule: k, cut };
  }
  return { rule: -1, cut: -1 };
}

function scoreWires(rules: WireRule[], n: number) {
  const fired = Array(rules.length).fill(0), cuts = Array(n).fill(0);
  for (const { w, e } of WIRE_SAMPLES[n]) { const r = evalWires(rules, w, e); fired[r.rule]++; cuts[r.cut]++; }
  if (fired.some((f) => f < SAMPLES * 0.08)) return -1; // a rule that almost never matters
  return entropy(cuts) + 0.3 * entropy(fired);
}

function scoreButton(rules: ButtonRule[]) {
  const fired = Array(rules.length).fill(0);
  let holds = 0;
  for (const { m, e } of BUTTON_SAMPLES) {
    const k = rules.findIndex((rule) => !rule.cond || buttonHolds(rule.cond, m, e));
    fired[k]++;
    if (rules[k].act === 'hold') holds++;
  }
  if (fired.some((f) => f < SAMPLES * 0.06)) return -1;
  const p = holds / SAMPLES;
  return entropy([holds, SAMPLES - holds]) + 0.3 * entropy(fired) - (p < 0.35 || p > 0.65 ? 1 : 0);
}

const bookCache = new Map<number, Rulebook>();
export function makeRulebook(version: number): Rulebook {
  const hit = bookCache.get(version);
  if (hit) return hit;
  // Version 0 is the fixed "standard" book, the same every game, so it can be learned.
  const r = mulberry32(0x5eed00 + version * 7919);
  const wires: Record<number, WireRule[]> = {};
  for (let n = 3; n <= 6; n++) {
    let best: WireRule[] = [], bestScore = -Infinity;
    for (let t = 0; t < 400; t++) {
      const rules: WireRule[] = [];
      const count = n === 3 ? 3 : 4;
      for (let k = 0; k < count; k++) rules.push(randomWireRule(r, n));
      rules.push({ act: r() < 0.5 ? { k: 'pos', i: int(r, 1, n) } : { k: 'last' } });
      const sc = scoreWires(rules, n);
      if (sc > bestScore) { bestScore = sc; best = rules; }
    }
    wires[n] = best;
  }
  let button: ButtonRule[] = [], bestScore = -Infinity;
  for (let t = 0; t < 400; t++) {
    const rules: ButtonRule[] = [];
    for (let k = 0; k < 5; k++) rules.push({ cond: randomButtonCond(r), act: r() < 0.5 ? 'tap' : 'hold' });
    rules.push({ cond: null, act: r() < 0.5 ? 'tap' : 'hold' });
    const sc = scoreButton(rules);
    if (sc > bestScore) { bestScore = sc; button = rules; }
  }
  const digits = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const strip: Record<string, number> = {};
  STRIP_COLORS.forEach((c, i) => { strip[c] = digits[i]; });
  strip['其他'] = digits[4];
  const simon: PadColor[][][] = [0, 1].map(() => [0, 1, 2].map(() => {
    let m: PadColor[];
    do m = shuffle(r, [...PAD_COLORS]); while (m.every((c, i) => c === PAD_COLORS[i])); // never the identity
    return m;
  }));
  const book = { version, wires, button, strip, simon };
  bookCache.set(version, book);
  return book;
}

// ---------- modules ----------
export interface WiresModule { kind: 'wires'; wires: WireColor[] }
export interface ButtonModule { kind: 'button'; color: string; label: string; strip: string }
export interface SimonModule { kind: 'simon'; flashes: PadColor[] }
export type Module = WiresModule | ButtonModule | SimonModule;

export function makeModules(r: Rng): Module[] {
  const n = int(r, 3, 6);
  const wires: WireColor[] = [];
  for (let i = 0; i < n; i++) wires.push(pick(r, WIRE_COLORS));
  const flashes: PadColor[] = [];
  for (let i = 0, len = int(r, 3, 5); i < len; i++) flashes.push(pick(r, PAD_COLORS));
  return [
    { kind: 'wires', wires },
    { kind: 'button', color: pick(r, BUTTON_COLORS), label: pick(r, BUTTON_LABELS), strip: pick(r, [...STRIP_COLORS, '绿', '紫']) },
    { kind: 'simon', flashes },
  ];
}

/** 0-based index of the wire to cut. */
export function wireToCut(m: WiresModule, e: Edgework, book: Rulebook): number {
  return evalWires(book.wires[m.wires.length], m.wires, e).cut;
}

function buttonHolds(c: ButtonCond, m: ButtonModule, e: Edgework) {
  switch (c.k) {
    case 'color': return m.color === c.c;
    case 'label': return m.label === c.l;
    case 'colorLabel': return m.color === c.c && m.label === c.l;
    case 'edge': return edgeHolds(c.e, e);
    case 'labelEdge': return m.label === c.l && edgeHolds(c.e, e);
  }
}

export function buttonAction(m: ButtonModule, e: Edgework, book: Rulebook): 'tap' | 'hold' {
  for (const rule of book.button) if (!rule.cond || buttonHolds(rule.cond, m, e)) return rule.act;
  return 'tap';
}

export const releaseDigit = (m: ButtonModule, book: Rulebook) => book.strip[m.strip] ?? book.strip['其他'];

/** The pad to press for a flashed pad, given the bomb and the current number of strikes. */
export function simonAnswer(flash: PadColor, e: Edgework, strikes: number, book: Rulebook): PadColor {
  const parity = serialDigitSum(e) % 2;
  return book.simon[parity][Math.min(strikes, 2)][PAD_COLORS.indexOf(flash)];
}

// ---------- manual text ----------
export function edgeText(c: EdgeCond): string {
  switch (c.k) {
    case 'serialOdd': return '序列号最后一位是奇数';
    case 'serialEven': return '序列号最后一位是偶数';
    case 'batteriesGe': return `炸弹上至少有 ${c.n} 节电池`;
    case 'batteriesLe': return c.n === 0 ? '炸弹上没有电池' : `炸弹上最多 ${c.n} 节电池`;
    case 'lit': return `有一个亮着的 ${c.label} 指示灯`;
    case 'port': return `炸弹上有${c.port}接口`;
  }
}

function wireCondText(c: WireCond): string {
  switch (c.k) {
    case 'none': return `没有${c.c}线`;
    case 'atLeast2': return `${c.c}线不止一根`;
    case 'exactly1': return `正好一根${c.c}线`;
    case 'lastIs': return `最后一根线是${c.c}色`;
    case 'firstIs': return `第一根线是${c.c}色`;
  }
}

function wireActText(a: WireAction): string {
  switch (a.k) {
    case 'pos': return `剪第 ${a.i} 根线`;
    case 'last': return '剪最后一根线';
    case 'firstOf': return `剪第一根${a.c}线`;
    case 'lastOf': return `剪最后一根${a.c}线`;
  }
}

export function wireRuleText(rule: WireRule, first: boolean): string {
  const conds = [rule.wire && wireCondText(rule.wire), rule.edge && edgeText(rule.edge)].filter(Boolean) as string[];
  if (!conds.length) return `否则，${wireActText(rule.act)}。`;
  return `${first ? '如果' : '否则，如果'}${conds.join('，并且')}，${wireActText(rule.act)}。`;
}

function buttonCondText(c: ButtonCond): string {
  switch (c.k) {
    case 'color': return `按钮是${c.c}色`;
    case 'label': return `按钮上写着“${c.l}”`;
    case 'colorLabel': return `按钮是${c.c}色并且写着“${c.l}”`;
    case 'edge': return edgeText(c.e);
    case 'labelEdge': return `按钮上写着“${c.l}”，并且${edgeText(c.e)}`;
  }
}

export function buttonRuleText(rule: ButtonRule, first: boolean): string {
  const act = rule.act === 'tap' ? '按一下立刻松开' : '按住不放，再看下方的“按住时”';
  if (!rule.cond) return `否则，${act}。`;
  return `${first ? '如果' : '否则，如果'}${buttonCondText(rule.cond)}，${act}。`;
}

export const VERSION_NAME = (v: number) => (v === 0 ? '标准版' : `变体 ${String(v).padStart(2, '0')}`);
