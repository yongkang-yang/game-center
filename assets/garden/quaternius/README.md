# DUET-17 — Quaternius Reserve 3D Assets

This directory stores processed models from four user-provided asset packs for potential future use. The original library import **did not integrate these models into gameplay**: assets were kept under assets/, not under games/*/public/, and did not modify scene loading, the shop, animation systems, mechanics, or navigation. The golden retriever model, concept drawings, drafts, and their generators are not part of this reserve collection.

## Contents and conventions

| Directory | GLBs | Contents | Coordinate and size conventions |
| --- | ---: | --- | --- |
| library/animals/ | 12 | Animals from Ultimate Animated Animals | Y up, +Z forward, feet at y=0, species-specific game heights |
| library/farm/ | 7 | Farm animals, reserved for DUET-49 | Same conventions |
| library/monsters/ | 50 | Monsters, reserved for later game systems | Same conventions |
| library/fish/ | 3 | Clownfish, pufferfish, and tetra candidates | Y up, +Z forward, origin at body center, length 0.3 game units |
| library/fish-variants/ | 7 | Recolored/reshaped pond fish variants and transparent PNG previews | Same conventions; lengths match pond.ts fish (0.22–0.4) |

There are **79 GLBs, totaling 56,040,676 bytes (approximately 53 MiB)**, plus seven fish preview PNGs. The source packs' Shiba Inu, husky, and pug remain their original breeds and are not modified golden retrievers. The complete original four packs are not stored here.

Models retain skeletons, animations, materials, and required embedded textures/buffers, with no external path dependencies. Conversion removes hidden authoring debris and unreferenced vertices, normalizes matte materials, scale, and forward direction, and preserves model and skeleton details. Land animal clip names use lowercase hyphenated identifiers; fish retain swim and swim_fast. GLB optimization deduplicates repeated data and reduces unnecessary animation samples, without adding runtime decoders.

catalog.json is the complete per-asset index, storing target and original paths, candidate status, license, coordinates, byte size, triangle counts, animation names, and SHA-256 values. **candidate and reserved mean not yet deployed**; these states do not indicate completed style acceptance or game integration.

## In-game size conventions

All models are exported in Garden world units: **use scene scale 1** without additional multipliers. For reference, an adult golden retriever is approximately 1.31 units tall and the cottage is 3.95 units tall.

Land animal head heights are recorded as game_height in catalog.json and set by the HEIGHTS table in prepare_quaternius.py. Pets are exaggerated to roughly 1.5 times realistic scale; larger animals are compressed so that horses do not approach the cottage roofline.

| Species | Height | Species | Height |
| --- | ---: | --- | ---: |
| Pug | 0.75 | Donkey | 1.7 |
| Fox / pig | 0.9 | Deer / cow | 1.8 |
| Shiba Inu | 1.0 | Alpaca / bull | 1.9 |
| Sheep | 1.1 | Horse / zebra | 2.0 |
| Husky / wolf | 1.2 | Stag (including antlers) | 2.2 |

Monster provisional heights: big 1.6, blob 0.9, flying 1.1. Flying poses hover through animation, while the unanimated rest position still has feet at y=0.

Fish are uniformly scaled by length without flattening their height. Since Quaternius fins are tall, the pond bottom has been deepened to -0.45 (POND_BOTTOM in pond.ts). Fish swimming depth is set from the true body height so even fully grown fish remain underwater. check_library.py checks that every variant fits.

## Fish variants

| Variant ID | Source model | Changes and limitations |
| --- | --- | --- |
| kohaku / sanke / ogon | Koi | Red-and-white, Taisho three-color, and metallic gold koi palettes |
| ryukin | Goldfish | Ryukin coloration |
| guppy | BlueGoldfish | Approximate blue/silver guppy coloring; the pack has no guppy |
| betta | Betta | Blue/purple palette |
| angel | MoorishIdol | Taller/narrower black-and-white approximation; the pack has no freshwater angelfish |

Variants match current pond fish lengths and remain uniformly scaled (height 0.18–0.32). There is no ranchu model: the original pack only contains dorsal-finned goldfish, so the pond retains its procedural ranchu. The two approximate species are flagged with approximation: true in library/fish-variants/manifest.json and the main catalog. New fish have no assigned prices or rarity. Each PNG thumbnail was rendered offline from its corresponding GLB.

## Source and license

The user supplied four ZIP archives with **CC0 1.0** licenses. License texts are preserved under licenses/{animals,farm,fish,monsters}.txt. sources.json stores archive names, sizes, and SHA-256 hashes for traceability. Quaternius created the source models; this folder stores processed, recolored, and resized versions.

## Rebuilding and validation

1. Extract the four packs (original ZIPs or their repackaged tar.xz forms described under rebuilt_from in sources.json) into one temporary directory. Keep the original top-level pack directory names. Do **not** commit the original archive files.
2. Convert with Blender 5.x; point --repo at the current checkout:

       blender --background --factory-startup --python scripts/assets/prepare_quaternius.py -- \
         --sources /path/to/extracted-packs --repo /path/to/game-center

   Optionally pass --only library|farm|fish|fish-candidates to process a subset. Outputs remain inside this reserve library.

3. Optimize the exported models and repair swimming-loop boundaries for the two applicable fish animations:

       python3 scripts/assets/optimize_glb.py assets/garden/quaternius/library
       python3 scripts/assets/optimize_glb.py assets/garden/quaternius/library/fish assets/garden/quaternius/library/fish-variants --repair-loops

4. Render thumbnails for fish variants through Blender:

       blender --background --factory-startup --python scripts/assets/render_portraits.py -- --repo /path/to/game-center

5. Refresh the detailed catalog after converting/optimizing, then run a read-only validation:

       python3 scripts/assets/check_library.py --update-catalog
       python3 scripts/assets/check_library.py

The validator covers GLB binary chunk boundaries, embedded data, finite numeric values, mesh index bounds, skin references, animation samples, and catalog file hashes. With skinning applied in the rest pose, it checks land animal feet at y=0 and game_height within 2%; fish length matching length and vertical centering; uniform scale on non-skeleton nodes; colors on every material; fully grown fish fitting in the pond; inclusion of all library models in the catalog; and seven valid previews.

Passing these checks is **not** a substitute for future animation, species appearance, mobile performance, or in-game integration review. The golden retriever work and production game use remain outside the original DUET-17 reserve-library deliverable.
