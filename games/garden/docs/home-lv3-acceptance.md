# DUET-3 main-island Lv3 draft under DUET-158

Stacked on #112 (`codex/bd-212-main-island-lv2`). Merge #112 first; this draft
contains only the incremental Lv3 diff. No PR is merged by the agent.

## Delivered for review

- Two required phases: final land ring, then landscape. Prerequisites are complete
  Lv2 plus factory, sawmill and brick kiln. Only landscape completion sets tier 3.
- The home footprint caps at tier 3. Existing cottage, pond, beds, decor, roots and
  saved coordinates remain unchanged. Bridge terrain endpoints use existing rules.
- DUET-9 cottage shell, DUET-11 shore, DUET-8 boardwalk and DUET-16 boat use verified
  Drive sources, no textures, flat vertex colors, small cleaned Blender sources,
  compressed runtime GLBs and distant LOD files. Raw GLBs never enter Git.
- DUET-18 uses the user-confirmed separate red-roof house behind/right of the main
  cottage at (-1.2, -6). Its existing GLB/LOD loads after landscape completion.
  This exterior has no new interior or economy. Old placed items are not moved: an
  occupied footprint defers the house until clear; visible houses block placement,
  pet paths and scenery regrowth. DUET-15 fountain
  and DUET-12 workshop belong to optional DUET-2 work, not required Lv3 completion.
- Normal gardens cannot start either phase yet: 800 petals, 20 planks, 15 bricks,
  20 stone are only candidate test totals. The split and two 24-hour phases are
  test fixtures, not final economic approval. Operator-only test gardens expose
  final-land and complete-landscape fixtures; repeated setup does not duplicate
  completion records. No production database is modified.

## Not Done

- Final costs and build times need economy-sample calibration and user decision.
- A continuous perimeter walking path is not auto-painted over player objects.
  This draft integrates the lakeside boardwalk and preserves existing routes.
  Placement-safe perimeter paths remain to be designed and tested.
- Interior layout is unchanged, not a new Lv3 floor plan. Authored porch stairs
  are slightly asymmetric; root/entry coordinates remain stable, collider follows
  the delivered door. No saved placement is moved to imitate the concept painting.
- No physical-device FPS/thermal or full weather matrix certification. Fixed
  screenshots use software rendering, low quality and no shadow maps.
- Native GitHub comment image uploads await browser recovery; private Drive links
  are posted in the PR comment meanwhile. Review images never enter Git.

## Verify

Run npm test, npm run typecheck, npm run build, and
python3 scripts/assets/check_garden_catalog.py. Inspect compressed manor sizes:
small prop <=250KB, building <=600KB, shell <=1.5MB, LOD <=150KB.
Run capture-home-lv3.py against the local dev server for desktop/390px daytime
and nighttime, default overview plus cottage and pond close-ups. Captures remain
under ignored work/bd214/. Use inspect_and_preview.py --four-views for each GLB.
