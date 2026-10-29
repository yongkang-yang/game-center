# Runway milestones (DUET-21)

## Baseline and scope

Built from main `6344573`, which contains PRs #61, #62, #63, #64 and #67, and later merged with main
after layout D (#86, the industrial port). Read DUET-89:
construction celebrations are shared completed facts, not hidden-story discoveries. No story identity,
future destination, cultivation content or secret trigger enters the public changelog.

Three separate `runway_1`–`runway_3` projects use the existing shared construction site, independent
member stones, incremental deliveries and scheduled completion. Each costs 300 petals, 24 cement,
18 asphalt and 12 steel, followed by 24 hours of work. Costs are a baseline for future DUET-42 output
balancing; the one-to-two-week accumulation target cannot be measured until those producers exist.
The first project requires the completed farm/barn and factory, two actual farm/factory/mine satellite
islands, and some real stock of all three heavy materials. No debug purchase or fake source is added.
Production and reliable material acquisition remain in DUET-42 and the resource-island tasks. Existing
construction sites remain deliverable even if the initial qualifying stock has since been used.

Each completed segment is a separate island in the airport region. Positions follow layout D's
`WORLD_PLAN.airport` in `src/islands.ts`: east-west, centred on (-70, -19), 12 m apart, so the
segments sit at x = -82, -70 and -58. That is about 70 m from the manor, west of the industrial
port and outside the manor's default framing. The third segment's east end is the cargo end
(-52, -19); once it is built, a code-built cargo sky bridge of about 20 m runs from there to the
industrial port's rim berth (-33.2, -11.5). DUET-7 may later tie that bridge to a factory island
level; the factory island has only one level today. Saved runway poses always follow the design,
so older saves that stored the earlier coordinates move with no change to construction records or dates.
Each segment stands on a shared-style floating island body (`island()` in `scenery.ts`: grass lip, moss
cushions, layered rock tiers, hanging pillars and vines, in the current season). The rounded-rectangle footprint
sits under its 12 m deck; the middle one widens south under the 8.6 x 4 m apron, which stays inside its outline.
Rim stones are off, and `underDeck` (the `keepOut` option) leaves bare turf and shortens pillar tops under the
deck strip and apron, so nothing pokes through; `airport.test.ts` checks that footprint. The rim cushions are
spaced 1.8x wider than usual, keeping all three bodies at about 63k triangles.
The airport camera frames every present segment; camera buttons collapse them to one destination.
The airport adds no "needs" chip of its own, so the left-hand chip column keeps main's rows: construction
already has the shared stone/delivery/building chips, and the memory panel (date and replay) opens by tapping
the airport or through the camera menu's 云间跑道 destination.
The first segment's construction site is already visitable. Detailed geometry is built when the
view's target comes within 22 m of the middle segment (short of the port and the beach island)
and is released on leaving; the island bodies stay, and a lightweight LOD deck, including the bridge, retains
runway markings and warm edge lights elsewhere without requesting either aircraft model.

## Completion and absence

The existing `Built` record for the third segment is the authoritative opening timestamp, provided
all three projects exist. It appears once in each member's home news and in the expansion album.
The opening day's board uses airplane chalk art and fireworks, retaining existing anniversary
priority. There is no second date receipt on every revisit. Re-reading, replaying, normalization and
offline catch-up cannot change the scheduled date or issue rewards.

Visiting the finished airport starts the inaugural visual once per page session. Members who were
offline can replay it at any later date. Reduced-motion users see the parked aircraft by default and
can explicitly choose a replay. The 112-second code path (`src/airport-flight.ts`) approaches from
the far west and touches down only at the airport, rolls east toward the cargo end, turns and taxis
back onto the runway, then takes off heading west, away from the manor. Only at altitude does it turn
south of the airport, cruise east north of the beach island and past the port, circle the main island once and
climb out into the distance. The circuit (`CIRCUIT`: radius 16 m round (0, -4), about 8.5 m up, above manor
scenery that tops out under 5 m) is low enough that the default home framing shows the whole loop on desktop
and most of it at 390 px, so a member who went home after the takeoff still sees it. This is presentation, never a freight voyage, actual passenger transport
or persistent player discovery. It does not seize the camera.

## Asset reuse

- `airport/passenger`: supplied Hunyuan GLB, own-work, source 50,000 triangles / 28,420,588 bytes.
  The source manifest records its exact SHA-256, Drive ID and cleanup script. The source is ignored.
- `games/garden/scripts/blender/passenger_from_ai.py`: repeatable texture-to-vertex-colour baking,
  cream/teal/blue-gray palette, no logos, flat shading, separate livery material, scale 4.8 m nose-to-tail,
  Y up / forward +Z / bottom-centred origin. It preserves the supplied airplane geometry.
- Cleaned editable source: `assets/garden/blender/passenger-plane.blend`.
- Runtime: `games/garden/public/models/airport/passenger.glb` and `passenger.lod.glb`.
- Meshopt compression and budget validation belong to `scripts/build.mjs`. Both exports contain no
  textures or skeletal animations. Model failure omits the optional airplane decoration without
  preventing access to construction, the garden or the completed memory.
- `airport/runway-segment`, `airport/windsock`, `airport/edge-light`: route A, generated only in
  `src/scene/airport-scene.ts`. No new complex mesh or generated concept artwork is required.

Airport detail materials have their own fog setting so portrait framing remains legible without
brightening the world. Focusing the airport hides the manor's background islets, as focusing the
port does; the lighthouse islet stays. The LOD uses normal depth testing.

The aircraft is requested through `cachedModel`/`loadModel` only after visiting the completed region.
Neither aircraft LOD is part of the startup wait. DUET-76 owns the eventual airline name/logo/livery;
current muted paint is neutral, replaceable presentation, not a newly declared airline identity.

## Transport interfaces

- **DUET-14** owns terminal/tower/hangar construction, actual passenger destinations and purchased
  working cargo aircraft. This task reserves a clear apron, not pretend operating buildings.
- **DUET-40/DUET-13** own the actual resource depots, purchased vehicle, capacities and scheduled
  resource flights. Finishing this runway is only one prerequisite; it never fabricates ownership of
  a cargo plane or unlocks tropical resources by itself.
- **DUET-53/#61:** inbound aircraft resources must end at a central-warehouse location in
  `lighthouse-freight.ts` (`home`, or `PORT_PIER` for a stop on the industrial port's rim, which the
  cargo bridge reaches). Airport cargo handling is a visual handoff, not a second canonical stock or a
  direct factory credit. Use the single SP table and keyed inbound
  reservations. Full storage pauses, never loses stock. Construction consumes shared stock through
  the existing validated `deliver` operation. Donation IDs include project, material and cumulative
delivered quantity, so same-time batch deliveries cannot collide.
- **DUET-51/#64:** actual cargo routes use `cargo-plane` and the trusted freight scheduler; set
  `lighthouseManaged` for covered navigation routes. It already pauses new flights (including empty
  positioning) on fuel exhaustion, permits in-flight completion, and records evidence-based losses
  once. Airport tower control is local landing/takeoff presentation, not a replacement for lighthouse
  navigation. The inaugural passenger visual has no cargo, fuel consumption or accident rolls.
- **DUET-6:** no landing, departure, unlock dependency or animation is added to the manor gate.
  Its level-three dependency remains the snow cable car, outside this task.

## Verification

Run `npm test && npm run typecheck && npm run build`, plus `npm run test:garden:public` and
`python3 scripts/assets/check_garden_catalog.py`. `airport.test.ts` covers gating, both member stones,
three separate paid builds, offline completion, repeat settlement, personal news projection, shared
ledger events and path continuity/airport-only ground operations.

After building, run `npm run dev:garden:local`, then
`python3 games/garden/scripts/capture-airport.py`. It creates only an in-memory local garden and
captures desktop/390px day/night default/close, one/three segments, landing and the panel in ignored
`work/bd-219/screenshots/`. It asserts unchanged Lv3 manor camera positions, zero first-screen
airplane requests, detail release on return, no page exceptions and replay navigation. A pixel-visibility check rejects a sky-only airport frame,
including the portrait sea-occlusion regression. Review images
and model previews belong in PR comments, never in this repository. Independent visual review must
be completed against these actual frames and DESIGN.md before submission.


Independent review of the earlier 113 m framing predates layout D. The layout D position, cargo
bridge and new flight path were re-captured with the same script; results and frames are in the PR
comments, never in this repository. Physical-phone frame rates remain unmeasured.
