# Warehouse replacement · 2026-10-16

This update replaces only the factory island warehouse appearance with the user's new Hunyuan GLB. The warehouse remains at local X=-4.5, Z=1.65, with the same shared-stock panel and click target. Workshop GLBs, placements, landscaping, sand removal, recipes, warehouse capacity and production queues are unchanged. No station or train is placed on the island.

## Source and route C

The two supplied Drive parts (25,165,824 + 11,706,252 bytes), in part00/part01 order, form a **36,872,076-byte / 50,000-triangle** source. Its SHA256 matches both the updated folder `SHA256SUMS.txt` and the hash provided in the request:

`05f21a01c82c5be6c40dbf075cf319750b7d8c3df97ffbac44b2c945e1179f45`

The raw source and parts remain in ignored `work/industry-source/`. All eight original checksums pass; the original seven sources and all fourteen previous runtime GLBs are unchanged. Source provenance is recorded in the [manifest](../../games/garden/public/models/industry/source-manifest.json).

`clean_industry.py --only warehouse` follows AGENTS.md §2.2 route C in Blender 5.0.1: sample the original base-colour image through its UVs, convert sRGB samples to linear vertex colours, weld seams, decimate, average/quantize one solid colour per flat-shaded face, remove all UV layers and image/PBR nodes, and replace the material with vertex-colour base colour, metallic 0 and roughness 0.9. The original normal and metallic/roughness maps are discarded. The saved `.blend` contains no images; both exported GLBs contain vertex colours, zero image textures and no UVs. No replacement geometry was invented.

| Variant | Triangles | Compressed bytes | Budget |
| --- | ---: | ---: | --- |
| Main | 18,000 | 534,168 | ≤50,000 / ≤600,000 bytes |
| LOD | 3,500 | 113,176 | ≤10,000 / ≤150,000 bytes |

The mesh is uniformly fitted into a 2.2 × 2.7 m footprint, without changing its proportions. Decoded, transformed main dimensions are 2.1596 × 1.3141 × 2.6998 m (X/Y/Z); LOD is 2.1595 × 1.3167 × 2.6910 m, less than 1 cm different on each axis. +Z remains the front. Runtime bounds ground each variant at local Y=0.02; the existing “仓” target is anchored 0.43 m above the actual roof. See [measured inspection](warehouse-inspection.json).

The warehouse uses the existing `cachedModel` / `loadModel` meshopt loader, main/LOD selection and shared geometry lifetime. It is requested only after visiting the industry region, never in the first-screen loading wait. The prior code warehouse is retained as an interactive placeholder during loading or on a failed request.

Independent screenshot review initially scored night effects 2/5: the doorway, porch and steps merged into black. The fix is local to the supplied warehouse lamp: a tiny flat-colour core beneath its shade uses the existing separate world-controlled glow material, and a short-range warm point light illuminates the double door and steps only at night while the industry region is viewed. Workshop lighting remains unchanged. No GLB geometry, stock or recipe is changed by this correction.

## Evidence

The [fixed camera matrix](fixed-camera.json) contains 24 frames: desktop 1280×900/main and 390×844/LOD; default, island, sawmill, kiln, glass workshop and warehouse close-ups; 12:00 day and 22:00 night. The existing workshop camera coordinates are preserved. All industry frames wait for the four actual buildings, rather than accepting placeholders.

The [warehouse four orthographic views](../../assets/garden/reference/industry/warehouse/) and [four standard `inspect_and_preview.py` previews](../../assets/garden/reference/industry/warehouse/previews/) are rendered from the cleaned supplied mesh. The user's design four-view PNGs were not included in this handoff or its Drive folder; these renders are inspection evidence, not the original design references.

- [Desktop warehouse day](https://github.com/yongkang-yang/game-center/blob/56b5be23e6a366e79df47b6fa424beb30674bd66/docs/garden-industry/screenshots/desktop-warehouse-day.png) · [night](https://github.com/yongkang-yang/game-center/blob/56b5be23e6a366e79df47b6fa424beb30674bd66/docs/garden-industry/screenshots/desktop-warehouse-night.png)
- [390px warehouse day](https://github.com/yongkang-yang/game-center/blob/56b5be23e6a366e79df47b6fa424beb30674bd66/docs/garden-industry/screenshots/mobile-warehouse-day.png) · [night](https://github.com/yongkang-yang/game-center/blob/56b5be23e6a366e79df47b6fa424beb30674bd66/docs/garden-industry/screenshots/mobile-warehouse-night.png)
- [Independent screenshot review](independent-review.md)
- [Warehouse browser/load/raycast probe](warehouse-probe.json)
- [Forced-download-failure fallback probe](warehouse-fallback-probe.json)

Commands: `npm test`, `npm run typecheck`, `npm run build`, `git diff --check`. The build checks all 16 actual distribution GLBs, including the two warehouse variants, for byte/triangle budgets and zero textures. Browser probes cover first-screen zero industry requests, main+LOD downloads, vertex-colour materials, the unchanged warehouse click/panel and stock, plus interactive fallback when warehouse downloads are intentionally blocked. Existing collection and sand-dependency probes are rerun on the isolated memory server. No production database is accessed.

390px is browser viewport emulation. Physical-device performance is not measured; no hardware frame-rate claim is made. PR #32 remains Draft for the user's merge.
