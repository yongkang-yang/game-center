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
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
COMPONENTS = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2),
              5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}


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
        if args.update_catalog:
            entry.update(metadata)
            entry['coordinates'] = 'Y-up, ' + ('+X-forward' if entry['id'].startswith(('fish/', 'fish-variants/')) else '+Z-forward')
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
