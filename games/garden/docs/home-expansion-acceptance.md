# BD-212 main-island expansion draft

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
- Fish capacity is 10/16. Seven existing BD-188 CC0 fish variants are copied from
  the library during build, compressed and loaded on demand, with shared decoded
  resources, skeletal clones and the previous procedural fallback. Ranchu reuses
  the existing goldfish. No fish GLB is newly authored.
- Actual construction records enter the existing per-member unread memory feed.
  Subprojects do not launch fireworks. The final completion can play a short live
  celebration; offline returners retain the memory without restarting it.

## Route D blocker

The expanded cottage has not been supplied. Existing sources are
`assets/garden/blender/cottage-home.blend` and `cottage-shell.blend`; neither is
represented here as an expanded cottage. The production `home_cottage` project
remains closed until the user supplies their manually authored extension in the
existing Blender source, with the required reference approval and model review.
Do not merge this draft as a completed BD-212 feature.

No substitute procedural wing or generated cottage GLB is included. The existing
BD-178 entrance, room layout, furniture split and exterior remain unchanged. After
source delivery, validate the expanded shell against 150k triangles / 1.5 MB and
keep new-room furniture in the delayed furniture file.

## Reproduction

Run `npm test`, `npm run typecheck`, `npm run build`, then
`npm run dev:garden:local`. Create an operator test garden and use the named
main-island land/pond fixtures. The complete fixture tests the three-project state
machine only and explicitly states that the original cottage remains visible.
These actions share the operator HTTP guard and strict test-garden flag.

`capture-home-expansion.py http://127.0.0.1:4321 after` writes the modified
land-plus-pond matrix to ignored `work/bd212/screenshots/`. Run the same script
with a separately built main server at port 4322 and label `before` for baseline
captures. Both use identical fixed cameras, clear weather, noon/midnight,
1280x900 desktop and 390x844 mobile. Automatic overview and progress are additional
checks. Captures pause animation and warm-up, disable shadow maps and use low
quality on software Chromium; they do not establish physical-device frame rate,
thermal behaviour, high-quality shadows or full cottage acceptance.

Review screenshots and reports belong in Linear attachments with a PR comment
index, never Git. The issue owns the remaining source-art blocker and final
independent visual acceptance.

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


## Pending replacement art sockets (October 20)

The scene exposes `world.homeModelSlots` with four empty, named groups:
`home-cottage-lv2`, `home-cottage-lv3`, `home-pond-lv2`, `home-pond-lv3`.
`src/home-model-slots.ts` records their asset IDs and world transforms. Both
cottage tiers keep COTTAGE_AT; both pond tiers keep POND_CENTER. These are
alternative replacement slots, not four additional buildings. Existing
procedural/fallback geometry, fish, picking and interior entry remain unchanged.
The current core exclusion zones already reject new decor and pet beds. No saved
objects are removed or moved. Any wider future model footprint must be measured
against actual delivered art and receive a clearance/migration review; the
concept painting is not a collision envelope. No missing GLB paths are fetched.
The cottage project stays closed pending art; the pond remains placeholder art.
