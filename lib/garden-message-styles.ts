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
  when: (member: MemberExploration, garden: Garden, who: string) => boolean;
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

function varieties(member: MemberExploration, kind: string): number {
  return member.stats[kind as keyof MemberExploration['stats']]?.varieties.length ?? 0;
}

function contributed(garden: Garden, who: string, questId: string, stepPrefix: string): number {
  const quest = garden.mysteries?.instances?.find((item) => item.questId === questId);
  if (!quest) return 0;
  return Object.entries(quest.progress).filter(([step, entry]) => step.startsWith(stepPrefix) && entry?.memberId === who).length;
}

function claimedItem(garden: Garden, itemId: string): boolean {
  return (garden.mysteries?.grants ?? []).some((grant) => grant.itemId === itemId && grant.claimedAt > 0);
}

const SPECIAL_LOOKS: Record<string, StyleLook> = {
  'sign:moss': {
    id: 'sign:moss', kind: 'sign', label: '青苔木牌',
    fill: '#e7f2dc', trim: '#6d8b5e', ink: '#2f4634', accent: '#7da56a',
    fold: 'flat', mark: 'leaf', signoff: false, frame: 'plain',
  },
  'sign:rain': {
    id: 'sign:rain', kind: 'sign', label: '雨痕木牌',
    fill: '#e5f1f8', trim: '#6f8ea6', ink: '#24384a', accent: '#8ec4de',
    fold: 'flat', mark: 'dot', signoff: false, frame: 'plain',
  },
  'paper:petal': {
    id: 'paper:petal', kind: 'paper', label: '花瓣信纸',
    fill: '#fffdfb', trim: '#e7c3ce', ink: '#3f342c', accent: '#e7c3ce',
    fold: 'flat', mark: 'none', signoff: false, frame: 'petal',
  },
  'paper:linen': {
    id: 'paper:linen', kind: 'paper', label: '亚麻信纸',
    fill: '#f6f1e6', trim: '#d5c4a4', ink: '#4a4034', accent: '#cbb892',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'paper:flower-language': {
    id: 'paper:flower-language', kind: 'paper', label: '花语信纸',
    fill: '#fffdfb', trim: '#d9c7a8', ink: '#3f342c', accent: '#d9c7a8',
    fold: 'flat', mark: 'none', signoff: false, frame: 'language',
  },
  'paper:paw': {
    id: 'paper:paw', kind: 'paper', label: '爪印信纸',
    fill: '#fffdfb', trim: '#e0d0c0', ink: '#3f342c', accent: '#e0d0c0',
    fold: 'flat', mark: 'none', signoff: false, frame: 'paw',
  },
  'paper:water': {
    id: 'paper:water', kind: 'paper', label: '水纹信纸',
    fill: '#fbfcfd', trim: '#c5d5e2', ink: '#3f342c', accent: '#c5d5e2',
    fold: 'flat', mark: 'none', signoff: false, frame: 'ripple',
  },
  'paper:cat': {
    id: 'paper:cat', kind: 'paper', label: '猫爪信纸',
    fill: '#fffdfb', trim: '#ead3c0', ink: '#3f342c', accent: '#ead3c0',
    fold: 'flat', mark: 'none', signoff: false, frame: 'cat',
  },
  'paper:folded-flower': {
    id: 'paper:folded-flower', kind: 'paper', label: '花边信纸',
    fill: '#fffdfb', trim: '#e6d7c4', ink: '#3f342c', accent: '#e6d7c4',
    fold: 'flat', mark: 'none', signoff: false, frame: 'lace',
  },
  'paper:starlight': {
    id: 'paper:starlight', kind: 'paper', label: '星光信纸',
    fill: '#fffdfb', trim: '#e4d3a8', ink: '#3f342c', accent: '#e4d3a8',
    fold: 'flat', mark: 'none', signoff: false, frame: 'star',
  },
  'paper:raindrop': {
    id: 'paper:raindrop', kind: 'paper', label: '雨滴信纸',
    fill: '#fbfcfd', trim: '#c9d7e2', ink: '#3f342c', accent: '#c9d7e2',
    fold: 'flat', mark: 'none', signoff: false, frame: 'rain',
  },
  'paper:crystal': {
    id: 'paper:crystal', kind: 'paper', label: '晶露信纸',
    fill: '#fdfcfe', trim: '#d5cce4', ink: '#3f342c', accent: '#d5cce4',
    fold: 'flat', mark: 'none', signoff: false, frame: 'crystal',
  },
  // Reserved drawing for a later pressed-flower sheet. A dried corner specimen, not the cherry wash.
  // It is not granted here.
  'paper:pressed': {
    id: 'paper:pressed', kind: 'paper', label: '压花信纸',
    fill: '#fbfaf6', trim: '#cfc4ae', ink: '#3f342c', accent: '#cfc4ae',
    fold: 'flat', mark: 'none', signoff: false, frame: 'pressed',
  },
  'border:vine': {
    id: 'border:vine', kind: 'border', label: '藤蔓边',
    fill: '#fdf6e3', trim: '#5f8f55', ink: '#2f4634', accent: '#5f8f55',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'border:dew': {
    id: 'border:dew', kind: 'border', label: '露珠边',
    fill: '#fdf6e3', trim: '#7eb0c9', ink: '#24384a', accent: '#b7e0f0',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'fold:soft': {
    id: 'fold:soft', kind: 'fold', label: '轻折',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#e6d3ae',
    fold: 'soft', mark: 'none', signoff: false, frame: 'plain',
  },
  'stamp:petal': {
    id: 'stamp:petal', kind: 'stamp', label: '花瓣印',
    fill: '#fff1f4', trim: '#e7b7c4', ink: '#6a3a48', accent: '#e07a92',
    fold: 'flat', mark: 'none', signoff: false, frame: 'plain',
  },
  'signature:nick': {
    id: 'signature:nick', kind: 'signature', label: '手写落款',
    fill: '#fdf6e3', trim: '#e6d3ae', ink: '#4a3424', accent: '#8a5a3c',
    fold: 'flat', mark: 'none', signoff: true, frame: 'plain',
  },
};

const LOOKS: Record<string, StyleLook> = { ...PLAIN_LOOKS, ...SPECIAL_LOOKS };

// Read the BD-300 counters. Owning a look does not spend it, and a later default never rewrites a sent snapshot.
const GRANTS: readonly StyleGrant[] = [
  { id: 'sign:moss', kind: 'sign', when: (member) => count(member, 'cleanup', 'operations') >= 1 },
  { id: 'sign:rain', kind: 'sign', when: (member) => count(member, 'water', 'units', true) >= 2 },
  { id: 'paper:petal', kind: 'paper', when: (member) => freshDays(member) >= 2 },
  { id: 'paper:linen', kind: 'paper', when: (member) => member.veteran && freshOperations(member) >= 1 },
  { id: 'paper:flower-language', kind: 'paper', when: (member) => varieties(member, 'harvest') >= 2 },
  { id: 'paper:paw', kind: 'paper', when: (member) => count(member, 'feedPet', 'operations') >= 1 },
  { id: 'paper:water', kind: 'paper', when: (member) => count(member, 'feedFish', 'operations') >= 1 },
  { id: 'paper:cat', kind: 'paper', when: (member) => count(member, 'cat', 'operations') >= 1 },
  { id: 'paper:folded-flower', kind: 'paper', when: (member) => count(member, 'hideNote', 'operations') >= 1 },
  // No third-star counter exists on the base. This follows the member's own opened starlight.
  { id: 'paper:starlight', kind: 'paper', when: (_member, garden, who) => contributed(garden, who, 'two_stars', 'bloom') >= 1 },
  // The rain-pattern sheet waits until the lamp from that same effort is claimed, so it stays later than the star sheet.
  { id: 'paper:raindrop', kind: 'paper', when: (_member, garden, who) => contributed(garden, who, 'two_stars', 'bloom') >= 1 && claimedItem(garden, 'twin_star_lamp') },
  // Crystal sheet follows a personal map fragment plus the claimed crystal tree. There is no separate upgrade counter.
  { id: 'paper:crystal', kind: 'paper', when: (_member, garden, who) => contributed(garden, who, 'lost_map', 'map_fragment') >= 1 && claimedItem(garden, 'crystal_tree') },
  { id: 'border:vine', kind: 'border', when: (member) => count(member, 'cleanup', 'operations') >= 1 },
  { id: 'border:dew', kind: 'border', when: (member) => count(member, 'water', 'units', true) >= 2 },
  { id: 'fold:soft', kind: 'fold', when: (member) => count(member, 'hideNote', 'operations') >= 1 },
  { id: 'stamp:petal', kind: 'stamp', when: (member) => count(member, 'findNote', 'operations') >= 1 },
  { id: 'signature:nick', kind: 'signature', when: (member) => count(member, 'sign', 'operations') >= 1 },
];

export const SPECIAL_STYLE_IDS: readonly string[] = GRANTS.map((grant) => grant.id);

/** Draft frame for a known look. Missing ids, including anything this version does not draw, stay plain. */
export function styleFrame(id: string): string {
  return LOOKS[id]?.frame ?? 'plain';
}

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
      if (grant.when(exploration, g, member.id)) row.owned.push(grant.id);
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
    const copy: StyleLook = { ...look, ...(ownedSet.has(id) ? {} : { label: '' }) };
    if (copy.frame === 'plain') delete (copy as { frame?: StyleLook['frame'] }).frame;
    looks[id] = copy;
  }
  return { version: 1, members: { [who]: { owned, defaults } }, looks };
}
