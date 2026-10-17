# Duet Garden — Reusable Art Asset Library

This directory stores **source assets and long-term inventory metadata**. It is not the list of everything the browser downloads at startup. Runtime assets belong in games/garden/public/models/ only after they are selected and optimized. Do not copy whole third-party packs into the runtime public directory.

## Search before creating

1. assets/garden/catalog.json is the **library registry**. Each libraries[].catalog points to a **per-asset catalog**. Use the read-only command below to search by ID, source, filename, or status. With no query, it lists all indexed assets:

       python3 scripts/assets/find_garden_asset.py oak
       python3 scripts/assets/find_garden_asset.py fish --status candidate
       python3 scripts/assets/find_garden_asset.py

2. quaternius/catalog.json remains the authoritative inventory for **79 existing candidate/reserved GLB models**. Candidate and reserved states do not mean visually approved or currently used. Do not rewrite their historical statuses to approved.
3. runtime/catalog.json lists **25 GLB files found under games/garden/public/models/**. Their inventory status means only that the files were found and art approval is still pending. The decor, trees, and farm models are Yongkang's own AI-generated models (license own-work, per the source comments in src/scene/); **the dog, interior, and industry models still have unverified provenance**. Existence does not prove current game code loads every asset. Confirm individually using project history and source code.
4. blender/ stores source files; reference/ stores permitted reference and final approved images; code-generated art may be referenced directly in games/garden/src/scene/.
5. **Stylized Nature MegaKit is a research candidate only**, not an imported set of models. Verify the specific edition, source, license and distribution terms, previews, performance, and compliance with games/garden/DESIGN.md before downloading and adding selected files.

## Adding another licensed asset library

- Choose a stable short library ID, such as nature-sample. Record the official source, exact license text/terms, pack edition, and source archive hash when available.
- Save **selected source models** under assets/garden/<library-id>/ and create a per-library catalog.json. Do not require storing the entire original pack. Add the catalog path to assets/garden/catalog.json.
- Use a stable global asset ID prefixed with the library ID, for example quaternius/animals/cow. Each asset entry should identify its type, intended world/biome, original and runtime paths, preview, review status, source and license, relevant triangle/size/animation information, and associated Linear issue.
- Distinguish **inventory** (file discovered, provenance pending), **candidate**, **reserved**, **approved**, **in-game**, and **deprecated**. Mark approved **only after** licensing and art review; mark in-game **only after** successful integration and validation.
- Original and procedural models also belong in the inventory when they can be identified reliably. The current 25 runtime GLBs are recorded from observed files; **an unverified provenance label is not a license grant**. Catalog procedural models later by inspecting real source code, not by inventing entries.
- The original source model and a model integrated into the game can be different versions. Link stable IDs to their real files in the catalog instead of guessing from names.
- Maintain production progress in the relevant **Linear issue**, including the first prompt actually used, the final user-approved concept image, creation/export/catalog/integration checkboxes, and real file paths. **Do not store intermediate prompt revision histories** and do not create parallel native Linear issue templates in GitHub.

## Validation

Run from the repository root (Python 3.9 or newer):

    python3 scripts/assets/check_garden_catalog.py
    python3 scripts/assets/check_library.py

The first command checks library-index structure, paths, and status metadata. The second is the pre-existing detailed validator for Quaternius GLBs and their per-asset catalog. Each new library may require additional format-specific validation. Passing an inventory check does not mean a model has passed the visual art review.

## Related standards

- games/garden/DESIGN.md — authoritative storybook low-poly art direction, **without dictating player layout**.
- games/garden/AGENTS.md — mandatory reading, asset reuse first, visual screenshots, and performance acceptance.
- assets/garden/catalog.json — central registry; assets/garden/quaternius/catalog.json — existing detailed model inventory, not a duplicated index.
- The cultivation world and all future worlds must share the same silhouette and material language while allowing different regional palettes. Cultivation assets must never enter the manor's first-screen download.
