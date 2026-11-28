# Main island progression and economy audit

The ordinary route reaches **manor Lv3** and offers the optional fountain and woodshop after landscaping. The observatory remains limited to operator-created test gardens until its model is imported. Every required material has an existing source, and staged donations fit the starter warehouse. The route from a new garden, including the farm and industry prerequisites, costs **2,020 petals and 198 construction hours** before optional spending.

This audit uses the DUET-158 rules supplied with the task, the [Lv2 acceptance notes](../../games/garden/docs/home-expansion-acceptance.md), the [Lv3 acceptance notes](../../games/garden/docs/home-lv3-acceptance.md), and the current [construction rules](../../games/garden/src/expansion.ts). Run `npm run audit:garden:economy` for the `manor` section with per-project bills, SP, gates, foundation rules, and totals. Figures come from code and test fixtures. They describe no production balances or observed player completion times.

## Project order and costs

The farm unlocks two branches. The manor branch is outer land → cottage and pond in either order. The industry branch is pigsty → barn → factory island → sawmill and brick kiln in either order. The branches can be interleaved across visits while sharing one construction site. Full Lv2 and both workshops qualify the garden for final land, then landscaping completes Lv3. The small secondary cottage is part of landscaping and appears when its footprint is clear. Fountain and woodshop follow landscaping and can be built in either order. Test gardens can also build the observatory after landscaping.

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

| Scope | Petals | Donated materials | Serial build time |
| --- | ---: | --- | ---: |
| Lv2 manor projects only | 390 | 56 wood, 44 stone (200 SP) | 54 h |
| Lv2 from a new garden, including farm | 540 | 80 wood, 62 stone (284 SP) | 66 h |
| Additional industry prerequisites | 680 | 106 wood, 74 stone, 14 eggs, 14 fertilizer (388 SP) | 84 h |
| Two required Lv3 phases | 800 | 20 planks, 15 bricks, 20 stone (110 SP) | 48 h |
| New garden through Lv3 | 2,020 | 186 wood, 156 stone, 14 eggs, 14 fertilizer, 20 planks, 15 bricks (782 SP) | 198 h |
| All optional projects, including the test-only observatory | 460 | 20 planks, 12 bricks, 34 stone (132 SP) | 40 h |

### Approved bills

The user approved all five bills and build durations on 2026-11-18. Each bill fits the 100 SP warehouse on its own. Both required phases can accept staged donations while production and other stock use that space. The optional 200 SP warehouse can already be purchased after both workshops are built.

| Project | Direct prerequisites | Petals | Materials (SP by line) | Total / largest line | Build hours | Reasoning |
| --- | --- | ---: | --- | ---: | ---: | --- |
| Final land (`home_final_land`) | Complete Lv2, factory island, sawmill, brick kiln | 400 | 10 planks (20), 8 bricks (16), 12 stone (24) | 60 / 24 SP | 24 | The largest of the two required material bills uses both unlocked workshops. One day of build time makes the terrain change observable on the next visit. |
| Landscaping (`home_landscape`) | Final land | 400 | 10 planks (20), 7 bricks (14), 8 stone (16) | 50 / 20 SP | 24 | Reuses the same workshops and has a lighter material bill for the path and pond work. The second one-day build leaves time to see the final lawn before landscaping changes it. |
| Fountain (`manor_fountain`), optional | Landscaping, clear footprint | 120 | 16 stone (32), 4 bricks (8) | 40 / 32 SP | 12 | A small stone-led project uses an established raw material and a short kiln batch. |
| Woodshop (`manor_woodshop`), optional | Landscaping, clear footprint | 160 | 12 planks (24), 8 stone (16) | 40 / 24 SP | 12 | The wood-heavy bill uses the sawmill already required for Lv3. The half-day build matches the fountain's. |
| Observatory (`manor_observatory`), test-only | Landscaping, clear footprint | 180 | 8 planks (16), 8 bricks (16), 10 stone (20) | 52 / 20 SP | 16 | A slightly larger optional build draws on both workshops while keeping ports, glass and airport supply outside the manor route. |

### How materials reach the site

| Material | SP per unit | Source when first required |
| --- | ---: | --- |
| Wood | 2 | A daily surprise gives each member at least one wood when space permits. Original trees and qualifying shrubs can be cleared. Eligible scenery regrows and can be cleared again for smaller yields. Each mature planted tree gives one wood per member's daily shake when space permits. Emergency procurement costs 50 petals per wood. These sources can supply the farm and all raw-wood projects through the workshops. The outer land and completed satellites add scenery as they unlock. |
| Stone | 2 | The same daily gift gives at least one stone per member when space permits. Clear original rocks and eligible regrown rocks. Emergency procurement costs 50 petals per stone. Available before the farm and sufficient to source all raw stone, including the kiln's inputs. Beach logging and quarrying can supplement both raw materials after their separate logistics chain is active. |
| Egg | 1 | The farm opens with three hens. Collect their eggs from farm grass. The pigsty's 6 eggs and the barn's 8 eggs both come from this already-built coop. |
| Fertilizer | 1 | The completed pigsty adds two pigs. Cleaning the pen stores its manure as fertilizer. The barn's 6 and the factory island's 8 can both come from that pen. |
| Plank | 2 | The required sawmill uses 2 wood (4 SP) per plank in 5 minutes. It can supply final land, landscaping, the woodshop and the observatory. |
| Brick | 2 | The required brick kiln uses 2 stone (4 SP) per brick in 30 minutes. It can supply final land, landscaping, the fountain and the observatory. |

With railway disabled, the sawmill and kiln can use the shared warehouse for orders, and players can collect finished goods into that warehouse. With railway enabled after the factory island, inputs go to the industrial depot and output comes back by train. Sites reserve the remaining raw quantities against train allocation, so supply the kiln with stone beyond the site's outstanding direct stone bill or donate that direct stone first. The base train holds 16 SP and both recipes fit. Beach trade, lighthouse fuel, glass production, port upgrades and airport projects are outside the minimum manor route.

### Storage and feasibility

- Free space is capacity minus stored goods and inbound reservations. A site consumes each paid unit immediately and retains its own progress. For example, the factory can accept its 36 wood, then its 28 stone, then its 8 fertilizer, each from a separate restock. Full bills for the barn and factory exceed 100 SP, but the normal staged path can finish both.
- At the earliest Lv2 stages and throughout the industry prerequisites until both workshops exist, the default route has the 100 SP warehouse. After both workshops exist, Lv2 warehouse capacity of 200 SP is optional and costs 200 petals, 12 planks, 8 bricks and 10 wood (60 SP). Lv3 warehouse capacity of 400 SP is a separate branch that adds glass supply and costs 800 petals, 30 planks, 24 bricks and 10 glass (118 SP). The manor stages can all be completed at 100 SP.
- A full daily gift needs 4–6 free SP to store every offered material. Petals and decorations still arrive when space runs out. Original cleanup requires room for the full material reward. Regrown cleanup and mature-tree shaking can still grant petals if their material yield overflows. Eggs and fertilizer can be collected after making room, and workshop output can wait for warehouse space. Donations and surplus sales can make room when competing stocks or reservations fill the warehouse.
- The manor dependency graph is acyclic, and each project on the recommended route has a source for its materials. The pond's footprint check can postpone opening until affected decorations, trees or the dog bed are moved. Optional buildings can be opened after their own footprints are clear. Plot markers leave those sites available for player placement until a project is opened. Existing objects persist through completion.
- The optional Lv1 sailboat platform (`sailboat_platform_1`) previously became available as soon as the factory island finished. It needs eight planks and eight bricks, and neither material is available through emergency purchases. Opening that site before building the sawmill and brick kiln occupied the only site and blocked both workshops and further manor construction. The shared start check now requires a completed producer with the relevant recipe unlocked or an emergency-purchase source for every material. Both workshops can be built first, then the platform can accept staged donations. The check applies when opening a site and preserves existing site records.
- `MANOR_LV3_RELEASE_ENABLED` is enabled for both phases, the fountain and the woodshop. The plan query and opening action keep the observatory test-only. Only authorized operator tooling can create flagged test gardens or apply fixtures. Active legacy sites can still receive donations and settle.

## Pacing

The [expansion pacing fixture](../../games/garden/tests/expansion.test.ts) reaches the farm bill on day **8**. It starts with zero petals, gives both members their daily gifts and up to two eligible scenery clearings per member per day, and adds an assumed 12 flower petals per member per day. That is readiness for the farm's 12-hour build. [The file named `pacing.test.ts`](../../games/garden/tests/pacing.test.ts) measures render-frame pacing. The expansion fixture and [manor tier tests](../../games/garden/tests/home-expansion.test.ts) cover the relevant construction timing.

First-time cleanup is a finite boost. The audit script totals the original home and flower-islet layout at up to 24 wood, 75 stone and 911 petals. The outer ring adds up to 6 stone and 104 petals. Farm scenery adds up to 8 wood, 5 stone and 126 petals, and factory scenery up to 7 wood, 10 stone and 120 petals. These bounds assume complete clearing with adequate space and access to every item. Protected notes and player choices can reduce it substantially. Regrowth is a separate renewable source whose yield depends on placement, time since clearing, item size and a shared regrowth cap. The daily estimates below exclude both sources.

For a conservative steady-income scenario, assume two daily gift claims, space for their materials, and no optional spending. The expected combined gift income is approximately **2.55 wood, 2.45 stone, and 19.2 petals per day**. The petal mean comes from 20% at 3, 75% averaging 10, and 5% at 30. Add the expansion fixture's assumed flower income for a second scenario at about **43.2 petals/day**, holding material income fixed. Except for the normal 30 starter petals in new-garden rows, assume zero starting stock. Figures are separate saving clocks rounded up, which can overlap with construction and each other.

| Bill | Wood days | Stone days | Petal days, gifts only | Petal days, gifts plus assumed flowers | Build hours |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lv2 with farm, 80 wood and 62 stone | 32 | 26 | 27 | 12 | 66 |
| Lv3 only, workshops already built, 40 wood and 50 stone including inputs | 16 | 21 | 42 | 19 | 48 |
| New garden through Lv3, 226 wood and 186 stone including inputs | 89 | 76 | 104 | 47 | 198 |
| All optional projects after Lv3, including the test-only observatory, 40 wood and 58 stone including inputs | 16 | 24 | 24 | 11 | 40 |

With regular animal care and collection, three fed hens give about 3 baseline eggs per laying day and two pigs give 2 manure per elapsed farm day up to a pen cap of 6. The industry path needs 14 eggs (about five baseline laying days) and 14 fertilizer (about seven production days after pigsty). Those clocks start only after the sources exist and can run during other savings and builds.

Twenty planks require 100 minutes of sawmill time and 15 bricks require 7.5 kiln hours. Both workshops can run concurrently once open. These are machine-time floors with 4 orders per workshop before collection or return frees the queue. Time between visits and rail logistics can extend production. The 198 hours are the serial construction floor for mandatory projects with payments and stones ready at each start. The gift clocks exclude sales, tree purchases and shakes, care events, emergency procurement, regrowth, finite cleanup, logistics delays and time waiting for a partner. Early cleanup can shorten the farm significantly, while repeatable raw wood supply and petals can dominate later.

## Lv3 code inventory

| Area | Worktree baseline | Current implementation |
| --- | --- | --- |
| Projects | `home_final_land` and `home_landscape` had individual closed flags. Fountain and woodshop had independent projects and footprints. | One release switch opens both required phases, the fountain and the woodshop. The observatory is test-only. Only the two required records earn Lv3. |
| Test tools | `lv3land`, `lv3complete` and `lv3amenities` seeded finished projects. The regular construction actions still refused Lv3. | `lv3ready` sets up complete Lv2 and both workshops. Operator-created test gardens can follow the real project sequence and retain all three quick presets. |
| Level and terrain | The final ring already reused the expanded outline and capped terrain at Lv3. The construction label updated after land finished. Terrain and placement used different ring levels. | Opening final land shows the Lv3 in-progress label. Its completion unlocks the existing final outline and allows decoration placement on the final lawn. Landscaping alone completes the tier once final land is built. Existing coordinates and earned terrain persist. Legacy terrain is recovered from the saved island level before the completed tier is derived from project records. |
| Scene | The pond and cottage loaders used fixed Lv3 filenames. The pond had a boardwalk draft, and the separate guest cottage already waited for an empty footprint. There was no perimeter path, reservation dressing, or home Lv3 site geometry. | A flush perimeter path, lakeside boardwalk, waterfall shore and rim dressing form the scenery layer. Reserved plots are visible after landscaping. The worksite shows stones, deliveries and active work. The existing guest cottage still waits for a clear footprint. |
| Camera | The manor overview already scaled rough island bounds and had a portrait adjustment. The home close-up reused the original distance. | Final terrain uses perspective fitting for both the overview and home-only view. The fit includes the island edge and vertical silhouette at desktop and 390px widths. A pond preset lets the capture script use a repeatable close-up. |
| Asset hooks | The existing cottage, pond, boardwalk, boat, fountain and woodshop GLBs had been replaced by fallbacks in the new mounts. | The catalog loads those six assets and their low-detail variants. The observatory has a reserved mount. Failed downloads keep the corresponding fallback visible. |

## Tier display and completion records

- The first ring changes terrain size to 2 while the earned tier stays at 1. Completing the cottage and pond earns Lv2 in either order. Opening the final land site shows the Lv3 in-progress label. Final land grows terrain to size 3, and landscaping earns Lv3. Optional construction can follow in any order.
- Each new Lv3 site uses one stone per current member. A two-member garden can contribute asynchronously, and a solo garden can advance with its member's stone. The final land ceremony records a small celebration after the last stone, independent of donations. Landscape completion triggers one short fireworks celebration. Optional builds have ordinary completion records.
- The needs bar points to the current construction plan, the next outstanding stone or donation, or the site while it builds. The cottage blackboard shows the foundation and completion headlines while birthdays and anniversaries retain their priority.
- The notice center and album keep both milestones. Foundation uses `home:lv3-foundation:<at>`. Completion keeps `built:home_landscape:<readyAt>`. Both preserve stored member names and per-member notice reading. Settlements keep the scheduled finish time, including on offline catch-up. The player API persists construction completion when it is the only settlement on a read.
- Existing landscaping sites without the paired-foundation field keep their opener rule. Historical saves without a foundation record retain their actual completion history. Lv2 cottage and pond keep their single opener. Real donations use the existing shared site and construction ledger IDs.

## Correctness fixes

- **Shared site availability and donations.** The available-project query and opening action both enforce the site lock and the material-source check. Donation buttons send the project displayed when the button was rendered, and the server rejects stale targets before withdrawing petals or materials. Older clients can donate to the first site. After any project completes, a request without a project prompts the player to refresh because it could refer to an earlier site. Existing saves load through `normalize()` and the ledger continues to identify each donation by project, material and cumulative amount.
- **Construction panel and completion copy.** The construction panel distinguishes a single-opener subproject from a foundation ceremony and directs players to the album's expansion chronicle after completion. The chronicle and notice center both retain a record even when a birthday or anniversary takes precedence on the blackboard. Completion notices credit a single stored opener as the opener, use joint copy for two listed names, and use neutral copy when names are absent. Notice IDs stay stable for existing read state.
- **Older pages.** New clients send their supported project IDs. The API returns a refresh response before sending a construction site the receiving page cannot render. Older pages can still display a legacy outer ring from the island level in their snapshot. Completed projects remain in the expansion chronicle.
- Regression coverage lives in [industry.test.ts](../../games/garden/tests/industry.test.ts), [airport.test.ts](../../games/garden/tests/airport.test.ts), [expansion.test.ts](../../games/garden/tests/expansion.test.ts), [home-expansion.test.ts](../../games/garden/tests/home-expansion.test.ts), [home-lv3.test.ts](../../games/garden/tests/home-lv3.test.ts), and [home-news.test.ts](../../games/garden/tests/home-news.test.ts). The existing operator-only fixtures remain available for reviewing closed stages.

## Release decision

The [approved bills](#approved-bills) retain all five amounts and durations. The release opens final land, landscaping, the fountain and the woodshop. The observatory remains test-only pending model import.
