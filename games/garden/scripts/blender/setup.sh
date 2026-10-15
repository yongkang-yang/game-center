#!/usr/bin/env bash
# Headless Blender (the bpy Python module, Blender 5.0) in a local venv — no GUI, works in the cloud workspace.
#   bash games/garden/scripts/blender/setup.sh   → .blender-venv/bin/python can `import bpy`
set -euo pipefail
cd "$(dirname "$0")/../../../.."
uv venv -q -p 3.11 .blender-venv
uv pip install -q --python .blender-venv/bin/python "bpy==5.0.1"
.blender-venv/bin/python -c "import bpy; print('Blender', bpy.app.version_string, 'ready')"
