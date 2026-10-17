// Read-only operator access to any garden, for support and bug checks. Every opened garden is recorded in two
// places: the garden itself (so both members are told, with the stated reason) and the
// garden_operator_access table (an audit trail the operator cannot edit from here).
//   GET /api/garden/operator?list=1                      -> { gardens: [{ code, name, members, updatedAt }] }
//   GET /api/garden/operator?code=XXXXXX&reason=...      -> { garden, now, viewAs }
// Auth: header x-operator-token must equal GARDEN_OPERATOR_TOKEN (at least 24 characters). Without the
// variable the endpoint does not exist (404). Nothing the operator does in the page is ever written back.
import { gameDb, json, fail, sha256, HttpError } from '../../lib/game-db.js';
import { update, normCode } from '../../lib/garden-store.js';
import { memberView } from '../../lib/garden-mysteries.js';
import { applyAll, normalize, recordOperatorView } from '../../games/garden/src/sim.js';

async function authorize(req: Request) {
  const expected = process.env.GARDEN_OPERATOR_TOKEN ?? '';
  if (expected.length < 24) throw new HttpError(404, 'Not found');
  const given = req.headers.get('x-operator-token') ?? '';
  // compare digests so the check does not leak the token through timing
  if ((await sha256(given)) !== (await sha256(expected))) throw new HttpError(401, '运营口令不对');
}

export async function GET(req: Request) {
  try {
    await authorize(req);
    const sql = gameDb('garden');
    const url = new URL(req.url);
    if (url.searchParams.has('list')) {
      // Listing shows only what is needed to pick a garden: no nicknames, notes or messages.
      const rows = await sql`SELECT code, state->>'name' AS name, jsonb_array_length(state->'members') AS members, updated_at
        FROM gardens ORDER BY updated_at DESC LIMIT 200`;
      return json({ gardens: rows.map((r) => ({ code: r.code, name: r.name, members: r.members, updatedAt: new Date(r.updated_at).getTime() })) });
    }
    const code = normCode(url.searchParams.get('code'));
    const reason = String(url.searchParams.get('reason') ?? '').trim();
    if ([...reason].length < 2 || [...reason].length > 80) throw new HttpError(400, '请写明查看原因（2-80 字），玩家会看到这条原因');
    const at = Date.now(), id = crypto.randomUUID();
    // Tell the members first (404 for an unknown code): the visit goes into the garden itself, the only
    // change this endpoint makes to a garden. Then the audit row, before any garden content is returned.
    const { g } = await update(sql, code, (x, now) => { normalize(x, now); recordOperatorView(x, id, now, reason); });
    await sql`CREATE TABLE IF NOT EXISTS garden_operator_access (id uuid PRIMARY KEY, code text NOT NULL, reason text NOT NULL, at timestamptz NOT NULL DEFAULT now())`;
    await sql`INSERT INTO garden_operator_access (id, code, reason) VALUES (${id}, ${code}, ${reason})`;
    const viewAs = g.members[0]?.id;
    if (!viewAs) throw new HttpError(404, '这个花园还没有成员');
    applyAll(g, [], viewAs, at); // settle to now in memory only
    return json({ garden: memberView(g, viewAs), now: at, viewAs });
  } catch (e) { return fail(e); }
}
