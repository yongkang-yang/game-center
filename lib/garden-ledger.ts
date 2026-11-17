// SERVER ONLY. Balances are observations, never a replacement for gardens.state.
import { START_PETALS, type Garden } from '../games/garden/src/sim.js';
import { FACTORIES } from '../games/garden/src/industry.js';
import { LEDGER_REF_KEYS, type LedgerEvent } from '../games/garden/src/economy.js';

export interface AccountBalance { account: string; resource: string; amount: number }

/** Read the persisted accounting model without normalize(), which can settle overdue cargo.
 * Paid orders hold inputs until their explicit production event, even when ready but uncollected.
 * Reservations are capacity promises, never additional inventory. */
export function accountBalances(g: Garden, previous: AccountBalance[] = []): AccountBalance[] {
  const rows = new Map<string, AccountBalance>();
  const add = (account: string, stock: Partial<Record<string, number>>) => {
    for (const [resource, amount] of Object.entries(stock)) {
      if (!amount) continue;
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Invalid economy balance');
      const key = JSON.stringify([account, resource]);
      rows.set(key, { account, resource, amount: (rows.get(key)?.amount ?? 0) + amount });
    }
  };
  add('shared:petals', { petals: g.petals ?? START_PETALS });
  add('shared:warehouse', g.warehouse?.stock ?? {});
  const c = g.warehouse?.central;
  add('shared:warehouse', c?.special ?? {});
  add('shared:warehouse-upgrade', c?.upgrade ?? {});
  for (const [who, bag] of Object.entries(c?.bags ?? {})) {
    add(`personal:${who}:bag`, bag.stock); add(`personal:${who}:bag`, bag.special);
  }
  for (const d of c?.deliveries ?? []) add(`shared:transit:${d.id}`, d.stock);
  for (const f of FACTORIES) for (const o of g.industry?.queues?.[f.id] ?? []) {
    if (o.awaitingInputs) continue;
    if (c?.deliveries.some((d) => d.id === `input:${f.id}:${o.id}`)) continue;
    add(`shared:factory:${f.id}`, o.inputs ?? f.recipes.find((r) => r.id === o.recipe)?.inputs ?? {});
  }
  add('shared:depot:rail-home', g.railway?.outgoing ?? {});
  add('shared:depot:rail-factory', g.railway?.depot.stock ?? {});
  if (g.railway?.trip) add(`shared:transit:rail-trip-${g.railway.trip.id}`, g.railway.trip.cargo);
  for (const [id, w] of Object.entries(g.freight?.depots ?? {})) add(`shared:depot:${id}`, w.stock);
  for (const v of g.freight?.voyages ?? []) add(`shared:transit:${v.id}`, v.cargo);
  if (g.tropicalIsland?.bridge) add(`shared:transit:${g.tropicalIsland.bridge.id}`, g.tropicalIsland.bridge.cargo);
  // Fractional fuel is unbilled until the next whole-unit burn event. Preserve that remainder.
  const l = g.lighthouse, burned = l?.burned ?? 0;
  add('shared:lighthouse', { fuel: Math.round((l?.fuel ?? 60) + burned - Math.floor(burned + 1e-9)) });
  for (const b of previous) {
    const key = JSON.stringify([b.account, b.resource]);
    if (!rows.has(key)) rows.set(key, { ...b, amount: 0 });
  }
  return [...rows.values()];
}

/** Action keys predate batching and can repeat within a millisecond or a batch. Qualify only
 * those keys by the committed garden version and deterministic occurrence, leaving settlement
 * business keys unchanged across online/offline replay. Copy only the contract's minimal fields. */
export function bufferedEvents(events: LedgerEvent[], version: number): LedgerEvent[] {
  const occurrences = new Map<string, number>();
  return events.map((e) => {
    const n = occurrences.get(e.id) ?? 0; occurrences.set(e.id, n + 1);
    const id = e.id.startsWith('act:') ? `${e.id}:v${version}:n${n}` : e.id;
    const ref: NonNullable<LedgerEvent['ref']> = {};
    for (const key of LEDGER_REF_KEYS) {
      const value = e.ref?.[key];
      if (typeof value === 'string') ref[key] = value.slice(0, 256);
    }
    return { id, at: e.at, kind: e.kind, resource: e.resource, amount: e.amount,
      from: e.from, to: e.to, actor: e.actor, reason: e.reason, ref };
  });
}
