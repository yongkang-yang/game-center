# Main island progression and economy audit

The ordinary route currently reaches **manor Lv2**. The Lv3 phases and optional amenities are defined as candidate projects and closed to ordinary construction. Once those gates open, the required route has a source for every material and fits the starter warehouse with staged donations. The full candidate route from a new garden, including the farm and industry prerequisites, costs **2,020 petals and 198 construction hours** before optional spending.

This audit uses the DUET-158 rules supplied with the task, the [Lv2 acceptance notes](../../games/garden/docs/home-expansion-acceptance.md), the [Lv3 draft](../../games/garden/docs/home-lv3-acceptance.md), and the current [construction rules](../../games/garden/src/expansion.ts). Run `npm run audit:garden:economy` for the `manor` section with per-project bills, SP, gates, foundation rules, and totals. Figures come from code and test fixtures. They describe no production balances or observed player completion times.

## Project order and costs

The farm unlocks two branches. The manor branch is outer land → cottage and pond in either order. The industry branch is pigsty → barn → factory island → sawmill and brick kiln in either order. The branches can be interleaved across visits while sharing one construction site. Full Lv2 and both workshops qualify the garden for the candidate final land project, then landscaping completes the candidate Lv3. The small secondary cottage is part of landscaping and appears when its footprint is clear. Fountain and woodshop each follow landscaping and can be built in either order when approved.

Numbers in parentheses are SP for the whole material line. The largest line shows the peak if each material type is stocked and donated separately. Every project can also be donated a unit at a time, with 2 SP as the largest individual unit across the route. Petals use the shared balance and take up zero warehouse space.

| Project | Direct prerequisites | Petals | Materials (SP by line) | Full bill / largest line | Build hours | Starter warehouse |
| --- | --- | ---: | --- | ---: | ---: | --- |
| Farm island and chicken coop (`farm`) | None | 150 | 24 wood (48), 18 stone (36) | 84 / 48 SP | 12 | 100 SP, full bill fits |
| Outer land (`home_land`) | Farm | 120 | 20 wood (40), 14 stone (28) | 68 / 40 SP | 18 | 100 SP, full bill fits |
| Cottage upgrade (`home_cottage`) | Outer land | 160 | 26 wood (52), 10 stone (20) | 72 / 52 SP | 24 | 100 SP, full bill fits |
| Pond upgrade (`home_pond`) | Outer land and a clear future shoreline | 110 | 10 wood (20), 20 stone (40) | 60 / 40 SP | 12 | 100 SP, full bill fits |
| Pigsty (`pigsty`) | Farm | 120 | 20 wood (40), 10 stone (20), 6 eggs (6) | 66 / 40 SP | 12 | 100 SP, full bill fits |
| Barn (`barn`) | Pigsty | 180 | 30 wood (60), 16 stone (32), 8 eggs (8), 6 fertilizer (6) | 106 / 60 SP | 24 | 100 SP, stage donations |
| Factory island (`factory`) | Barn | 220 | 36 wood (72), 28 stone (56), 8 fertilizer (8) | 136 / 72 SP | 24 | 100 SP, stage donations |
| Sawmill (`sawmill`) | Factory island | 80 | 12 wood (24), 8 stone (16) | 40 / 24 SP | 12 | 100 SP, full bill fits |
| Brick kiln (`brick_kiln`) | Factory island | 80 | 8 wood (16), 12 stone (24) | 40 / 24 SP | 12 | 100 SP, full bill fits |
| Final land (`home_final_land`), closed | Outer land, cottage, pond, factory island, sawmill, brick kiln | 400 | 10 planks (20), 8 bricks (16), 12 stone (24) | 60 / 24 SP | 24 | 100 SP, full bill fits |
| Landscaping (`home_landscape`), closed | Final land | 400 | 10 planks (20), 7 bricks (14), 8 stone (16) | 50 / 20 SP | 24 | 100 SP, full bill fits |
| Fountain (`manor_fountain`), optional and closed | Landscaping and a cleared footprint | 120 | 16 stone (32), 4 bricks (8) | 40 / 32 SP | 12 | 100 SP, full bill fits |
| Woodshop (`manor_woodshop`), optional and closed | Landscaping and a cleared footprint | 160 | 12 planks (24), 8 stone (16) | 40 / 24 SP | 12 | 100 SP, full bill fits |

| Scope | Petals | Donated materials | Serial build time |
| --- | ---: | --- | ---: |
| Lv2 manor projects only | 390 | 56 wood, 44 stone (200 SP) | 54 h |
| Lv2 from a new garden, including farm | 540 | 80 wood, 62 stone (284 SP) | 66 h |
| Additional industry prerequisites | 680 | 106 wood, 74 stone, 14 eggs, 14 fertilizer (388 SP) | 84 h |
| Two candidate Lv3 phases | 800 | 20 planks, 15 bricks, 20 stone (110 SP) | 48 h |
| New garden through candidate Lv3 | 2,020 | 186 wood, 156 stone, 14 eggs, 14 fertilizer, 20 planks, 15 bricks (782 SP) | 198 h |
| Both optional candidates | 280 | 12 planks, 4 bricks, 24 stone (80 SP) | 24 h |

### How materials reach the site

| Material | SP per unit | Source when first required |
| --- | ---: | --- |
| Wood | 2 | A daily surprise gives each member at least one wood when space permits. Original trees and qualifying shrubs can be cleared. Eligible scenery regrows and can be cleared again for smaller yields. Each mature planted tree gives one wood per member's daily shake when space permits. Emergency procurement costs 50 petals per wood. These sources can supply the farm and all raw-wood projects through the workshops. The outer land and completed satellites add scenery as they unlock. |
| Stone | 2 | The same daily gift gives at least one stone per member when space permits. Clear original rocks and eligible regrown rocks. Emergency procurement costs 50 petals per stone. Available before the farm and sufficient to source all raw stone, including the kiln's inputs. Beach logging and quarrying can supplement both raw materials after their separate logistics chain is active. |
| Egg | 1 | The farm opens with three hens. Collect their eggs from farm grass. The pigsty's 6 eggs and the barn's 8 eggs both come from this already-built coop. |
| Fertilizer | 1 | The completed pigsty adds two pigs. Cleaning the pen stores its manure as fertilizer. The barn's 6 and the factory island's 8 can both come from that pen. |
| Plank | 2 | The required sawmill uses 2 wood (4 SP) per plank in 5 minutes. It can supply final land, landscaping and the optional woodshop. |
| Brick | 2 | The required brick kiln uses 2 stone (4 SP) per brick in 30 minutes. It can supply final land, landscaping and the optional fountain. |

With railway disabled, the sawmill and kiln can use the shared warehouse for orders, and players can collect finished goods into that warehouse. With railway enabled after the factory island, inputs go to the industrial depot and output comes back by train. Sites reserve the remaining raw quantities against train allocation, so supply the kiln with stone beyond the site's outstanding direct stone bill or donate that direct stone first. The base train holds 16 SP and both recipes fit. Beach trade, lighthouse fuel, glass production, port upgrades and airport projects are outside the minimum manor route.

### Storage and feasibility

- Free space is capacity minus stored goods and inbound reservations. A site consumes each paid unit immediately and retains its own progress. For example, the factory can accept its 36 wood, then its 28 stone, then its 8 fertilizer, each from a separate restock. Full bills for the barn and factory exceed 100 SP, but the normal staged path can finish both.
- At the earliest Lv2 stages and throughout the industry prerequisites until both workshops exist, the default route has the 100 SP warehouse. After both workshops exist, Lv2 warehouse capacity of 200 SP is optional and costs 200 petals, 12 planks, 8 bricks and 10 wood (60 SP). Lv3 warehouse capacity of 400 SP is a separate branch that adds glass supply and costs 800 petals, 30 planks, 24 bricks and 10 glass (118 SP). The manor stages can all be completed at 100 SP.
- A full daily gift needs 4–6 free SP to store every offered material. Petals and decorations still arrive when space runs out. Original cleanup requires room for the full material reward. Regrown cleanup and mature-tree shaking can still grant petals if their material yield overflows. Eggs and fertilizer can be collected after making room, and workshop output can wait for warehouse space. Donations and surplus sales can make room when competing stocks or reservations fill the warehouse.
- The dependency graph is acyclic. Each source is available by the first project that requires its output. The pond's footprint check can postpone opening until affected decorations, trees or the dog bed are moved. Optional amenities also check original scenery and player placements. Existing objects persist through completion.
- The runtime ceiling at Lv2 comes from the `closed` flags on both Lv3 phases. Eligible ordinary gardens cannot begin final land, and landscaping remains closed even with final land complete. Approved prices and durations are a release decision. The two amenities have independent closed flags and their absence does not block either manor tier.

## Pacing

The [expansion pacing fixture](../../games/garden/tests/expansion.test.ts) reaches the farm bill on day **8**. It starts with zero petals, gives both members their daily gifts and up to two eligible scenery clearings per member per day, and adds an assumed 12 flower petals per member per day. That is readiness for the farm's 12-hour build. [The file named `pacing.test.ts`](../../games/garden/tests/pacing.test.ts) measures render-frame pacing. The expansion fixture and [manor tier tests](../../games/garden/tests/home-expansion.test.ts) cover the relevant construction timing.

First-time cleanup is a finite boost. The audit script totals the original home and flower-islet layout at up to 24 wood, 75 stone and 911 petals. The outer ring adds up to 6 stone and 104 petals. Farm scenery adds up to 8 wood, 5 stone and 126 petals, and factory scenery up to 7 wood, 10 stone and 120 petals. These bounds assume complete clearing with adequate space and access to every item. Protected notes and player choices can reduce it substantially. Regrowth is a separate renewable source whose yield depends on placement, time since clearing, item size and a shared regrowth cap. The daily estimates below exclude both sources.

For a conservative steady-income scenario, assume two daily gift claims, space for their materials, and no optional spending. The expected combined gift income is approximately **2.55 wood, 2.45 stone, and 19.2 petals per day**. The petal mean comes from 20% at 3, 75% averaging 10, and 5% at 30. Add the expansion fixture's assumed flower income for a second scenario at about **43.2 petals/day**, holding material income fixed. Except for the normal 30 starter petals in new-garden rows, assume zero starting stock. Figures are separate saving clocks rounded up, which can overlap with construction and each other.

| Bill | Wood days | Stone days | Petal days, gifts only | Petal days, gifts plus assumed flowers | Build hours |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lv2 with farm, 80 wood and 62 stone | 32 | 26 | 27 | 12 | 66 |
| Candidate Lv3 only, workshops already built, 40 wood and 50 stone including inputs | 16 | 21 | 42 | 19 | 48 |
| New garden through candidate Lv3, 226 wood and 186 stone including inputs | 89 | 76 | 104 | 47 | 198 |
| Both optional projects after Lv3, 24 wood and 32 stone including inputs | 10 | 14 | 15 | 7 | 24 |

With regular animal care and collection, three fed hens give about 3 baseline eggs per laying day and two pigs give 2 manure per elapsed farm day up to a pen cap of 6. The industry path needs 14 eggs (about five baseline laying days) and 14 fertilizer (about seven production days after pigsty). Those clocks start only after the sources exist and can run during other savings and builds.

Twenty planks require 100 minutes of sawmill time and 15 bricks require 7.5 kiln hours. Both workshops can run concurrently once open. These are machine-time floors with 4 orders per workshop before collection or return frees the queue. Time between visits and rail logistics can extend production. The 198 hours are the serial construction floor for mandatory projects with payments and stones ready at each start. The gift clocks exclude sales, tree purchases and shakes, care events, emergency procurement, regrowth, finite cleanup, logistics delays and time waiting for a partner. Early cleanup can shorten the farm significantly, while repeatable raw wood supply and petals can dominate later.

## Tier display and completion records

- The saved manor tier stays at 1 when the first ring is complete. That project grows the terrain to size 2 immediately, and the pond can grow and raise fish capacity from 10 to 16 before Lv2 is earned. The construction panel marks the tier in progress. The third completed Lv2 project raises the saved tier to 2 regardless of cottage/pond order. Final land grows the terrain to size 3 while the earned tier stays at 2. Landscaping raises it to 3. Tests exercise both Lv2 orders and both candidate Lv3 phases.
- The construction tab shows the active site or the available plans. The cottage blackboard shows the day's latest completion, with birthdays and anniversaries taking precedence. Intermediate manor stages have a progress heading without fireworks. Final Lv2 and Lv3 completions announce the earned tier, with a short live fireworks window. A later same-day completion can replace the board's headline, and returning after the window still leaves a durable completion record.
- The notice center and the album's expansion chronicle read from completed `expansion.built` entries. The chronicle lists each project, its completion date and stored opener names. The notice center uses `built:<project>:<readyAt>` with per-member read state. The site retains the names of stone layers or the subproject opener, and the material ledger records donors independently. No project is reported as completed while the timer is running. Settlement uses the scheduled finish time and clears the site, so offline catch-up and retries do not add duplicate records.
- The supplied planning summary calls for two foundation stones. The shipped rule requires one per current member for outer land, final land, optional amenities and the farm/industry prerequisites. Cottage and pond intentionally allow a single opener in the Lv2 acceptance notes, and landscaping uses the same subproject rule. A single-member garden can proceed where the code requires one stone per member. Both members can donate asynchronously on any open site.

## Correctness fixes

- **Shared site availability and donations.** The server already rejected opening a different project while the site was occupied. The available-project query now reflects that lock. New donation buttons send the project displayed when the button was rendered, and the server rejects a stale target before withdrawing petals or material. Old clients can still send the previous unscoped action. Existing saves load through `normalize()` and the ledger continues to identify each donation by project, material and cumulative amount.
- **Construction panel and completion copy.** The construction panel distinguishes a single-opener subproject from a foundation ceremony and describes the next blackboard update without applying the three-part Lv2 message to Lv3. Completion notices credit a single stored opener as the opener, use joint copy for two listed names, and use neutral copy when names are absent. Notice IDs stay stable for existing read state.
- Regression coverage lives in [expansion.test.ts](../../games/garden/tests/expansion.test.ts), [home-expansion.test.ts](../../games/garden/tests/home-expansion.test.ts), [home-lv3.test.ts](../../games/garden/tests/home-lv3.test.ts) and [home-news.test.ts](../../games/garden/tests/home-news.test.ts). The existing operator-only fixtures remain available for reviewing closed stages.

## Proposals for the user

1. Approve the Lv3 price and timing split before opening both required phases. Compare the 800-petal candidate and the raw-material demand with actual ledger samples from gardens that already have the two workshops. Approve and release each optional amenity on its own schedule.
2. Confirm whether the two-stone requirement applies to every project or to the current full ceremonies. The existing independent cottage, pond and landscaping steps let one member begin work while the other is away.
3. Decide whether the construction plan should preview the closed route, flag bills that need staged donations before opening a site, or keep those prompts at the active site. A plain explanation of the currently missing material and its source could make the barn-to-factory transition easier to follow without changing prices or warehouse limits.
