"""Rebuild industry runtime GLBs from the supplied AI sources, keeping their painted base-colour texture.

The first pipeline (clean_industry.py) baked the texture into flat face colours and collapsed the
mesh to 18k triangles. The sources are triangle soups split along every UV seam, so that collapse
tore them into slivers and every sliver got its own colour: the shattered look players reported.
Here the seams are welded first (UVs kept), the mesh is only decimated where the budget needs it,
and the base colour is kept as one downsized texture (no metal/roughness/normal maps).

Usage: .blender-venv/bin/python games/garden/scripts/blender/clean_industry_textured.py \
         assets/garden/blender/industry/source [--only sawmill]
Then: align_train.py --textured (train parts and station), node scripts/import-industry-models.mjs.
"""
import bpy, sys, pathlib, hashlib, json, argparse
from mathutils import Matrix
ROOT = pathlib.Path(__file__).resolve().parents[4]
ap = argparse.ArgumentParser()
ap.add_argument('source', type=pathlib.Path)
ap.add_argument('--only')
ap.add_argument('--out', type=pathlib.Path, default=ROOT / 'work/industry-cleaned')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
SRC = args.source.resolve(); OUT = args.out.resolve(); OUT.mkdir(parents=True, exist_ok=True)
# footprint width, depth (metres), main / LOD triangle budgets, main / LOD texture sizes
CONFIG = {
  'sawmill': (3.5, 3.1, 24000, 9000, 1024, 512), 'brick_kiln': (3.0, 2.9, 24000, 9000, 1024, 512),
  'glass_workshop': (3.2, 2.9, 24000, 9000, 1024, 512), 'warehouse': (2.2, 2.7, 24000, 9000, 1024, 512),
  'train_station': (3.4, 2.6, 18000, 8000, 1024, 512),
  'locomotive': (1.2, 2.8, 14000, 8000, 512, 256), 'cargo_wagon': (1.2, 2.1, 8000, 4800, 512, 256), 'flower_wagon': (1.2, 2.1, 8000, 4800, 512, 256),
}
# The train parts and the station go on to align_train.py, which reads loop colours to split cargo:
# those intermediate files keep a sampled colour attribute; align_train.py drops it on export.
ALIGNED = {'locomotive', 'cargo_wagon', 'flower_wagon', 'train_station'}
if args.only: CONFIG = {args.only: CONFIG[args.only]}
checks = {n: d for d, n in (l.split() for l in (SRC / 'SHA256SUMS.txt').read_text().splitlines())}
report = []

def tris(me): return sum(len(p.vertices) - 2 for p in me.polygons)

for name, (width, depth, target, lod_target, tex, lod_tex) in CONFIG.items():
  out = OUT if not args.only else OUT.parent / (OUT.name + '-' + name); out.mkdir(parents=True, exist_ok=True)
  path = SRC / (name + '.glb')
  digest = hashlib.sha256(path.read_bytes()).hexdigest()
  if name + '.glb' in checks and digest != checks[name + '.glb']: raise RuntimeError('SHA256 mismatch: ' + name)
  bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(path))
  o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
  bpy.context.view_layer.objects.active = o; o.select_set(True)
  bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
  # weld the triangle soup (seams stay as UV seams, not holes) and smooth only across gentle angles
  bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
  bpy.ops.mesh.remove_doubles(threshold=1e-4)
  bpy.ops.object.mode_set(mode='OBJECT')
  # metre-scale footprint, centred, standing on y=0 (Blender z-up)
  import numpy as np
  vs = np.array([v.co[:] for v in o.data.vertices]); lo = vs.min(0); hi = vs.max(0)
  s = min(width / (hi[0] - lo[0]), depth / (hi[1] - lo[1]))
  o.data.transform(Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
  # one material: base colour texture only, matte
  m = o.active_material; nt = m.node_tree
  bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
  img = bsdf.inputs['Base Color'].links[0].from_node.image
  for inp in ('Metallic', 'Roughness', 'Normal'):
    for l in list(bsdf.inputs[inp].links): nt.links.remove(l)
  bsdf.inputs['Metallic'].default_value = 0; bsdf.inputs['Roughness'].default_value = .85
  for im in list(bpy.data.images):
    if im != img: bpy.data.images.remove(im)
  img.file_format = 'JPEG'
  if name in ALIGNED:  # sample the painted colour per corner, for align_train.py's cargo split only
    import numpy as np
    w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    uv = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    u = np.clip((uv[:, 0] % 1) * w, 0, w - 1).astype(int); v = np.clip((uv[:, 1] % 1) * h, 0, h - 1).astype(int)
    col = np.ones((len(uv), 4), np.float32); col[:, :3] = px[v, u, :3]
    ca = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); ca.data.foreach_set('color', col.ravel())
  m.name = name.replace('_', '-') + '-paint'; o.name = name.replace('_', '-') + '-body'
  base = o.data.copy(); counts = {}
  for lod, limit in ((False, target), (True, lod_target)):
    # the LOD is a second, gentler step down from the finished main mesh, never a ~1% collapse of the source
    o.data = (main_mesh if lod else base).copy()
    img.scale(lod_tex if lod else tex, lod_tex if lod else tex)
    if tris(o.data) > limit:
      mod = o.modifiers.new('budget', 'DECIMATE'); mod.ratio = limit / tris(o.data); mod.use_collapse_triangulate = True
      bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=0.35) if hasattr(o.data, 'set_sharp_from_angle') else None
    counts['lod' if lod else 'main'] = tris(o.data)
    if not lod: main_mesh = o.data
    bpy.ops.export_scene.gltf(filepath=str(out / (name + ('.lod' if lod else '') + '.glb')), export_format='GLB', use_selection=True,
      export_animations=False, export_cameras=False, export_lights=False, export_image_format='JPEG', export_image_quality=80,
      export_vertex_color='ACTIVE' if name in ALIGNED else 'NONE')
  report.append({'name': name, 'sourceSha256': digest, 'sourceBytes': path.stat().st_size, 'triangles': counts, 'fit': [width, depth], 'texture': [tex, lod_tex]})
  o.data = main_mesh; bpy.context.preferences.filepaths.save_version = 0
  if name not in ALIGNED: bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'assets/garden/blender/industry' / (name + '.blend')), compress=True)
  print('CLEANED', name, counts, flush=True)
manifest = ROOT / 'games/garden/public/models/industry/source-manifest.json'
previous = json.loads(manifest.read_text())['assets'] if manifest.exists() else []
merged = [a for a in previous if a['name'] not in {r['name'] for r in report}] + report
(OUT / 'source-manifest.json').write_text(json.dumps({'sourceFolder': 'https://drive.google.com/drive/folders/1Aj7CGdseytl2oguDRgZ1czFvl5_Y17lU', 'assets': merged}, indent=2) + '\n')
