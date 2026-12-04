"""Raycast a cottage GLB from each side; write color/depth PNG maps (100 px per metre) in glTF space."""
import bpy, sys, json, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
glb, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
dg = bpy.context.evaluated_depsgraph_get()
verts, polys, cols = [], [], []
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    m = o.evaluated_get(dg).to_mesh(); m.transform(o.matrix_world)
    ca = m.color_attributes[0] if m.color_attributes else None
    base = len(verts)
    verts += [v.co.copy() for v in m.vertices]
    for p in m.polygons:
        polys.append([base + i for i in p.vertices])
        if ca is None: cols.append((1, 1, 1))
        elif ca.domain == 'CORNER': cols.append(tuple(np.mean([ca.data[l].color[:3] for l in p.loop_indices], axis=0)))
        else: cols.append(tuple(np.mean([ca.data[i].color[:3] for i in p.vertices], axis=0)))
bvh = BVHTree.FromPolygons(verts, polys)
lo = np.min([v[:] for v in verts], axis=0); hi = np.max([v[:] for v in verts], axis=0)
# glTF (x, y, z) == Blender (x, -y, z) with y-up -> Blender z
info = {'bounds_gltf': {'x': [lo[0], hi[0]], 'y': [lo[2], hi[2]], 'z': [-hi[1], -lo[1]]}}
S = 100
def scan(name, u_rng, origin, direction):
    W, H = int((u_rng[1] - u_rng[0]) * S), int((hi[2] - lo[2]) * S)
    rgb = np.ones((H, W, 4), np.float32); dep = np.full((H, W), np.nan, np.float32)
    for j in range(H):
        y = lo[2] + (j + .5) / S
        for i in range(W):
            u = u_rng[0] + (i + .5) / S
            hit = bvh.ray_cast(origin(u, y), direction)
            if hit[0] is None: rgb[j, i] = (.15, .3, .6, 1); continue
            c = cols[hit[2]]; rgb[j, i, :3] = [min(1, x) ** (1 / 2.2) for x in c]; dep[j, i] = hit[3]
    img = bpy.data.images.new(name, W, H); img.pixels = rgb.ravel(); img.filepath_raw = f'{out}/{name}.png'; img.file_format = 'PNG'; img.save()
    np.save(f'{out}/{name}-depth.npy', dep); np.save(f'{out}/{name}-rgb.npy', rgb[..., :3])
    info[name] = {'u0': u_rng[0], 'y0': float(lo[2]), 'W': W, 'H': H}
far = 20
# front: looking from glTF +z (Blender -y) toward -z ; u = x
scan('front', (lo[0], hi[0]), lambda u, y: Vector((u, -far, y)), Vector((0, 1, 0)))
scan('back', (lo[0], hi[0]), lambda u, y: Vector((u, far, y)), Vector((0, -1, 0)))
# right: from +x ; u = glTF z = -blender y
scan('right', (-hi[1], -lo[1]), lambda u, y: Vector((far, -u, y)), Vector((-1, 0, 0)))
scan('left', (-hi[1], -lo[1]), lambda u, y: Vector((-far, -u, y)), Vector((1, 0, 0)))
json.dump(info, open(f'{out}/info.json', 'w'), indent=1, default=float)
print(json.dumps(info, default=float))
