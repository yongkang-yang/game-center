# DUET-4 main-island expansion draft

Base: remote `main` at `817dd5e0080c50dfaa0655c71769bcfc3bee7942`.
PRs #109, #110 and #111 are not included.

## Implemented scope

- The finished farm/chicken-coop project unlocks the land extension. The pigsty,
  barn and factory are not prerequisites.
- Land must finish first. Cottage and pond have no dependency on each other; the
  existing single global site remains authoritative. Only land uses the two-player
  foundation; subsequent subprojects can be carried out independently.
- First-pass test prices are 120/160/110 petals, 20/26/10 wood and 14/10/20 stone,
  with 18/24/12-hour construction times. These are not approved final balance values.
- The saved home tier becomes 2 only after all three completions. The derived
  terrain footprint already grows when land finishes. Intermediate UI says that
  the tier is in progress. Existing level-3 fixtures retain a level-3 footprint.
- The terrain outline adds a ring without scaling the house, beds, dog bed,
  player objects or existing navigation nodes. New outer points are appended to
  navigation. Only each bridge's home endpoint moves; the far endpoint stays fixed.
- The pond grows west/south through geometry parameters. Its root centre and scale
  stay unchanged. Rim stones and the associated note marker move locally together.
  Water is reserved during construction, and existing placed objects must be
  cleared by the player before starting; no saved object is automatically moved.
- Fish capacity is 10/16. Seven existing DUET-17 CC0 fish variants are copied from
  the library during build, compressed and loaded on demand, with shared decoded
  resources, skeletal clones and the previous procedural fallback. Ranchu reuses
  the existing goldfish. No fish GLB is newly authored.
- Actual construction records enter the existing per-member unread memory feed.
  Subprojects do not launch fireworks. The final completion can play a short live
  celebration; offline returners retain the memory without restarting it.

## Delivered Lv2 exterior assets (October 21)

DUET-30/340/341 Hunyuan sources are reconstructed from Drive parts and verified
against their SHA-256 manifests. The reproducible `manor_from_ai.py` pipeline
bakes vertex colors, removes textures, fits existing roots, removes the pond's
solid inner floor, and exports flat-shaded detail/LOD files plus small cleaned
Blender sources. Raw 29-44 MB GLBs remain outside Git. The source manifest records
part IDs rather than inventing a single-file ID.

The cottage project is now available. This is an exterior upgrade, NOT new rooms:
DUET-94 interior layout, entry flow and delayed furniture remain in use. A cheap
entry collider is aligned to the new porch. Tier changes replace the shell only.
The pond retains the live stencil basin, water, fish, feeding and notes; the
shore replaces temporary rim art after successful load. Failed loads retain the
original fallback. The bridge and central blossom tree are scenery, not a new
walkable pet route. Saved objects and the protected gameplay footprint do not move.

Compressed build sizes: cottage 772192 B; shore 452428 B; bridge 173544 B.
LOD: 126312 / 124572 / 64592 B. Detail triangles: 22500 / <15000 / 5000;
LOD <=3500 / 3500 / 1750. All fit AGENTS.md class budgets. These are source-level
and software-render checks, not a physical mobile FPS certification.

## Reproduction

Run `npm test`, `npm run typecheck`, `npm run build`, then
`npm run dev:garden:local`. Create an operator test garden and use the named
main-island land/pond fixtures. The complete fixture tests all three completed projects and the delivered cottage shell.
These actions share the operator HTTP guard and strict test-garden flag.

`capture-home-expansion.py http://127.0.0.1:4321 after` writes the modified
completed Lv2 matrix to ignored `work/bd212/screenshots/`. Run the same script
with a separately built main server at port 4322 and label `before` for baseline
captures. Both use identical fixed cameras, clear weather, noon/midnight,
1280x900 desktop and 390x844 mobile. Automatic overview and progress are additional
checks. Captures pause animation and warm-up, disable shadow maps and use low
quality on software Chromium; they do not establish physical-device frame rate,
thermal behaviour, high-quality shadows or full cottage acceptance.

Review screenshots and reports belong in Linear attachments with a PR comment
index, never Git. The issue tracks final visual review.

## Merge overlaps

- #109: `changelog.ts`, `package.json`, `scripts/build.mjs`.
  Preserve gate model integration, gate preprocessing, tests and both notices.
- #110: retain its automatic construction-material demand / warehouse protections
  when adding these three project IDs. Preserve its simulation changes and notice.
- #111: `expansion.ts`, `islands.ts`, `main.ts`, `world.ts`, `sim.ts`,
  `test-garden.ts`, `tests/operator-access.test.ts`, `package.json`,
  `scripts/build.mjs`, and `changelog.ts` overlap. Preserve factory Lv2 terrain,
  refinery/volcano settlement, warehouse entries, test tools and its notice.
  Its factory upgrade must stay separate from this derived home terrain level.
  This branch adds no physical main-island warehouse or airport and does not
  include distant industry/airport islands in manor overview bounds.


## Replacement art anchors

The scene exposes `world.homeModelSlots` as named tier anchors. Cottage and pond
roots remain COTTAGE_AT and POND_CENTER. Lv2 now has delivered files under
`public/models/manor/`; Lv3 remains reserved for DUET-3. These are replacement
variants, never four extra buildings. No saved object is removed or moved.
