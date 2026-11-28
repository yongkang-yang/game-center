#!/usr/bin/env bash
# Rebuilds public/models/dog/golden.glb (one model for every age) from the cleaned AI mesh.
#   bash games/garden/scripts/build-golden.sh
# 1. (once, only when the source mesh changes)  .blender-venv/bin/python games/garden/scripts/blender/golden_from_ai.py <ai.glb> assets/garden/blender/golden-retriever-ai.glb
# 2. this script: rig → raise the tail where it would dig in → rig → lift the body → rig
set -euo pipefail
cd "$(dirname "$0")/../../.."
SRC=assets/garden/blender/golden-retriever-ai.glb
LIFTS=assets/garden/blender/golden-lifts.json
rm -f "$LIFTS"
node games/garden/scripts/rig-golden.mjs "$SRC"
node --import tsx games/garden/scripts/check-golden-ground.ts "$LIFTS" tail
node games/garden/scripts/rig-golden.mjs "$SRC" "$LIFTS"
node --import tsx games/garden/scripts/check-golden-ground.ts "$LIFTS" body
node games/garden/scripts/rig-golden.mjs "$SRC" "$LIFTS"
