"""Check both shipped skinned portraits directly, without the authoring tools."""
import json
import math
from pathlib import Path
import struct


WEB = Path(__file__).resolve().parents[2] / 'web'


def check(path, male):
    data = path.read_bytes()
    magic, version, size, length, kind = struct.unpack_from('<4sIII4s', data)
    assert (magic, version, size, kind) == (b'glTF', 2, len(data), b'JSON')
    doc = json.loads(data[20:20+length])
    chunk = 20 + length
    assert struct.unpack_from('<I4s', data, chunk) == (size-chunk-8, b'BIN\0')
    blob = memoryview(data)[chunk+8:]

    def rows(a, shape):
        v = doc['bufferViews'][a['bufferView']]
        assert a['type'] == shape and v['buffer'] == 0 and 'sparse' not in a
        count = {'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}[shape]
        code = {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}[a['componentType']]
        row = struct.Struct('<' + code * count)
        start = v.get('byteOffset', 0)
        offset = start + a.get('byteOffset', 0)
        stride = v.get('byteStride', row.size)
        end = offset + (a['count'] - 1) * stride + row.size
        assert 0 < a['count'] and row.size <= stride
        assert start <= offset < end <= start + v['byteLength'] <= len(blob)
        return [row.unpack_from(blob, i) for i in range(offset, end, stride)]

    def read(key, shape):
        return rows(doc['accessors'][key], shape)

    # Old meshes may still belong to the document. The default scene is what
    # the viewer actually renders, so follow the graph instead of mesh names.
    nodes = doc['nodes']
    pending = list(doc['scenes'][doc.get('scene', 0)]['nodes'])
    seen, meshes = set(), {}
    while pending:
        idx = pending.pop()
        assert idx not in seen, f'Duplicate scene node {idx}'
        seen.add(idx)
        node = nodes[idx]
        pending.extend(node.get('children', []))
        if 'mesh' in node:
            name = node['name']
            assert name not in meshes, f'Duplicate mesh {name}'
            meshes[name] = node

    required = {'PortraitEyes', 'PortraitBrows', 'PortraitHair'}
    if male:
        required.update({'MuscleAthlete', 'PortraitSkin'})
    else:
        required.update({'FemaleAthlete', 'HairTie', 'Ponytail'})
        old = ('Brow_', 'Eye_', 'Iris_', 'HairStrand', 'ScalpHair')
        legacy = [name for name in meshes if name.startswith(old)]
        assert not legacy, f'Old face in default scene: {legacy}'
    missing = required.difference(meshes)
    assert not missing, f'{path.name} missing {sorted(missing)}'

    for name, node in meshes.items():
        if name not in required and not name.startswith('Portrait'):
            continue
        joints = doc['skins'][node['skin']]['joints']
        assert set(joints) <= seen, f'{name} uses detached bones'
        head = [nodes[i]['name'] for i in joints].index('head')
        primitives = doc['meshes'][node['mesh']]['primitives']
        assert primitives, name
        if name == 'MuscleAthlete':
            # Only the first primitive in this model includes head geometry.
            primitives = primitives[:1]
        for p in primitives:
            assert p.get('mode', 4) == 4, name
            mat = doc['materials'][p['material']]['pbrMetallicRoughness']
            rgba = mat.get('baseColorFactor', [1]*4)
            assert len(rgba) == 4 and rgba[3] > 0 and all(0 <= c <= 1 for c in rgba), name
            assert 0 <= mat.get('roughnessFactor', 1) <= 1, name
            a = p['attributes']
            pos = read(a['POSITION'], 'VEC3')
            normals = read(a['NORMAL'], 'VEC3')
            bones = read(a['JOINTS_0'], 'VEC4')
            weights = read(a['WEIGHTS_0'], 'VEC4')
            assert len(pos) == len(normals) == len(bones) == len(weights), name
            if name.startswith('Portrait') or name == 'FemaleAthlete':
                # Shading is baked into normalized RGBA, including the female skin.
                colors = doc['accessors'][a['COLOR_0']]
                assert colors['componentType'] == 5121 and colors['normalized'], name
                assert colors['count'] == len(pos), name
                assert all(c[3] == 255 for c in rows(colors, 'VEC4')), name
            indices = read(p['indices'], 'SCALAR')
            assert len(indices) % 3 == 0, name
            used = {i for i, in indices}
            assert len(used) >= 3 and 0 <= min(used) <= max(used) < len(pos), name
            if name == 'MuscleAthlete':
                assert 1.548 <= max(pos[i][1] for i in used) <= 1.552, 'Check neck cut'
                # Cutting the base mesh also remaps the sparse shoulder and hand deltas.
                assert len(p['targets']) == 6
                for target in p['targets']:
                    for key in target.values():
                        acc = doc['accessors'][key]
                        assert acc['count'] == len(pos)
                        sparse = acc['sparse']
                        ids = rows(dict(sparse['indices'], count=sparse['count'], type='SCALAR'), 'SCALAR')
                        assert ids == sorted(set(ids)) and ids[-1][0] < len(pos)
            attached = False
            for i in used:
                assert all(map(math.isfinite, pos[i])), (name, i, 'position')
                assert abs(math.hypot(*normals[i])-1) < .001, (name, i, 'normal')
                assert all(0 <= b < len(joints) for b in bones[i]), (name, i, 'joint')
                w = weights[i]
                assert min(w) >= 0 and abs(sum(w)-1) < .0001, (name, i, 'weights')
                influence = sum(s for b, s in zip(bones[i], w) if b == head)
                attached |= influence > .5
                if name not in ('PortraitSkin', 'FemaleAthlete', 'MuscleAthlete'):
                    assert influence > .999, (name, i, 'loose attachment')
            # On the trimmed body the head contributes only 21.6% at the seam.
            if name != 'MuscleAthlete':
                assert attached, f'{name} primitive does not follow the head'
    print('OK', path.name, 'portrait meshes, materials and skinning')


if __name__ == '__main__':
    check(WEB / 'motion/female-athlete.glb', male=False)
    check(WEB / 'anatomy/athlete-full.glb', male=True)
