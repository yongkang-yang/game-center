# Duet Garden economy: ledger-ready contract

Planning: [DUET-23](https://oci-tokyo-openclaw.tail2ed37d.ts.net:9444/yongkang/browse/DUET-23) (ledger), [DUET-46](https://oci-tokyo-openclaw.tail2ed37d.ts.net:9444/yongkang/browse/DUET-46) (R2 archive), [DUET-53](https://oci-tokyo-openclaw.tail2ed37d.ts.net:9444/yongkang/browse/DUET-53) (central storage).

The garden row in `gardens.state` stays the **only authority for balances**. The ledger only observes. Nothing in this contract stores ledger rows in the garden JSONB.

## What exists now (`src/economy.ts`)

- **One SP table** (`SP`). Only materials use SP. Decorations, collectibles, and other special items use zero SP, including when carried in a delivery. Their quantities and existing ledger transfers are independent of capacity.
- **One reservation model.** Material space is reserved at departure and becomes stock only on arrival. `reservedSP()` counts the material portion of central deliveries (`warehouse.central.deliveries`) and every other movement (voyages, train trips) tracked via `reserveInbound(w, key, cargo)` / `releaseInbound(w, key)`. Features must not add their own per-kind `reserved` counters.
- **Ledger events** (`LedgerEvent`) are emitted through `ledger()` into a request-scoped sink installed with `withLedger(sink, fn)`. Without a sink (browser, previews, unsaved reads) nothing is emitted.
- **Accounts**: `shared:petals`, `shared:warehouse`, `shared:warehouse-upgrade`, `shared:lighthouse`, `shared:transit:<delivery>`, `shared:factory:<id>`, `shared:depot:<id>`, `personal:<member>:bag`, and outside `source:<reason>` / `sink:<reason>`.

## Rules for every feature

1. A move between places is a `transfer` (same resource, same amount). Never record it as new output.
2. Production is `convert-in` (inputs used) plus `convert-out` (product made) at the factory account.
3. A paused delivery (full warehouse, no fuel) is not a loss. A permanent loss is a `loss` event of its own.
4. Materials offered to a full warehouse and not stored are `overflow` (informational, no balance change).
5. Event IDs are deterministic business keys (`delivery:<id>:arrive:<item>`, `order:<id>:out`, `act:<now>:<member>:<op>:<n>`). Replays, offline catch-up and the two members acting concurrently must produce the same IDs, never extra events.
6. Explicit transfers/conversions are emitted by the feature. Every other action is covered by the diff fallback in `warehouse.ts` (petals, materials and special items that went up are `create`, that went down are `consume`). List a new op in `EXPLICIT_LEDGER_OPS` when it emits its own events.
7. Ledger events must not carry private messages, coordinates, or undiscovered story/recipe content.

## The warehouse "recent changes" list

`warehouse.central.history` is a **bounded UI cache** (`HISTORY_PER_ITEM` per item, `HISTORY_TOTAL` overall) for the warehouse panel. It is not the ledger and must not grow into one.

## Persistence and administrator queries (DUET-23)

- `db/garden-economy.sql` adds independent detail, idempotency, daily flow, account and observation tables. Apply it after `db/garden.sql` and before deploying the API change.
- `lib/garden-store.ts` buffers synchronous rule events per optimistic attempt. The winning `UPDATE ... WHERE version ... RETURNING garden_record_economy(...)` writes state, detail, receipts and summaries in **one PostgreSQL statement/transaction**, using the existing Neon HTTP driver. A losing CAS never calls the recorder; an SQL failure rolls back the whole update.
- Settlement keys remain unchanged. Legacy `act:<timestamp>:...` keys gain a committed-version/occurrence suffix so repeated actions in one batch, or two successful requests in one millisecond, cannot silently collide. Exact settlement replay is ignored; a conflicting payload aborts the commit.
- The first successful tracked mutation adopts the existing balances as an opening observation. It does not manufacture earlier income from the bounded UI log. `gardens.economy_id` is the opaque internal identifier; pairing codes and garden text are absent from ledger rows.
- `GET /api/garden/economy` is read-only and requires a separate server-side administrator bearer token. It exposes recent detail, long-term daily accounts/flows, independent balance observations and discrepancies. It never participates in the player API or client bundle.
- The detail query window is 30 UTC days by business time. Cleanup is disabled until DUET-46 supplies a verified archive receipt; cleanup can only remove closed ingestion-day buckets older than 30 days whose exact count/checksum still match. Daily tables and compact idempotency keys survive cleanup.

Deployment, query parameters, archive handshake, accounting limits and measured performance are documented in [ledger acceptance](../../../docs/garden-economy/acceptance.md).

## Left for DUET-46

R2 upload, compressed archive format, recovery validation, receipt registration and scheduled cleanup. There is deliberately no cleanup cron or archive-success shortcut in DUET-23.
