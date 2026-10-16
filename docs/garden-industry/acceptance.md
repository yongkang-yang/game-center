# BD-216 implementation and acceptance

## Delivered behaviour

The existing BD-211 plan unlocks the factory island after the barn, with the same foundation stones, material deliveries, construction time and completion celebration. After the island is built, sawmill, brick kiln and glass workshop are three independent choices on the plan. Terrain, beach, warehouse, construction props and material icons use code geometry (route A). Workshops reuse the user's supplied AI models (route C); no replacement factory models were generated.

Each workshop can hold four orders, including uncollected finished orders. It consumes inputs at order time, schedules work sequentially using server wall-clock timestamps, and credits shared stock only on collection. Offline completion does not require timers and never expires. A full warehouse leaves the finished order intact. Existing per-material warehouse caps remain 80 × warehouse level; the material panel lists every available raw/processed material, including zero stock. Both ordering and collection record the actor in the log and factory history.

| Workshop | Input | Output | Duration |
| --- | --- | --- | --- |
| Sawmill | 2 wood | 1 plank | 5 minutes |
| Brick kiln | 2 stone | 1 brick | 30 minutes |
| Glass workshop | 3 sand | 1 glass | 2 hours |

Each member can gather six sand from the beach per garden-local calendar day. A full sand slot does not consume the gathering opportunity. Existing farm and cleanup sources continue to supply wood, stone, milk, eggs and fertilizer.

## Real supplied assets and measured budgets

All fourteen Drive parts were reassembled in part00/part01 order, and all seven complete source files passed the supplied SHA256 checks. Original 30–42 MB exports are excluded from git. Cleaned `.blend` sources, original hashes, flat-shaded texture-free GLBs, separate front/back/left/right orthographic previews and repeatable processing scripts are included. Runtime GLBs are already meshopt-compressed **before repository import**. Build checks enforce budgets again on the distribution.

| Asset | Main triangles | Main bytes | LOD triangles | LOD bytes |
| --- | ---: | ---: | ---: | ---: |
| `sawmill` | 18,000 | 532,968 | 3,500 | 113,592 |
| `brick_kiln` | 18,000 | 528,820 | 3,500 | 111,976 |
| `glass_workshop` | 18,000 | 542,360 | 3,500 | 115,500 |
| `train_station` | 18,000 | 534,344 | 3,500 | 113,088 |
| `locomotive` | 7,000 | 212,880 | 3,500 | 111,380 |
| `cargo_wagon` | 4,500 | 137,620 | 3,500 | 109,124 |
| `flower_wagon` | 4,500 | 149,564 | 3,500 | 117,848 |

The provided locomotive + cargo wagon + flower wagon set totals 16,000 triangles and 500,064 bytes. The station and vehicles are static assets for BD-217. Wheel/cargo separation, coupler alignment, track gauge, dynamic train assembly and curve/station tests remain BD-217 work and are not claimed complete here.

- [Cleaned sources, processing and coordinate notes](../../assets/garden/blender/industry/README.md)
- [Original SHA256 manifest](../../assets/garden/blender/industry/SOURCE_SHA256SUMS.txt)
- [Main/LOD budget JSON](../../games/garden/public/models/industry/budgets.json)
- [Seven assets, four separate orthographic views each](../../assets/garden/reference/industry/)

## Verification

`npm test`, `npm run typecheck`, `npm run build` and `git diff --check` pass. New rule coverage includes old saves, expansion choices, ingredient conservation, queue capacity, independent factory schedules, long offline periods, warehouse-full collection, per-member sand gathering, logs and request receipt replay. The concurrency test drives the **actual** optimistic database update/retry function with two simultaneous stale reads: both affordable orders survive, scarce inputs cannot be overspent, and one completed order cannot be collected twice. This uses a SQL test double; no live database data was changed.

Two independent Chromium contexts created/joined the same local memory-server garden, ordered from both identities, observed the same consumed inputs, advanced the offline clock, and collected from the other device. Shared stock and remaining orders matched after readback. A separate projected 3D product was tapped through scene raycasting, then the API response added exactly one material to the warehouse. Browser page errors: zero. Industry model requests before leaving the initial manor view: zero. Main/LOD downloads happen when the camera visits the industry region; failure leaves an interactive code stand-in.

- [Machine-readable verification evidence](verification.json)
- Reproduce the UI/API story on an **isolated local memory server**: `npm run dev:garden:local`, then `python games/garden/scripts/verify-industry.py` (Python Playwright + Chromium required).
- Desktop fixed frames use 1280 × 900; narrow viewport frames use 390 × 844 with low quality / LOD. The phone frames are browser emulation, not a physical phone. SwiftShader software rendering measured about 12 FPS in the final diagnostic; it cannot establish real-phone frame rate. Physical mobile performance and live-database device testing remain to be checked.

## Independent visual review

A separate agent reviewed only screenshots, model previews and AGENTS.md style/budget requirements. Factory-island visual acceptance passed after fixing warehouse occlusion, beach-to-rim continuity, decorative scenery intersecting the camera, oversized close-up labels, mobile framing and dark night-time collection icons. Final scores: style 4/5, proportions 4/5, occlusion 4/5, desktop readability 4/5, phone readability 3/5, night 4/5. No remaining blocking visual issue was reported. Suggestions retained: reduce phone sign occlusion further, bring floating products closer to their factories, and add more warehouse detail later. The separate manor-to-industry distance screenshot also passed: the two playable areas are clearly separated and factory LOD silhouettes remain identifiable. This is not acceptance of BD-217 train motion.

## Fixed camera evidence

| View | Screenshot |
| --- | --- |
| Manor default | [Desktop](screenshots/desktop-manor.png) |
| Manor looking toward distant industry | [Desktop](screenshots/desktop-manor-industry-distance.png) |
| Factory island / completed products | [Desktop](screenshots/desktop-island-ready.png) · [390 px](screenshots/mobile-island-day.png) |
| Night / readable collection icons | [Desktop](screenshots/desktop-island-night.png) · [390 px](screenshots/mobile-island-night.png) |
| Sawmill close-up | [Desktop](screenshots/desktop-sawmill-close.png) |
| Brick kiln close-up | [Desktop](screenshots/desktop-brick_kiln-close.png) |
| Glass workshop close-up | [Desktop](screenshots/desktop-glass_workshop-close.png) |
| Queue and actor log | [Desktop](screenshots/desktop-order-queue.png) · [390 px](screenshots/mobile-order-queue.png) |
