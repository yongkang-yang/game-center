// Economy event contract (BD-230 / BD-295).
//
// The garden state stays the only authority for balances. Every business-level change of a
// conserved resource (petals, materials, special items, fuel) is also described as a LedgerEvent
// and handed to a request-scoped sink. Nothing here is stored in the garden JSONB: garden-store
// installs a sink inside the same PostgreSQL statement that saves the garden row, and a
// failed optimistic retry simply discards its buffered events.
//
// Rules every feature must follow:
// - One SP table (below). No feature keeps its own storage weights.
// - Moving stock between places is a `transfer`, never a second `create`.
// - Production is `convert-in` (inputs used) plus `convert-out` (product made) at the factory.
// - A full warehouse that pauses a delivery is not a loss. Only a real, permanent loss is `loss`.
// - Event IDs are deterministic business keys so offline catch-up, replays and concurrent
//   members never double-count (the BD-295 table will use `id` as its unique key).
import type { MaterialId } from './materials.js';

/** Storage points per unit. The single source of truth for warehouse, depot and cargo capacity. */
export const SP: Record<MaterialId, number> = {
  wood: 2, stone: 2, sand: 1, ore: 2, obsidian: 2, sulfur: 1, crude: 2, seed: 1, ice: 1, cold_ore: 2, jade: 2, spirit_herb: 1, spirit_wood: 2,
  plank: 2, brick: 2, glass: 1, metal: 1, cement: 2, steel: 3,
  asphalt: 2, fuel: 2, milk: 1, egg: 1, fertilizer: 1,
};

/** Where a resource is. Shared garden accounts, per-member accounts, and outside sources/sinks. */
export type Account =
  | 'shared:petals' | 'shared:warehouse' | 'shared:warehouse-upgrade' | 'shared:lighthouse'
  | `shared:transit:${string}` | `shared:factory:${string}` | `shared:depot:${string}`
  | `personal:${string}:bag`
  | `source:${string}` | `sink:${string}`;

export type LedgerKind =
  | 'create' | 'consume' | 'transfer' | 'convert-in' | 'convert-out'
  | 'donate' | 'purchase' | 'loss'
  /** Informational: offered to a full warehouse and not created. Changes no balance. */
  | 'overflow';

/** Identifier-only drill-down dimensions. Descriptions and arbitrary metadata are excluded. */
export const LEDGER_REF_KEYS = ['order', 'delivery', 'route', 'trip', 'project', 'factory', 'island', 'recipe', 'equipment'] as const;

export interface LedgerEvent {
  id: string;
  /** Business time (UTC ms). Clock settlements use the moment they actually happened. */
  at: number;
  kind: LedgerKind;
  /** A MaterialId, 'petals', or a special item id. */
  resource: string;
  /** Always a positive integer; direction is given by from/to. */
  amount: number;
  from: Account | null;
  to: Account | null;
  /** Member id, or null for clock-driven settlements. Server-side only. */
  actor: string | null;
  /** Operation or settlement name, e.g. 'daily', 'supplyFactory', 'delivery-arrive'. */
  reason: string;
  ref?: Partial<Record<typeof LEDGER_REF_KEYS[number], string>>;
}

export type LedgerSink = (event: LedgerEvent) => void;

// Game rules run synchronously inside one request, so a module-level sink is safe and also
// follows structuredClone() copies (applyStoryRequest mutates a copy of the row).
let sink: LedgerSink | null = null;

/** Runs `fn` with ledger events delivered to `target`. Nested calls are rejected. */
export function withLedger<T>(target: LedgerSink, fn: () => T): T {
  if (sink) throw new Error('withLedger is not re-entrant');
  sink = target;
  try { return fn(); } finally { sink = null; }
}

export const ledgerActive = () => sink !== null;

/** Observe a synchronous fixture operation while preserving the enclosing persistence sink. */
export function observeLedger<T>(observe: LedgerSink, fn: () => T): T {
  const previous = sink;
  sink = (event) => { previous?.(event); observe(event); };
  try { return fn(); } finally { sink = previous; }
}

/** Emits one event. Zero/invalid amounts are ignored; no sink means no-op (client, previews). */
export function ledger(event: LedgerEvent) {
  if (!sink || !Number.isSafeInteger(event.amount) || event.amount <= 0) return;
  sink(event);
}

/** Deterministic ID for an event caused by one player action. */
export const actionEventId = (now: number, who: string, op: string, seq: number) => `act:${now}:${who}:${op}:${seq}`;
