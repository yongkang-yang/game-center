# DUET-6 Nantianmen body integration

The supplied `codex/bd-232-nantianmen-gate` branch was merged before implementation.
Only the gate body is replaceable; `RAIL_CURVE`, `GATE_S`, the timber buffer, `homePark`,
and the train consist/coupling anchors remain unchanged. The supplied origins are used
without recentering or scaling any tier. The island and stone apron are retained.

## Runtime

- Three separate models use the shared `loadModel`/`cachedModel` decoder path after
  the initial scene is ready. Only the current tier is requested.
- Distant and low-quality views use `.lod.glb`. Full detail loads only within 24 m
  of the camera and 12 m of its target. Failure keeps the procedural gate or an
  already loaded LOD. Gate switching never rebuilds the railway or moves cargo.
- Visual tiers are independent of island and train levels. The first loaded beach
  sailboat arrival unlocks tier 2. A loaded cable-car arrival from the snow island
  unlocks tier 3 once the sailboat milestone is met. The railway panel shows the
  current tier and explains the next delivery after the corresponding island opens.
- `freight.deliveredRoutes` retains a small successful-route milestone independently
  of the scheduler's bounded voyage history. It adds no inventory, price, ledger
  event or client operation. Existing retained voyages seed the milestone.
- No provisional construction prices or new transportation modules are introduced.

## Build and geometry

`prepare-gate-model.mjs` retains the supplied topology and vertex colours, quantizes
positions to 12 bits and colours to 8 bits, and welds equivalent corners. Redundant
normals are removed; runtime flat shading reconstructs each facet. The geometry
normal attribute is reconstructed once after loading for GTAO's normal override
pass, preventing high-quality desktop views from incorrectly darkening the gate. Quantization
moves positions less than 2 mm. The source GLBs and Blender files remain unchanged.
A low skirt vertex on the supplied tier-3 LOD protrudes into the wheel corridor;
the build moves it outward to 0.47 m from the centre line without changing topology.

`check-gate-models.mjs` runs on the actual compressed build output, enforcing
45,000/8,000 triangles, 600,000/150,000 bytes, vertex colours without textures,
and triangle intersection clearance for the 0.9 m wide, 1.4 m high train passage
(y=0.08..1.4 m, z=-2.6..2.6 m; excludes the rail/deck contact surface).

| Tier | Full triangles | Full bytes | LOD triangles | LOD bytes |
| --- | ---: | ---: | ---: | ---: |
| 1 | 44,959 | 318,476 | 7,960 | 99,116 |
| 2 | 44,960 | 465,312 | 7,959 | 118,712 |
| 3 | 44,960 | 473,024 | 7,960 | 117,420 |

## Reproduction and review

Build with `npm run build`, then run `npm run dev:garden:local`. Use an in-memory
fixture with the factory built and the train parked at home. Capture default view
and close-up for tiers 1/2/3, noon and 22:00, June/clear weather, desktop 1280x900
and mobile 390x844. Use the same camera for before/after. The local scene-only
`railway.gate.previewLevel` override never writes a save or settles cargo.

Review captures and Blender inspection previews stay under ignored `work/bd232/`
and in the PR conversation, never in Git. Software-rendered Chromium captures
use manually drawn frames with shadow maps disabled; they do not establish
physical-device FPS or thermal behaviour. The source-model previews use
`inspect_and_preview.py` for all six supplied full and LOD models.

Main-island save levels 2/3 are checked separately from gate tiers. The current
renderer still uses `homeOutline(1)` in `world.ts`; these captures establish
save-level compatibility, not acceptance of future expanded island geometry.
Review the actual expanded terrain when that existing planned feature is built.
Run captures sequentially in software-rendered environments; the script allows
120 seconds per screenshot to accommodate high-quality AO.

The capture fixture warms the existing train GLBs before returning to the fixed
camera and records `trainModelsReady`, so cold mobile sessions do not introduce
unrelated placeholder-car differences. `after --finish-matrix` captures the final
mobile matrix and highest-tier close-ups across all three home save levels in
one browser session.
