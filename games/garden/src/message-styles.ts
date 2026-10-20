// Personal message looks. Unlock rules stay on the server; this file only knows the
// ordinary fallback and how to paint a look the server has already handed to this member.
export const STYLE_KINDS = ['sign', 'paper', 'border', 'fold', 'stamp', 'signature'] as const;
export type MessageStyleKind = (typeof STYLE_KINDS)[number];
export type StyleMark = 'none' | 'dot' | 'leaf';
export type StyleFold = 'flat' | 'soft' | 'pressed';

/** Closed drawing vocabulary. Unknown tokens paint as plain paper. These names are not style ids. */
export const PAPER_FRAMES = ['plain', 'petal', 'language', 'paw', 'ripple', 'cat', 'lace', 'star', 'rain', 'crystal', 'pressed'] as const;
export type PaperFrame = (typeof PAPER_FRAMES)[number];

export interface StyleLook {
  id: string;
  kind: MessageStyleKind;
  label: string;
  fill: string;
  trim: string;
  ink: string;
  accent: string;
  fold: StyleFold;
  mark: StyleMark;
  signoff: boolean;
  frame: PaperFrame;
}

export interface MessageStyleRow {
  owned: string[];
  defaults: Partial<Record<MessageStyleKind, string>>;
}

export interface StyleOption {
  look: StyleLook;
  owned: boolean;
  requirement: string;
}

export interface MessageStyleState {
  version: 1;
  members: Record<string, MessageStyleRow>;
  /** Render recipes for looks this member may see. Absent on the stored row. */
  looks?: Record<string, StyleLook>;
  catalog?: StyleOption[];
}

export type NoteStyleIds = Partial<Record<Exclude<MessageStyleKind, 'sign'>, string>>;

export interface SignPaint {
  fill: string;
  trim: string;
  ink: string;
  accent: string;
  mark: StyleMark;
}

export interface NotePaint {
  fill: string;
  trim: string;
  ink: string;
  accent: string;
  fold: StyleFold;
  frame: PaperFrame;
  signoff: boolean;
  signoffInk: string;
}

/** Everyone starts with these. Missing or unknown snapshots render as the matching plain look. */
export const PLAIN_STYLE: Record<MessageStyleKind, string> = {
  sign: 'sign:usual',
  paper: 'paper:usual',
  border: 'border:usual',
  fold: 'fold:usual',
  stamp: 'stamp:usual',
  signature: 'signature:usual',
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const STYLE_ID = /^(sign|paper|border|fold|stamp|signature):([a-z0-9-]{1,24})$/;

export function messageStyleId(value: unknown): { kind: MessageStyleKind; id: string } | undefined {
  if (typeof value !== 'string' || !STYLE_ID.test(value)) return undefined;
  const kind = value.slice(0, value.indexOf(':')) as MessageStyleKind;
  return { kind, id: value };
}

export function isStyleKind(value: unknown): value is MessageStyleKind {
  return typeof value === 'string' && (STYLE_KINDS as readonly string[]).includes(value);
}

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value : fallback;
}

function foldOf(value: unknown): StyleFold {
  return value === 'soft' || value === 'pressed' ? value : 'flat';
}

function markOf(value: unknown): StyleMark {
  return value === 'dot' || value === 'leaf' ? value : 'none';
}

export function paperFrameOf(value: unknown): PaperFrame {
  return typeof value === 'string' && (PAPER_FRAMES as readonly string[]).includes(value) ? value as PaperFrame : 'plain';
}

export const PLAIN_LOOKS: Record<string, StyleLook> = {
  'sign:usual': {
    id: 'sign:usual', kind: 'sign', label: '普通木牌',
    fill: '#f3e3c3', trim: '#a8743f', ink: '#5a3b22', accent: '#a8743f',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'paper:usual': {
    id: 'paper:usual', kind: 'paper', label: '普通信纸',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'border:usual': {
    id: 'border:usual', kind: 'border', label: '普通边框',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'fold:usual': {
    id: 'fold:usual', kind: 'fold', label: '普通折法',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'stamp:usual': {
    id: 'stamp:usual', kind: 'stamp', label: '不加印章',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#fdf6e3',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'signature:usual': {
    id: 'signature:usual', kind: 'signature', label: '不另外署名',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#8a5a3c',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
};

export function plainLook(kind: MessageStyleKind): StyleLook {
  return PLAIN_LOOKS[PLAIN_STYLE[kind]];
}

export function sanitizeLook(look: StyleLook, kind: MessageStyleKind): StyleLook {
  const plain = plainLook(kind);
  const accent = hex(look.accent, plain.accent);
  return {
    id: look.id,
    kind,
    label: typeof look.label === 'string' ? look.label.slice(0, 24) : '',
    fill: hex(look.fill, plain.fill),
    trim: hex(look.trim, plain.trim),
    ink: hex(look.ink, plain.ink),
    accent,
    fold: foldOf(look.fold),
    mark: markOf(look.mark),
    signoff: look.signoff === true,
    frame: paperFrameOf(look.frame),
  };
}

/** Shape only. Unknown future versions are kept untouched. Looks are a view detail and stay. */
export function normalizeMessageStyles(value: MessageStyleState | undefined): MessageStyleState | undefined {
  if (!value || value.version !== 1) return value;
  value.members ??= {};
  for (const row of Object.values(value.members)) {
    if (!row || typeof row !== 'object') continue;
    if (!Array.isArray(row.owned)) row.owned = [];
    else for (let i = row.owned.length - 1; i >= 0; i--) if (!messageStyleId(row.owned[i])) row.owned.splice(i, 1);
    row.defaults ??= {};
    for (const kind of STYLE_KINDS) {
      const id = row.defaults[kind];
      if (id !== undefined && messageStyleId(id)?.kind !== kind) delete row.defaults[kind];
    }
  }
  return value;
}

function ownedIds(state: MessageStyleState | undefined, who: string): Set<string> {
  const owned = new Set<string>(Object.values(PLAIN_STYLE));
  const row = state?.version === 1 ? state.members[who] : undefined;
  if (row) for (const id of row.owned) if (messageStyleId(id)) owned.add(id);
  return owned;
}

/** `undefined` means the requested id is not usable. An omitted choice resolves to the default or plain. */
export function resolveStyle(state: MessageStyleState | undefined, who: string, kind: MessageStyleKind, requested: unknown, omitted: boolean): string | undefined {
  const owned = ownedIds(state, who);
  if (omitted) {
    const chosen = state?.version === 1 ? state.members[who]?.defaults?.[kind] : undefined;
    if (chosen && owned.has(chosen) && messageStyleId(chosen)?.kind === kind) return chosen;
    return PLAIN_STYLE[kind];
  }
  const parsed = messageStyleId(requested);
  if (!parsed || parsed.kind !== kind || !owned.has(parsed.id)) return undefined;
  return parsed.id;
}

export function chosenId(state: MessageStyleState | undefined, who: string, kind: MessageStyleKind): string {
  return resolveStyle(state, who, kind, undefined, true) ?? PLAIN_STYLE[kind];
}

function lookFor(state: MessageStyleState | undefined, id: string | undefined, kind: MessageStyleKind): StyleLook {
  const look = id ? state?.looks?.[id] : undefined;
  if (look && look.kind === kind && look.id === id) return sanitizeLook(look, kind);
  return plainLook(kind);
}

export function ownedLooks(state: MessageStyleState | undefined, who: string, kind: MessageStyleKind): StyleLook[] {
  const row = state?.version === 1 ? state.members[who] : undefined;
  const out: StyleLook[] = [];
  const seen = new Set<string>();
  for (const id of row?.owned ?? []) {
    if (seen.has(id)) continue;
    const parsed = messageStyleId(id);
    if (!parsed || parsed.kind !== kind) continue;
    const look = state?.looks?.[id];
    if (!look || look.kind !== kind || look.id !== id) continue;
    seen.add(id);
    out.push(sanitizeLook(look, kind));
  }
  if (!seen.has(PLAIN_STYLE[kind])) out.unshift(plainLook(kind));
  return out;
}

/** New servers publish the full note catalog; older servers fall back to owned looks. */
export function styleOptions(state: MessageStyleState | undefined, who: string, kind: MessageStyleKind): StyleOption[] {
  const catalog = state?.catalog?.filter((option) => option.look.kind === kind);
  if (!catalog?.length) return ownedLooks(state, who, kind).map((look) => ({ look, owned: true, requirement: '' }));
  return catalog.map((option) => ({
    look: sanitizeLook(option.look, kind),
    owned: resolveStyle(state, who, kind, option.look.id, false) === option.look.id,
    requirement: option.requirement,
  }));
}

export function paintSign(state: MessageStyleState | undefined, styleId: string | undefined): SignPaint {
  const look = lookFor(state, styleId, 'sign');
  return { fill: look.fill, trim: look.trim, ink: look.ink, accent: look.accent, mark: look.mark };
}

export function paintNote(state: MessageStyleState | undefined, styleIds: NoteStyleIds | undefined): NotePaint {
  const paper = lookFor(state, styleIds?.paper, 'paper');
  const border = lookFor(state, styleIds?.border, 'border');
  const fold = lookFor(state, styleIds?.fold, 'fold');
  const stamp = lookFor(state, styleIds?.stamp, 'stamp');
  const signature = lookFor(state, styleIds?.signature, 'signature');
  const plainStamp = plainLook('stamp').accent;
  return {
    fill: paper.fill,
    trim: border.trim,
    ink: paper.ink,
    accent: stamp.accent.toLowerCase() === plainStamp.toLowerCase() ? '' : stamp.accent,
    fold: fold.fold,
    frame: paper.frame,
    signoff: signature.signoff,
    signoffInk: signature.accent,
  };
}

export function signCss(paint: SignPaint): string {
  return `background:${paint.fill};border-color:${paint.trim};color:${paint.ink}`;
}

export function noteCss(paint: NotePaint): string {
  return `--paper-fill:${paint.fill};--paper-trim:${paint.trim};--paper-ink:${paint.ink};background-color:var(--paper-fill);color:var(--paper-ink)`;
}

/** Writing area in percent of the sheet width. Decorations stay outside it. */
export interface PaperSafeArea { top: number; right: number; bottom: number; left: number }

/**
 * Corner and edge pieces of one sheet. `x`, `y` and `w` are percent of the sheet width, except that
 * `y` of a side piece (`l`, `r`) is percent of the sheet height. Height follows the drawing's box.
 */
export interface PaperPiece { at: 'tl' | 'tr' | 'bl' | 'br' | 'l' | 'r'; x: number; y: number; w: number; box: [number, number] }

interface PaperArt { safe: PaperSafeArea; line?: string; pieces: (PaperPiece & { draw: () => { id: string; body: string } })[] }

/** Editor and found sheets are never squatter than this; the 15% decoration budget is measured here. */
export const LETTER_RATIO = 1.36;

const f = (v: number) => Math.round(v * 10) / 10;
const o = (v: number) => v.toFixed(2);
let paperSeq = 0;

function star5(cx: number, cy: number, r: number, turn: number, inner = 0.42): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((i * 36 - 90 + turn) * Math.PI) / 180;
    const rad = i % 2 === 0 ? r : r * inner;
    pts.push(`${f(cx + Math.cos(a) * rad)},${f(cy + Math.sin(a) * rad)}`);
  }
  return pts.join(' ');
}

/** Five notched cherry petals with a pooled-pigment rim, the way wet watercolor dries. */
function sakura(cx: number, cy: number, r: number, color: string, op: number, turn = 0): string {
  const d = `M0 0C${f(-0.62 * r)} ${f(-0.3 * r)} ${f(-0.6 * r)} ${f(-0.9 * r)} ${f(-0.18 * r)} ${f(-r)}L0 ${f(-0.84 * r)}L${f(0.18 * r)} ${f(-r)}C${f(0.6 * r)} ${f(-0.9 * r)} ${f(0.62 * r)} ${f(-0.3 * r)} 0 0Z`;
  const petals = [0, 72, 144, 216, 288].map((deg, i) => `<path d="${d}" transform="rotate(${deg + turn})" fill-opacity="${o(op * (0.62 + (i % 3) * 0.12))}"/>`).join('');
  const rays = [0, 60, 120, 180, 240, 300].map((deg) => {
    const a = ((deg + turn + 30) * Math.PI) / 180;
    return { x: f(Math.cos(a) * r * 0.44), y: f(Math.sin(a) * r * 0.44) };
  });
  return `<g data-mark="sakura" transform="translate(${f(cx)} ${f(cy)})" fill="${color}" stroke="${color}" stroke-width="${f(r * 0.07)}" stroke-opacity="${o(op)}">${petals}
    <circle r="${f(r * 0.26)}" fill="#e98ea6" fill-opacity="${o(op * 0.5)}" stroke="none"/>
    <path d="${rays.map((p) => `M0 0L${p.x} ${p.y}`).join('')}" stroke="#d77f98" stroke-width="${f(r * 0.05)}" stroke-opacity="${o(op)}"/>
    ${rays.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${f(r * 0.06)}" fill="#d9a35a" fill-opacity="${o(op)}" stroke="none"/>`).join('')}
  </g>`;
}

function sakuraBud(x: number, y: number, rot: number, color: string): string {
  return `<g data-mark="sakura" transform="translate(${x} ${y}) rotate(${rot})">
    <path d="M0 0C-4 -3 -4 -9 0 -13C4 -9 4 -3 0 0Z" fill="${color}" fill-opacity=".72"/>
    <path d="M0 1C-2 -1 -3 -3 -3 -5M0 1C2 -1 3 -3 3 -5" fill="none" stroke="#a9b37a" stroke-width=".9" stroke-opacity=".8"/>
  </g>`;
}

function flake(x: number, y: number, rot: number, color: string, op: number): string {
  return `<path data-mark="sakura" d="M0 0C-3 -2 -3 -6 -1 -7L0 -6L1 -7C3 -6 3 -2 0 0Z" transform="translate(${x} ${y}) rotate(${rot}) scale(1.3)" fill="${color}" fill-opacity="${o(op)}"/>`;
}

/** A small olive-green songbird perched on the branch, facing left like the reference card. */
function songbird(x: number, y: number, k: number): string {
  return `<g data-mark="bird" transform="translate(${x} ${y}) scale(${k})">
    <path d="M14 -2C22 -1 30 3 36 9L31 10C26 7 20 6 14 6Z" fill="#9aaa5c" fill-opacity=".85"/>
    <path d="M-12 -2C-12 -10 -4 -14 4 -12C14 -10 18 -2 15 5C11 11 0 12 -6 8C-10 6 -12 3 -12 -2Z" fill="#b9c878" fill-opacity=".9"/>
    <path d="M-6 6C-2 9 6 9 11 5C8 10 0 12 -6 8Z" fill="#ece6bd" fill-opacity=".9"/>
    <path d="M-1 -6C6 -8 13 -5 15 1C10 4 3 3 -1 -6Z" fill="#94a456" fill-opacity=".85"/>
    <path d="M2 -5C7 -6 11 -4 13 -1M3 -2C7 -3 10 -1 12 1" fill="none" stroke="#7f8f48" stroke-width=".6" stroke-opacity=".7"/>
    <circle cx="-17" cy="-9" r="6.6" fill="#c3d184" fill-opacity=".95"/>
    <circle cx="-18" cy="-10" r="2.2" fill="#fbfaf2"/>
    <circle cx="-18.2" cy="-10" r="1.1" fill="#4d4a3a"/>
    <path d="M-23 -9L-28.5 -7.6L-23 -6.6Z" fill="#7a6a4a"/>
    <path d="M-6 9L-7 13M-1 10L0 14" stroke="#8c7a5c" stroke-width=".9" stroke-linecap="round"/>
  </g>`;
}

function leaf(x: number, y: number, len: number, rot: number, color: string, op = 0.72): string {
  const w = len * 0.3;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <path d="M0 0C${f(len * 0.3)} ${f(-w)} ${f(len * 0.72)} ${f(-w)} ${len} 0C${f(len * 0.72)} ${f(w)} ${f(len * 0.3)} ${f(w)} 0 0Z" fill="${color}" fill-opacity="${o(op)}" stroke="${color}" stroke-opacity="${o(op * 0.8)}" stroke-width=".6"/>
    <path d="M1 0L${f(len * 0.92)} 0" stroke="#5f6a3a" stroke-opacity=".45" stroke-width=".5"/>
  </g>`;
}

/** Layered watercolor rose: loose outer petals, a tighter cup and a dark spiral heart. */
function rose(cx: number, cy: number, r: number, turn = 0): string {
  const ring = (count: number, dist: number, rx: number, ry: number, fill: string, op: number, shift: number) =>
    Array.from({ length: count }, (_, i) => {
      const a = (i * 360) / count + turn + shift;
      return `<ellipse cx="${f(dist)}" cy="0" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${f(a)})" fill="${fill}" fill-opacity="${o(op)}" stroke="#5c7aa3" stroke-opacity="${o(op * 0.55)}" stroke-width=".7"/>`;
    }).join('');
  return `<g data-mark="rose" transform="translate(${cx} ${cy})">
    ${ring(7, r * 0.7, r * 0.42, r * 0.34, '#a8bfdd', 0.5, 14)}
    ${ring(6, r * 0.52, r * 0.5, r * 0.4, '#86a3cc', 0.7, 0)}
    ${ring(5, r * 0.3, r * 0.38, r * 0.3, '#7090c0', 0.78, 24)}
    <circle r="${f(r * 0.34)}" fill="#6d8dbb" fill-opacity=".72"/>
    <path d="M${f(-r * 0.24)} ${f(r * 0.04)}A${f(r * 0.24)} ${f(r * 0.22)} 0 1 1 ${f(r * 0.18)} ${f(r * 0.14)}A${f(r * 0.14)} ${f(r * 0.13)} 0 1 0 ${f(-r * 0.06)} ${f(-r * 0.1)}A${f(r * 0.06)} ${f(r * 0.06)} 0 1 1 ${f(r * 0.04)} 0" fill="none" stroke="#4a6894" stroke-width="${f(r * 0.05)}" stroke-opacity=".75" stroke-linecap="round"/>
    <path d="M${f(-r * 0.7)} ${f(-r * 0.2)}C${f(-r * 0.5)} ${f(-r * 0.62)} ${f(-r * 0.05)} ${f(-r * 0.78)} ${f(r * 0.32)} ${f(-r * 0.6)}" fill="none" stroke="#dbe6f3" stroke-width="${f(r * 0.05)}" stroke-opacity=".7" stroke-linecap="round"/>
  </g>`;
}

function forgetMeNot(x: number, y: number, r: number): string {
  const petals = [0, 72, 144, 216, 288].map((deg) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `<circle cx="${f(x + Math.cos(a) * r * 0.62)}" cy="${f(y + Math.sin(a) * r * 0.62)}" r="${f(r * 0.48)}"/>`;
  }).join('');
  return `<g data-mark="forget-me-not" fill="#8fc2c6" fill-opacity=".78">${petals}<circle cx="${x}" cy="${y}" r="${f(r * 0.28)}" fill="#ead27a" fill-opacity=".95"/></g>`;
}

function blobs(list: [number, number, number, number, number][], color: string): string {
  return list.map(([cx, cy, rx, ry, op]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${color}" fill-opacity="${o(op)}"/>`).join('');
}

function splatter(list: [number, number, number][], color: string, op: number): string {
  return list.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="${o(op)}"/>`).join('');
}

/** Tapered foil trail from a meteor head out to a thin tail. */
function trail(hx: number, hy: number, tx: number, ty: number, w: number, sag: number, fill: string): string {
  const cx = hx + (tx - hx) * 0.42;
  const cy = ty + sag;
  const len = Math.hypot(cx - hx, cy - hy) || 1;
  const nx = (-(cy - hy) / len) * w;
  const ny = ((cx - hx) / len) * w;
  return `<path data-mark="meteor" d="M${f(hx + nx)} ${f(hy + ny)}Q${f(cx + nx * 0.5)} ${f(cy + ny * 0.5)} ${tx} ${ty}Q${f(cx - nx * 0.5)} ${f(cy - ny * 0.5)} ${f(hx - nx)} ${f(hy - ny)}Z" fill="${fill}"/>`;
}

function pawPrint(x: number, y: number, rot: number, k: number): string {
  return `<g data-mark="paw-mark" transform="translate(${x} ${y}) rotate(${rot}) scale(${k})">
    <path d="M0 -2C6 -2 11 4 10 9C9 13 4 12 0 12C-4 12 -9 13 -10 9C-11 4 -6 -2 0 -2Z"/>
    <ellipse cx="-10" cy="-7" rx="3.4" ry="4.4" transform="rotate(-24 -10 -7)"/>
    <ellipse cx="-3.6" cy="-12" rx="3.4" ry="4.6" transform="rotate(-8 -3.6 -12)"/>
    <ellipse cx="3.6" cy="-12" rx="3.4" ry="4.6" transform="rotate(8 3.6 -12)"/>
    <ellipse cx="10" cy="-7" rx="3.4" ry="4.4" transform="rotate(24 10 -7)"/>
  </g>`;
}

function raindrop(x: number, y: number, k: number, op: number): string {
  return `<g data-mark="raindrop" transform="translate(${x} ${y}) scale(${k})">
    <path d="M0 0C-1 3 -5 7 -5 11C-5 14 -3 16 0 16C3 16 5 14 5 11C5 7 1 3 0 0Z" fill="#8fb1cb" fill-opacity="${o(op)}" stroke="#7da1bd" stroke-opacity="${o(op * 0.7)}" stroke-width=".5"/>
    <path d="M-2.4 10C-2.6 12 -1.6 13.6 0 14" fill="none" stroke="#f4f8fb" stroke-width=".9" stroke-opacity=".8" stroke-linecap="round"/>
  </g>`;
}

function crystalPrism(x: number, y: number, h: number, w: number, rot: number, tint: string, u: string): string {
  const half = w / 2;
  const tip = h * 0.22;
  return `<g data-mark="crystal" transform="translate(${x} ${y}) rotate(${rot})">
    <path d="M0 ${-h}L${half} ${f(-h + tip)}L${half} 0L0 ${f(tip * 0.4)}L${-half} 0L${-half} ${f(-h + tip)}Z" fill="url(#${u}c)" stroke="#a99bd0" stroke-width=".7" stroke-opacity=".8"/>
    <path d="M0 ${-h}L0 ${f(tip * 0.4)}M${-half} ${f(-h + tip)}L0 ${f(-h + tip * 1.6)}L${half} ${f(-h + tip)}" fill="none" stroke="#ffffff" stroke-width=".7" stroke-opacity=".8"/>
    <path d="M0 ${f(-h + tip * 1.6)}L${half} ${f(-h + tip)}L${half} 0L0 ${f(tip * 0.4)}Z" fill="${tint}" fill-opacity=".35"/>
  </g>`;
}

function sparkle(x: number, y: number, r: number, color: string, op: number): string {
  const s = r * 0.22;
  return `<path data-mark="sparkle" d="M${x} ${f(y - r)}L${f(x + s)} ${f(y - s)}L${f(x + r)} ${y}L${f(x + s)} ${f(y + s)}L${x} ${f(y + r)}L${f(x - s)} ${f(y + s)}L${f(x - r)} ${y}L${f(x - s)} ${f(y - s)}Z" fill="${color}" fill-opacity="${o(op)}"/>`;
}

/** Deterministic scatter so every render of a sheet is identical. */
function scatter(seed: number, count: number, fn: (rnd: () => number, i: number) => string): string {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  return Array.from({ length: count }, (_, i) => fn(rnd, i)).join('');
}

function defs(u: string, body: string): string {
  const out: string[] = [];
  if (body.includes(`#${u}w)`)) out.push(`<filter id="${u}w" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="7" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="2.4" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  if (body.includes(`#${u}s)`)) out.push(`<filter id="${u}s" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" seed="3" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="12" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.4"/></filter>`);
  if (body.includes(`#${u}k)`)) out.push(`<filter id="${u}k" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="0.6" stdDeviation="0.6" flood-color="#a08460" flood-opacity=".25"/></filter>`);
  if (body.includes(`#${u}g)`)) out.push(`<linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a7429"/><stop offset=".32" stop-color="#d6b25a"/><stop offset=".52" stop-color="#f3e2a2"/><stop offset=".72" stop-color="#c99b40"/><stop offset="1" stop-color="#a57c31"/></linearGradient>`);
  if (body.includes(`#${u}f)`)) out.push(`<filter id="${u}f" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="5" result="t"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 .96  0 0 0 0 .82  0 0 0 2.4 -1.3" result="glint"/><feComposite in="glint" in2="SourceGraphic" operator="in" result="lit"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="lit"/></feMerge></filter>`);
  if (body.includes(`#${u}c)`)) out.push(`<linearGradient id="${u}c" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f6f2fc"/><stop offset=".5" stop-color="#e3daf3"/><stop offset="1" stop-color="#cfc3ea"/></linearGradient>`);
  return out.length ? `<defs>${out.join('')}</defs>` : '';
}

function artFor(frame: PaperFrame): PaperArt {
  const plain: PaperSafeArea = { top: 7, right: 6, bottom: 7, left: 6 };
  // Each piece draws with a fresh id prefix: modals hidden with display:none cannot lend their defs to others.
  let u = '';
  const piece = (p: PaperPiece, body: () => string) => ({ ...p, draw: () => { u = `pp${(++paperSeq).toString(36)}`; return { id: u, body: body() }; } });
  const W = () => `url(#${u}w)`;
  const S = () => `url(#${u}s)`;
  switch (frame) {
    case 'petal':
      return {
        safe: { top: 14, right: 6, bottom: 16.5, left: 6 },
        pieces: [
          piece({ at: 'tl', x: 0, y: 0, w: 100, box: [400, 40] }, () => `
            <path d="M-4 6C30 2 60 10 92 6M134 2C160 8 196 4 236 10M290 4C320 10 360 2 404 8" fill="none" stroke="#b9a69a" stroke-width="1" stroke-opacity=".45" stroke-linecap="round"/>
            <g filter="${W()}">
              ${sakura(16, 9, 16.6, '#f2adc1', 0.72, 8)}${sakura(45, 21, 12.8, '#f6c3d1', 0.6, -12)}${sakura(72, 7, 11.5, '#eba3b8', 0.55, 22)}
              ${sakura(30, 33, 8.3, '#f7cdd8', 0.5, 4)}${sakura(108, -1, 11.5, '#f4bccb', 0.5, 14)}
              ${sakura(168, 8, 12.2, '#f2b2c4', 0.62, -4)}${sakura(196, 16, 9, '#f7c8d4', 0.5, 18)}
              ${sakuraBud(236, 18, 30, '#ef9fb5')}${sakuraBud(132, 14, -26, '#f0a9bc')}
              ${sakura(326, 12, 15.4, '#f2adc1', 0.68, 10)}${sakura(358, 24, 16.0, '#f6c0cf', 0.62, -8)}${sakura(390, 8, 12.8, '#eda9bc', 0.56, 26)}
              ${sakura(300, 30, 8.3, '#f8d2db', 0.46, 0)}
              ${flake(96, 30, -30, '#f4bfcd', 0.5)}${flake(262, 26, 40, '#f6c9d4', 0.46)}
            </g>`),
          piece({ at: 'bl', x: 0, y: 0, w: 28, box: [120, 56] }, () => `
            <path d="M8 58C18 44 30 32 52 14" fill="none" stroke="#a9b07c" stroke-width="1.1" stroke-opacity=".6" stroke-linecap="round"/>
            <g filter="${W()}">
              ${sakura(16, 42, 15.4, '#f2aec2', 0.7, 6)}${sakura(42, 50, 12.8, '#f6c4d1', 0.58, -14)}${sakura(30, 23, 11.5, '#eda8bb', 0.56, 18)}
              ${sakuraBud(54, 16, 34, '#ee9fb4')}${flake(78, 12, -40, '#f3bccb', 0.48)}${flake(96, 34, 22, '#f6cad5', 0.4)}
            </g>`),
          piece({ at: 'br', x: 0, y: 0, w: 36, box: [150, 60] }, () => `
            <path d="M152 44C126 46 100 50 64 60" fill="none" stroke="#9c8a7c" stroke-width="1.4" stroke-opacity=".55" stroke-linecap="round"/>
            <g filter="${W()}">
              ${sakura(132, 18, 14.1, '#f2adc1', 0.66, 12)}${sakura(146, 36, 12.8, '#f6c3d1', 0.58, -6)}${sakura(116, 44, 12.2, '#eda7ba', 0.6, 20)}
              ${sakura(86, 54, 11.5, '#f7cbd6', 0.54, -16)}${sakura(66, 50, 8.3, '#f2b6c6', 0.46, 4)}${flake(40, 22, -24, '#f4c0ce', 0.5)}
            </g>
            ${songbird(98, 33, 1.02)}`),
          piece({ at: 'l', x: 1.5, y: 54, w: 4, box: [16, 12] }, () => `<g filter="${W()}">${flake(8, 9, -30, '#f3c3cf', 0.55)}</g>`),
        ],
      };
    case 'language':
      return {
        safe: { top: 29, right: 9, bottom: 29, left: 9 },
        line: '#9aa88d',
        pieces: [
          piece({ at: 'l', x: 0, y: 40, w: 6, box: [24, 160] }, () => `<g filter="${S()}">${blobs([[4, 18, 14, 22, 0.46], [8, 52, 13, 24, 0.55], [2, 88, 15, 24, 0.5], [6, 126, 12, 22, 0.42], [2, 150, 10, 12, 0.3]], '#9ab9d8')}</g>${splatter([[19, 30, 1.2], [17, 78, 0.9], [20, 112, 1], [15, 140, 0.8]], '#8fb0d2', 0.55)}`),
          piece({ at: 'r', x: 0, y: 14, w: 6, box: [24, 160] }, () => `<g filter="${S()}">${blobs([[20, 12, 10, 12, 0.3], [18, 38, 13, 24, 0.5], [22, 76, 15, 24, 0.55], [18, 112, 13, 22, 0.46], [22, 146, 12, 14, 0.36]], '#a3bfdb')}</g>${splatter([[5, 46, 1], [7, 92, 1.2], [4, 130, 0.9]], '#8fb0d2', 0.55)}`),
          piece({ at: 'tl', x: 0, y: 0, w: 26, box: [100, 100] }, () => `
            <g filter="${S()}">${blobs([[26, 24, 40, 34, 0.3], [60, 12, 18, 12, 0.22]], '#a9c3de')}</g>
            <g filter="${W()}">
              ${leaf(50, 12, 34, -16, '#8d9a58')}${leaf(14, 50, 34, 98, '#7f8d4e')}${leaf(52, 44, 28, 38, '#94a160')}${leaf(70, 6, 22, 8, '#a2ad6c', 0.6)}
              ${rose(28, 24, 40, 10)}
              <g transform="translate(12 84) rotate(-20)"><path d="M0 0C-6 -5 -6 -15 0 -20C6 -15 6 -5 0 0Z" fill="#7896c0" fill-opacity=".78"/><path d="M0 2L0 -5M-4 -1L0 -6L4 -1" stroke="#7f8d4e" stroke-width="1.1" fill="none"/></g>
              ${forgetMeNot(82, 30, 6.5)}${forgetMeNot(44, 70, 5.5)}${forgetMeNot(90, 8, 5)}${forgetMeNot(68, 58, 4.5)}${forgetMeNot(30, 92, 4)}
            </g>`),
          piece({ at: 'br', x: 0, y: 0, w: 26, box: [100, 100] }, () => `
            <g filter="${S()}">${blobs([[74, 76, 40, 34, 0.3], [40, 88, 18, 12, 0.22]], '#a9c3de')}</g>
            <g filter="${W()}">
              ${leaf(50, 88, 34, 164, '#8d9a58')}${leaf(86, 50, 34, -82, '#7f8d4e')}${leaf(48, 56, 28, -142, '#94a160')}${leaf(30, 94, 22, 188, '#a2ad6c', 0.6)}
              ${rose(72, 76, 40, -18)}
              <g transform="translate(88 18) rotate(18)"><path d="M0 0C-6 -5 -6 -15 0 -20C6 -15 6 -5 0 0Z" fill="#7896c0" fill-opacity=".78"/><path d="M0 2L0 -5M-4 -1L0 -6L4 -1" stroke="#7f8d4e" stroke-width="1.1" fill="none"/></g>
              ${forgetMeNot(18, 70, 6.5)}${forgetMeNot(56, 30, 5.5)}${forgetMeNot(10, 92, 5)}${forgetMeNot(32, 42, 4.5)}${forgetMeNot(70, 8, 4)}
            </g>`),
        ],
      };
    case 'paw':
      return {
        safe: { ...plain, bottom: 26 },
        pieces: [
          piece({ at: 'br', x: 4, y: 3, w: 40, box: [136, 64] }, () => `
            <g filter="${S()}">${blobs([[106, 48, 26, 12, 0.18]], '#e2c9ae')}</g>
            <g fill="#c49470" fill-opacity=".56" filter="${W()}">${pawPrint(112, 44, -58, 0.9)}${pawPrint(72, 30, -64, 0.82)}${pawPrint(34, 22, -60, 0.72)}</g>`),
        ],
      };
    case 'ripple':
      return {
        safe: { top: 14, right: 9, bottom: 13, left: 9 },
        line: '#a6bccd',
        pieces: [
          piece({ at: 'tr', x: 0, y: 0, w: 40, box: [160, 48] }, () => `<g filter="${S()}">${blobs([[142, 8, 34, 20, 0.56], [104, 2, 30, 14, 0.46], [156, 32, 16, 18, 0.48], [72, 0, 20, 8, 0.32]], '#a7c3dc')}</g>${splatter([[78, 20, 1.3], [104, 28, 1], [66, 10, 0.9], [124, 38, 1.1], [92, 36, 0.8]], '#8eb0cf', 0.6)}`),
          piece({ at: 'l', x: 0, y: 24, w: 7, box: [28, 200] }, () => `<g data-mark="ripple" filter="${S()}">${blobs([[2, 18, 14, 22, 0.5], [6, 56, 15, 26, 0.6], [0, 98, 16, 26, 0.55], [6, 140, 14, 24, 0.5], [2, 178, 12, 18, 0.4]], '#9dbcd8')}</g>${splatter([[22, 44, 1], [20, 120, 1.2], [24, 160, 0.8]], '#8eb0cf', 0.55)}`),
          piece({ at: 'r', x: 0, y: 40, w: 7, box: [28, 180] }, () => `<g data-mark="ripple" filter="${S()}">${blobs([[26, 16, 14, 20, 0.48], [22, 54, 15, 26, 0.58], [26, 96, 16, 26, 0.55], [22, 136, 14, 24, 0.48], [26, 168, 10, 12, 0.36]], '#a9c6de')}</g>${splatter([[6, 70, 1.1], [4, 118, 0.9]], '#8eb0cf', 0.55)}`),
          piece({ at: 'bl', x: 0, y: 0, w: 36, box: [144, 40] }, () => `<g filter="${S()}">${blobs([[16, 32, 34, 16, 0.56], [58, 38, 30, 12, 0.44], [4, 14, 14, 14, 0.42], [92, 40, 20, 6, 0.3]], '#a3c0da')}</g>${splatter([[84, 18, 1.2], [100, 28, 0.9], [70, 10, 1], [112, 34, 0.8]], '#8eb0cf', 0.6)}`),
          piece({ at: 'br', x: 10, y: 2, w: 18, box: [72, 26] }, () => `<g data-mark="ripple" fill="none" stroke="#7fa3c2" stroke-linecap="round"><ellipse cx="38" cy="14" rx="8" ry="3" stroke-opacity=".8" stroke-width="1.1"/><ellipse cx="38" cy="14" rx="18" ry="6.5" stroke-opacity=".6" stroke-width="1"/><ellipse cx="38" cy="14" rx="30" ry="10.5" stroke-opacity=".4" stroke-width=".9"/></g>`),
        ],
      };
    case 'cat':
      return {
        safe: { ...plain, bottom: 22 },
        pieces: [
          piece({ at: 'bl', x: 3, y: 2, w: 36, box: [144, 72] }, () => `
            <g filter="${S()}">${blobs([[78, 64, 58, 8, 0.2]], '#e6cdb6')}</g>
            <g data-mark="kitten" filter="${W()}" opacity=".9">
              <path d="M44 40C52 24 86 20 108 28C128 35 134 52 124 62C112 70 70 70 50 64C38 60 38 50 44 40Z" fill="#e9b88c" fill-opacity=".52" stroke="#d9a072" stroke-opacity=".32" stroke-width="1"/>
              <path d="M122 60C132 66 128 72 112 70C92 68 66 70 52 66" fill="none" stroke="#e2ab7c" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/>
              <path d="M70 30C74 36 74 44 70 50M86 27C90 34 90 42 86 49M102 29C106 36 106 44 102 50" fill="none" stroke="#c8864f" stroke-opacity=".38" stroke-width="2.4" stroke-linecap="round"/>
              <circle cx="40" cy="48" r="17" fill="#ebbb90" fill-opacity=".6" stroke="#d29563" stroke-opacity=".45" stroke-width="1"/>
              <path d="M27 38L26 24L37 33ZM43 32L52 22L53 37Z" fill="#e6ab76" fill-opacity=".75" stroke="#d29563" stroke-opacity=".5" stroke-width=".8"/>
              <path d="M29 35L28.5 28L34 33Z" fill="#f2c6c0" fill-opacity=".7"/>
              <path d="M30 48C32 50 35 50 37 48M43 48C45 50 48 50 50 48" fill="none" stroke="#8a5a3c" stroke-width="1.1" stroke-linecap="round"/>
              <path d="M38.6 53L41.4 53L40 54.6Z" fill="#d98d8a"/>
              <path d="M28 54L18 53M28 56L19 58M52 54L62 53M52 56L61 58" stroke="#a87250" stroke-opacity=".45" stroke-width=".6"/>
            </g>`),
        ],
      };
    case 'lace': {
      // Scallops run right to left; sweep 1 bulges them down from the top edge, sweep 0 up from the bottom.
      const edge = (y: number, sweep: 0 | 1) => Array.from({ length: 20 }, (_, i) => `A10 10 0 0 ${sweep} ${380 - i * 20} ${y}`).join('');
      const eyelets = (y: number) => Array.from({ length: 20 }, (_, i) => `<circle cx="${i * 20 + 10}" cy="${y}" r="2.1"/>`).join('');
      const band = 'style="fill:var(--paper-fill,#fffdfb)" fill-opacity=".95" stroke="#cdb690" stroke-width=".8"';
      return {
        safe: { top: 12, right: 6, bottom: 9, left: 6 },
        pieces: [
          piece({ at: 'tl', x: 0, y: 0, w: 100, box: [400, 24] }, () => `<g data-mark="lace" filter="url(#${u}k)">
              <path d="M0 0H400V10${edge(10, 1)}Z" ${band}/>
              <path d="M0 5H400" stroke="#c9b28c" stroke-width=".8" stroke-dasharray="2 3"/>
              <g fill="#dccaa8">${eyelets(14)}</g></g>`),
          piece({ at: 'bl', x: 0, y: 0, w: 100, box: [400, 24] }, () => `<g data-mark="lace" filter="url(#${u}k)">
              <path d="M0 24H400V14${edge(14, 0)}Z" ${band}/>
              <path d="M0 19H400" stroke="#c9b28c" stroke-width=".8" stroke-dasharray="2 3"/>
              <g fill="#dccaa8">${eyelets(10)}</g></g>`),
          piece({ at: 'tr', x: 0, y: 0, w: 10, box: [40, 40] }, () => `<g data-mark="crease">
              <path d="M0 0H40V40Z" fill="#e9dfcf"/>
              <path d="M0 0L40 40L4 36Z" fill="#f4ecdf" stroke="#cbb89a" stroke-width=".6"/>
              <path d="M0 0L40 40" stroke="#b59f7f" stroke-width=".5" stroke-opacity=".7"/>
            </g>`),
        ],
      };
    }
    case 'star':
      return {
        safe: { ...plain, bottom: 27 },
        pieces: [
          piece({ at: 'bl', x: 4, y: 2, w: 70, box: [400, 130] }, () => {
            const heads: [number, number, number, number, number, number][] = [
              [40, 28, 19, 398, 96, 3.8], [30, 78, 14, 392, 124, 3], [124, 46, 12, 400, 110, 2.4], [178, 80, 8, 398, 122, 1.6], [238, 30, 7, 400, 84, 1.3],
            ];
            const trails = heads.map(([hx, hy, , tx, ty, w], i) => trail(hx, hy, tx, ty, w, 10 + i * 3, `url(#${u}g)`)).join('');
            const strands = [[60, 40, 400, 100, 0.8], [80, 62, 396, 116, 0.6], [150, 64, 400, 118, 0.5]]
              .map(([hx, hy, tx, ty, w], i) => trail(hx, hy, tx, ty, w, 12 + i * 2, `url(#${u}g)`)).join('');
            const stars = heads.map(([hx, hy, r], i) => `<polygon data-mark="meteor" points="${star5(hx, hy, r, -14 + i * 9)}" fill="url(#${u}g)"/>`).join('');
            const dust = scatter(29, 38, (rnd) => {
              const x = 40 + rnd() * 350;
              const y = 20 + (x - 40) * 0.2 + rnd() * 70;
              const r = 1.8 + rnd() * 4.2;
              return `<polygon data-mark="meteor" points="${star5(f(x), f(Math.min(y, 126)), f(r), rnd() * 60)}" fill="url(#${u}g)" fill-opacity="${o(0.6 + rnd() * 0.35)}"/>`;
            });
            return `<g filter="url(#${u}f)">${strands}${trails}${stars}${dust}</g>`;
          }),
        ],
      };
    case 'rain':
      return {
        safe: { ...plain, top: 19, bottom: 10 },
        pieces: [
          piece({ at: 'tr', x: 2, y: 1, w: 38, box: [152, 64] }, () => `
            <g filter="${S()}">${blobs([[104, 14, 34, 12, 0.32], [78, 18, 22, 10, 0.26], [130, 18, 20, 11, 0.3], [100, 4, 22, 8, 0.24]], '#b5c5d6')}</g>
            <g stroke="#9db5c9" stroke-opacity=".38" stroke-width=".7" stroke-linecap="round"><path d="M70 30L66 44M90 32L86 50M118 32L114 46M136 30L133 40"/></g>
            ${raindrop(80, 38, 0.8, 0.5)}${raindrop(104, 30, 0.95, 0.56)}${raindrop(126, 40, 0.7, 0.44)}${raindrop(58, 34, 0.55, 0.36)}${raindrop(144, 30, 0.5, 0.34)}`),
          piece({ at: 'br', x: 5, y: 2, w: 26, box: [104, 24] }, () => `
            <g filter="${S()}">${blobs([[60, 14, 36, 7, 0.26]], '#c3d4e2')}</g>
            <g data-mark="raindrop" fill="none" stroke="#93b1c8" stroke-linecap="round"><ellipse cx="60" cy="13" rx="9" ry="3" stroke-opacity=".78" stroke-width="1.1"/><ellipse cx="60" cy="13" rx="20" ry="6" stroke-opacity=".55" stroke-width=".9"/><ellipse cx="60" cy="13" rx="32" ry="9" stroke-opacity=".32" stroke-width=".8"/><ellipse cx="22" cy="16" rx="7" ry="2.4" stroke-opacity=".55" stroke-width=".8"/></g>`),
        ],
      };
    case 'crystal':
      return {
        safe: { ...plain, bottom: 25 },
        pieces: [
          piece({ at: 'br', x: 3, y: 2, w: 30, box: [120, 84] }, () => `
            <g filter="${S()}">${blobs([[64, 72, 44, 10, 0.3], [40, 60, 18, 14, 0.18]], '#ddd3ef')}</g>
            <g filter="${W()}">${crystalPrism(44, 74, 40, 16, -22, '#bfe3d8', u)}${crystalPrism(86, 76, 34, 14, 20, '#d9cdf1', u)}${crystalPrism(64, 76, 62, 20, -2, '#cfe8e2', u)}</g>
            <g stroke="#e2daf2" stroke-opacity=".7" stroke-width=".7" stroke-linecap="round"><path d="M64 8L64 0M78 14L86 8M50 14L42 8"/></g>
            ${sparkle(98, 26, 6, '#c3b6e2', 0.65)}${sparkle(26, 38, 4, '#a9d4c8', 0.6)}${sparkle(108, 54, 3, '#d4c9ee', 0.6)}`),
        ],
      };
    case 'pressed':
      return {
        safe: { ...plain, bottom: 24 },
        pieces: [
          piece({ at: 'bl', x: 3, y: 2, w: 44, box: [160, 80] }, () => `
            <g data-mark="vein" fill="none" stroke="#7d8a5a" stroke-width="1.1" stroke-linecap="round" stroke-opacity=".75"><path d="M14 76C40 66 74 52 108 34"/></g>
            <g transform="translate(46 64) rotate(-62)"><path d="M0 0C6 -8 6 -22 0 -32C-6 -22 -6 -8 0 0Z" fill="#a3ae78" fill-opacity=".72" stroke="#7d8a5a" stroke-opacity=".6" stroke-width=".6"/><g data-mark="vein" stroke="#6f7c4e" stroke-opacity=".6" stroke-width=".45" fill="none"><path d="M0 -2L0 -30M0 -10L4 -14M0 -10L-4 -14M0 -18L3.6 -22M0 -18L-3.6 -22"/></g></g>
            <g transform="translate(78 50) rotate(-120)"><path d="M0 0C5 -7 5 -18 0 -26C-5 -18 -5 -7 0 0Z" fill="#aab480" fill-opacity=".68" stroke="#7d8a5a" stroke-opacity=".6" stroke-width=".6"/><g data-mark="vein" stroke="#6f7c4e" stroke-opacity=".6" stroke-width=".45" fill="none"><path d="M0 -2L0 -24M0 -9L3.4 -12M0 -9L-3.4 -12M0 -16L3 -19M0 -16L-3 -19"/></g></g>
            <g data-mark="pressed-bloom" transform="translate(118 30)" fill="#dcbcc6" fill-opacity=".62" stroke="#a98894" stroke-opacity=".55" stroke-width=".6">
              ${[0, 72, 144, 216, 288].map((deg) => `<path d="M0 0C-9 -6 -10 -18 0 -24C10 -18 9 -6 0 0Z" transform="rotate(${deg + 12})"/>`).join('')}
              <g data-mark="vein" fill="none" stroke="#a07c88" stroke-opacity=".5" stroke-width=".4">${[0, 72, 144, 216, 288].map((deg) => `<path d="M0 -3L0 -20" transform="rotate(${deg + 12})"/>`).join('')}</g>
              <circle r="4.6" fill="#e2c88e" fill-opacity=".85" stroke="#b99a5c"/>
            </g>
            <g transform="translate(56 58) rotate(-28)"><path d="M-20 -6L18 -6L20 -3L18 0L20 3L18 6L-20 6L-18 3L-20 0L-18 -3Z" fill="#eadfc4" fill-opacity=".72" stroke="#d3c39f" stroke-opacity=".6" stroke-width=".5"/></g>`),
        ],
      };
    default:
      return { safe: plain, pieces: [] };
  }
}

export function paperSafeArea(frame: unknown): PaperSafeArea {
  return { ...artFor(paperFrameOf(frame)).safe };
}

/** Geometry only, for layout checks. */
export function paperPieces(frame: unknown): PaperPiece[] {
  return artFor(paperFrameOf(frame)).pieces.map(({ at, x, y, w, box }) => ({ at, x, y, w, box }));
}

/** Sheet units resolve through --pm (default 1cqw) so a smaller card can scale the whole frame down. */
const unit = (n: number) => `calc(${n} * var(--pm, 1cqw))`;

function placePiece(p: PaperPiece): string {
  const side = p.at === 'tl' || p.at === 'bl' || p.at === 'l' ? 'left' : 'right';
  const edge = p.at === 'l' || p.at === 'r' ? `top:${p.y}%` : `${p.at[0] === 't' ? 'top' : 'bottom'}:${unit(p.y)}`;
  return `${side}:${unit(p.x)};${edge};width:${unit(p.w)};aspect-ratio:${p.box[0]}/${p.box[1]}`;
}

/**
 * Whole-sheet decoration: watercolor or foil pieces in the corners and along the edges only.
 * The writing area from paperSafeArea stays empty. An unknown or plain frame draws nothing.
 */
export function paperMarkSvg(frame: unknown): string {
  const art = artFor(paperFrameOf(frame));
  const line = art.line ? `<span class="pm-line" style="border-color:${art.line}"></span>` : '';
  return line + art.pieces.map((p) => {
    const { id, body } = p.draw();
    return `<svg class="pm" viewBox="0 0 ${p.box[0]} ${p.box[1]}" preserveAspectRatio="xMidYMid meet" style="${placePiece(p)}" aria-hidden="true" focusable="false">${defs(id, body)}${body}</svg>`;
  }).join('');
}

export function noteFoldClass(paint: NotePaint): string {
  return paint.fold === 'soft' ? 'fold-soft' : paint.fold === 'pressed' ? 'fold-pressed' : '';
}
