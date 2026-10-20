// Wire contract for personal effective-action tallies. Thresholds stay on the server.
export type ExplorationKind =
  | 'cleanup' | 'regrow' | 'plant' | 'water' | 'harvest'
  | 'feedFish' | 'feedPet' | 'pet' | 'ball'
  | 'cat' | 'shake' | 'observe'
  | 'sign' | 'hideNote' | 'findNote';

export interface ExplorationStat {
  operations: number;
  units: number;
  days: number[];
  varieties: string[];
}
export interface ExplorationCredential {
  actionEventId: string;
  memberId: string;
  kind: ExplorationKind;
  at: number;
  day: number;
  units: number;
  varieties: string[];
  objectIds: string[];
  origin: 'history' | 'live';
}
export interface ExplorationTrigger { id: string; at: number; actionEventId: string }
export interface MemberExploration {
  veteran: boolean;
  stats: Partial<Record<ExplorationKind, ExplorationStat>>;
  fresh: Partial<Record<ExplorationKind, ExplorationStat>>;
  credentials: ExplorationCredential[];
  keys: string[];
  triggers: ExplorationTrigger[];
}
export interface Exploration {
  version: 1;
  /** Set on the first server pass so later joiners are not marked veteran. */
  cohort?: boolean;
  members: Record<string, MemberExploration>;
}
/** One successful effect emitted by the rules. Ignored unless a server collector is installed. */
export interface CareDraft {
  index: number;
  kind: ExplorationKind;
  effectKey: string;
  units: number;
  varieties: string[];
  objectIds: string[];
}

let sink: ((draft: CareDraft) => void) | null = null;
let careIndex = 0;

/** Action index inside the current batch. Client calls are harmless. */
export function setCareIndex(index: number) { careIndex = index; }

/** Record a successful effect. No collector means optimistic preview: nothing is stored. */
export function emitExploration(draft: Omit<CareDraft, 'index'>) {
  if (!sink || !draft.effectKey || draft.units < 1) return;
  sink({ ...draft, index: careIndex, varieties: [...draft.varieties], objectIds: [...draft.objectIds] });
}

/** Collect drafts from a synchronous rule application. Restores any outer collector. */
export function collectCare<T>(fn: () => T): { value: T; drafts: CareDraft[] } {
  const drafts: CareDraft[] = [];
  const previous = sink;
  sink = (draft) => drafts.push(draft);
  try { return { value: fn(), drafts }; }
  finally { sink = previous; }
}

/** Missing saves have no tallies. A future schema is kept and not rewritten. */
export function normalizeExploration(value: Exploration | undefined): Exploration | undefined {
  if (!value) return undefined;
  if (value.version !== 1) return value;
  value.members ??= {};
  return value;
}
