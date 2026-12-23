# Industrial progression and economy baseline

Work items: DUET-42, DUET-176, DUET-31, DUET-14, DUET-40.

## Evidence and scope

This is a code-derived baseline, not a report of production player balances. No production database was queried or changed. Run `npm run audit:garden:economy` to reproduce the resource catalogue, storage figures and runway bill of materials without credentials.

This branch implements blacksmith and mixer processing, three levels for these workshops and the existing refinery, conservative surplus sales, warehouse emergency fuel purchases, the snow island with three-tier mining/loading/cable transport, terminal/tower passenger operations, and tropical production with a separately purchased three-tier resource freighter. Workshops are operated from the existing port panel. Dedicated blacksmith/mixer models and the user-deferred hangar remain separate implementation work. No dedicated blacksmith/mixer model approval is implied by the working recipe panel. Evidence is recorded in [snow-acceptance.md](snow-acceptance.md), [airport-acceptance.md](airport-acceptance.md), and [tropical-acceptance.md](tropical-acceptance.md).

## Progression route

| Stage | Hard requirements and result | Implementation |
| --- | --- | --- |
| Farm and basic industry | Farm → pigsty → barn → factory; sawmill and kiln use wood/stone | Existing |
| Beach supply | Sailboat platform → beach → collection points, local port and sailboat → industrial port → train | Existing |
| Industrial port Lv2 | Beach, sawmill, kiln, glass workshop; plank/brick/glass construction | Existing |
| Volcano supply | Port Lv2 → receiving anchor → volcano → mines/oil, mooring and airship | Existing |
| Metal and refined fuel | Volcano ore → blacksmith metal; crude → refinery fuel; train returns finished output | Processing added/completed here |
| Snow supply | Actual volcano unloading + metal → cable platform → snow island, mine and cable transport | Implemented in DUET-31 |
| Industrial port Lv3 | Actual cable delivery + ice + metal + existing processed goods | Existing gate; real snow supply now satisfies its resource/receipt requirements |
| Runway materials | Blacksmith Lv2: metal → steel; mixer: brick/stone → cement; mixer Lv2: cement/stone → asphalt | Processing added here |
| Airport | Three sequential paid runway projects → terminal → tower → passenger travel/import; full port + runway completion → cargo platform | Terminal/tower and single-passenger-aircraft missions implemented in DUET-14; hangar deferred by user; separate cargo ownership implemented in DUET-40 |
| Tropical supply | Snow progression + three runways + purchased available freighter; cargo unloads at airport then crosses to port | Implemented DUET-40; ordinary resource purchases cannot satisfy aircraft/island ownership |

The existing runway projects retain their original gate (two working satellite islands and actual cement/steel/asphalt stock). Snow and full-port completion gate airport cargo infrastructure, not the initial runway construction: this preserves DUET-21 and old saves while allowing parallel preparation. The airport cargo platform must not be made a prerequisite for the runway projects that it itself requires.

Advanced workshops use the same shared construction site, two asynchronous foundation stones, staged deliveries and timed completion. Lv2 costs 160 petals + 8 planks + 8 bricks + 4 metal, taking 12 hours; Lv3 costs 360 petals + 12 bricks + 8 glass + 8 metal, taking 24 hours. The Lv1 blacksmith costs 160 petals + 12 planks + 12 bricks; the mixer costs 160 petals + 10 planks + 12 bricks. Both require port Lv2. Metal needed to upgrade the blacksmith comes from its own Lv1 recipe, so the chain is acyclic.

## Processing baseline

| Workshop / recipe | Base inputs | Base output | Base time | Unlock |
| --- | --- | --- | --- | --- |
| Sawmill / plank | 2 wood | 1 plank | 5 min | Existing |
| Kiln / brick | 2 stone | 1 brick | 30 min | Existing |
| Glass workshop / glass | 3 sand | 1 glass | 2 h | Existing |
| Blacksmith / metal | 2 ore | 1 metal | 2 h | Lv1 |
| Blacksmith / steel | 2 metal | 1 steel | 12 h | Lv2 |
| Mixer / cement | 2 brick + 2 stone | 2 cement | 12 h | Lv1 |
| Mixer / asphalt | 2 cement + 2 stone | 2 asphalt | 12 h | Lv2 |
| Refinery / fuel | 2 crude | 1 fuel | 30 min | Lv1, railway enabled |

For blacksmith/mixer/refinery, workshop levels 1/2/3 multiply both inputs and output by 1/2/3 and multiply batch time by 1/0.8/0.6. Steel/asphalt therefore first become available with double batches. All batches fit even the 16 SP starter train. The queue stays at four orders per workshop; only one order runs at a time. Paid and waiting orders snapshot their inputs, output and duration at order time, including across upgrades, saves and delayed railway arrivals.

## Resource sources, destinations and prices

All numbers are candidate petals per unit, centralized in `games/garden/src/market.ts`. A dash means no ordinary market operation exists. Resource seeds are material `seed`, distinct from existing flower seed packets and special discovery rewards.

| Resource | Regular source | Uses | SP | Sell | Emergency buy |
| --- | --- | --- | ---: | ---: | ---: |
| wood (implemented) | Beach logging; daily gift; mature-tree shaking; renewable scenery cleanup | Construction; sawmill; warehouse upgrade | 2 | 1 | 50 |
| stone (implemented) | Beach quarry; daily gift; renewable scenery cleanup | Construction; kiln; mixer | 2 | 1 | 50 |
| sand (implemented) | Beach sand point | Glass workshop | 1 | 1 | 35 |
| ore (implemented) | Volcano mine, airship to port | Blacksmith | 2 | 2 | 90 |
| obsidian (implemented) | Volcano mine, airship to port | Workbench crafts (obsidian lamp, sundial); harbour orders; sale | 2 | 2 | 100 |
| sulfur (implemented) | Volcano mine, airship to port | Workbench craft (hot spring); harbour orders; sale | 1 | 1 | 80 |
| crude (implemented) | Volcano oil well, airship to port | Refinery; cannot refuel the lighthouse directly | 2 | 3 | 120 |
| seed (implemented) | Tropical collection → freighter → airport → port → train | Airport platform Lv3 construction; workbench craft (tropical planter); harbour orders; sale | 1 | 4 | 240 |
| spirit_herb (implemented) | Tropical herb producer, alternating with spirit wood; same cargo chain | Growth tonic, once per bloom (+40% growth); harbour orders; sale | 1 | 5 | 300 |
| spirit_wood (implemented) | Tropical herb producer, alternating with spirit herb; same cargo chain | Workbench craft (spirit pavilion); harbour orders; sale | 2 | 6 | 360 |
| ice (implemented) | Snow mine → cable → industrial port → train | Port/platform construction; workbench craft (ice lantern); harbour orders; sale | 1 | 2 | 100 |
| cold_ore (implemented) | Snow mine → cable → industrial port → train | Workbench crafts (wind chime, ice lantern); harbour orders; sale | 2 | 3 | 150 |
| jade (implemented) | Snow mine → cable → industrial port → train | Workbench craft (jade table); harbour orders; sale | 2 | 4 | 200 |
| milk (implemented) | Farm cow | Shared milk ritual; sale | 1 | 3 | — |
| egg (implemented) | Farm hens | Farm construction; sale | 1 | 2 | — |
| fertilizer (implemented) | Pig-pen cleanup | Construction; flower fertilization; sale | 1 | 1 | — |
| plank (implemented) | Sawmill | Construction; warehouse upgrades; workbench crafts (picnic table, glasshouse, pavilion); harbour orders | 2 | 2 | — |
| brick (implemented) | Kiln | Construction; mixer; warehouse upgrades | 2 | 2 | — |
| glass (implemented) | Glass workshop | Construction; warehouse upgrades | 1 | 3 | — |
| metal (implemented) | Blacksmith Lv1 | Steel; workshop/platform construction | 1 | 4 | — |
| cement (implemented) | Mixer Lv1 | Asphalt; runways | 2 | 3 | — |
| steel (implemented) | Blacksmith Lv2 | Runways; airport buildings; freighter purchase | 3 | 8 | — |
| asphalt (implemented) | Mixer Lv2 | Runways | 2 | 4 | — |
| fuel (implemented) | Refinery; train returns to warehouse | Lighthouse; future aircraft fuel TBD | 2 | 6 | 60 |

Every recipe's output sells for no more than its inputs' total buyback value. Processing cannot multiply petals, and every emergency price is at least 10× that resource's buyback. This is an anti-arbitrage invariant, not a claim that buyback equals the full economic cost of acquiring a resource. Construction, weather, fuel and player time still need real ledger samples before final balancing.

Wood/stone/sand and volcanic-resource emergency prices are preserved. Existing milk/egg/fertilizer buyback remains 3/2/1. Other active materials now have low surplus buyback, including snow ice/cold_ore/jade and tropical seed/spirit_herb/spirit_wood. Fuel costs 60 through either purchase path: warehouse purchases occupy 2 SP per fuel unit; direct lighthouse purchases enter only the tank and remain usable with a full warehouse. Neither path requires an operating lighthouse.

Snow ice/cold_ore/jade now have an implemented source and emergency/surplus prices. Tropical seed/spirit_herb/spirit_wood use 4/5/6 surplus buyback and 240/300/360 emergency prices. These are conservative initial values; ordinary procurement never grants island completion or aircraft ownership.

### Lasting uses

Construction runs out, so everything the workshops and islands keep producing also has a use that does not (`tests/resource-flow.test.ts` enforces this):

- **Workbench crafts** (`src/craft-recipes.ts`): the woodshop turns warehouse goods into 12 placeable decorations plus the ordinary pot. A recipe is shown only when the garden has met all of its materials; the rest are counted, never named.
- **Harbour orders** (`src/harbor-orders.ts`): from industrial harbour zone 2 on, two neighbouring towns at a time ask for goods the garden can already make. Orders never expire, pay 1.6× the buyback, rest 20 hours after a delivery and can be swapped (4 hours).
- **Spirit herb** is a growth tonic for flowers and vegetables, once per bloom, next to ordinary fertilizer.

The lighthouse burns no fuel until the garden's own refinery stands; before that its keeper supplies the oil.

## Storage and pacing findings

- Shared warehouse: 100/200/400 SP; industrial-port input buffer: 160 SP; train: 16/32/64 SP per trip. Existing inbound reservations continue sharing the same canonical SP table.
- One runway costs 24 cement + 18 asphalt + 12 steel = **120 SP**, plus 300 petals and 24 hours construction. All three cost 360 SP plus 900 petals. Staged construction donations remove paid materials from the warehouse, so neither amount must be held at once.
- Lv2 workshops need a conservative 152 stone and 48 ore for the first segment, including independent-batch rounding. Mixer work alone totals **153.6 hours (6.4 days)**; all three segments require **441.6 hours (18.4 days)**. These are processing lower bounds; they exclude workshop construction, raw production, transport, fuel, weather and time between player visits.
- Lv3 reduces these mixer lower bounds to 3 days for one segment and 9 days for all three, at a higher up-front upgrade cost. This provides a meaningful upgrade choice without a mandatory daily task.
- Beach Lv1 production is 12 SP/hour; volcano Lv1 is 14 SP/hour. Together they already exceed a starter train's theoretical 16 SP/hour round-trip cargo return before allowing for empty positioning, orders and other cargo. Railway upgrades and buffer management matter; increasing all production rates would worsen congestion.
- Selling surplus is a storage relief valve and a new renewable petal source. Long-run inflation remains to be evaluated against production-ledger data; the static no-arbitrage check alone does not prove appropriate daily income.

## Acceptance and follow-up

Automated coverage includes recipe unlocks, immutable waiting-order duration, legacy clients, real train deliveries, ledger conservation, repeated requests, two-writer sale/purchase conflicts, all-or-nothing fuel purchase and operator fixture restrictions. Operator test tools offer industry Lv1/2/3 setup while preserving existing orders and in-transit cargo. They remain restricted to authorized operators and flagged test gardens.

Browser acceptance uses the built app and local in-memory API for sale, emergency fuel purchase, persisted steel orders, port-panel navigation, and desktop/390px day/night/default/close screenshots. Captures stay in ignored `work/industrial-progression/`; never commit screenshots.

DUET-31 now supplies the full-port and airport cargo gate. DUET-14 adds terminal/tower construction, 24/48-hour passenger travel, shared postcards with separate member notes, and companion/fish/cultivar reception. Those cultivar unlocks are not tropical material `seed`. The two airport buildings total 110 SP in materials and 280 petals with staged donations; travel is a candidate 30-petal sink. Passenger operations never count as purchased resource-aircraft ownership. DUET-40 adds real freighter ownership and tropical supply. Follow-up decisions include spirit-resource recipes, aircraft-specific fuel quantities and the hangar when its source becomes available. Retain the general four-island roadmap in DUET-62; do not mark that tracker complete because this increment lands.


## Tropical logistics baseline

The fourth island requires the completed snow stage, full industrial port, three runway segments, terminal, tower, airport cargo platform and an explicitly purchased freighter. Purchase costs 360 petals + 6 steel + 8 metal + 4 glass. The island then uses the shared two-stone construction process: 360 petals + 16 planks + 16 bricks + 8 steel + 8 glass, taking 24 hours. Imported passenger-plane cultivars and emergency materials never count as aircraft ownership.

Seed collection, herb cultivation, loading station and freighter upgrades remain independent. Local producer storage is 24/60/120 SP; the loading station holds 30/80/160 SP. Each producer yields 2/4/6 units per hour; herb cultivation alternates spirit herb and spirit wood. Loading handles 15/30/60 SP/hour. The plane carries 8/16/32 SP per 30-minute leg and must physically reposition from the airport before its first pickup. Each stop has a one-minute turnaround. Individual facilities cost 60/160/360 petals with 30-minute/2-hour/4-hour construction; the purchased plane starts at Lv1 and pays only its subsequent upgrades.

Cargo unloads into a separate airport depot, follows a reserved bridge transit job to the industrial port, then uses the existing platform handler and train. Airport loading uses the cargo-platform tier rate, followed by one minute of bridge crossing; it never credits the manor warehouse directly. Full buffers pause production and transport without hidden production backlog or discarded cargo. Lighthouse outages stop new flights, including empty positioning, while committed flights finish. Only verified weather periods can cause ordinary-resource loss. Passenger and cargo movements reserve a 100-second runway window on both sides of takeoff/landing.

At Lv3, tropical production alone is 15 SP/hour (6 seed + 3 herb + 3 wood), near a starter train's 16 SP/hour theoretical return rate. Other islands and workshop output share that train. Selling all Lv3 tropical output at the candidate prices gives a theoretical 57 petals/hour, or 1,368 per day before transport, capacity, weather, fuel and player activity limit actual payouts. Track realized sales alongside fuel costs and congestion before treating these prices as stable. Dedicated aircraft fuel-tank and engine consumption remain future balance decisions in DUET-40. The implemented line uses the existing lighthouse navigation fuel.
