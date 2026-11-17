# Tropical resource island and freighter acceptance

The fourth resource island follows the latest layout D in the resource roadmap. The development branch has passed local checks and awaits merge and deployment. All evidence comes from local fixtures. The hangar is deferred until the user supplies its source model. [DUET-40](https://app.plane.so/yongkang/browse/DUET-40), [DUET-62](https://app.plane.so/yongkang/browse/DUET-62).

## Progression and candidate economy

The fourth resource island requires the completed snow stage, full industrial port, all three runway segments, terminal, tower, cargo platform and an explicitly purchased resource freighter. The passenger aircraft cannot satisfy cargo ownership. The freighter costs 360 petals + 6 steel + 8 metal + 4 glass and starts at Lv1, parked at the airport. Purchase alone creates neither an island nor an installed resource line. The island uses the existing shared construction site, asynchronous foundation stones and staged donations: 360 petals + 16 planks + 16 bricks + 8 steel + 8 glass, followed by 24 hours of construction.

Seed collection, herb cultivation, loading station and aircraft upgrades remain independent. Each facility uses the established 60/160/360 petal and 30-minute/2-hour/4-hour construction schedule; the purchased aircraft pays only its Lv2/Lv3 upgrades. Producer storage is 24/60/120 SP; loading-station storage is 30/80/160 SP. Each producer yields 2/4/6 units per hour. The herb producer alternates spirit herb and spirit wood. Handling throughput is 15/30/60 SP/hour, independent of the plane's 8/16/32 SP capacity. Empty positioning and loaded legs each take 30 minutes with one minute at each stop. These are initial balance values.

Ordinary seed, spirit herb and spirit wood occupy 1/1/2 SP, sell for 4/5/6 petals, and cost 240/300/360 through emergency procurement. Purchases can precede island unlock, occupy real central storage and never grant construction, aircraft or route ownership. Material `seed` is distinct from passenger-imported garden cultivars and unique discovery rewards. Spirit-resource processing recipes remain future work; no potion or equipment recipe is implied by a working raw-material source. Run `npm run audit:garden:economy` for the complete code-derived catalogue and shared transport bottlenecks.

## Real storage and movement

Regular bulk supply follows producer depot → island loading station → owned freighter → airport cargo depot → reserved bridge transit → industrial-port airport platform → factory railway depot → train → central warehouse. The plane begins at the airport and must reposition before loading. The airport cargo depot has its own account and uses the cargo-platform tier to determine its capacity. A bridge job transfers one unit out of that depot, reserves the destination, spends the platform loading time plus one minute crossing, and emits deterministic departure and arrival ledger events. The completed handoff creates the route receipt.

All depots use the canonical SP table and inbound reservations. Full stores pause production and forwarding without hidden production backlog or discarded cargo. Upgrades preserve existing inventories, reservations, flights and bridge jobs. Committed flights snapshot their cargo, capacity and duration. The renderer follows saved voyages and jobs; it cannot move stock or grant rewards.

Lighthouse outages stop all new managed flights, including empty positioning; committed flights finish at their saved destination. Only trusted, time-bounded weather observations can cause durable ordinary-resource loss. Passenger keepsakes and unique imports stay outside this bulk-cargo system. The airport tower interlocks passenger and cargo takeoff/landing with a one-minute window on either side of each movement. This increment uses lighthouse navigation fuel; separate aircraft fuel-tank and engine-consumption quantities remain an explicit future balance decision in DUET-40.

## Reused assets and budgets

The 15 user-approved BD229 originals were reassembled from their existing Drive split files and verified by glTF length, byte size and SHA-256. They are archived in the established flat source-model folder, with each ignored repository path, hash and cleanup script recorded in `assets/garden/source-manifest.json` and its Drive file description. `rclone check` reported 15 matches and zero differences. The originals total 551,134,924 bytes and stay outside Git.

The cleanup script validates every manifest source before mutation, bakes source color into vertices, removes photographic textures and animation clips, uniformly fits each approved component, and exports flat-shaded detail/LOD meshes. Clean sources are in `assets/garden/blender/tropical/`; 30 runtime GLBs are in `games/garden/public/models/tropical/`. The terrain, jungle, nine structure tiers, aircraft body/pod/engine assembly and airport interface remain separate assets, indexed as `tropical/<name>[-lod]` in `assets/garden/runtime/catalog.json`. No replacement complex model, concept artwork or runtime raster was authored.

Detail assets stay within 50,000 triangles and 600 KB each. LODs stay within 10,000 triangles and 150 KB. The complete Lv3 freighter has 34,000 triangles in detail and 9,000 in LOD. The pod and twin-engine wing assembly are independently mounted on the same body. A short flight deck sits clear of the planted pads and rim rocks. The hill's rocky underside fits into the raised island pad. The airport's north apron gives the freighter a dedicated stand and cargo interface outside the passenger taxi path.

Reproduce source cleanup and previews after restoring the ignored originals to their manifest paths:

```sh
.blender-venv/bin/python games/garden/scripts/blender/tropical_from_ai.py
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py work/tropical-preview-input/jungle_hill.glb work/tropical-model-previews/jungle_hill
node scripts/check-tropical-models.mjs
python3 scripts/assets/check_garden_catalog.py
```

Terrain, aircraft and airport interface load and dispose independently. The manor's first screen requests no tropical model. Purchasing a plane does not load the unvisited island. Visiting the airport requests its interface and owned plane without downloading tropical terrain. Leaving each region disposes its geometry, materials and textures and invalidates pending loads. Procedural foundation materials are cloned so disposal preserves the shared badge and world materials.

## Reproduction and evidence

Run `npm test && npm run typecheck && npm run build`, start `npm run dev:garden:local`, then:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright-core node docs/garden-economy/verify-tropical.cjs
```

The script uses operator-created local in-memory test gardens only. It covers paid aircraft purchase and facility upgrade, actual central delivery of all three new resources through the airport/bridge/port/train path, emergency procurement, surplus sale, outage and restart, all three tiers, desktop/390px day/night/default/close/panel views, detail-model requests, real-flight phases, bridge movement and region release. The operator Lv1/2/3 fixtures preserve currency, inventory, production counters, existing flights, bridge jobs and passenger missions. Ordinary gardens reject these shortcuts.

Rule coverage includes legacy saves, construction and ownership gates, immutable in-flight snapshots, exactly-once purchase under real store CAS retries, all three tiers over seven days with exact minute/offline/irregular state and full-ledger equality, bounded voyage history, conservation across every account, 30/60-day full-storage stability, fuel pause/empty repositioning, passenger-window boundaries and trusted-weather loss followed by save/reload replay. Independent rule review passed after fixing initial airport-depot creation, same-timestamp port settlement and runway checks after a line changes legs.

The built browser flow delivered 11 seed, 4 spirit herb and 3 spirit wood to the central warehouse in the six-hour fixture. All 64 tropical model responses returned HTTP 200 and the browser reported no page errors. Tests, typecheck and build passed, including the combined aircraft budget check.

Independent visual review passed on the final captures. Review found and rechecked the hill mount, flight-deck clearance, north-apron foliage and wheel contact, bridge cargo visibility and surface contact, and the unobstructed manor overview. The reviewer sampled both flight directions with the actual aircraft geometry and checked airport taxi paths against the parked passenger aircraft, apron buildings and windsocks. The final airport and default-camera browser checks passed after their respective scenery changes.

Selected evidence: [island and freighter](https://drive.google.com/file/d/1WB2rZ8zaZkG_ljNxOLoQ11NSOB5gqeaX/view?usp=drivesdk), [detail models](https://drive.google.com/file/d/1vox7PTx5me34Et7glp0Owa_7VukU_gCu/view?usp=drivesdk), [390px at night](https://drive.google.com/file/d/1s_G8sbfxxMHPz-hfzMB4VFrn3hF5Qr99/view?usp=drivesdk), [Lv3 flight](https://drive.google.com/file/d/13a7UMrvSuomcWDTuggjPpqKLqYlzzPQh/view?usp=drivesdk), [bridge handoff](https://drive.google.com/file/d/1V_kMKRCkv_NT-iYhY79UMktjk1xf6xlC/view?usp=drivesdk). The [private archive](https://drive.google.com/drive/folders/1tlxe9UyNBtLiaMA0cxFK_NvVfxYgwv3R) contains the gameplay captures and four-angle views for all 15 assets.

Review images stay in ignored `work/tropical-review/` and `work/tropical-model-previews/`; screenshots and raw originals are never committed. Software Chromium uses a reduced DPR and frame frequency for deterministic capture, so these checks do not establish physical-device FPS or long-term player-price balance. Dedicated work items remain open until their related PR is merged and acceptance is verified; the roadmap remains a persistent tracker.
