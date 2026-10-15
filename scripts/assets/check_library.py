"""Validate reserve GLBs and their catalog without Blender or runtime dependencies.

Run after conversion/optimization with --update-catalog to refresh file metadata.
Without that flag, stale metadata fails validation instead of changing files.
"""
import argparse
import hashlib
import json
import math
import struct
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'assets/garden/quaternius'
last_bounds = None
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
COMPONENTS = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2),
              5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}


def mat_mul(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]


def node_matrix(node):
    if 'matrix' in node:
        m = node['matrix']
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    sx, sy, sz = node.get('scale', [1, 1, 1])
    tx, ty, tz = node.get('translation', [0, 0, 0])
    rot = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
           [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
           [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[rot[r][0] * sx, rot[r][1] * sy, rot[r][2] * sz, (tx, ty, tz)[r]] for r in range(3)] + [[0, 0, 0, 1]]


def apply(m, v):
    return [m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2] + m[r][3] for r in range(3)]


def rest_bounds(doc, decoded):
    """Bounds of the model as three.js draws it in the rest pose (skinning applied)."""
    nodes, world = doc['nodes'], {}
    parents = {child: i for i, node in enumerate(nodes) for child in node.get('children', [])}

    def world_of(i):
        if i not in world:
            local = node_matrix(nodes[i])
            world[i] = mat_mul(world_of(parents[i]), local) if i in parents else local
        return world[i]
    lo, hi = [math.inf] * 3, [-math.inf] * 3
    for i, node in enumerate(nodes):
        if 'mesh' not in node:
            continue
        joints = None
        if 'skin' in node:
            skin = doc['skins'][node['skin']]
            ibm = decoded[skin['inverseBindMatrices']]
            joints = [mat_mul(world_of(j), [[m[c * 4 + r] for c in range(4)] for r in range(4)])
                      for j, m in zip(skin['joints'], ibm)]
        for primitive in doc['meshes'][node['mesh']]['primitives']:
            attrs = primitive['attributes']
            positions = decoded[attrs['POSITION']]
            for k, p in enumerate(positions):
                if joints is None:
                    v = apply(world_of(i), p)
                else:
                    v = [0, 0, 0]
                    for j, w in zip(decoded[attrs['JOINTS_0']][k], decoded[attrs['WEIGHTS_0']][k]):
                        if w:
                            q = apply(joints[int(j)], p)
                            v = [v[a] + w * q[a] for a in range(3)]
                for a in range(3):
                    lo[a], hi[a] = min(lo[a], v[a]), max(hi[a], v[a])
    return lo, hi


def inspect(path):
    raw = path.read_bytes()
    assert struct.unpack_from('<III', raw) == (0x46546C67, 2, len(raw)), path
    offset, chunks = 12, []
    while offset < len(raw):
        length, kind = struct.unpack_from('<II', raw, offset)
        assert length % 4 == 0 and offset + 8 + length <= len(raw), path
        chunks.append((kind, raw[offset + 8:offset + 8 + length]))
        offset += 8 + length
    assert [kind for kind, _ in chunks] == [0x4E4F534A, 0x004E4942], path
    doc, binary = json.loads(chunks[0][1]), chunks[1][1]
    assert doc['asset']['version'] == '2.0' and doc.get('scenes'), path
    assert len(doc['buffers']) == 1 and 'uri' not in doc['buffers'][0], path
    assert 0 <= len(binary) - doc['buffers'][0]['byteLength'] <= 3, path
    views, accessors = doc.get('bufferViews', []), doc.get('accessors', [])
    for view in views:
        assert view['buffer'] == 0, path
        assert 0 <= view.get('byteOffset', 0) <= len(binary) - view['byteLength'], path
    for image in doc.get('images', []):
        assert 'uri' not in image and 0 <= image['bufferView'] < len(views), path
        assert image['mimeType'] in {'image/png', 'image/jpeg'}, path

    def values(index):
        acc = accessors[index]
        assert 'sparse' not in acc and acc['count'] > 0, path
        view = views[acc['bufferView']]
        fmt, size = COMPONENTS[acc['componentType']]
        width = WIDTHS[acc['type']]
        step = view.get('byteStride', width * size)
        start = acc.get('byteOffset', 0)
        assert step >= width * size, path
        assert start + (acc['count'] - 1) * step + width * size <= view['byteLength'], path
        start += view.get('byteOffset', 0)
        result = [struct.unpack_from('<' + fmt * width, binary, start + i * step)
                  for i in range(acc['count'])]
        assert all(math.isfinite(x) for row in result for x in row), path
        return result

    # Decode every accessor, including inverse bind matrices and animation samples.
    decoded = [values(i) for i in range(len(accessors))]
    triangles = 0
    for mesh in doc.get('meshes', []):
        for primitive in mesh['primitives']:
            assert primitive.get('mode', 4) == 4, path
            vertices = decoded[primitive['attributes']['POSITION']]
            for index in primitive['attributes'].values():
                assert len(decoded[index]) == len(vertices), path
            if 'indices' in primitive:
                indices = decoded[primitive['indices']]
                assert all(0 <= row[0] < len(vertices) for row in indices), path
                count = len(indices)
            else:
                count = len(vertices)
            assert count % 3 == 0, path
            triangles += count // 3
    assert triangles > 0 and doc.get('skins') and doc.get('animations'), path
    nodes = doc['nodes']
    for skin in doc['skins']:
        assert skin['joints'] and all(0 <= i < len(nodes) for i in skin['joints']), path
        if 'inverseBindMatrices' in skin:
            assert len(decoded[skin['inverseBindMatrices']]) == len(skin['joints']), path
    clips = []
    for animation in doc['animations']:
        assert animation.get('name') and animation['channels'], path
        clips.append(animation['name'])
        for channel in animation['channels']:
            assert 0 <= channel['target']['node'] < len(nodes), path
            sampler = animation['samplers'][channel['sampler']]
            times = [row[0] for row in decoded[sampler['input']]]
            assert all(b > a for a, b in zip(times, times[1:])), path
            multiplier = 3 if sampler.get('interpolation') == 'CUBICSPLINE' else 1
            assert len(decoded[sampler['output']]) == len(times) * multiplier, path
    assert len(clips) == len(set(clips)), path
    # Uniform scale on every non-joint node: a squashed parent distorts the skinned silhouette.
    joints = {j for skin in doc['skins'] for j in skin['joints']}
    for i, node in enumerate(nodes):
        sx, sy, sz = node.get('scale', [1, 1, 1])
        assert i in joints or max(sx, sy, sz) - min(sx, sy, sz) < 1e-4 * max(sx, sy, sz), (path, node.get('name'))
    # Every material needs a colour: a factor, a texture, or vertex colours on its primitives.
    coloured = {p.get('material') for m in doc.get('meshes', []) for p in m['primitives'] if 'COLOR_0' in p['attributes']}
    for i, material in enumerate(doc.get('materials', [])):
        pbr = material.get('pbrMetallicRoughness', {})
        assert ('baseColorFactor' in pbr or 'baseColorTexture' in pbr or i in coloured
                or 'white' in material.get('name', '').lower()), (path, 'colourless material', material.get('name'))
    global last_bounds
    last_bounds = rest_bounds(doc, decoded)
    return {'bytes': len(raw), 'triangles': triangles, 'animations': clips,
            'sha256': hashlib.sha256(raw).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--update-catalog', action='store_true')
    args = parser.parse_args()
    path = ART / 'catalog.json'
    catalog = json.loads(path.read_text())
    seen, total, groups = set(), 0, Counter()
    for entry in catalog:
        model = (ROOT / entry['file']).resolve()
        assert model.is_relative_to(ART / 'library'), model
        assert entry['id'] not in seen and entry['license'] == 'CC0-1.0', entry
        assert 'golden' not in entry['id'].lower(), entry
        seen.add(entry['id'])
        entry['source'] = entry['source'].replace('\\', '/')
        metadata = inspect(model)
        lo, hi = last_bounds
        if entry['id'].startswith(('fish/', 'fish-variants/')):
            # +Z forward, origin at the body centre, length as in pond.ts
            assert abs((hi[2] - lo[2]) - entry['length']) < .02 * entry['length'], (model, hi[2] - lo[2])
            assert hi[2] - lo[2] > hi[0] - lo[0], (model, 'fish is not facing +Z')
            assert abs(hi[1] + lo[1]) < .01, (model, 'not centred', lo[1], hi[1])
            # Must fit games/garden/src/scene/pond.ts at full growth (x1.4): fins 0.03 under the surface
            # (0.17), sinking 0.06 when lazy plus 0.016 bob, and still above the bottom (-0.45).
            assert .17 - .03 - 1.4 * (hi[1] - lo[1]) - .076 >= -.45, (model, 'too tall for the pond', hi[1] - lo[1])
        else:
            # feet on the ground, head at the game height from the catalog (garden world units)
            assert abs(lo[1]) < .01, (model, 'not on the ground', lo[1])
            assert abs((hi[1] - lo[1]) - entry['game_height']) < .02 * entry['game_height'], (model, hi[1] - lo[1])
        if args.update_catalog:
            entry.update(metadata)
            entry['coordinates'] = 'Y-up, +Z-forward'
        else:
            assert all(entry.get(key) == value for key, value in metadata.items()), model
        total += metadata['bytes']
        groups[entry['id'].split('/')[0]] += 1
    assert {ROOT / entry['file'] for entry in catalog} == set((ART / 'library').rglob('*.glb'))
    variants = json.loads((ART / 'library/fish-variants/manifest.json').read_text())
    for name, entry in variants.items():
        model = ART / 'library/fish-variants' / entry['file']
        assert set(inspect(model)['animations']) == set(entry['animations']) == {'swim', 'swim_fast'}, name
        portrait = model.with_suffix('.png').read_bytes()
        assert portrait[:8] == b'\x89PNG\r\n\x1a\n', name
    if args.update_catalog:
        path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'models': len(catalog), 'groups': dict(groups), 'bytes': total,
                      'fish_portraits': len(variants)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
