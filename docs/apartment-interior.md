# Cottage interior

The walk-in cottage uses a fictional floor plan with a sitting room, bedroom,
entry and kitchen. Its furniture and fittings use procedural meshes and solid
materials. The garden remains visible through the cottage windows.

Enter through the front door. Move with WASD or the arrow keys, drag to look
around, and click a door, window or cabinet to move it. Walk out through the
front door or press Escape to return to the garden.

## Rebuild the models

Run these commands from the repository root with the Python environment that
provides Blender's `bpy` module.

```bash
.blender-venv/bin/python - <<'PY'
from pathlib import Path

DUET_INTERIOR_ROOT = str(Path.cwd())
DUET_RENDER_PREVIEWS = False
source = Path(DUET_INTERIOR_ROOT) / 'assets/garden/blender'
for filename in ('apartment_interior.py', 'cottage_home.py'):
    script = source / filename
    exec(compile(script.read_text(encoding='utf-8'), str(script), 'exec'))
PY
npm run test:interior
```

The first script builds the full interior and a structure-only model from
`apartment-layout.json`. The second combines the interior with the cottage roof and
porch. The Blender sources and runtime GLBs share the same door and window
hinges. The production build splits the furniture from the combined model so it
can load separately.

Start `npm run dev:garden` and open `/interior-preview.html` to inspect the generated
models. The automated test checks floor dimensions, solid materials, ceilings,
room access, collision and moving parts.
