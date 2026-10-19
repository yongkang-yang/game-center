// SERVER ONLY. Never import this module from games/*/src.
// Personal message looks are granted from the exploration counters. Thresholds, unowned
// names and the other member's defaults must not cross memberView.
import type { Garden } from '../games/garden/src/sim.js';
import type { MemberExploration } from '../games/garden/src/exploration.js';
import {
  PLAIN_LOOKS, PLAIN_STYLE, messageStyleId, type MessageStyleKind, type MessageStyleState, type StyleLook,
} from '../games/garden/src/message-styles.js';

export const MESSAGE_STYLE_PRIVATE_MARKER = 'message-style-private-grant-table';

interface StyleGrant {
  id: string;
  kind: MessageStyleKind;
  when: (member: MemberExploration) => boolean;
}

function count(member: MemberExploration, kind: string, field: 'operations' | 'units', fresh = false): number {
  const bucket = fresh ? member.fresh : member.stats;
  return bucket[kind as keyof typeof bucket]?.[field] ?? 0;
}

function freshDays(member: MemberExploration): number {
  const days = new Set<number>();
  for (const stat of Object.values(member.fresh)) for (const day of stat?.days ?? []) days.add(day);
  return days.size;
}

function freshOperations(member: MemberExploration): number {
  let total = 0;
  for (const stat of Object.values(member.fresh)) total += stat?.operations ?? 0;
  return total;
}

const SPECIAL_LOOKS: Record<string, StyleLook> = {
  'sign:moss': {
    id: 'sign:moss', kind: 'sign', label: '青苔木牌',
    fill: '#e7f2dc', trim: '#6d8b5e', ink: '#2f4634', accent: '#7da56a',
    fold: 'flat', mark: 'leaf', signoff: false,
  },
  'sign:rain': {
    id: 'sign:rain', kind: 'sign', label: '雨痕木牌',
    fill: '#e5f1f8', trim: '#6f8ea6', ink: '#24384a', accent: '#8ec4de',
    fold: 'flat', mark: 'dot', signoff: false,
  },
  'paper:petal': {
    id: 'paper:petal', kind: 'paper', label: '花瓣信纸',
    fill: '#fff1f4', trim: '#e7b7c4', ink: '#6a3a48', accent: '#e7b7c4',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'paper:linen': {
    id: 'paper:linen', kind: 'paper', label: '亚麻信纸',
    fill: '#f6f1e6', trim: '#d5c4a4', ink: '#4a4034', accent: '#cbb892',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'border:vine': {
    id: 'border:vine', kind: 'border', label: '藤蔓边',
    fill: '#fdf6e3', trim: '#5f8f55', ink: '#2f4634', accent: '#5f8f55',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'border:dew': {
    id: 'border:dew', kind: 'border', label: '露珠边',
    fill: '#fdf6e3', trim: '#7eb0c9', ink: '#24384a', accent: '#b7e0f0',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'fold:soft': {
    id: 'fold:soft', kind: 'fold', label: '轻折',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'soft', mark: 'none', signoff: false,
  },
  'stamp:petal': {
    id: 'stamp:petal', kind: 'stamp', label: '花瓣印',
    fill: '#fff1f4', trim: '#e7b7c4', ink: '#6a3a48', accent: '#e07a92',
    fold: 'flat', mark: 'none', signoff: false,
  },
  'signature:nick': {
    id: 'signature:nick', kind: 'signature', label: '手写落款',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#8a5a3c',
    fold: 'flat', mark: 'none', signoff: true,
  },
};

const LOOKS: Record<string, StyleLook> = { ...PLAIN_LOOKS, ...SPECIAL_LOOKS };

// Read the BD-300 counters. Owning a look does not spend it, and a later default never rewrites a sent snapshot.
const GRANTS: readonly StyleGrant[] = [
  { id: 'sign:moss', kind: 'sign', when: (member) => count(member, 'cleanup', 'operations') >= 1 },
  { id: 'sign:rain', kind: 'sign', when: (member) => count(member, 'water', 'units', true) >= 2 },
  { id: 'paper:petal', kind: 'paper', when: (member) => freshDays(member) >= 2 },
  { id: 'paper:linen', kind: 'paper', when: (member) => member.veteran && freshOperations(member) >= 1 },
  { id: 'border:vine', kind: 'border', when: (member) => count(member, 'cleanup', 'operations') >= 1 },
  { id: 'border:dew', kind: 'border', when: (member) => count(member, 'water', 'units', true) >= 2 },
  { id: 'fold:soft', kind: 'fold', when: (member) => count(member, 'hideNote', 'operations') >= 1 },
  { id: 'stamp:petal', kind: 'stamp', when: (member) => count(member, 'findNote', 'operations') >= 1 },
  { id: 'signature:nick', kind: 'signature', when: (member) => count(member, 'sign', 'operations') >= 1 },
];

export const SPECIAL_STYLE_IDS: readonly string[] = GRANTS.map((grant) => grant.id);

/** Add permanent looks the counters already earned. Never removes one, and ignores a future exploration schema. */
export function grantMessageStyles(g: Garden) {
  if (g.messageStyles?.version === 1) delete g.messageStyles.looks;
  if (g.exploration?.version !== 1) return;
  if (g.messageStyles && g.messageStyles.version !== 1) return;
  const book: MessageStyleState = g.messageStyles ??= { version: 1, members: {} };
  book.members ??= {};
  for (const member of g.members) {
    const row = book.members[member.id] ??= { owned: [], defaults: {} };
    row.owned ??= [];
    row.defaults ??= {};
    for (const id of Object.values(PLAIN_STYLE)) if (!row.owned.includes(id)) row.owned.push(id);
    const exploration = g.exploration.members[member.id];
    if (!exploration) continue;
    for (const grant of GRANTS) {
      if (row.owned.includes(grant.id) || !LOOKS[grant.id]) continue;
      if (grant.when(exploration)) row.owned.push(grant.id);
    }
  }
}

function noteVisible(note: { by: string; foundBy?: string }, who: string) {
  return note.by === who || note.foundBy === who;
}

/** Hidden notes keep their text rule and also hide the author's chosen look until found. */
export function visibleNote<T extends { by: string; foundBy?: string; text: string; styleIds?: unknown }>(note: T, who: string): T {
  if (noteVisible(note, who)) return note;
  const hidden = { ...note, text: '' };
  delete hidden.styleIds;
  return hidden;
}

/** One member's book, plus recipes for looks they own or can already see on a message. */
export function projectMessageStyles(g: Garden, who: string): MessageStyleState | undefined {
  if (g.messageStyles && g.messageStyles.version !== 1) return undefined;
  const stored = g.messageStyles?.version === 1 ? g.messageStyles.members[who] : undefined;
  const owned = [...new Set([...(stored?.owned ?? []), ...Object.values(PLAIN_STYLE)])].filter((id) => LOOKS[id]);
  const ownedSet = new Set(owned);
  const defaults: MessageStyleState['members'][string]['defaults'] = {};
  for (const [kind, id] of Object.entries(stored?.defaults ?? {})) {
    if (typeof id === 'string' && ownedSet.has(id) && messageStyleId(id)?.kind === kind) {
      defaults[kind as MessageStyleKind] = id;
    }
  }
  const visible = new Set<string>(owned);
  for (const sign of g.signs) if (sign.styleId && LOOKS[sign.styleId]) visible.add(sign.styleId);
  for (const note of g.notes) {
    if (!noteVisible(note, who) || !note.styleIds) continue;
    for (const id of Object.values(note.styleIds)) if (id && LOOKS[id]) visible.add(id);
  }
  const looks: Record<string, StyleLook> = {};
  for (const id of visible) {
    const look = LOOKS[id];
    looks[id] = ownedSet.has(id) ? look : { ...look, label: '' };
  }
  return { version: 1, members: { [who]: { owned, defaults } }, looks };
}
