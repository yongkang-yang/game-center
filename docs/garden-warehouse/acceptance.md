# DUET-53 central warehouse

The toolbar's Warehouse button replaces the decoration entry. The five categories are raw materials, processed goods, farm goods, decorations, and special items/collections. This delivery adds no building, GLB, scene geometry, or startup model dependency. The existing factory-island building remains a loading/buffer location; its click opens the central warehouse UI.

## State and compatibility

`Garden.warehouse.stock` remains the sole authoritative shared material balance. `normalizeWarehouse` adds versioned central-storage metadata in place, identifies its location as the home island, and never copies the balance. Existing decoration inventory, placed decorations, saplings, personal/shared quest grants, paid factory orders, order IDs and schedules survive normalization. A legacy save over the new SP limit retains every item, can spend or donate, and cannot accept new material until there is room. Repeated normalization does not import anything again.

Material SP weights are defined in `warehouse-capacity.ts`. Levels have 100 / 200 / 400 SP. Stock and inbound reservations share this limit; outbound raw materials, factory input/output buffers, prepaid construction/upgrade contributions and personal bags are not central stock. Decorations and collections always use zero material SP. Future material identifiers for ore, seed and ice are included, without enabling new acquisition systems.

Upgrade contributions leave stock immediately and remain in `central.upgrade` across reloads. Both members can contribute incrementally. Completing an upgrade requires the next expected level and all contributions, consumes that escrow exactly once, and increases capacity without construction. Costs use the issue's initial baseline (12 planks / 8 bricks / 4 glass / 200 petals; then 12 steel / 20 cement / 20 glass / 15 metal / 800 petals).

The expansion and farm tests now supply and deliver construction materials in batches. The existing two-player pacing simulation reaches the first farm's material/petal requirements after 11 days.

## Transport and conservation

New factory UI actions use `supplyFactory` and `dispatchFactory`:

1. Input departure atomically pays the existing recipe, claims one existing queue slot and records the outgoing cargo. It no longer belongs to central stock. The order snapshots the paid inputs. Production starts after input arrival and previous orders, with the existing recipe duration and four-order limit.
2. Input arrival removes the outgoing transport record. It does not credit central stock. Inputs waiting for their scheduled production start are represented by their paid queue order, never by a second inventory balance.
3. A completed order is the factory's output buffer. Dispatch checks total free SP, removes exactly that order and creates one inbound reservation in the same transaction. It is not yet part of current held quantity.
4. At unloading, the reserved amount moves to central stock and the reservation is removed. Offline time and repeated reads produce the same balance. Cargo already reserved is never clamped or discarded on arrival.

The first transport duration is 60 seconds in each direction. This is a storage-settlement baseline, not DUET-13's per-line vehicle scheduler or DUET-44's animated train. Resource-island production and its routes remain owned by their respective issues; this change does not invent their harvest operations. Catalogue sources explicitly mark those future locations as unavailable. Existing factory recipe availability (including the sand-dependent closed glass workshop) is preserved.

The old `queueFactory` and `collectFactory` wire operations remain accepted with their original immediate-input/direct-collection behavior for old deployed clients. They consume the same queue orders and canonical stock as new clients, so neither interface can collect an order twice. New UI exclusively uses transport. No queued legacy job's inputs are charged again.

All new warehouse network actions require a request ID. The existing `applyStoryRequest` copy/rollback, per-member receipt and garden-row CAS apply stock, queue changes, reservations, logs and upgrade contributions together. A failed later action cannot leave a partial transfer. The caller identity comes from the authenticated member, never an owner supplied in an action.

## Item details and privacy

Details show held quantity, SP, possible sources/uses, production location, paid factory allocations, inbound/outbound cargo, route/ETA, and recent incoming/outgoing/transport activity. Legacy stock has no fabricated history; new activity is recorded from migration onward. Existing farm sales remain available and are recorded.

Special-item metadata supports pills, spiritual objects, loot and zero-SP collections. Supply-chain/expedition features populate trusted source and use metadata and personal bags; client actions cannot create items, mark a bag returned, or grant knowledge. Only a safely returned owner's explicit `warehouseDeposit` transfers their chosen quantity to shared stock. Adventure loss settlement can only reduce the active personal bag, never central stock.

`memberView` filters out other members' bags and unowned private item metadata. It removes uses beyond the requesting member's knowledge level from the actual API response and substitutes “用途尚未明晰”. Existing quest collectible visibility is retained. DUET-87/247/238 will supply actual progression, rewards and return events; no new cultivation content is introduced here.

## Verification

- The baseline lockfile lacks some optional platform packages, so local dependencies were installed with `npm install --package-lock=false`; no dependency or lockfile versions were changed.
- `npm test`: full suite passes, including the new `warehouse.test.ts`.
- `npm run typecheck`: game and API types pass.
- `npm run build`: all games build; the eight existing industry GLBs retain their budgets.
- New rule tests cover repeated old-save migration (including over-cap stock/decorations/paid orders), weighted capacity, both incremental upgrades, offline arrival exactly once, input/output conservation, request replay/rollback, personal permissions, API knowledge filtering, full inflow preservation, and real CAS races for both last-material donation and the last inbound reservation, plus a legacy-collection/new-transport race for the same output.
- Local browser acceptance uses the memory API only: desktop 1280×900 and phone viewport 390×844, all five categories, decoration placement/rotation/recovery, shared upgrade contributions, two browser identities, dispatch reservation, offline unloading and personal deposit/knowledge filtering, reload conservation, and the factory UI’s input→production→output return flow. Screenshots and browser results are generated under `work/warehouse-browser/`. These are emulated viewports, not physical-device performance measurements.

Reproduce after starting `npm run dev:garden:local` with `node games/garden/scripts/check-warehouse.mjs` in an environment with Playwright installed. If it is installed outside the repository, set `PLAYWRIGHT_MODULE` to its module path; `CHROMIUM_PATH` selects the browser executable. The harness freezes scene updates after the first real frame to keep the backdrop still during these UI checks.

No production database edits, deployment, merge, or new art assets are part of this change.
