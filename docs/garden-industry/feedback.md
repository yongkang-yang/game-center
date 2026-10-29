# PR #32 feedback: factory garden and collection hints

The feedback update keeps the existing branch and Draft PR. Station and train assets are not placed or requested by the industry scene; their dynamic work stays in DUET-44.

## Collection bubbles

Finished materials now use a cream rounded bubble with a drawn plank/brick/glass icon and ready quantity. This is a dedicated horizontal collection design with its own canvas/material and three hand-drawn material symbols, inspired only by the cream palette, soft border and shadow of the existing plant-water hint. The original water-drop hint is unchanged. Bubbles are anchored near each workshop's measured roof, move gently by ±0.05m, keep a readable screen size, and retain scene picking and collection. Collecting one order updates the remaining quantity. Portrait island overviews omit redundant ground status signs; close-ups retain factory names. The flight to the warehouse uses the same bubble, so no detached tiny 3D material props remain.

The screenshots deliberately show two ready planks, three bricks and one glass. The scene-to-API probe and full-warehouse retention result are recorded in [collection-probe.json](collection-probe.json).

## Island garden

Three small seasonal trees and low shrubs separate the workshops, with scattered wildflowers/grass outside occupied footprints. A branched stone path connects the warehouse entrance, all three workshop entrances. The factory beach, its collection target and path branch are removed; continuous grass and ground cover now occupy that area. The ground-cover placement skips the remaining path corridor and building footprints. Edge vines use the same island generator as the manor, increased from 12 to 32 strands so they visibly trail around the cliff. These are merged code geometry and add no model downloads.

## Sawmill check

All front/back/left/right views and in-game close-ups were compared. The source faces +Z and puts the waterwheel on its left; the old camera saw mainly its right side. The scene now rotates the sawmill +60° around Y, exposing its waterwheel and work area. The asset's source geometry, dimensions and vertex colours are preserved.

| Variant | Width × height × depth (m) | Imported base Y (m) | Triangles | Image texture nodes |
| --- | --- | ---: | ---: | ---: |
| main | 3.2768 × 1.8406 × 3.1032 | -0.000171 | 18,000 | 0 |
| LOD | 3.2791 × 1.8480 × 3.1021 | -0.007557 | 3,500 | 0 |

Main/LOD dimensions differ by less than 1cm. Both variants carry a vertex-colour attribute. A source PNG comparison confirmed that Blender returns encoded sRGB pixels for this input (mean difference to encoded PNG ≈ 8.6×10⁻⁹, versus ≈0.20 to already-linear values), so the pipeline's explicit conversion to linear vertex colours is correct. No extra colour correction was applied. Imported bottom Y differs slightly after decimation; the scene now compensates using each active model's measured minimum Y, placing its base at local Y=0.02 with scale 1.

[Machine-readable inspection](sawmill-inspection.json) · [Original source SHA256](../../assets/garden/blender/industry/SOURCE_SHA256SUMS.txt) · [Sawmill orthographic references](../../assets/garden/reference/industry/sawmill/)

## Sand source removal

The latest update removes the usable sand collection feature while preserving the glass recipe and existing raw/finished stock and jobs. The full current-state dependency report is [sand-dependencies.md](sand-dependencies.md); no substitute ingredient or resource-island implementation is introduced.

## Acceptance

The 20-frame fixed camera matrix is replaced for this update: desktop 1280×900 and mobile 390×844, default manor, industry overview and three workshop close-ups, each at 12:00 and 22:00. [Camera metadata](fixed-camera.json) records the exact transforms. [Plant-water style reference](https://github.com/yongkang-yang/game-center/blob/56b5be23e6a366e79df47b6fa424beb30674bd66/docs/garden-industry/screenshots/plant-water-reference.png) shows the existing game hint used for comparison. The existing four independent model previews remain valid because model geometry/colours were not changed.

Final independent review: see [independent-review.md](independent-review.md). The reviewer receives only scene screenshots, water-hint/model reference PNGs and AGENTS.md §2.3/2.4, with a fresh context and no production involvement.

`npm test`, `npm run typecheck`, `npm run build` and `git diff --check` pass. Browser emulation is not a physical mobile performance measurement. The PR remains Draft; no merge or production data change is performed.
