# Optional manor amenities (DUET-2)

This draft stacks on DUET-3 (#114), which stacks on DUET-4 (#112). The user merges in that order. It does not open ordinary-player access yet.

## Design proposal

Both facilities are separate optional projects after `home_landscape`, with independent construction records, cooperative foundation stones and material delivery. Fountain: 120 petals + 16 stone + 4 brick, 12 hours. Woodshop: 160 petals + 12 plank + 8 stone, 12 hours. These are review candidates, not calibrated prices. Both stay `closed` until design/economy approval.

The woodshop is an outdoor workbench, not a new interior or industrial sawmill. Tap it and spend 2 warehouse wood to put 1 existing small flower pot into shared decoration inventory. There is no sell-back or petal reward. The normal action queue/server authority and stock-change ledger apply. Repeat crafts always cost another 2 wood. No new passive production or transport route is introduced.

The fountain is cosmetic: tap to toggle water locally and play the existing water sound. It gives no care points or income and does not persist the switch across sessions. Art loading failures omit the optional building for that session without blocking the rest of the garden or retrying every frame.

## Layout safety

Proposed roots: fountain (0, 5.5), radius 0.9; woodshop (8, -3.8), radius 1.6. The garden, pond, cottage and original trees keep their roots. Before opening construction, environment objects overlapping the footprint must be cleared and player decorations, trees or pet bed must be moved. Nothing in a real garden is moved or deleted automatically. Construction and completed footprints block later placement; completed footprints block pet paths and native regrowth. The operator-only `homeStage/lv3amenities` fixture prepares both models and clears footprint scenery for review, never for ordinary gardens.

## Asset delivery and checks

DUET-15 and DUET-12 raw source SHA256 values and ordered Drive parts are in `assets/garden/source-manifest.json`. The 32.6MB and 35.1MB raw GLBs remain outside Git. Rebuild with `amenities_from_ai.py`. Cleaned Blender sources are 230451 / 434263 bytes. Both runtime models have vertex colors, flat shading and no textures. Build compression produces 184116 / 424380-byte GLBs, with 131444 / 162836-byte LODs. LOD files are delivered reserves; the current optional scene loads the regular models, not a distance-switched LOD.

Full tests, typecheck, build and registry validation pass. Added checks cover test-only/repeated fixtures, hidden independent projects, insufficient stock and non-member denial, 2-wood consumption ledger, shared pot inventory and footprint placement/pet/regrowth protection. Desktop/390px day/night and four-angle model captures were pixel-reviewed; click regression verifies server wood 4 to 2 and pots 1 to 2 plus visible fountain on/off. Screenshots live outside Git and are linked in the PR comment.

## Known limits

- Normal gardens cannot start these candidate projects yet. Economy approval and Lv3 opening remain separate decisions.
- Existing movable watering-can decoration looks large beside the fountain. Its global scale and players' layouts were not changed here.
- Source woodshop side/back roof tiles have rough edges; accepted as a draft visual nit, not silently repaired.
- No new interior, passive crafting, persistent fountain settings or mobile-device performance certification.
- Night/phone review is a browser viewport check, not a real-device benchmark. Continuous Lv3 perimeter path and DUET-18 purpose remain outside this PR.
- Native GitHub screenshot embedding remains pending browser recovery. Private Drive review links are the temporary delivery, explicitly accepted for this implementation chain.
