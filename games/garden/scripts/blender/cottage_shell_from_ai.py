"""Route C: the user's refined cottage exterior (one textured AI mesh, ~0.9M triangles) -> runtime shell.

Welds the seam-split triangle soup, decimates to a detailed budget, keeps one base-colour texture
(no metal/roughness/normal maps), and fits the house to the existing cottage outline so the walk-in
interior (cottage-home.glb) still sits inside it. Output: games/garden/public/models/interior/cottage-shell.glb
Then meshopt-compress it in place (level high, after a weld) before committing, so the repository keeps
the ~2.6 MB file rather than the ~8 MB export; npm run build leaves already-compressed models untouched.

    .blender-venv/bin/python games/garden/scripts/blender/cottage_shell_from_ai.py assets/garden/blender/cottage-shell-ai.glb
"""
import bpy, sys, pathlib, hashlib, json, argparse
import numpy as np
from mathutils import Matrix
ROOT = pathlib.Path(__file__).resolve().parents[4]
ap = argparse.ArgumentParser()
ap.add_argument('source', type=pathlib.Path)
ap.add_argument('--triangles', type=int, default=180000)
ap.add_argument('--tex', type=int, default=2048)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
OUT = ROOT / 'games/garden/public/models/interior'

# Existing cottage outline in game units (Three.js axes; measured from cottage-home.glb): the roof and
# porch span x -2.11..1.75, the porch steps end at z 3.14, the back wall sits near z -1.99.
WIDTH, X_MID, FRONT_Z, BACK_Z = 3.86, -0.18, 3.14, -1.99

src = args.source.resolve()
digest = hashlib.sha256(src.read_bytes()).hexdigest()
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(src))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
if len(meshes) != 1: raise RuntimeError('expected one mesh, got %d' % len(meshes))
o = meshes[0]; bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
source_tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')

# Fit: Blender X = game X, Blender -Y = game +Z (front), Blender Z = up.
vs = np.array([v.co[:] for v in o.data.vertices]); lo = vs.min(0); hi = vs.max(0)
s = WIDTH / (hi[0] - lo[0])
o.data.transform(Matrix.Translation((X_MID, -FRONT_Z, 0)) @ Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -lo[1], -lo[2])))

m = o.active_material; nt = m.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
img = bsdf.inputs['Base Color'].links[0].from_node.image
for inp in ('Metallic', 'Roughness', 'Normal'):
  for l in list(bsdf.inputs[inp].links): nt.links.remove(l)
bsdf.inputs['Metallic'].default_value = 0; bsdf.inputs['Roughness'].default_value = .85
# neutral specular, so the exporter writes no KHR_materials_specular (which turned the walls glossy in three.js)
for name, value in (('Specular IOR Level', .5), ('IOR', 1.5)):
  if name in bsdf.inputs: bsdf.inputs[name].default_value = value
if 'Specular Tint' in bsdf.inputs: bsdf.inputs['Specular Tint'].default_value = (1, 1, 1, 1)
for im in list(bpy.data.images):
  if im != img: bpy.data.images.remove(im)
source_tex = list(img.size)
if img.size[0] > args.tex: img.scale(args.tex, args.tex)
img.file_format = 'JPEG'

tris = lambda: sum(len(p.vertices) - 2 for p in o.data.polygons)
if tris() > args.triangles:
  mod = o.modifiers.new('budget', 'DECIMATE'); mod.ratio = args.triangles / tris(); mod.use_collapse_triangulate = True
  bpy.ops.object.modifier_apply(modifier=mod.name)

def paint_blossoms(seed=7):
  """The supplied blossoms (porch pots, vines, window box) are all near-white puffs. Give them a soft mixed
  palette: find small, pale mesh islands (a blossom is its own little piece; walls are one big one) and
  re-tint the texels under their UV triangles, keeping the painted shading (luminance)."""
  import bmesh
  me = o.data; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
  uvl = bm.loops.layers.uv.active
  w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
  seen = np.zeros(len(bm.faces), bool); rng = np.random.default_rng(seed); painted = 0
  def uv_of(face, vert):
    for l in face.loops:
      if l.vert == vert: return l[uvl].uv
  def uv_joined(e, f, g):
    # a UV island continues across an edge only where both faces map it to the same texels
    return all((uv_of(f, v) - uv_of(g, v)).length < 1e-4 for v in e.verts)
  # the front door plane: first surface hit straight back along the centre line at door height
  from mathutils.bvhtree import BVHTree
  from mathutils import Vector
  tree = BVHTree.FromBMesh(bm); hit = tree.ray_cast(Vector((X_MID, -(FRONT_Z + 1), .62)), Vector((0, 1, 0)))
  door_z = -hit[0].y if hit[0] is not None else FRONT_Z - 1.6
  palette = np.array([(.98, .66, .74), (.99, .78, .62), (.80, .72, .95), (.99, .88, .52), (.97, .58, .62), (1, 1, 1)], np.float32)
  for f0 in bm.faces:
    if seen[f0.index]: continue
    island = []; stack = [f0]; seen[f0.index] = True
    while stack:
      f = stack.pop(); island.append(f)
      for e in f.edges:
        for g in e.link_faces:
          if seen[g.index] or not uv_joined(e, f, g): continue
          seen[g.index] = True; stack.append(g)
    if len(island) > 400: continue
    co = np.array([v.co[:] for f in island for v in f.verts]); size = (co.max(0) - co.min(0)).max()
    # the porch only: in front of the door plane (Blender -y = game z), below the roof eaves
    if size > .25 or co[:, 2].mean() > 2.3 or -co[:, 1].mean() < door_z + .05: continue
    tris_uv = [[(l[uvl].uv.x * w, l[uvl].uv.y * h) for l in f.loops] for f in island]
    samples = [px[int(np.clip(v, 0, h - 1)), int(np.clip(u, 0, w - 1)), :3] for t in tris_uv for (u, v) in t]
    c = np.mean(samples, 0)
    r, gr, b = c
    # cream blossoms: bright, warm, not wood-orange (r >> g) and not leaf-green (g >= r)
    if not (r > .6 and gr > .55 and b > .28 and r - gr < .15 and r >= gr - .02 and gr - b > .1): continue
    tint = palette[rng.integers(len(palette))]
    for t in tris_uv:
      (ax, ay), (bx, by), (cx, cy) = t[0], t[1], t[-1]
      x0, x1 = int(max(0, min(ax, bx, cx))), int(min(w - 1, max(ax, bx, cx)) + 1)
      y0, y1 = int(max(0, min(ay, by, cy))), int(min(h - 1, max(ay, by, cy)) + 1)
      if x1 <= x0 or y1 <= y0: continue
      X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
      d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if abs(d) < 1e-9: continue
      l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d; l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
      inside = (l1 >= -.05) & (l2 >= -.05) & (1 - l1 - l2 >= -.05)
      block = px[y0:y1, x0:x1, :3]
      lum = block @ np.array([.299, .587, .114], np.float32)
      block[inside] = np.clip(lum[inside, None] * tint[None, :] * 1.08, 0, 1)
    painted += 1
  img.pixels.foreach_set(px.ravel()); img.update(); bm.free()
  return painted

blossoms = paint_blossoms()
print('BLOSSOMS', blossoms, flush=True)
for p in o.data.polygons: p.use_smooth = True
if hasattr(o.data, 'set_sharp_from_angle'): o.data.set_sharp_from_angle(angle=.6)
o.name = o.data.name = 'cottage-shell'; m.name = 'cottage-shell-paint'

# Measure the porch for the game (cottage-local, Three.js axes): the front door plane, the porch floor and
# the chimney top. The door's span along x was measured on the model (x -0.5..0.2, sill to lintel ~1.5).
from mathutils.bvhtree import BVHTree
from mathutils import Vector
import bmesh as _bm
_b = _bm.new(); _b.from_mesh(o.data); tree = BVHTree.FromBMesh(_b)
door = tree.ray_cast(Vector((-0.15, -(FRONT_Z + 1), .62)), Vector((0, 1, 0)))
door_z = -door[0].y if door[0] is not None else FRONT_Z - 1.4
floor = tree.ray_cast(Vector((-0.15, -(door_z + .45), 2.0)), Vector((0, 0, -1)))
porch_y = floor[0].z if floor[0] is not None else .17
vs = np.array([v.co[:] for v in o.data.vertices]); ch = vs[(vs[:, 0] < -0.9) & (vs[:, 2] > 3.0)]
chimney = [float((ch[:, 0].min() + ch[:, 0].max()) / 2), float(ch[:, 2].max()), float(-(ch[:, 1].min() + ch[:, 1].max()) / 2)] if len(ch) else None
_b.free()
porch = {'door': {'x': -0.15, 'z': float(door_z), 'width': .7, 'height': 1.5}, 'floorY': float(porch_y), 'chimneyTop': chimney}
print('PORCH', porch, flush=True)
img.pack()  # the .blend carries the processed (tinted, 2048) texture, so it reproduces the runtime GLB
bpy.ops.export_scene.gltf(filepath=str(OUT / 'cottage-shell.glb'), export_format='GLB', use_selection=True,
  export_animations=False, export_cameras=False, export_lights=False, export_image_format='JPEG', export_image_quality=82)
dims = [float(x) for x in o.dimensions]
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'assets/garden/blender/cottage-shell.blend'), compress=True)
report = {'source': str(src.relative_to(ROOT)) if src.is_relative_to(ROOT) else src.name, 'sourceSha256': digest,
          'sourceTriangles': source_tris, 'triangles': tris(), 'sourceTexture': source_tex, 'texture': [img.size[0], img.size[1]],
          'blossomsTinted': blossoms, 'porch': porch, 'scale': s, 'dimensionsGame': [dims[0], dims[2], dims[1]], 'outline': {'width': WIDTH, 'xMid': X_MID, 'frontZ': FRONT_Z}}
(OUT / 'cottage-shell.json').write_text(json.dumps(report, indent=2) + '\n')
print('SHELL', json.dumps(report), flush=True)
