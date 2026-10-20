// Personal message looks. Unlock rules stay on the server; this file only knows the
// ordinary fallback and how to paint a look the server has already handed to this member.
export const STYLE_KINDS = ['sign', 'paper', 'border', 'fold', 'stamp', 'signature'] as const;
export type MessageStyleKind = (typeof STYLE_KINDS)[number];
export type StyleMark = 'none' | 'dot' | 'leaf';
export type StyleFold = 'flat' | 'soft' | 'pressed';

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

export const PLAIN_LOOKS: Record<string, StyleLook> = {
  'sign:usual': {
    id: 'sign:usual', kind: 'sign', label: '普通木牌',
    fill: '#f3e3c3', trim: '#a8743f', ink: '#5a3b22', accent: '#a8743f',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'paper:usual': {
    id: 'paper:usual', kind: 'paper', label: '普通信纸',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'border:usual': {
    id: 'border:usual', kind: 'border', label: '普通边框',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'fold:usual': {
    id: 'fold:usual', kind: 'fold', label: '普通折法',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'stamp:usual': {
    id: 'stamp:usual', kind: 'stamp', label: '不加印章',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#fdf6e3',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'signature:usual': {
    id: 'signature:usual', kind: 'signature', label: '不另外署名',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#8a5a3c',
    fold: 'flat', mark: 'none', signoff: false,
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
    signoff: signature.signoff,
    signoffInk: signature.accent,
  };
}

export function signCss(paint: SignPaint): string {
  return `background:${paint.fill};border-color:${paint.trim};color:${paint.ink}`;
}

export function noteCss(paint: NotePaint): string {
  return `background:${paint.fill};border-color:${paint.trim};color:${paint.ink}`;
}

export function noteFoldClass(paint: NotePaint): string {
  return paint.fold === 'soft' ? 'fold-soft' : paint.fold === 'pressed' ? 'fold-pressed' : '';
}
