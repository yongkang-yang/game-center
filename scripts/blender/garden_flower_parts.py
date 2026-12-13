"""Bake reusable folded surfaces for the existing procedural garden flowers.

Run with Blender 5.0.1: .blender-venv/bin/python scripts/blender/garden_flower_parts.py
Use --blend to save an editable control cage library under work/ for inspection.
The Y-up export carries local positions and three face tones. Plant colour, scale,
pose, growth and repetition stay in plants.ts, so no GLB loader is needed per bed.
"""
import json
from pathlib import Path
import sys

import bpy
import bmesh

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "games/garden/src/scene/flower-parts.json"

# Each cross section gives radial reach, height, half-width, cupping and roll.
# A negative cup folds the edge down. The local stalk attachment is at zero.
PARTS = {
    "leaf": (20, [
        (0, 0, .025, 0, 0), (.19, .34, .82, -.34, .04),
        (.52, .81, 1.18, -.4, .08), (.8, 1.05, .59, -.22, .09),
        (1, 1, .02, 0, 0)]),
    "ray": (26, [
        (0, 0, .08, 0, 0), (.32, .62, .54, .23, .02),
        (.74, 1, 1.12, .18, -.08), (.97, .68, .84, .1, -.08),
        (1, .56, .34, .04, 0)]),
    "sun": (32, [
        (0, 0, .05, 0, 0), (.35, .39, .87, .29, .02),
        (.63, .95, 1.15, .41, .15), (.84, .88, .75, .2, .22),
        (1, .12, .01, 0, 0)]),
    "lily": (54, [
        (0, 0, .045, 0, 0), (.27, .73, .75, .28, .04),
        (.5, 1.09, 1.15, .2, .01), (.81, .94, .94, .08, -.12),
        (1.01, .49, .49, -.09, -.12), (1, -.16, .025, 0, 0)]),
    "cup": (44, [
        (0, 0, .09, 0, 0), (.76, .12, .83, -.03, 0),
        (1.02, .44, 1.13, -.09, .04), (.92, .8, 1.02, -.08, .09),
        (1.03, .97, .66, -.05, .04), (1.12, 1, .14, 0, 0)]),
    "rose": (30, [
        (0, 0, .1, 0, 0), (.51, .08, .78, .09, .03),
        (.77, .57, 1.17, .01, .17), (.81, .99, 1.03, -.26, .21),
        (1.01, 1.03, .72, -.26, .08), (1.1, .86, .23, -.04, 0)]),
    "floret": (12, [
        (0, 0, .1, 0, 0), (.38, .14, 1, .28, .06),
        (.85, .72, 1.06, .12, -.04), (1, 1, .36, 0, 0)]),
}


def bake(name, budget, sections):
    verts, faces = [], []
    for i, (x, y, width, cup, roll) in enumerate(sections):
        for v in (-1, 0, 1):
            # Curl the sides around the stem, especially on overlapping cups.
            inset = .32 if name in ("cup", "rose") else .07
            verts.append((x - inset * width * v*v, -v * width, y + cup * v*v + roll * v))
        if i:
            for j in (3*i, 3*i+1):
                faces.append((j-3, j-2, j+1, j))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    smooth = obj.modifiers.new("Round the folded control cage", "SUBSURF")
    smooth.levels = smooth.render_levels = 2
    reduce = obj.modifiers.new("Bed triangle budget", "DECIMATE")
    reduce.ratio = budget / (len(faces) * 32)
    reduce.use_collapse_triangulate = True

    bm = bmesh.new()
    bm.from_object(obj, bpy.context.evaluated_depsgraph_get())
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY")
    bm.verts.index_update()
    points = [[round(n, 4) for n in (v.co.x, v.co.z, -v.co.y)] for v in bm.verts]
    triangles = []
    for f in bm.faces:
        p = f.calc_center_median()
        depth = p.z if name in ("cup", "rose") else p.x
        tone = 0 if depth < .36 else 2 if depth > .78 else 1
        triangles.append([*(v.index for v in f.verts), tone])
    bm.free()
    if not 0 < len(triangles) <= budget:
        raise ValueError(f"{name}: {len(triangles)} triangles, budget {budget}")
    print(f"{name}: {len(faces)*32} -> {len(triangles)} triangles")
    return obj, {"vertices": points, "faces": triangles}


bpy.ops.wm.read_factory_settings(use_empty=True)
library = {}
for index, (name, spec) in enumerate(PARTS.items()):
    part, library[name] = bake(name, *spec)
    part.location.y = index * 2.6
OUTPUT.write_text(json.dumps(library, separators=(",", ":")) + "\n", encoding="utf-8")
if "--blend" in sys.argv:
    (ROOT / "work").mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "work/flower-parts.blend"))
