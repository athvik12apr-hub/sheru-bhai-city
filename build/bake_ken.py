import json, struct, base64, math, os
SRC = '/tmp/kencar/Models/GLB format'
OUT = '/workspace/sheru-site/cars/ken/data.js'
BODIES = [('taxi', 0), ('police', 1), ('sedan', 2), ('hatchback-sports', 3),
          ('truck', 4), ('van', 5), ('suv', 6), ('sedan-sports', 7)]
TARGET_LEN = 4.05


def load(p):
    b = open(p, 'rb').read()
    ln = struct.unpack('<I', b[8:12])[0]
    off = 12
    js = None
    bin_ = None
    while off < ln:
        clen, ctype = struct.unpack('<II', b[off:off + 8])
        off += 8
        c = b[off:off + clen]
        off += clen
        if ctype == 0x4E4F534A:
            js = json.loads(c)
        elif ctype == 0x004E4942:
            bin_ = c
    return js, bin_


def acc(js, bin_, i):
    a = js['accessors'][i]
    bv = js['bufferViews'][a['bufferView']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    fmt = {5126: 'f', 5125: 'I', 5123: 'H', 5121: 'B', 5122: 'h'}[a['componentType']]
    n = a['count'] * comps
    return struct.unpack_from('<' + fmt * n, bin_, off), a['count']


out = {}
for name, idx in BODIES:
    js, bin_ = load(os.path.join(SRC, name + '.glb'))
    P = []
    N = []
    UV = []
    I = []
    base = 0
    for node in js['nodes']:
        if 'mesh' not in node:
            continue
        tx = node.get('translation', [0, 0, 0])
        for prim in js['meshes'][node['mesh']]['primitives']:
            pos, nv = acc(js, bin_, prim['attributes']['POSITION'])
            nrm, _ = acc(js, bin_, prim['attributes']['NORMAL'])
            uv, _ = acc(js, bin_, prim['attributes']['TEXCOORD_0'])
            for k in range(nv):
                P.append((pos[3 * k] + tx[0], pos[3 * k + 1] + tx[1], pos[3 * k + 2] + tx[2]))
                N.append((nrm[3 * k], nrm[3 * k + 1], nrm[3 * k + 2]))
                UV.append((uv[2 * k], uv[2 * k + 1]))
            if 'indices' in prim:
                ii, _ = acc(js, bin_, prim['indices'])
                I.extend([i + base for i in ii])
            else:
                I.extend(range(base, base + nv))
            base += nv
    zs = [p[2] for p in P]
    ys = [p[1] for p in P]
    xs = [p[0] for p in P]
    L = max(zs) - min(zs)
    S = TARGET_LEN / L
    cx = (max(xs) + min(xs)) / 2
    cz = (max(zs) + min(zs)) / 2
    my = min(ys)
    pos = []
    nrm = []
    for k in range(len(P)):
        pos += [(P[k][0] - cx) * S, (P[k][1] - my) * S, (P[k][2] - cz) * S]
        nrm += [N[k][0], N[k][1], N[k][2]]
    uvq = []
    for (u, v) in UV:
        uvq += [max(0, min(65535, int(round(u * 65535)))), max(0, min(65535, int(round(v * 65535))))]
    pi = struct.pack('<%dh' % len(pos), *[max(-32767, min(32767, int(round(v * 1000)))) for v in pos])
    ni_ = struct.pack('<%db' % len(nrm), *[max(-127, min(127, int(round(v * 127)))) for v in nrm])
    ui = struct.pack('<%dH' % len(uvq), *uvq)
    ii = struct.pack('<%dH' % len(I), *I)
    out[idx] = dict(p=base64.b64encode(pi).decode(), n=base64.b64encode(ni_).decode(),
                    u=base64.b64encode(ui).decode(), i=base64.b64encode(ii).decode(), v=len(P))
    print(name, 'verts', len(P), 'tris', len(I) // 3, 'scale', round(S, 3), 'len', round(L, 2))

png = base64.b64encode(open(os.path.join(SRC, 'Textures/colormap.png'), 'rb').read()).decode()
js = 'window.CARBAKE=' + json.dumps(out, separators=(',', ':')) + ';\n'
js += 'window.CARMAP="data:image/png;base64,' + png + '";\n'
open(OUT, 'w').write(js)
print('wrote', OUT, round(len(js) / 1024, 1), 'KB')
