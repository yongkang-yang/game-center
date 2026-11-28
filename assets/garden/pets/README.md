# Garden companions and seed bird

DUET-17 follow-up authorized by the user on 2026-10-17. The earlier animal-library PRs #18 and #25 were already merged when this work started from main `6344573`.

The user supplied four static, textured Hunyuan exports, each with 50,000 triangles and no skeleton. These are the authorized source designs; no concept was regenerated. The orange cat's two tails are present in the supplied source and are preserved. No claim of CC0 or general third-party redistribution rights is made.

## Rebuild

1. Restore the four raw GLBs to `assets/garden/blender/pets/source/` using `assets/garden/source-manifest.json`. Verify SHA-256 before processing. Raw files are excluded from Git and archived in the existing flat source-model Drive folder; screenshots are never uploaded there.
2. Run `.blender-venv/bin/python games/garden/scripts/blender/clean_companions.py assets/garden/blender/pets/source`.
3. Run `npm run build`. The existing build pipeline applies meshopt compression in `dist/`; `scripts/check-pet-models.mjs` validates geometry, grounding, vertex colors, absence of textures/skins/animation, and compressed per-file budgets.

The repeatable Blender pipeline reuses `clean_ai_model.py` to bake base color into vertex colors, remove textures/UVs, center the feet and scale. It saves cleaned `.blend` authoring files and exports flat-shaded high/low geometry. Each high model has 18,000 triangles (approximately 555–567 KiB compressed); each LOD has 3,960 triangles (approximately 135–137 KiB compressed). Models face +Z, use Y up, and stand at ground-contact origin. Heights are squirrel/rabbit 0.65, orange cat 0.80, and bird 0.32 world units.

## Runtime boundaries

- The companion models and authoring sources are retained as deprecated assets. Legacy companion save records are preserved without participating in game rules.
- The bird remains a wild seed pest and cannot be adopted. A fed dog, a scarecrow, or manual problem removal protects the seed during the six-hour grace period. Wild rabbits and squirrels use the procedural problem models.
- The seed bird uses `loadModel()` after it is added to the scene. Decoded geometry is shared, with an LOD switch at 18 world units and a procedural fallback if loading fails.
