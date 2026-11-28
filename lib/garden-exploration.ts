// SERVER ONLY. Never import this module from games/*/src: thresholds must not be bundled.
// Personal effective-action tallies for later adventures. No story prose lives here.
import { dayOf, type Garden } from '../games/garden/src/sim.js';
import { landscapeItem } from '../games/garden/src/landscape.js';
import {
  type CareDraft, type Exploration, type ExplorationCredential, type ExplorationKind, type ExplorationStat, type MemberExploration,
} from '../games/garden/src/exploration.js';

const REQUEST_ID = /^[a-zA-Z0-9-]{12,80}$/;

export interface ExplorationGate {
  id: string;
  kinds: '*' | readonly ExplorationKind[];
  field: 'operations' | 'units' | 'days' | 'varieties';
  atLeast: number;
  /** Count only actions recorded after this system started. */
  fresh?: boolean;
  /** Only members already on the garden when unprovable history was detected. */
  veteran?: boolean;
}

// Mechanical gates only. Later issues attach dialogue; they must not put secrets in the client.
export const EXPLORATION_PRIVATE_MARKER = 'exploration-private-threshold-table';
export const GATES: readonly ExplorationGate[] = [
  { id: 'care-days', kinds: '*', field: 'days', atLeast: 2, fresh: true },
  { id: 'water-plants', kinds: ['water'], field: 'units', atLeast: 2, fresh: true },
  { id: 'cleanup-known', kinds: ['cleanup'], field: 'operations', atLeast: 1 },
  { id: 'veteran-care', kinds: '*', field: 'operations', atLeast: 1, fresh: true, veteran: true },
];

export const memberExploration = (g: Garden, who: string): MemberExploration | undefined =>
  g.exploration?.version === 1 ? g.exploration.members[who] : undefined;

const blank = (): MemberExploration => ({ veteran: false, stats: {}, fresh: {}, credentials: [], keys: [], triggers: [] });

const memberId = (g: Garden, id: string | undefined) => !!id && g.members.some((m) => m.id === id);

function unprovableHistory(g: Garden) {
  const covered = new Set(g.landscapeEvents.filter((e) => memberId(g, e.by)).map((e) => e.itemId));
  if (g.cleared.some((id) => !covered.has(id))) return true;
  if (Object.keys(g.regrow).length > 0) return true;
  // The shared log keeps 100 rows and drops the author of anything older.
  if (g.log.length >= 100) return true;
  if (g.album.harvested || g.album.fixed || g.album.claimed || g.album.notesFound) return true;
  if (g.pet) return true;
  return false;
}

function addStat(bucket: Partial<Record<ExplorationKind, ExplorationStat>>, cred: ExplorationCredential) {
  const stat = bucket[cred.kind] ??= { operations: 0, units: 0, days: [], varieties: [] };
  stat.operations += 1;
  stat.units += cred.units;
  if (!stat.days.includes(cred.day)) stat.days.push(cred.day);
  stat.days.sort((a, b) => a - b);
  for (const variety of cred.varieties) if (variety && !stat.varieties.includes(variety)) stat.varieties.push(variety);
  stat.varieties.sort();
}

function measure(member: MemberExploration, gate: ExplorationGate) {
  const bucket = gate.fresh ? member.fresh : member.stats;
  const kinds = gate.kinds === '*' ? Object.keys(bucket) as ExplorationKind[] : gate.kinds;
  if (gate.field === 'days' || gate.field === 'varieties') {
    const values = new Set<number | string>();
    for (const kind of kinds) for (const value of bucket[kind]?.[gate.field] ?? []) values.add(value);
    return values.size;
  }
  let total = 0;
  for (const kind of kinds) total += bucket[kind]?.[gate.field] ?? 0;
  return total;
}

function consider(member: MemberExploration, cred: ExplorationCredential) {
  for (const gate of GATES) {
    if (member.triggers.some((trigger) => trigger.id === gate.id)) continue;
    if (gate.veteran && !member.veteran) continue;
    if (measure(member, gate) >= gate.atLeast) member.triggers.push({ id: gate.id, at: cred.at, actionEventId: cred.actionEventId });
  }
}

function remember(g: Garden, member: MemberExploration, who: string, draft: CareDraft, at: number, origin: ExplorationCredential['origin'], requestKey = '') {
  if (member.keys.includes(draft.effectKey) || (requestKey && member.keys.includes(requestKey))) {
    if (requestKey && !member.keys.includes(requestKey)) member.keys.push(requestKey);
    return;
  }
  member.keys.push(draft.effectKey);
  if (requestKey) member.keys.push(requestKey);
  const cred: ExplorationCredential = {
    actionEventId: draft.effectKey, memberId: who, kind: draft.kind, at, day: dayOf(g, at),
    units: draft.units, varieties: [...draft.varieties], objectIds: [...draft.objectIds], origin,
  };
  member.credentials.push(cred);
  addStat(member.stats, cred);
  if (origin === 'live') addStat(member.fresh, cred);
  consider(member, cred);
}

interface Historical { at: number; draft: CareDraft }

function historical(g: Garden, who: string): Historical[] {
  const out: Historical[] = [];
  for (const event of g.landscapeEvents) {
    if (event.by !== who) continue;
    const item = landscapeItem(event.itemId);
    out.push({ at: event.at, draft: { index: 0, kind: 'cleanup', effectKey: `cleanup:${event.itemId}`, units: 1, varieties: [item?.kind ?? ''], objectIds: [event.itemId] } });
  }
  for (const sign of g.signs) if (sign.by === who) out.push({ at: sign.at, draft: { index: 0, kind: 'sign', effectKey: `sign:${sign.id}`, units: 1, varieties: ['sign'], objectIds: [sign.id] } });
  for (const note of g.notes) {
    if (note.by === who) out.push({ at: note.at, draft: { index: 0, kind: 'hideNote', effectKey: `hide:${note.id}`, units: 1, varieties: ['note'], objectIds: [note.id] } });
    if (note.foundBy === who && note.foundAt) out.push({ at: note.foundAt, draft: { index: 0, kind: 'findNote', effectKey: `find:${note.id}`, units: 1, varieties: ['note'], objectIds: [note.id] } });
  }
  for (const happening of g.happenings) {
    if (happening.kind !== 'cat' || !(happening.catClaimedBeforeRetirement ?? happening.claimedBy)?.includes(who)) continue;
    out.push({ at: happening.at, draft: { index: 0, kind: 'cat', effectKey: `cat:${happening.id}`, units: 1, varieties: ['cat'], objectIds: [happening.id] } });
  }
  return out.sort((a, b) => a.at - b.at || (a.draft.effectKey < b.draft.effectKey ? -1 : 1));
}

/** Import personally authored evidence once. Shared logs, nicknames and regrowth rows are not evidence. */
export function migrateExploration(g: Garden, _now: number) {
  if (g.exploration && g.exploration.version !== 1) return;
  const exploration: Exploration = g.exploration ??= { version: 1, members: {} };
  exploration.members ??= {};
  if (!exploration.cohort) {
    const veteran = unprovableHistory(g);
    for (const member of g.members) {
      const row = exploration.members[member.id] ??= blank();
      row.veteran = veteran;
    }
    exploration.cohort = true;
  }
  for (const member of g.members) exploration.members[member.id] ??= blank();
  for (const member of g.members) {
    const row = exploration.members[member.id];
    for (const item of historical(g, member.id)) remember(g, row, member.id, item.draft, item.at, 'history');
  }
}

/** Dedup by effect identity and, when present, by the request that caused it. History is already imported. */
export function commitExploration(g: Garden, who: string, requestId: string, drafts: CareDraft[], now: number) {
  if (g.exploration?.version !== 1 || !drafts.length) return;
  const member = g.exploration.members[who] ??= blank();
  const validRequest = REQUEST_ID.test(requestId);
  for (const draft of drafts) {
    const requestKey = validRequest ? `req:${requestId}:${draft.index}:${draft.kind}` : '';
    remember(g, member, who, draft, now, 'live', requestKey);
  }
}
