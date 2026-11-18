# Snow island acceptance

Work item: [DUET-31](https://app.plane.so/yongkang/browse/DUET-31). This implementation is on the development branch and has not been merged or deployed. No production player database was queried or changed.

The implemented route follows the latest industrial-port layout: mine depot → snow loading station → cable shuttle → industrial receiving platform → port depot → train → central warehouse. The cable uses one vehicle with real empty repositioning and destination reservations. It operates independently of lighthouse fuel and air-freight accidents. Full storage pauses production and transport without discarding cargo or accumulating a hidden production backlog.

The shared snow-island project requires the volcano island, port Lv2, the cable receiving platform and actual volcano unloading. Its existing shared-site flow uses two asynchronous foundation stones, staged material donations and a 12-hour construction period. Actual snow cable delivery and ice then satisfy the existing port Lv3 gate. Ordinary emergency purchases cannot replace delivery receipts or island ownership.

## Candidate balance

| Independent facility | Lv1 | Lv2 | Lv3 |
| --- | ---: | ---: | ---: |
| Mine total units/hour | 6 | 12 | 18 |
| Mine storage, SP | 24 | 60 | 120 |
| Loading-station storage, SP | 30 | 80 | 160 |
| Loading rate, SP/hour | 15 | 30 | 60 |
| Cable cargo, SP | 12 | 24 | 48 |
| Facility price, petals | 60 | 160 | 360 |
| Facility build time | 30 min | 2 h | 4 h |

The mine rotates cold ore, ice and jade. Each cable leg takes 30 minutes. Emergency purchase / surplus sale prices are respectively 150/3, 100/2 and 200/4 petals per unit. Cold ore and jade have no advanced processing recipe yet; selling surplus can free storage. These values are a test baseline and need production-ledger samples for long-term balancing. See [progression.md](progression.md) for the complete resource and airport route.

## Assets and reproducibility

The 11 approved BD228 source models were cleaned and reused, without creating replacement models or new concept prompts. Texture colors were baked into vertex colors; exported models use flat shading and meshopt compression. Cleaned sources are in `assets/garden/blender/snow/`; the 22 detail/LOD runtime files are in `games/garden/public/models/snow/`. Stable IDs, measured sizes, triangle counts and hosted model previews are recorded under `snow/*` in `assets/garden/runtime/catalog.json`.

Raw originals remain in ignored `work/snow-source/` and the existing private Google Drive source folder. Each Drive description records its SHA-256 and repository path; `assets/garden/source-manifest.json` records all 11 file IDs, hashes, sizes, split-file provenance and cleanup scripts. Local rclone checksum comparison found 11 matches and zero differences. Raw files and review screenshots are excluded from Git.

To reproduce the model pipeline:

```sh
python3 games/garden/scripts/blender/snow_from_ai.py --check-sources
.blender-venv/bin/python games/garden/scripts/blender/snow_from_ai.py
.blender-venv/bin/python games/garden/scripts/blender/snow_lods_from_blend.py
node scripts/check-snow-models.mjs
python3 scripts/assets/check_garden_catalog.py
```

The first command requires the archived source files at their manifest paths. The LOD command works from the tracked cleaned Blender sources. All snow runtime files are texture-free and pass their per-asset class budgets. Detail models have at most 30,000 triangles; LOD models have at most 7,500. Snow GLBs are not requested in a new garden or an unlocked but unvisited region. Leaving the region releases its model geometry, materials and textures; late asynchronous loads are discarded. Manor close views hide the distant snow proxy and suspended cable.

## Validation

Passed `npm test`, `npm run typecheck`, `npm run build`, the catalog validator and snow model-budget checks. Snow rule tests cover migration, normal-player test-tool denial, shared construction, three-tier seven-day minute/offline/irregular-clock equality including full ledger events, material conservation, independent upgrades, bounded voyage history, full-buffer pause/restart, real empty return, lighthouse independence, delivery gates, atomic purchases and two-writer CAS conflicts.

Run the built app with `npm run dev:garden:local`, then:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright-core node docs/garden-economy/verify-snow.cjs
```

The browser script uses only the local in-memory API and operator-created test gardens. It verifies a paid upgrade, six hours of real cable/port/train supply with zero lighthouse fuel, emergency purchase, lazy loading and region disposal. The observed six-hour run produced 20 units of each snow resource and delivered cold ore, ice and jade into the central warehouse with a real `cable-car` receipt. Desktop and 390px captures cover daytime/nighttime default views, close-ups and panels, plus the actual detail model and cable midpoint/port connection. Chromium software rendering uses reduced DPR and frame frequency for repeatable captures; this is not a measurement of physical mobile-device FPS.

Screenshots and model inspection previews stay in ignored `work/snow-review/` and `work/snow-model-previews/`, with selected evidence archived in the private Drive review folder. Independent review passed with no outstanding findings after fixing LOD detail preservation, native-axis cable alignment, grounded supports, loading-stone clearance and region visibility. Hosted evidence links and the final independent verdict are recorded in DUET-31. Keep that item In Progress until its related PR is merged and acceptance is verified.

Selected evidence: [detail-model overview](https://drive.google.com/file/d/1OyiiKFdKdXYusqU4LrCWvTSkuDgSCZ2J/view?usp=drivesdk), [cable midpoint](https://drive.google.com/file/d/1-vrcu5C1eygQMj6soTFhM_YoWHMtGkD8/view?usp=drivesdk), [industrial-port connection](https://drive.google.com/file/d/1SBEbC5oxz2o9leQmJSo-ZpI3tdwFlp10/view?usp=drivesdk), [390px night panel](https://drive.google.com/file/d/1dAs35hVq9fBoU7dAfkmtSsOKdgK_2KK6/view?usp=drivesdk). Drive access is unchanged.

Authorized operator test gardens expose snow Lv1/Lv2/Lv3 setup. Repeating setup only raises facility levels and preserves existing production counters, depots, processing orders and in-transit cargo. Ordinary gardens cannot use this shortcut.
