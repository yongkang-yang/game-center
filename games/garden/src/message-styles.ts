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

const svg = (cls: string, body: string, box: string, align = 'xMidYMid meet') =>
  `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="${align}" aria-hidden="true">${body}</svg>`;

/** Soft watercolor cherry. Only the petal sheet uses this; the pressed flower stays a dried specimen. */
function blossom(cx: number, cy: number, r: number, color: string, opacity: number, turn = 0): string {
  const petals = [0, 72, 144, 216, 288].map((deg, i) => {
    const fade = (opacity * (0.5 + (i % 2) * 0.22)).toFixed(2);
    const rr = r * (i === 2 ? 0.9 : 1);
    return `<path d="M0 ${(-rr).toFixed(1)} C ${(rr * 0.66).toFixed(1)} ${(-rr * 0.42).toFixed(1)} ${(rr * 0.36).toFixed(1)} ${(rr * 0.16).toFixed(1)} 0 ${(rr * 0.02).toFixed(1)} C ${(-rr * 0.36).toFixed(1)} ${(rr * 0.16).toFixed(1)} ${(-rr * 0.66).toFixed(1)} ${(-rr * 0.42).toFixed(1)} 0 ${(-rr).toFixed(1)} Z" transform="rotate(${deg + turn})" fill="${color}" opacity="${fade}"/>`;
  }).join('');
  return `<g data-mark="sakura" transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})">
    <circle r="${(r * 1.45).toFixed(1)}" fill="${color}" opacity="${(opacity * 0.14).toFixed(2)}"/>
    ${petals}
    <circle r="${(r * 0.2).toFixed(1)}" fill="#f4e2bc" opacity="0.88"/>
  </g>`;
}

function loosePetal(cx: number, cy: number, rot: number, color: string, opacity: number): string {
  return `<ellipse data-mark="sakura" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="3.4" ry="1.7" fill="${color}" opacity="${opacity}" transform="rotate(${rot} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`;
}

function foilStar(cx: number, cy: number, r: number, fill: string, opacity: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i * 36 - 90) * Math.PI / 180;
    const rad = i % 2 === 0 ? r : r * 0.4;
    pts.push(`${(cx + Math.cos(angle) * rad).toFixed(1)},${(cy + Math.sin(angle) * rad).toFixed(1)}`);
  }
  return `<polygon data-mark="meteor" points="${pts.join(' ')}" fill="${fill}" opacity="${opacity}"/>`;
}

/**
 * Corner and edge washes only. The middle of the sheet stays empty so handwriting is never covered.
 * An unknown or plain frame draws nothing.
 */
export function paperMarkSvg(frame: unknown): string {
  switch (paperFrameOf(frame)) {
    case 'petal':
      return svg('wash wash-top', `
        <path d="M8 18 C28 10 46 22 64 16" fill="none" stroke="#c5d4b0" stroke-width="0.6" opacity="0.55"/>
        <path d="M108 14 C128 8 150 20 168 12" fill="none" stroke="#c5d4b0" stroke-width="0.6" opacity="0.5"/>
        <path d="M236 16 C258 8 286 20 312 14" fill="none" stroke="#c5d4b0" stroke-width="0.6" opacity="0.5"/>
        ${blossom(16, 8, 11, '#f4b4c6', 0.78, 12)}
        ${blossom(42, 18, 8.5, '#f7c9d4', 0.62, -8)}
        ${blossom(70, 6, 7, '#e8a8ba', 0.5, 20)}
        ${blossom(124, 6, 12, '#f2b7c8', 0.74, 4)}
        ${blossom(156, 18, 8, '#f8d0da', 0.55, 16)}
        ${blossom(188, 8, 6.5, '#e7a9bb', 0.42, -6)}
        ${blossom(248, 10, 10, '#f3b9ca', 0.7, 8)}
        ${blossom(278, 20, 7.5, '#f6c6d2', 0.5, -14)}
        ${blossom(308, 7, 8, '#eab0c2', 0.48, 18)}
        ${loosePetal(96, 22, -32, '#f4c3d0', 0.45)}
        ${loosePetal(210, 16, 24, '#f7d0da', 0.4)}
        ${loosePetal(332, 20, -18, '#f0b8c8', 0.38)}
      `, '0 0 360 44', 'xMidYMin slice') + svg('wash wash-br', `
        ${blossom(18, 36, 11, '#f3b6c8', 0.76, 10)}
        ${blossom(42, 48, 8, '#f8d0da', 0.58, -12)}
        ${blossom(64, 32, 7, '#e9aabc', 0.48, 6)}
        ${loosePetal(8, 22, -40, '#f6c9d4', 0.42)}
        ${loosePetal(52, 18, 28, '#f3c0ce', 0.36)}
        <g data-mark="bird" opacity="0.9">
          <path d="M78 30 C70 28 66 34 76 36 C82 37 88 34 90 31 Z" fill="#c6d88e"/>
          <ellipse cx="100" cy="30" rx="14" ry="7.4" fill="#d7e6a8"/>
          <path d="M94 27 C102 34 110 31 107 25 C102 29 96 28 94 27 Z" fill="#c3d48c" opacity="0.9"/>
          <ellipse cx="112" cy="23" rx="5.6" ry="4.8" fill="#e6f0be"/>
          <path d="M117 22.6 L124 23.8 L117 25.2 Z" fill="#e7c79a"/>
          <circle cx="113.4" cy="22" r="0.7" fill="#556244"/>
          <path d="M96 36 L95 40 M102 37 L103 41" fill="none" stroke="#b7c688" stroke-width="0.8" stroke-linecap="round"/>
        </g>
      `, '0 0 140 58', 'xMaxYMax meet');
    case 'language':
      return svg('wash wash-arc', `
        <path data-mark="wreath" d="M6 24 C40 10 78 6 120 12 C162 18 200 6 250 14 C290 20 330 8 354 16" fill="none" stroke="#c6b59a" stroke-width="0.7" opacity="0.65"/>
        ${[22, 58, 96, 134, 176, 214, 256, 300, 338].map((x, i) => {
          const color = ['#e7b7c4', '#d9c7a4', '#b7c6aa', '#e7c3b0', '#c9b7d4', '#dcc4ae', '#c5d0b4', '#e4b9c6', '#d5c4a8'][i];
          return blossom(x, 13 + (i % 2) * 3, 5.2, color, 0.84, i * 9).replaceAll('data-mark="sakura"', 'data-mark="wreath"');
        }).join('')}
      `, '0 0 360 30', 'xMidYMin slice');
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
        <g data-mark="ripple">
          <ellipse cx="2" cy="28" rx="20" ry="26" fill="#b7d0e4" opacity="0.72"/>
          <ellipse cx="-2" cy="72" rx="18" ry="24" fill="#d5e6f2" opacity="0.85"/>
          <ellipse cx="4" cy="112" rx="16" ry="20" fill="#a9c6dc" opacity="0.5"/>
          <ellipse cx="0" cy="146" rx="14" ry="16" fill="#c9dced" opacity="0.6"/>
        </g>
      `, '0 0 22 180', 'xMinYMid slice') + svg('wash wash-edge wash-right', `
        <g data-mark="ripple">
          <ellipse cx="20" cy="22" rx="20" ry="24" fill="#c5d8ea" opacity="0.7"/>
          <ellipse cx="24" cy="68" rx="18" ry="22" fill="#d7e7f3" opacity="0.8"/>
          <ellipse cx="18" cy="112" rx="16" ry="20" fill="#a8c4da" opacity="0.48"/>
        </g>
      `, '0 0 22 160', 'xMaxYMid slice') + svg('wash wash-tl', `
        <g data-mark="ripple">
          <ellipse cx="8" cy="6" rx="36" ry="16" fill="#c5d8ea" opacity="0.55"/>
          <ellipse cx="28" cy="2" rx="22" ry="12" fill="#dceaf4" opacity="0.7"/>
        </g>
      `, '0 0 72 22', 'xMinYMin slice') + svg('wash wash-br', `
        <g data-mark="ripple">
          <ellipse cx="64" cy="20" rx="40" ry="16" fill="#b9d2e6" opacity="0.5"/>
          <ellipse cx="40" cy="26" rx="24" ry="12" fill="#d7e6f2" opacity="0.65"/>
        </g>
      `, '0 0 88 30', 'xMaxYMax slice');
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
          <path d="M8 58 C36 46 70 30 150 14" stroke="#b8893a" stroke-width="1.35" opacity="0.8"/>
          <path d="M8 58 C36 46 70 30 150 14" stroke="#f3e6c0" stroke-width="0.35" opacity="0.9"/>
          <path d="M18 66 C52 52 96 40 168 22" stroke="#c6a15a" stroke-width="1.05" opacity="0.72"/>
          <path d="M4 48 C40 40 88 32 176 16" stroke="#d4bc7a" stroke-width="0.7" opacity="0.62"/>
          <path d="M28 70 C70 56 120 46 188 30" stroke="#a8843c" stroke-width="0.55" opacity="0.5"/>
          <path d="M12 40 C48 34 90 28 160 18" stroke="#e6d7a4" stroke-width="0.4" opacity="0.55"/>
        </g>
        ${foilStar(22, 52, 7.2, '#c6a15a', 0.92)}
        ${foilStar(46, 40, 4.4, '#e6d39a', 0.9)}
        ${foilStar(34, 62, 3.2, '#b8893a', 0.8)}
        ${foilStar(68, 32, 3.4, '#f0e2b4', 0.88)}
        ${foilStar(84, 50, 2.4, '#c6a15a', 0.75)}
        ${foilStar(104, 28, 2.8, '#e0cc8a', 0.8)}
        ${foilStar(118, 44, 1.7, '#a8843c', 0.7)}
        ${foilStar(136, 24, 2.2, '#f3e6c0', 0.78)}
        ${foilStar(152, 36, 1.4, '#c6a15a', 0.6)}
        ${foilStar(168, 22, 1.5, '#e6d39a', 0.55)}
        <g data-mark="meteor" fill="#d4bc7a">
          <circle cx="58" cy="46" r="0.7" opacity="0.7"/>
          <circle cx="96" cy="38" r="0.55" opacity="0.6"/>
          <circle cx="126" cy="34" r="0.5" opacity="0.5"/>
          <circle cx="146" cy="30" r="0.45" opacity="0.45"/>
        </g>
      `, '0 0 200 74', 'xMinYMax meet');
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
