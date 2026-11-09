# Garden economy ledger (DUET-23)

DUET-46 implements the disabled encrypted R2 archive and isolated recovery workflow on top of this
ledger. See [archive.md](archive.md) for its migration, invariants, reproduction and activation checks.

## Scope and deployment

The game state remains authoritative. This change persists the existing event contract from
PRs #61, #64 and #67; it adds no gameplay, pricing changes, player statistics UI or new resource sources.
Deployment order:

1. Apply `db/garden.sql`, then `db/garden-economy.sql`, to an isolated Neon branch using a direct connection. Both schema files are rerunnable.
2. Run the integration checks below. Review the schema diff, then have the database owner apply the migration to the intended deployment database before the API code ships.
3. Configure `GARDEN_LEDGER_ADMIN_TOKEN` as an independent random secret of at least 32 characters. A missing/short secret disables statistics access. Never put it in Vite configuration, URLs, player requests, logs or public health responses.
4. Deploy the handlers. Existing saves adopt an opening baseline on their first successful mutation, without changing their JSON format or inventing past income. Reads and garden creation do not reconstruct historical transactions.

No production database was accessed or migrated during acceptance. Neon deployment, real daily-active
load, cross-region latency and R2 restoration remain operational validation work.

## Atomicity, identity and privacy

Each optimistic attempt gets a new buffer. Game rules and copy-based story/request processing run
synchronously under `withLedger`; asynchronous I/O occurs after the sink is removed. The successful
garden `UPDATE` calls a volatile recorder in its `RETURNING` clause. State, receipt insertion,
detail insertion, daily aggregates, account balances and observations are committed or rolled back
together. No additional HTTP write or best-effort background callback exists. A failed CAS emits
no rows. A database error propagates; there is no state-only fallback.

The unique key is `(garden_id,event_id)`. The garden identifier is an opaque UUID stored outside
the JSON save. Settlement keys are stable across polling/offline replay. Action keys are qualified
by the successful garden version and their occurrence within the synchronous attempt, because the
upstream timestamp-only keys can repeat for multiple actions. The transaction identifier is
`(garden_id,transaction_version)`. Payload hashes and compact keys are retained indefinitely, so
pruning detail cannot cause replay to inflate a daily aggregate. A key reused with a different
payload aborts the commit and raises an error.

Only the `LedgerEvent` contract fields and an allowlist of reference identifiers are serialized.
There is no garden name, pairing code, note/message text, story prose, recipe description, weather
coordinate, or arbitrary metadata object. Actor/member IDs and personal account IDs are available
only through the administrator endpoint. The operator-view token and ordinary player credentials
grant no statistics access; the endpoint does not return private garden state.

## Accounts, dates and reconciliation

- Incoming/outgoing include all actual account postings. Internal transfers have equal opposite
  postings and separate transfer counters; they never increment `created`. Conversion separately
  consumes raw inputs and creates products. `loss` is distinct from consumption. `overflow` is
  informational and affects no balance.
- Opening balances come from the first persisted save. Current ledger balances are updated only
  by newly inserted postings, while observed balances are independently read from the resulting
  save. `observed_balance-ledger_balance` identifies missing/incorrect upstream events rather
  than fabricating adjustments that hide them.
- Read-only snapshots include shared petals/stock/special items, warehouse-upgrade prepayments,
  personal bags, both train depots, freight depots, cargo and paid factory inputs. Capacity
  reservations are excluded. Input cargo is not counted again as factory stock. Fuel uses the
  existing cumulative whole-unit burn contract; its fractional unbilled remainder is not a loss.
- Existing factory events are emitted at collection/loading, with completion as their business
  time. Until then paid orders retain inputs in the accounting custody model. These are not
  physical per-frame production snapshots. Later collection can revise an earlier business day.
- Business timestamps are UTC. Local days use the garden's existing fixed UTC offset `g.tz`,
  frozen at adoption. This preserves the game's day convention; it is not an IANA/DST conversion.
  Offset changes abort instead of silently reclassifying history.
- `garden_economy_daily_report` computes opening/closing over **all** retained daily net changes
  plus the baseline, before the API date range is filtered. Late offline facts update their
  original business day and subsequent calculated balances. Do not sum account closing balances
  across dates, or count transfer arrivals as global production.
- Daily observations retain the last committed inventory observation for each local day. They
  are partial-day observations, not claims of a midnight poll. `observedDays` distinguishes a
  committed observation with zero flow from an unobserved day; an unobserved day does not prove
  that no player visited. Pre-adoption and the first partial day are not complete historical data.

`garden_economy_commit` server logs contain inserted-event count, CAS attempts, elapsed time and
the count of account discrepancies, with no pairing code, actor or resource values. A nonzero
discrepancy uses error severity. Configure a log alert for `mismatches > 0` and SQL collision errors;
track duration P95, retry rate, row/index sizes and archive lag. Alert routing is a deployment task.

## Administrator API

`GET /api/garden/economy?garden=<internal-uuid>&mode=events`

Supply `Authorization: Bearer <administrator-secret>` from a trusted server/admin client.
The database owner can resolve `gardens.economy_id`; there is no public UUID/pairing-code lookup.
Responses use `Cache-Control: no-store`. Unauthorized requests are rejected before opening a DB connection.

| Parameter | Meaning |
| --- | --- |
| `garden` | Required internal UUID; pairing codes are rejected |
| `mode` | `events` (default), `daily`, `flows`, `balances` |
| `since`, `until` | UTC timestamps; defaults to the last 30 days. Detail is `[since,until)`, limited to the latest 30 days. Daily/flow modes include every local date touched by the range, up to 366 days per request |
| `resource`, `account` | Exact resource/account filters |
| `reason` | Exact reason filter for events/flows |
| `refKey`, `refValue` | Exact event/flow reference filter: order, delivery, route, trip, project, factory, island, recipe or equipment |
| `limit` | 1–500, default 100 |
| `cursor` | Detail keyset cursor returned as `nextCursor`; keep all filters/range fixed while paging |
| `offset` | Daily/flow/balance pagination, bounded to 100,000; returned as `nextOffset` |

`coverage` includes adoption time, fixed UTC offset and the latest recorded garden version.
`daily` returns per-account net changes, creation/consumption/loss/transfer counters, computed
opening/closing and any observed closing value. Dates without flows are sparse; check `observedDays`
instead of inventing zero-income history. `flows` retains source/destination, actor, reason and
reference dimensions for logistics/factory/project drill-down beyond the detail window.
`balances` returns baseline, ledger balance, observed balance and discrepancy. Reasons/references
apply to flows/events, not balance totals; filtering only a subset of flows cannot produce a complete balance.

## Thirty-day window and the DUET-46 handshake

Online detail queries use business time and reject older windows. All newly committed events,
including old offline facts, are initially written; no event is discarded just because it is old.
Retention uses **UTC ingestion days** (`recorded_at`), so late business-time facts are archived in
a newly recorded bucket rather than altering an old archived bucket. Without archival, old detail
remains safely stored and archive lag/storage must be monitored.

DUET-46 must upload all rows for one `(garden_id,recorded_day)`, verify the object checksum/count
and a restoration check, then register an immutable `garden_economy_archives` receipt with its
object key, event count, SHA-256 and verification time. The canonical database-side SHA-256 is:

```sql
SET timezone='UTC';
SET datestyle='ISO, YMD';
SELECT count(*), sha256(convert_to(string_agg(
  e.event_id || ':' || encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),
  E'\n' ORDER BY e.event_id COLLATE "C"),'UTF8'))
FROM garden_economy_events e
WHERE e.garden_id = :garden_id
  AND e.recorded_at >= :recorded_day::timestamp AT TIME ZONE 'UTC'
  AND e.recorded_at < (:recorded_day::date + 1)::timestamp AT TIME ZONE 'UTC';
```

This hashes every actual detail column, not merely precomputed business-event receipts. DUET-46
must preserve these values and either use this SQL canonicalization after restoration or an
equivalent serialization; this is a logical dataset checksum, separate from an object-file checksum.

The database owner/explicitly granted archiver may call `garden_prune_economy(uuid,date)`.
Execution is revoked from PUBLIC. It locks the parent garden row against concurrent commits,
requires the entire ingestion bucket to be older than 30 days, and rechecks the exact count and
checksum. Missing verification or a changed row refuses deletion. Successful retries are no-ops
using `pruned_at`. Only detail is removed: all summaries, observations, account balances, receipts,
characters, equipment and story/save data remain. This PR installs no scheduler and writes no
archive-success records outside disposable integration tests.

## Reproduction and evidence

```sh
npm test
npm run typecheck
npm run build
docker run --name ledger-review -e POSTGRES_HOST_AUTH_METHOD=trust -d postgres:17-alpine
GARDEN_LEDGER_TEST_CONTAINER=ledger-review npm run test:garden:ledger:db
# On a separate disposable database with both migrations applied:
docker exec -i ledger-review psql -U postgres -v ON_ERROR_STOP=1 < db/garden.sql
docker exec -i ledger-review psql -U postgres -v ON_ERROR_STOP=1 < db/garden-economy.sql
docker exec -i ledger-review psql -U postgres -v ON_ERROR_STOP=1 < games/garden/scripts/benchmark-ledger.sql
```

The integration runner creates a fresh test database inside the named disposable container each run.
It does not consume `GARDEN_DATABASE_URL`. Tests cover migration reruns; real simultaneous CAS;
atomic rollback when SQL rejects an event; action-key collisions; batch rejection; request replay;
donation/prepayment; warehouse purchases; personal deposit/loss; paid factory conversion; train
allocation/departure/arrival; a deterministic actual storm loss; local dates; recent detail pagination;
admin-only queries; archive absence/checksum/window gates; and deduplication after pruning.
The default suite additionally tests snapshots, reservations, fuel rounding, field allowlisting and authorization bounds.

Synthetic PostgreSQL 17 measurements from this workspace (44 KiB JSON state, ten events per CAS,
100/500/1,000 commits; client/network latency excluded):

| Daily events | Baseline DB P95 | Ledger DB P95 | Added ledger relation/index storage |
| --- | --- | --- | --- |
| 1,000 | 2.027 ms | 4.658 ms | 876,544 bytes |
| 5,000 | 1.675 ms | 4.486 ms | 3,629,056 bytes |
| 10,000 | 1.790 ms | 5.109 ms | 7,151,616 bytes |

At 16k combined synthetic events the detail relation including indexes occupied 7,405,568 bytes
(4,161,536 index bytes); retained idempotency keys occupied 2,990,080 bytes (1,351,680 index bytes).
These measurements include local table-page allocation/dead tuples and this synthetic distribution,
not a Neon bill or a forecast of every production dimension. Benchmark transactions roll back.

The local SQL-only relative increase exceeds 10%; the absolute increase is approximately 2.6–3.3 ms.
The **end-to-end P95 growth target of at most 10% is not verified**. A representative Neon branch,
real request distribution and network path are required before making that claim. The existing
one-SELECT/one-UPDATE HTTP round-trip count is unchanged; no per-event HTTP calls were added.
