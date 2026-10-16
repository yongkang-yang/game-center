# BD-216 implementation and acceptance

Current warehouse replacement: [processing, scope and acceptance](warehouse-replacement.md). Previous PR feedback: [sand source removal and unchanged glass dependencies](sand-dependencies.md), plus [collection bubbles, island garden and sawmill check](feedback.md). The final screenshots below include this update; station and trains are not placed in the scene.

## Delivered behaviour

The existing BD-211 plan unlocks the factory island after the barn, with the same foundation stones, material deliveries, construction time and completion celebration. After the island is built, sawmill, brick kiln and glass workshop are three independent choices on the plan. Terrain, construction props and material icons use code geometry (route A). The warehouse and workshops reuse the user's supplied AI models (route C); no replacement factory models were generated.

Each workshop can hold four orders, including uncollected finished orders. It consumes inputs at order time, schedules work sequentially using server wall-clock timestamps, and credits shared stock only on collection. Offline completion does not require timers and never expires. A full warehouse leaves the finished order intact. Existing per-material warehouse caps remain 80 × warehouse level; the material panel lists every available raw/processed material, including zero stock. Both ordering and collection record the actor in the log and factory history.

| Workshop | Input | Output | Duration |
| --- | --- | --- | --- |
| Sawmill | 2 wood | 1 plank | 5 minutes |
| Brick kiln | 2 stone | 1 brick | 30 minutes |
| Glass workshop | 3 sand | 1 glass | 2 hours |

The factory beach and all usable sand-gathering interactions have been removed. Sand remains a warehouse ingredient for the unchanged glass recipe; there is currently no source for new sand in this delivery. Source acquisition belongs to BD-223. See the [complete dependency report](sand-dependencies.md). Existing farm and cleanup sources continue to supply wood, stone, milk, eggs and fertilizer.

## Real supplied assets and measured budgets

All sixteen Drive parts were reassembled in part00/part01 order, and all eight complete source files passed the supplied SHA256 checks. Original 30–42 MB exports are excluded from git. Cleaned `.blend` sources, original hashes, flat-shaded texture-free GLBs, separate front/back/left/right orthographic previews and repeatable processing scripts are included. Runtime GLBs are already meshopt-compressed **before repository import**. Build checks enforce budgets again on the distribution.

| Asset | Main triangles | Main bytes | LOD triangles | LOD bytes |
| --- | ---: | ---: | ---: | ---: |
| `sawmill` | 18,000 | 532,968 | 3,500 | 113,592 |
| `brick_kiln` | 18,000 | 528,820 | 3,500 | 111,976 |
| `glass_workshop` | 18,000 | 542,360 | 3,500 | 115,500 |
| `train_station` | 18,000 | 534,344 | 3,500 | 113,088 |
| `locomotive` | 7,000 | 212,880 | 3,500 | 111,380 |
| `cargo_wagon` | 4,500 | 137,620 | 3,500 | 109,124 |
| `flower_wagon` | 4,500 | 149,564 | 3,500 | 117,848 |
| `warehouse` | 18,000 | 534,168 | 3,500 | 113,176 |

Blender route C converts the supplied PBR exports into texture-free face colours: sample base-colour UV texels into linear vertex colours, remove UVs, weld and decimate, average/quantize a solid colour per flat-shaded face, and export the `Col` vertex attribute. A new roughness-0.9, nonmetallic matte material replaces the original PBR material; all images and normal/metallic/roughness texture nodes are removed. Both Blender inspection and runtime GLB checks report zero textures. See the checked-in processing script and source README for reproduction.

The provided locomotive + cargo wagon + flower wagon set totals 16,000 triangles and 500,064 bytes. The station and vehicles are static assets for BD-217. Wheel/cargo separation, coupler alignment, track gauge, dynamic train assembly and curve/station tests remain BD-217 work and are not claimed complete here.

- [Cleaned sources, processing and coordinate notes](../../assets/garden/blender/industry/README.md)
- [Original SHA256 manifest](../../assets/garden/blender/industry/SOURCE_SHA256SUMS.txt)
- [Main/LOD budget JSON](../../games/garden/public/models/industry/budgets.json)
- [Eight assets, four separate orthographic views each](../../assets/garden/reference/industry/)

## Verification

`npm test`, `npm run typecheck`, `npm run build` and `git diff --check` pass. New rule coverage includes old saves, expansion choices, ingredient conservation, queue capacity, independent factory schedules, long offline periods, warehouse-full collection, retired beach/save compatibility and unchanged glass inputs, logs and request receipt replay. The concurrency test drives the **actual** optimistic database update/retry function with two simultaneous stale reads: both affordable orders survive, scarce inputs cannot be overspent, and one completed order cannot be collected twice. This uses a SQL test double; no live database data was changed.

Two independent Chromium contexts created/joined the same local memory-server garden, ordered from both identities, observed the same consumed inputs, advanced the offline clock, and collected from the other device. Shared stock and remaining orders matched after readback. A separate projected 3D product was tapped through scene raycasting, then the API response added exactly one material to the warehouse. Browser page errors: zero. Industry model requests before leaving the initial manor view: zero. Main/LOD downloads happen when the camera visits the industry region; failure leaves an interactive code stand-in.

- [Machine-readable verification evidence](verification.json)
- Reproduce the UI/API story on an **isolated local memory server**: `npm run dev:garden:local`, then `python games/garden/scripts/verify-industry.py` (Python Playwright + Chromium required).
- Desktop fixed frames use 1280 × 900; narrow viewport frames use 390 × 844 with low quality / LOD. The phone frames are browser emulation, not a physical phone. The initial implementation's SwiftShader diagnostic measured about 12 FPS; it predates this landscape update and cannot establish current or real-phone frame rate. Physical mobile performance and live-database device testing remain to be checked.

## Independent visual review

The current warehouse replacement was independently reviewed by `warehouse_visual_review`, started with no implementation context and given only the 24 scene frames, eight warehouse inspection PNGs and AGENTS.md §2.3/2.4. First review required a brighter local night entrance (night score 2/5). A tiny separate porch-lamp core and short-range warm night light resolved the black doorway; after all 24 frames were retaken and reviewed again, the warehouse passed with no mandatory fixes. Final style, proportions, occlusion, desktop readability and night effects are 4/5; 390px readability is 3/5. The remaining nonblocking information-layout suggestions are recorded without changing the rest of the island. See [current review](independent-review.md), [warehouse replacement](warehouse-replacement.md), [warehouse interaction probe](warehouse-probe.json) and [failed-download fallback probe](warehouse-fallback-probe.json).

The prior sand-removal review used a fresh agent, `industry_grass_review`, with no implementation history. It receives only the final 20 scene frames, the plant-water style reference, the three workshops' 24 reference/preview PNGs and AGENTS.md §2.3/2.4 verbatim. It receives no source, implementation narrative, budget data or previous review conclusions. The initial high-angle glass close-ups hid the furnace and shelves behind the eaves; lower front close-ups within the game's normal orbit limits resolved that blocking observation without changing model geometry or production rules. **Final review passed with no mandatory fixes.** Style, proportion, occlusion, desktop readability and night effects scored 4/5; 390px readability scored 3/5. Scores and suggestions are preserved in [independent-review-sand.md](independent-review-sand.md); the [initial delivery review](independent-review-initial.md) is archived separately.

The screenshot review verifies visible style, proportions, occlusion, desktop/390px readability and night effects. It cannot verify material implementation, polygon/byte budgets, loading behaviour or performance; those are covered by the separate checks. Station/vehicle scene effects and BD-217 train motion are outside this delivery.

## Fixed camera evidence

The current warehouse replacement matrix is 2 viewports × 6 fixed views × 2 times = 24 PNGs. Desktop uses 1280 × 900 / main models; mobile uses 390 × 844 / LOD. Day is 12:00 and night is 22:00. Screenshots wait for all four real building models before capture. Glass close-ups use the lower front angle to expose the furnace and bottle shelves. Exact camera positions, targets, FOV and viewport dimensions are recorded in [fixed-camera.json](fixed-camera.json).

Reproduce on an isolated local memory server with `python games/garden/scripts/capture-industry.py`. The helper creates a local fixture, and writes screenshots/metadata to ignored `work/industry-matrix/`; it fails on missing models or browser page errors. No production state is changed.

| Fixed view | Desktop day | Desktop night | 390px day | 390px night |
| --- | --- | --- | --- | --- |
| Default manor | [desktop day](screenshots/desktop-default-day.png) | [desktop night](screenshots/desktop-default-night.png) | [mobile day](screenshots/mobile-default-day.png) | [mobile night](screenshots/mobile-default-night.png) |
| Industry island | [desktop day](screenshots/desktop-island-day.png) | [desktop night](screenshots/desktop-island-night.png) | [mobile day](screenshots/mobile-island-day.png) | [mobile night](screenshots/mobile-island-night.png) |
| Sawmill close | [desktop day](screenshots/desktop-sawmill-day.png) | [desktop night](screenshots/desktop-sawmill-night.png) | [mobile day](screenshots/mobile-sawmill-day.png) | [mobile night](screenshots/mobile-sawmill-night.png) |
| Brick kiln close | [desktop day](screenshots/desktop-brick_kiln-day.png) | [desktop night](screenshots/desktop-brick_kiln-night.png) | [mobile day](screenshots/mobile-brick_kiln-day.png) | [mobile night](screenshots/mobile-brick_kiln-night.png) |
| Warehouse close | [desktop day](screenshots/desktop-warehouse-day.png) | [desktop night](screenshots/desktop-warehouse-night.png) | [mobile day](screenshots/mobile-warehouse-day.png) | [mobile night](screenshots/mobile-warehouse-night.png) |
| Glass workshop close | [desktop day](screenshots/desktop-glass_workshop-day.png) | [desktop night](screenshots/desktop-glass_workshop-night.png) | [mobile day](screenshots/mobile-glass_workshop-day.png) | [mobile night](screenshots/mobile-glass_workshop-night.png) |

Current [plant-water style reference](screenshots/plant-water-reference.png) and [collection-raycast/API probe](collection-probe.json). Earlier UI and far-view evidence is retained as the original delivery record in commit `f199c2a`; those three supplementary frames are not part of this update's visual acceptance.

Each of the eight assets also has **four separate standard previews from `inspect_and_preview.py`** (front / side / three-quarter / top), in addition to the front/back/left/right orthographic set. These are rendered from the cleaned source meshes, not supplied concept art.

| Model | Script's four previews | Separate orthographic views |
| --- | --- | --- |
| `sawmill` | [front](../../assets/garden/reference/industry/sawmill/previews/sawmill_front.png) · [side](../../assets/garden/reference/industry/sawmill/previews/sawmill_side.png) · [three_quarter](../../assets/garden/reference/industry/sawmill/previews/sawmill_three_quarter.png) · [top](../../assets/garden/reference/industry/sawmill/previews/sawmill_top.png) | [front](../../assets/garden/reference/industry/sawmill/sawmill-front.png) · [back](../../assets/garden/reference/industry/sawmill/sawmill-back.png) · [left](../../assets/garden/reference/industry/sawmill/sawmill-left.png) · [right](../../assets/garden/reference/industry/sawmill/sawmill-right.png) |
| `brick_kiln` | [front](../../assets/garden/reference/industry/brick_kiln/previews/brick_kiln_front.png) · [side](../../assets/garden/reference/industry/brick_kiln/previews/brick_kiln_side.png) · [three_quarter](../../assets/garden/reference/industry/brick_kiln/previews/brick_kiln_three_quarter.png) · [top](../../assets/garden/reference/industry/brick_kiln/previews/brick_kiln_top.png) | [front](../../assets/garden/reference/industry/brick_kiln/brick_kiln-front.png) · [back](../../assets/garden/reference/industry/brick_kiln/brick_kiln-back.png) · [left](../../assets/garden/reference/industry/brick_kiln/brick_kiln-left.png) · [right](../../assets/garden/reference/industry/brick_kiln/brick_kiln-right.png) |
| `glass_workshop` | [front](../../assets/garden/reference/industry/glass_workshop/previews/glass_workshop_front.png) · [side](../../assets/garden/reference/industry/glass_workshop/previews/glass_workshop_side.png) · [three_quarter](../../assets/garden/reference/industry/glass_workshop/previews/glass_workshop_three_quarter.png) · [top](../../assets/garden/reference/industry/glass_workshop/previews/glass_workshop_top.png) | [front](../../assets/garden/reference/industry/glass_workshop/glass_workshop-front.png) · [back](../../assets/garden/reference/industry/glass_workshop/glass_workshop-back.png) · [left](../../assets/garden/reference/industry/glass_workshop/glass_workshop-left.png) · [right](../../assets/garden/reference/industry/glass_workshop/glass_workshop-right.png) |
| `train_station` | [front](../../assets/garden/reference/industry/train_station/previews/train_station_front.png) · [side](../../assets/garden/reference/industry/train_station/previews/train_station_side.png) · [three_quarter](../../assets/garden/reference/industry/train_station/previews/train_station_three_quarter.png) · [top](../../assets/garden/reference/industry/train_station/previews/train_station_top.png) | [front](../../assets/garden/reference/industry/train_station/train_station-front.png) · [back](../../assets/garden/reference/industry/train_station/train_station-back.png) · [left](../../assets/garden/reference/industry/train_station/train_station-left.png) · [right](../../assets/garden/reference/industry/train_station/train_station-right.png) |
| `locomotive` | [front](../../assets/garden/reference/industry/locomotive/previews/locomotive_front.png) · [side](../../assets/garden/reference/industry/locomotive/previews/locomotive_side.png) · [three_quarter](../../assets/garden/reference/industry/locomotive/previews/locomotive_three_quarter.png) · [top](../../assets/garden/reference/industry/locomotive/previews/locomotive_top.png) | [front](../../assets/garden/reference/industry/locomotive/locomotive-front.png) · [back](../../assets/garden/reference/industry/locomotive/locomotive-back.png) · [left](../../assets/garden/reference/industry/locomotive/locomotive-left.png) · [right](../../assets/garden/reference/industry/locomotive/locomotive-right.png) |
| `cargo_wagon` | [front](../../assets/garden/reference/industry/cargo_wagon/previews/cargo_wagon_front.png) · [side](../../assets/garden/reference/industry/cargo_wagon/previews/cargo_wagon_side.png) · [three_quarter](../../assets/garden/reference/industry/cargo_wagon/previews/cargo_wagon_three_quarter.png) · [top](../../assets/garden/reference/industry/cargo_wagon/previews/cargo_wagon_top.png) | [front](../../assets/garden/reference/industry/cargo_wagon/cargo_wagon-front.png) · [back](../../assets/garden/reference/industry/cargo_wagon/cargo_wagon-back.png) · [left](../../assets/garden/reference/industry/cargo_wagon/cargo_wagon-left.png) · [right](../../assets/garden/reference/industry/cargo_wagon/cargo_wagon-right.png) |
| `flower_wagon` | [front](../../assets/garden/reference/industry/flower_wagon/previews/flower_wagon_front.png) · [side](../../assets/garden/reference/industry/flower_wagon/previews/flower_wagon_side.png) · [three_quarter](../../assets/garden/reference/industry/flower_wagon/previews/flower_wagon_three_quarter.png) · [top](../../assets/garden/reference/industry/flower_wagon/previews/flower_wagon_top.png) | [front](../../assets/garden/reference/industry/flower_wagon/flower_wagon-front.png) · [back](../../assets/garden/reference/industry/flower_wagon/flower_wagon-back.png) · [left](../../assets/garden/reference/industry/flower_wagon/flower_wagon-left.png) · [right](../../assets/garden/reference/industry/flower_wagon/flower_wagon-right.png) |
| `warehouse` | [front](../../assets/garden/reference/industry/warehouse/previews/warehouse_front.png) · [side](../../assets/garden/reference/industry/warehouse/previews/warehouse_side.png) · [three_quarter](../../assets/garden/reference/industry/warehouse/previews/warehouse_three_quarter.png) · [top](../../assets/garden/reference/industry/warehouse/previews/warehouse_top.png) | [front](../../assets/garden/reference/industry/warehouse/warehouse-front.png) · [back](../../assets/garden/reference/industry/warehouse/warehouse-back.png) · [left](../../assets/garden/reference/industry/warehouse/warehouse-left.png) · [right](../../assets/garden/reference/industry/warehouse/warehouse-right.png) |
