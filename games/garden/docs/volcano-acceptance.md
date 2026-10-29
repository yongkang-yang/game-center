# DUET-5 volcano island acceptance

Implementation follows the October 18 layout-D update in DUET-62/DUET-7 and the
DUET-5 discussion, superseding its older central-warehouse-first description.
The cleaned models are supplied in commit `b083897`. No changes from PR #109
or #110 are merged here.

## Production and transport

- Factory district level 2, its first airship anchor, and the volcano unlock use
  the existing foundation/material/time construction flow. Factory level 2
  expands fixed terrain to approximately 8 m without moving existing buildings
  or frozen scenery rows. Normalize preserves the new level.
- Mine, oil rig, island mooring, airship, and receiving port anchor have independent
  levels, prices and construction clocks. Values are provisional. Airships carry
  18/36/72 SP, one per line, with a 30-minute test leg.
- Ore, obsidian and sulfur rotate through mine production. Crude oil has its own
  producer and local buffer. Local stock, island mooring, in-flight cargo,
  receiving anchor and factory input remain separate balances.
- The volcano is at WORLD_PLAN (-58,-40); its airship arrives at the port anchor
  (-31.7,-13.7), not the manor. The receiving anchor unloads at its own rate into
  the existing railway factory input account. Input checks protect stock already
  allocated at the manor or traveling to the factory.
- Refining consumes two actual crude units for one fuel unit in thirty minutes.
  The procedural refining workbench shares the kiln footprint, adds a small
  boiler/control badge, and uses a separate queue. Refined fuel returns on the
  existing automatic train. Renewable minerals follow finished orders on that
  train, preventing mineral-only deadlock before their later recipes arrive.
- Full buffers pause without overflow loss or hidden production backlog. The
  existing lighthouse controls new flights; active flights finish. Weather loss
  and reservations reuse the freight adapter. Purchases remain costly, small,
  idempotent and traceable; buying resources never unlocks facilities.

## Visuals and lifetime

All fifteen supplied GLBs are reused through loadModel. The three mine tiers
replace one another at the existing mine pad; their procedural model and tool
remain visible only while loading or if loading fails. No DUET-31 asset is imported.
The source base's deck is calibrated near y=16.3 m,
with separate pad offsets; the volcano is embedded in its reserved rear pad.
Only the current facility tiers load. Main-view silhouettes are procedural;
visiting the region loads detail, with separate LOD on low quality/mobile.
Leaving removes island detail and disposes late-arriving stale loads. Shared
badge and artisan palette materials remain owned by their original caches.

The build derives 7,332–7,500-triangle LODs (36–40 KB), 223–239 KB full models,
and a 10,000-triangle, 49 KB barrel prop from the unchanged source GLBs. Budget
checks execute during every build. The supplied models contain no animation
rig; separate emissive lava and exhaust components, bobbing flight paths, separate tool/drive indicators and cargo-presence changes
provide runtime motion. The oil-rig mesh remains rigid.

The added mine sources are concatenated in Drive part order and verified against
`assets/garden/source-manifest.json`. Run Blender with
`--background --python games/garden/scripts/blender/volcano_mines_from_ai.py -- SOURCE_DIRECTORY`
to sample their original colors, remove textures, preserve proportions and export
30,000-triangle runtime sources without saving a `.blend`. The build produces
135,332 / 139,448 / 144,444-byte detail models and 37,064 / 37,964 / 38,676-byte
LODs (7,450 / 7,436 / 7,394 triangles). Raw sources and screenshots stay outside Git.
The newest airship Lv1 `.glb00/.glb01` source was also downloaded and checked:
its centered, uniformly normalized geometry matches the existing branch model
to below 0.000001 units, so the already integrated asset is retained.

## Reproduction

Run `npm run build`, `npm run dev:garden:local`, then
`python3 games/garden/scripts/capture-volcano.py`. The script creates only local
in-memory gardens. Use the operator test garden's Volcano V1/V2/V3 entries to
reproduce long-wait states; repeated entries preserve inventory and sequences.
HTTP operator checks reject wrong tokens and non-test gardens before mutation,
and the test matrix reconciles fixture changes with ledger account balances.

The capture matrix includes the default manor before/after, volcano tiers 1–3,
day/night, detail close-ups, desktop 1280x900 and mobile 390x844, cargo props,
panel access, port inventory and return-home disposal. The browser follows the
refinery link, enables the train, queues fuel and verifies that one fuel reaches
the manor while crude remains outside its warehouse. Blender inspect_and_preview.py produces four views of each
source model. Images remain under ignored work/bd227 and Linear attachments;
PR discussion contains only their link index. Software-rendered Chromium uses
fixed manually drawn frames, skips asynchronous shader warm-up and disables shadow maps; it does not establish
physical-device frame rate, thermal behavior or final shadow quality.

Automated coverage includes seven-day minute/irregular/offline state and ledger
parity, producer/anchor/vessel independence, finite full-buffer production,
partial departure reservations, outage completion/resumption, the port refining
chain, mineral return after prolonged pressure, request replay and competing CAS
writers. Public release copy discusses operational improvements without naming
undiscovered places or revealing unlock requirements.
