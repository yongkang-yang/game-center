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

export interface MessageStyleState {
  version: 1;
  members: Record<string, MessageStyleRow>;
  /** Render recipes for looks this member may see. Absent on the stored row. */
  looks?: Record<string, StyleLook>;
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

const svg = (cls: string, body: string, box: string) =>
  `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${body}</svg>`;

/** Five soft petals. Only the cherry sheet uses this; the pressed flower is a dried specimen. */
function sakura(cx: number, cy: number, r: number, color: string, opacity: number): string {
  const p = (x: number, y: number, s: number) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.toFixed(1)}"/>`;
  return `<g data-mark="sakura" fill="${color}" opacity="${opacity}">
    ${p(cx, cy - r * 0.62, r * 0.48)}${p(cx - r * 0.55, cy - r * 0.05, r * 0.46)}${p(cx + r * 0.55, cy - r * 0.05, r * 0.46)}
    ${p(cx - r * 0.32, cy + r * 0.5, r * 0.4)}${p(cx + r * 0.32, cy + r * 0.5, r * 0.4)}
    <circle cx="${cx}" cy="${(cy + r * 0.02).toFixed(1)}" r="${(r * 0.18).toFixed(1)}" fill="#f4e2c4"/></g>`;
}

/**
 * Corner and edge washes only. The middle of the sheet stays empty so handwriting is never covered.
 * An unknown or plain frame draws nothing.
 */
export function paperMarkSvg(frame: unknown): string {
  switch (paperFrameOf(frame)) {
    case 'petal':
      return svg('wash wash-top', `
        <path d="M4 22 C40 14 70 8 110 12 C150 16 190 8 230 14" fill="none" stroke="#b7c9a4" stroke-width="0.7" opacity="0.55"/>
        ${sakura(28, 16, 9, '#f0b7c6', 0.72)}${sakura(78, 12, 11, '#f6c4d0', 0.62)}
        ${sakura(132, 15, 8, '#e7a8ba', 0.5)}${sakura(196, 11, 7, '#f3c9d4', 0.45)}
        <ellipse cx="168" cy="20" rx="4" ry="2.2" fill="#f6c9d4" opacity="0.45" transform="rotate(-28 168 20)"/>
      `, '0 0 240 36') + svg('wash wash-br', `
        ${sakura(22, 24, 8, '#f0b7c6', 0.6)}${sakura(48, 30, 6, '#f6c9d4', 0.45)}
        <g data-mark="bird" opacity="0.78">
          <ellipse cx="70" cy="24" rx="13" ry="7" fill="#d5e3b6"/>
          <circle cx="81" cy="20" r="5.2" fill="#dce8c0"/>
          <path d="M86 20 l7 1.6 -7 2.2 z" fill="#e7c9a2"/>
          <circle cx="83" cy="19" r="0.7" fill="#5d6b46"/>
          <path d="M64 22 q8 7 16 1" fill="none" stroke="#c5d6a6" stroke-width="1"/>
          <path d="M58 26 q-8 2 -4 8" fill="none" stroke="#c5d6a6" stroke-width="1.2" stroke-linecap="round"/>
        </g>
      `, '0 0 100 42');
    case 'language':
      return svg('wash wash-arc', `
        <path data-mark="wreath" d="M8 26 C40 8 80 4 120 10 C160 16 200 6 248 18" fill="none" stroke="#c6b59a" stroke-width="0.6" opacity="0.7"/>
        ${[24, 58, 96, 134, 172, 214].map((x, i) => {
          const color = ['#e4b7c2', '#d9c7a4', '#b7c6aa', '#e7c3b0', '#c9b7d4', '#d5c4a8'][i];
          return `<g data-mark="wreath" fill="${color}" opacity="0.82">
            <circle cx="${x}" cy="${14 + (i % 2) * 3}" r="2.1"/>
            <circle cx="${x - 2.4}" cy="${16 + (i % 2) * 3}" r="1.7"/>
            <circle cx="${x + 2.2}" cy="${16 + (i % 2) * 3}" r="1.7"/>
          </g>`;
        }).join('')}
      `, '0 0 260 32');
    case 'paw':
      return svg('wash wash-br wash-faint', `
        <g data-mark="paw-mark" fill="#c4a484" opacity="0.34">
          <ellipse cx="26" cy="30" rx="10" ry="7.2"/>
          <ellipse cx="12" cy="16" rx="3.6" ry="4.6"/><ellipse cx="20" cy="11" rx="3.4" ry="4.4"/>
          <ellipse cx="30" cy="11" rx="3.4" ry="4.4"/><ellipse cx="38" cy="16" rx="3.6" ry="4.6"/>
        </g>
      `, '0 0 52 46');
    case 'ripple':
      return svg('wash wash-edge wash-left', `
        <g data-mark="ripple" opacity="0.5" style="filter: blur(0.5px)">
          <ellipse cx="-6" cy="28" rx="16" ry="24" fill="#c5d8e6"/>
          <ellipse cx="-8" cy="78" rx="14" ry="20" fill="#d5e4ee"/>
        </g>
      `, '0 0 16 120') + svg('wash wash-edge wash-right', `
        <g data-mark="ripple" opacity="0.48" style="filter: blur(0.5px)">
          <ellipse cx="22" cy="24" rx="16" ry="22" fill="#c9dcea"/>
          <ellipse cx="24" cy="70" rx="14" ry="18" fill="#d7e6f0"/>
        </g>
      `, '0 0 16 100') + svg('wash wash-top wash-thin', `
        <path data-mark="ripple" d="M0 8 Q18 2 36 8 T72 8 T108 8 T144 8 T180 8" fill="none" stroke="#9eb8c8" stroke-width="0.7" opacity="0.45"/>
      `, '0 0 180 14');
    case 'cat':
      return svg('wash wash-bl wash-faint', `
        <g data-mark="kitten" fill="#e2b48f" opacity="0.42">
          <ellipse cx="34" cy="30" rx="14" ry="8"/>
          <circle cx="48" cy="20" r="7"/>
          <path d="M42 15 l3 -7 l4 6 z M50 14 l3 -7 l4 6 z"/>
          <path d="M22 28 q-10 2 -8 10" fill="none" stroke="#e2b48f" stroke-width="2" stroke-linecap="round"/>
          <circle cx="50" cy="19" r="0.7" fill="#8a6248"/>
        </g>
      `, '0 0 64 44');
    case 'lace':
      return svg('wash wash-fold', `
        <path data-mark="crease" d="M2 2 L22 22" fill="none" stroke="#cbb89a" stroke-width="0.6" opacity="0.8"/>
      `, '0 0 24 24');
    case 'star':
      return svg('wash wash-bl', `
        <g data-mark="meteor" fill="none" stroke-linecap="round">
          <path d="M18 58 C48 40 78 30 150 12" stroke="#c6a15a" stroke-width="1.15" opacity="0.85"/>
          <path d="M8 46 C46 36 86 30 156 16" stroke="#d4bc7a" stroke-width="0.7" opacity="0.7"/>
          <path d="M28 64 C62 50 100 40 158 24" stroke="#b8924a" stroke-width="0.55" opacity="0.6"/>
          <path d="M14 40 l6 2.2 -4.6 1.2 1.4 4.6 -3.2 -3.4 -3.2 3.4 1.4 -4.6 -4.6 -1.2 z" fill="#c6a15a" stroke="none" opacity="0.8"/>
          <path d="M46 36 l3.2 1.2 -2.4 .6 .8 2.4 -1.8 -1.8 -1.8 1.8 .8 -2.4 -2.4 -.6 z" fill="#e0cc8a" stroke="none" opacity="0.85"/>
          <path d="M78 28 l2.4 .8 -1.8 .4 .6 1.8 -1.3 -1.3 -1.3 1.3 .6 -1.8 -1.8 -.4 z" fill="#c6a15a" stroke="none" opacity="0.75"/>
          <path d="M104 22 l2 .6 -1.4 .3 .4 1.4 -1 -1 -1 1 .4 -1.4 -1.4 -.3 z" fill="#e6d7a2" stroke="none"/>
          <circle cx="62" cy="44" r="0.7" fill="#c6a15a" opacity="0.7"/>
          <circle cx="92" cy="36" r="0.6" fill="#d4bc7a" opacity="0.65"/>
          <circle cx="120" cy="26" r="0.5" fill="#c6a15a" opacity="0.55"/>
        </g>
      `, '0 0 168 72');
    case 'rain':
      return svg('wash wash-br', `
        <ellipse data-mark="raindrop" cx="78" cy="36" rx="28" ry="16" fill="#d5e3ee" opacity="0.55" style="filter: blur(0.6px)"/>
        <g data-mark="raindrop" fill="#9eb6c8">
          <path d="M58 18 C58 18 52 28 58 34 C64 28 58 18 58 18 Z" opacity="0.55"/>
          <path d="M74 10 C74 10 69 22 74 30 C79 22 74 10 74 10 Z" opacity="0.4"/>
          <path d="M88 20 C88 20 84 28 88 33 C92 28 88 20 88 20 Z" opacity="0.45"/>
        </g>
      `, '0 0 104 52');
    case 'crystal':
      return svg('wash wash-br', `
        <ellipse cx="40" cy="34" rx="22" ry="14" fill="#e4dcf2" opacity="0.45" style="filter: blur(0.7px)"/>
        <path data-mark="crystal" d="M28 10 L46 16 L46 34 L28 42 L10 34 L10 16 Z" fill="#f7f4fb" stroke="#c4b6de" stroke-width="0.8" opacity="0.85"/>
        <path d="M28 10 L28 42 M10 16 L46 34 M46 16 L10 34" fill="none" stroke="#b7d4cc" stroke-width="0.45" opacity="0.8"/>
      `, '0 0 64 52');
    case 'pressed':
      return svg('wash wash-bl', `
        <g data-mark="pressed-bloom" fill="#efe4d2" stroke="#8a7460" stroke-width="0.55" opacity="0.82">
          <path d="M50 6 C54 14 54 22 50 28 C46 22 46 14 50 6 Z"/>
          <path d="M50 28 C60 22 70 26 72 34 C62 36 54 34 50 28 Z"/>
          <path d="M50 28 C40 22 30 26 28 34 C38 36 46 34 50 28 Z"/>
          <path d="M50 28 C58 36 60 46 52 50 C46 42 46 34 50 28 Z"/>
          <path d="M50 28 C42 36 40 46 48 50 C54 42 54 34 50 28 Z"/>
          <circle cx="50" cy="28" r="1.5" fill="#a8946e" stroke="none"/>
        </g>
        <g data-mark="vein" fill="none" stroke="#6d7a52" stroke-width="0.45" opacity="0.9">
          <path d="M50 10 L50 26 M50 30 L50 46"/>
          <path d="M50 28 L66 32 M50 28 L34 32"/>
          <path d="M50 16 L54 18 M50 20 L46 22"/>
          <path d="M16 48 C10 36 12 22 20 12"/>
          <path d="M18 40 L12 38 M16 32 L10 30 M15 24 L10 22 M16 18 L12 15"/>
        </g>
      `, '0 0 84 56');
    default:
      return '';
  }
}

export function noteFoldClass(paint: NotePaint): string {
  return paint.fold === 'soft' ? 'fold-soft' : paint.fold === 'pressed' ? 'fold-pressed' : '';
}
