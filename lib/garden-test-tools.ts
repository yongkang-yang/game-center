// SERVER ONLY: fixture adjustments are accounted separately from actual business operations.
import { normalize, type Garden } from '../games/garden/src/sim.js';
import { applyTestCheat, validateTestCheat } from '../games/garden/src/test-garden.js';
import { ledger, observeLedger, type LedgerEvent } from '../games/garden/src/economy.js';
import { accountBalances } from './garden-ledger.js';
import { HttpError } from './game-db.js';
import type { Sql } from './garden-store.js';

export function requireTestGarden(g: Garden) {
  if (g.test !== true) throw new HttpError(403, '只有测试花园可以这样做');
}

export function runTestCheat(g: Garden, value: unknown, now: number) {
  requireTestGarden(g);
  validateTestCheat(value);
  const before = accountBalances(g), events: LedgerEvent[] = [];
  // Work on a copy: validation or a denied scenario must never leave partial fixture changes.
  const copy = structuredClone(g);
  let message: string | undefined;
  observeLedger((e) => events.push(e), () => {
    normalize(copy, now);
    message = applyTestCheat(copy, value, now);
  });
  const expected = new Map(before.map((b) => [JSON.stringify([b.account, b.resource]), b.amount]));
  for (const e of events) {
    if (e.kind === 'overflow') continue;
    for (const [account, sign] of [[e.from, -1], [e.to, 1]] as const) {
      if (!account || account.startsWith('source:') || account.startsWith('sink:')) continue;
      const key = JSON.stringify([account, e.resource]);
      expected.set(key, (expected.get(key) ?? 0) + sign * e.amount);
    }
  }
  let seq = 0;
  // Include accounts emptied by a fixture, even when no longer present in the row.
  const after = accountBalances(copy, [...before, ...[...expected.keys()].map((key) => {
    const [account, resource] = JSON.parse(key); return { account, resource, amount: 0 };
  })]);
  for (const b of after) {
    const delta = b.amount - (expected.get(JSON.stringify([b.account, b.resource])) ?? 0);
    if (!delta) continue;
    const account = b.account as LedgerEvent['to'];
    ledger({ id: `act:${now}:operator:test-setup:${seq++}`, at: now, kind: delta > 0 ? 'create' : 'consume',
      resource: b.resource, amount: Math.abs(delta), from: delta > 0 ? 'source:operator-test' : account,
      to: delta > 0 ? account : 'sink:operator-test', actor: null, reason: 'operator-test-setup' });
  }
  Object.assign(g, copy);
  return message ?? '';
}

/** Pairing codes are resolved on the server, and every query rechecks the flag in SQL. */
export async function inspectTestLedger(sql: Sql, code: string) {
  const [row] = await sql`SELECT state FROM gardens WHERE code=${code}
    AND state->'deletedTest' IS DISTINCT FROM 'true'::jsonb`;
  if (!row) throw new HttpError(404, '找不到这个花园');
  requireTestGarden(row.state as Garden);
  const balances = await sql`SELECT a.account, a.resource, a.ledger_balance, a.observed_balance,
    a.observed_balance-a.ledger_balance AS discrepancy FROM garden_economy_accounts a
    JOIN gardens g ON g.economy_id=a.garden_id WHERE g.code=${code} AND g.state->'test'='true'::jsonb
    ORDER BY a.account,a.resource LIMIT 200`;
  const events = await sql`SELECT e.event_id,e.occurred_at,e.kind,e.resource,e.amount,e.from_account,e.to_account,e.reason
    FROM garden_economy_events e JOIN gardens g ON g.economy_id=e.garden_id
    WHERE g.code=${code} AND g.state->'test'='true'::jsonb ORDER BY e.recorded_at DESC,e.event_id DESC LIMIT 40`;
  return { balances, events };
}
