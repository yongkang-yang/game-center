# Garden companions and seed bird

DUET-17 follow-up authorized by the user on 2026-10-17. The earlier animal-library PRs #18 and #25 were already merged when this work started from main `6344573`.

The user supplied four static, textured Hunyuan exports, each with 50,000 triangles and no skeleton. These are the authorized source designs; no concept was regenerated. The orange cat's two tails are present in the supplied source and are preserved. No claim of CC0 or general third-party redistribution rights is made.

## Rebuild

1. Restore the four raw GLBs to `assets/garden/blender/pets/source/` using `assets/garden/source-manifest.json`. Verify SHA-256 before processing. Raw files are excluded from Git and archived in the existing flat source-model Drive folder; screenshots are never uploaded there.
2. Run `.blender-venv/bin/python games/garden/scripts/blender/clean_companions.py assets/garden/blender/pets/source`.
3. Run `npm run build`. The existing build pipeline applies meshopt compression in `dist/`; `scripts/check-pet-models.mjs` validates geometry, grounding, vertex colors, absence of textures/skins/animation, and compressed per-file budgets.

The repeatable Blender pipeline reuses `clean_ai_model.py` to bake base color into vertex colors, remove textures/UVs, center the feet and scale. It saves cleaned `.blend` authoring files and exports flat-shaded high/low geometry. Each high model has 18,000 triangles (approximately 555–567 KiB compressed); each LOD has 3,960 triangles (approximately 135–137 KiB compressed). Models face +Z, use Y up, and stand at ground-contact origin. Heights are squirrel/rabbit 0.65, orange cat 0.80, and bird 0.32 world units.

## Runtime boundaries

- Three free, shared companion adoptions live in optional `Garden.companions`. Each species is unique; either member can feed or pet it. Care grants no economic rewards and never writes a story fact. The existing golden retriever's growth, food, fetch, commute, health and story routines remain separate.
- `PetNavigation` contains the golden retriever's existing visibility graph, now shared by companion chase routes. Normal roaming validates the same ground segments, obstacles and bridges. Transform-only motion handles hopping, nibbling, basking, rolling and fleeing; there are no skeletal clips.
- Wild rabbit/squirrel problems retain their existing meaning and dog protection. Companion rabbits/squirrels never become those problems. Cat visitor events stop spawning after adopting the orange cat; an already existing visitor's reward remains claimable through the existing event UI.
- The bird is a wild seed pest and cannot be adopted. Its existing problem has a six-hour grace period. A fed dog or companion, a scarecrow, or manual problem removal protects the seed. An unattended bird consumes only its original ordinary seed-stage planting, once; an empty or replanted plot, a cut-back flower, grown foliage and the unique story flower are safe. The plot can immediately be sown again. Seeds are not stock items or paid consumables in this game's sowing system, so this changes neither the warehouse nor currency balances.
- Loss notices use bounded `Garden.seedLosses`, not a new happening kind that would break older deployed clients. Both fields normalize safely for old saves. Ordinary care is separate from DUET-89 discovery state and public story announcements.
- `pet-model.ts` calls `loadModel()` only when an animal is instantiated in the scene, without a startup loading step. Decoded geometry is shared; Three.js LOD switches at 18 world units. Detached async results are ignored, independent fallbacks are released, and load failure keeps the garden usable.

## Review and reproduction

Run `npm test && npm run typecheck && npm run build`, then `npm run dev:garden:local`.

`PLAYWRIGHT_MODULE=<absolute-path-to-playwright/index.mjs> node games/garden/scripts/capture-companions.mjs` verifies UI adoption, petting, feeding, scene picking, API persistence, lazy model requests, server seed consumption and replanting in an in-memory garden. It captures default/close day/night frames at desktop and 390px mobile sizes. Raw model inspection uses `inspect_and_preview.py` for front, side, three-quarter and top images.

Review images live only on temporary branch `tmp/bd-188-shots` under `garden/` and `previews/`; the PR discussion lists the exact files. The catalog's GLB preview is the model itself, not a screenshot stored on the feature branch. An independent agent reviewed code, model previews and eight garden frames; no blocking style, scale, occlusion or nighttime findings remained. Its fallback-material disposal suggestion was fixed before submission.
