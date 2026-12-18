"""Small embedded-buffer GLB 2 reader/writer for the two shipped training rigs."""
import json
from pathlib import Path
import struct

_TYPES = {5121:'B', 5123:'H', 5125:'I', 5126:'f'}
_SIZES = {'SCALAR':1, 'VEC2':2, 'VEC3':3, 'VEC4':4, 'MAT4':16}


class Model:
    def __init__(self, path):
        data = Path(path).read_bytes()
        assert struct.unpack_from('<4sII', data) == (b'glTF', 2, len(data))
        offset = 20 + struct.unpack_from('<I', data, 12)[0]
        self.g = g = json.loads(data[20:offset])
        self.b = bytearray(data[offset + 8:])
        self.root = g['nodes'][g['scenes'][0]['nodes'][0]]
        self.bones = [g['nodes'][i]['name'] for i in g['skins'][0]['joints']]
        assert len(g['buffers']) == 1 and not g.get('animations') and not g.get('images')

    def acc(self, idx):
        a = self.g['accessors'][idx]
        assert 'sparse' not in a
        v = self.g['bufferViews'][a['bufferView']]
        s = struct.Struct('<' + str(_SIZES[a['type']]) + _TYPES[a['componentType']])
        offset = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = v.get('byteStride', s.size)
        return [s.unpack_from(self.b, offset + i * stride) for i in range(a['count'])]

    def add(self, rows, kind, component=5126):
        rows = list(rows)
        s = struct.Struct('<' + str(_SIZES[kind]) + _TYPES[component])
        data = b''.join(s.pack(*r) for r in rows)
        self.b.extend(bytes(-len(self.b) % 4))
        views, accessors = self.g['bufferViews'], self.g['accessors']
        views.append(dict(buffer=0, byteOffset=len(self.b), byteLength=len(data)))
        self.b.extend(data)
        a = dict(bufferView=len(views)-1, componentType=component, type=kind, count=len(rows))
        if kind == 'VEC3':
            a.update(min=list(map(min, zip(*rows))), max=list(map(max, zip(*rows))))
        accessors.append(a)
        return len(accessors)-1

    def remove(self, prefixes):
        """Delete old attachments and update all remaining node and mesh references."""
        g = self.g
        def keep(key, retain):
            items = [i for i, obj in enumerate(g[key]) if retain(i, obj)]
            g[key] = [g[key][i] for i in items]
            return {old:i for i, old in enumerate(items)}
        nodes = keep('nodes', lambda i,n: not n.get('name','').startswith(prefixes))
        used = {n['mesh'] for n in g['nodes'] if 'mesh' in n}
        meshes = keep('meshes', lambda i,m: i in used)
        for n in g['nodes']:
            if 'mesh' in n:
                n['mesh'] = meshes[n['mesh']]
            if 'children' in n:
                n['children'] = [nodes[i] for i in n['children'] if i in nodes]
        for skin in g['skins']:
            skin['joints'] = [nodes[i] for i in skin['joints']]
            if 'skeleton' in skin:
                skin['skeleton'] = nodes[skin['skeleton']]
        for scene in g['scenes']:
            scene['nodes'] = [nodes[i] for i in scene['nodes']]

    def compact(self):
        # Preserve sparse shoulder and grip morph targets while dropping unused views.
        g = self.g
        refs = [(skin, 'inverseBindMatrices') for skin in g['skins']]
        for m in g['meshes']:
            for p in m['primitives']:
                refs.append((p, 'indices'))
                for attrs in [p['attributes'], *p.get('targets', [])]:
                    refs.extend((attrs, key) for key in attrs)
        def reindex(key, refs):
            prev = g[key]
            selected = sorted({obj[k] for obj,k in refs})
            indices = {i:j for j,i in enumerate(selected)}
            g[key] = [prev[i] for i in selected]
            for obj,k in refs:
                obj[k] = indices[obj[k]]
        reindex('accessors', refs)
        refs = []
        for a in g['accessors']:
            if 'bufferView' in a:
                refs.append((a,'bufferView'))
            if 'sparse' in a:
                refs.extend((a['sparse'][k],'bufferView') for k in ['indices','values'])
        reindex('bufferViews', refs)
        data = bytearray()
        for view in g['bufferViews']:
            i = view.get('byteOffset',0)
            view['byteOffset'] = len(data)
            data.extend(self.b[i:i+view['byteLength']])
            data.extend(bytes(-len(data) % 4))
        g['buffers'][0]['byteLength'] = len(data)
        self.b = data

    def save(self, path):
        self.compact()
        header = json.dumps(self.g, separators=(',',':')).encode('utf8')
        header += b' ' * (-len(header) % 4)
        data = struct.pack('<4sIII4s', b'glTF', 2, 28+len(header)+len(self.b), len(header), b'JSON')
        Path(path).write_bytes(data + header + struct.pack('<I4s', len(self.b), b'BIN\0') + self.b)
