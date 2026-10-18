# Operator test scenarios

These tools extend the existing test garden panel and `POST /api/garden/operator`.
Every request requires `x-operator-token`; every scenario and diagnostic additionally
requires the persisted garden flag to be the boolean `test: true`. Player credentials
alone never authorize these operations. Ordinary gardens are refused before normalization.
No production player data is used by the automated tests.

Use `{ "op": "cheat", "code": "<test garden code>", "cheat": { ... } }`.
The panel displays each result persistently, including the relevant trip or voyage ID.

| System | Cheat | Setup and verification |
| --- | --- | --- |
| Lighthouse | `lighthouseFuel`, `state: full/low/empty` | Inspect tank/light state; use the regular lighthouse panel to test warehouse or emergency refueling. Low fuel plus time skipping tests depletion. |
| Weather | `weather`, `state: clear/thunder` | Creates fresh test weather and ten minutes of navigation evidence. Repeat to renew it; later real-weather observations can replace it. |
| Weather loss | `freight`, `state: storm` | Runs real one-minute sailboat voyages between named fixture depots, up to 64 attempts until the first accident. Uses normal deterministic draws and the current power/range rules. Reports loss and unloaded cargo; does not force an accident or change production probabilities. All-safe batches are explicitly reported and can be repeated. |
| Fuel outage | `freight`, `state: outage` | Starts a loaded voyage, empties the tank, checks that a new empty repositioning voyage is denied, then settles the original voyage. Reports the arrival and leaves the tank empty for refueling checks. |
| Railway/factory | `railway`, `state: load/produce/advance` | First build the factory island and sawmill with the existing ordered construction shortcut. `load` seeds and sends eight wood through actual allocation; `advance` moves the garden clock by 30 minutes; `produce` queues a real sawmill order. Advance again for loading/reservation, then again for arrival. Results include depot stock and cumulative delivered planks. Existing jobs and trips are preserved; conflicting setup requests explain the next action. |
| Storage | `warehouse`, `state: full/empty/delivery` | Fill only free SP; empty only ordinary shared materials while preserving reservations, personal bags and collections. Delivery starts eight wood in transit and reserves 16 SP through the real freight adapter. Full storage denies departure. |
| Arrival | `advanceMinute` | Advances this garden's clock one minute and settles actual transport. Repeating settlement cannot unload or lose the same cargo twice. |
| Ledger | `op: inspectTest` (no cheat) | Read up to 200 account observations/discrepancies and the last 40 ingested events for this test garden. SQL rechecks the test flag. This is separate from the global ledger administrator API and grants no access to other gardens. The local dev server explicitly reports memory-only balances. |

Scenarios keep monotonic trip/order/voyage IDs, permanent fuel receipts and burn
counters. Fixture depot resets apply only to `operator-test-*` depots. Scenarios
can deliberately replace test stock and fuel; all such adjustments, including the
older petals/material cheats, receive `operator-test-setup` create/consume events.
Actual transfers, conversions, fuel consumption and losses retain their business
events. Setup corrections account for the residual balance change after those
events; this accounting mechanism is limited to operator fixtures and is never
used by normal player actions. Garden JSONB stores no ledger history.

The existing CAS writer buffers each attempt and atomically saves the winning
state and ledger. Rejected scenarios do not save a partial fixture; losing CAS
attempts discard their events. `act:` setup IDs receive committed-version and
occurrence suffixes, while settlement IDs remain deterministic.

Farm care, daily eggs, nighttime herding and scenery regrowth use the existing
build/max-level/time tools and their ordinary interactions. Archive upload,
decryption and cleanup remain in the isolated archive verification workflow;
there is no game-panel control that runs production archive or cleanup jobs.

Validation: `npm test`, `npm run typecheck`, `npm run build`. The operator HTTP
suite uses a disposable in-memory SQL adapter to verify authentication, malformed
requests, strict flags, atomic refusal, optimistic retry, accounting reconciliation,
repeatability and scoped diagnostic queries. Existing transport and ledger suites
continue to cover business settlement independently of the fixture corrections.
