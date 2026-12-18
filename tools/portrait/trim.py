"""Cut the anatomy athlete at the neck in bind space (metres)."""

import math
import struct


CUT = 1.550


def head_weight(y):
    """Same neck-to-head blend as prepareSkin() in rig-runtime.js."""
    t = min(1.0, max(0.0, (y - 1.535) / 0.050))
    return t * t * (3.0 - 2.0 * t)


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def _repack(model, replacements):
    # The Blender export has a single buffer with dedicated, tightly packed
    # views. Keep accessor IDs stable and drop the discarded face bytes.
    data = bytearray()
    for index, view in enumerate(model.g['bufferViews']):
        start = view.get('byteOffset', 0)
        block = replacements.get(index)
        if block is None:
            block = model.b[start:start + view['byteLength']]
        data.extend(bytes(-len(data) % 4))
        view.update(byteOffset=len(data), byteLength=len(block))
        data.extend(block)
    model.b[:] = data
    model.g['buffers'][0]['byteLength'] = len(data)


def trim(model):
    """Clip only LP_region_neutral, retaining skinning and all six morphs."""
    gltf = model.g
    primitive = gltf['meshes'][0]['primitives'][0]
    attrs = primitive['attributes']
    if (gltf['materials'][primitive['material']]['name'] != 'LP_region_neutral'
            or set(attrs) != {'POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'}
            or len(gltf['buffers']) != 1):
        raise ValueError('Expected the original anatomy athlete mesh')
    bones = [gltf['nodes'][n]['name'] for n in gltf['skins'][0]['joints']]
    neck, head, chest = (bones.index(n) for n in ('neck', 'head', 'chest'))
    pos, normal, joints, weights = (
        model.acc(attrs[n]) for n in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'))
    indices = [i for i, in model.acc(primitive['indices'])]
    keep = [i for i, (_, y, _) in enumerate(pos) if y <= CUT]
    remap = {old: new for new, old in enumerate(keep)}
    edges = {}

    def split(a, b):
        # Always interpolate from inside to outside. Adjacent triangles
        # share one cut vertex, even if their edge winding is opposite.
        if a not in remap:
            a, b = b, a
        if pos[a][1] == CUT:
            return remap[a]
        if (a, b) not in edges:
            t = (CUT - pos[a][1]) / (pos[b][1] - pos[a][1])
            edges[a, b] = (len(keep) + len(edges), t)
        return edges[a, b][0]

    clipped = []
    for i in range(0, len(indices), 3):
        tri = indices[i:i + 3]
        polygon = []
        for a, b in zip(tri, tri[1:] + tri[:1]):
            if a in remap:
                polygon.append(remap[a])
            if (a in remap) != (b in remap):
                polygon.append(split(a, b))
        for j in range(2, len(polygon)):
            face = (polygon[0], polygon[j - 1], polygon[j])
            if len(set(face)) == 3:
                clipped.append(face)
    if not edges:
        raise ValueError('No neck intersection in anatomy athlete')

    positions = [pos[i] for i in keep]
    normals = [normal[i] for i in keep]
    skin = [joints[i] for i in keep]
    blend = [weights[i] for i in keep]
    for (a, b), (_, t) in edges.items():
        x, _, z = _mix(pos[a], pos[b], t)
        positions.append((x, CUT, z))
        n = _mix(normal[a], normal[b], t)
        length = math.hypot(*n)
        normals.append(tuple(c / length for c in n))
        skin.append((head, 0, 0, 0))
        blend.append((1, 0, 0, 0))

    # Previously the throat jumped straight from neck to rigid head, while
    # the nape was rigid chest. Match both to the replacement neck. Below
    # this band prepareSkin still blends the nape onto the upper back.
    for i, (x, y, z) in enumerate(positions):
        nape = y >= 1.535 and abs(x) < .059 and skin[i][0] == chest and blend[i][0] == 1
        if skin[i][0] == head or nape:
            w = head_weight(y)
            skin[i] = (neck, head, 0, 0)
            blend[i] = (1 - w, w, 0, 0)
        # Tuck all 28 muscle cross-sections under the new collar. A 30 mm
        # linear taper keeps the long thin triangles from folding over.
        # Fade it out laterally before the trapezius meets the shoulders.
        if y > 1.520:
            t = (y - 1.520) / (CUT - 1.520)
            radius = math.hypot(x, z + .048)
            scale = 1 - .12 * t * min(1, max(0, (.100 - radius) / .035))
            positions[i] = (scale * x, y, scale * (z + .048) - .048)

    replacements = {}
    views = gltf['bufferViews']
    accessors = gltf['accessors']

    def layout(ref, component, width):
        view = views[ref['bufferView']]
        if ref.get('byteOffset') or view.get('byteStride'):
            raise ValueError('Expected separate packed buffer views')
        fmt = struct.Struct('<' + str(width) + {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}[component])
        return fmt, view.get('byteOffset', 0)

    def replace(ref, rows, component):
        fmt, _ = layout(ref, component, len(rows[0]))
        replacements[ref['bufferView']] = b''.join(fmt.pack(*row) for row in rows)

    for name, rows in [('POSITION', positions), ('NORMAL', normals),
                       ('JOINTS_0', skin), ('WEIGHTS_0', blend)]:
        acc = accessors[attrs[name]]
        replace(acc, rows, acc['componentType'])
        acc['count'] = len(rows)
        if name == 'POSITION':
            acc['min'] = list(map(min, zip(*rows)))
            acc['max'] = list(map(max, zip(*rows)))
    index = accessors[primitive['indices']]
    replace(index, clipped, index['componentType'])
    index['count'] = len(clipped) * 3

    # Morph targets are sparse VEC3 deltas. Positions of the hand targets
    # lie below the cut, but normal deltas extend all the way to the scalp.
    zero = (0.0, 0.0, 0.0)
    for target in primitive['targets']:
        for accessor_id in target.values():
            acc = accessors[accessor_id]
            sparse = acc['sparse']
            keys, vals = sparse['indices'], sparse['values']
            key, k = layout(keys, keys['componentType'], 1)
            vec, v = layout(vals, acc['componentType'], 3)
            old = {key.unpack_from(model.b, k + i * key.size)[0]:
                   vec.unpack_from(model.b, v + i * vec.size) for i in range(sparse['count'])}
            new = {remap[i]: delta for i, delta in old.items() if i in remap}
            for (a, b), (i, t) in edges.items():
                if a in old or b in old:
                    new[i] = _mix(old.get(a, zero), old.get(b, zero), t)
            replace(keys, [(i,) for i in new], keys['componentType'])
            replace(vals, list(new.values()), acc['componentType'])
            sparse['count'] = len(new)
            acc['count'] = len(positions)

    _repack(model, replacements)
