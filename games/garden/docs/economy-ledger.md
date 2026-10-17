# Duet Garden economy: ledger-ready contract

Planning: [BD-295](https://linear.app/yongkang/issue/BD-295) (ledger), [BD-296](https://linear.app/yongkang/issue/BD-296) (R2 archive), [BD-230](https://linear.app/yongkang/issue/BD-230) (central storage).

The garden row in `gardens.state` stays the **only authority for balances**. The ledger only observes. Nothing in this contract stores ledger rows in the garden JSONB.

## What exists now (`src/economy.ts`)

- **One SP table** (`SP`). Warehouse, factory depot, train cargo and freight all use it. Do not add another weight table.
- **One reservation model**: destination space is reserved at departure and becomes stock only on arrival. Central deliveries (`warehouse.central.deliveries`) and every other movement (voyages, train trips) via `reserveInbound(w, key, cargo)` / `releaseInbound(w, key)` are all counted in SP by `reservedSP()`. Features must not add their own per-kind `reserved` counters.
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

## Left for BD-295 / BD-296

- Neon ledger and daily-summary tables, admin-only queries.
- Installing the sink inside the garden-row update so state and ledger rows commit in one transaction (or a transactional outbox); `lib/garden-store.ts` needs an explicit transaction boundary for that. A failed optimistic retry must discard its buffered events.
- 30-day detail window and R2 archiving.
