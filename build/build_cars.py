#!/usr/bin/env python3
"""Parametric low-poly vehicle builder -> GLB (glTF 2.0 binary).

No Blender in this environment, so the meshes are generated here and written
straight to .glb with vertex colours, which is what the game's car pipeline
consumes (merged geometry + vertex colours + one material).

Run:  python3 build_cars.py out_dir
"""
import json, struct, math, os, sys

# ---------------------------------------------------------------- mesh core
class Mesh:
    def __init__(self):
        self.pos = []      # [(x,y,z)]
        self.nrm = []      # [(x,y,z)]
        self.col = []      # [(r,g,b)]
        self.idx = []      # [int]

    def add(self, verts, faces, color, flat=True):
        """verts: [(x,y,z)]; faces: [(i,j,k)] or [(i,j,k,l)] (quads)"""
        base = len(self.pos)
        c = color
        for v in verts:
            self.pos.append(v)
            self.col.append(c)
            self.nrm.append((0.0, 1.0, 0.0))
        for f in faces:
            if len(f) == 3:
                self.idx += [base + f[0], base + f[1], base + f[2]]
            elif len(f) == 4:
                self.idx += [base + f[0], base + f[1], base + f[2],
                             base + f[0], base + f[2], base + f[3]]
            elif len(f) > 4:
                for k in range(1, len(f) - 1):
                    self.idx += [base + f[0], base + f[k], base + f[k + 1]]
        if flat:
            self._recompute_normals(base)
        return base

    def _recompute_normals(self, base):
        # flat normals per triangle over the freshly added range
        i = base
        n = len(self.idx)
        start = 0
        while start < n and self.idx[start] < base:
            start += 3
        for t in range(start, n, 3):
            a, b, c = self.idx[t], self.idx[t + 1], self.idx[t + 2]
            pa, pb, pc = self.pos[a], self.pos[b], self.pos[c]
            u = (pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2])
            v = (pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2])
            nx = u[1] * v[2] - u[2] * v[1]
            ny = u[2] * v[0] - u[0] * v[2]
            nz = u[0] * v[1] - u[1] * v[0]
            L = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
            nn = (nx / L, ny / L, nz / L)
            for k in (a, b, c):
                self.nrm[k] = nn

    # ---- primitives -------------------------------------------------------
    def box(self, cx, cy, cz, sx, sy, sz, color):
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        v = [(cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
             (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
             (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
             (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz)]
        f = [(0, 1, 2, 3), (5, 4, 7, 6), (4, 0, 3, 7),
             (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)]
        return self.add(v, f, color)

    def cyl(self, cx, cy, cz, r, w, color, seg=12, axis='z'):
        v, f = [], []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ca, sa = math.cos(a) * r, math.sin(a) * r
            if axis == 'z':
                v.append((cx + ca, cy + sa, cz - w / 2))
                v.append((cx + ca, cy + sa, cz + w / 2))
            else:
                v.append((cx - w / 2, cy + ca, cz + sa))
                v.append((cx + w / 2, cy + ca, cz + sa))
        for i in range(seg):
            a0, a1 = 2 * i, 2 * ((i + 1) % seg)
            f.append((a0, a0 + 1, a1 + 1, a1))
        # caps
        c0 = len(v)
        v.append((cx - w / 2, cy, cz) if axis != 'z' else (cx, cy, cz - w / 2))
        c1 = len(v)
        v.append((cx + w / 2, cy, cz) if axis != 'z' else (cx, cy, cz + w / 2))
        for i in range(seg):
            a0, a1 = 2 * i, 2 * ((i + 1) % seg)
            f.append((c0, a1, a0))
            f.append((c1, a0 + 1, a1 + 1))
        return self.add(v, f, color)

    def loft(self, sections, color, close_ends=True):
        """sections: list of (x, [(y,z), ...]) rings with equal point counts."""
        v, f = [], []
        n = len(sections[0][1])
        for (x, ring) in sections:
            for (u, vv) in ring:
                v.append((x, vv, u))
        for s in range(len(sections) - 1):
            b0, b1 = s * n, (s + 1) * n
            for i in range(n):
                j = (i + 1) % n
                f.append((b0 + i, b0 + j, b1 + j, b1 + i))
        if close_ends:
            f.append(tuple(range(n - 1, -1, -1)))
            last = (len(sections) - 1) * n
            f.append(tuple(last + i for i in range(n)))
        return self.add(v, f, color)


def rrect(w, h, r, n=8):
    """rounded-rectangle ring of points in (y,z), centred on 0."""
    pts = []
    hw, hh = w / 2, h / 2
    corners = [(hw - r, hh - r, 0), (-(hw - r), hh - r, 90),
               (-(hw - r), -(hh - r), 180), (hw - r, -(hh - r), 270)]
    for (cy, cz, a0) in corners:
        for k in range(n):
            a = math.radians(a0 + 90 * k / (n - 1))
            pts.append((cy + math.cos(a) * r, cz + math.sin(a) * r))
    return pts


# ---------------------------------------------------------------- vehicles
GLASS = (0.10, 0.13, 0.16)
WINDS = (0.05, 0.95, 0.15)
TYRE = (0.045, 0.045, 0.05)
RIM = (0.62, 0.64, 0.66)
DARK = (0.07, 0.07, 0.08)
HEAD = (1.0, 0.95, 0.80)
TAIL = (0.85, 0.10, 0.08)
INDIC = (0.95, 0.55, 0.10)


def wheels(m, L, W, r=0.34, w=0.22, axles=None):
    axles = axles or [L * 0.32, -L * 0.32]
    for ax in axles:
        for sz in (-1, 1):
            z = sz * (W / 2 - w * 0.35)
            m.cyl(ax, r, z, r, w, TYRE, seg=14, axis='z')          # tyre
            m.cyl(ax, r, z + sz * (w * 0.42), r * 0.58, 0.02, RIM, seg=12, axis='z')  # rim face
            for k in range(5):                                      # spokes
                a = 2 * math.pi * k / 5
                m.box(ax + math.cos(a) * r * 0.3, r + math.sin(a) * r * 0.3,
                      z + sz * (w * 0.46), r * 0.5, 0.045, 0.02, RIM)
            m.cyl(ax, r, z + sz * (w * 0.46), r * 0.16, 0.03, DARK, seg=8, axis='z')  # hub
            # arch shadow
            m.box(ax, r + r * 0.55, sz * (W / 2 - 0.02), r * 2.1, 0.05, 0.06, DARK)


def body_loft(m, L, W, y0, hb, paint, nose_w=0.90, tail_w=0.92, mid_w=1.0):
    st = [
        (-L / 2,        nose_w, hb * 0.98),
        (-L / 2 + 0.26, 0.985,  hb * 0.94),
        (-L / 2 + 0.95, mid_w,  hb),
        (0.0,           mid_w,  hb),
        (L / 2 - 0.95,  mid_w,  hb),
        (L / 2 - 0.26,  0.985,  hb * 0.94),
        (L / 2,         tail_w, hb * 0.96),
    ]
    secs = []
    for (x, wf, hh) in st:
        ring = rrect(W * wf, hh, min(0.11, hh * 0.22), 4)
        secs.append((x, [(u, y0 + hh / 2 + v) for (u, v) in ring]))
    m.loft(secs, paint)


def greenhouse(m, W, y0, paint, x0=-1.15, x1=1.25, roof=None):
    """Painted cabin shell with dark glass panes set into it, so the roof and
    pillars stay painted in silhouette and the glass reads as glazing."""
    st = [
        (x0,         0.80, 0.09),
        (x0 + 0.42,  0.88, 0.44),
        (x0 + 0.95,  0.90, 0.52),
        (x1 - 0.55,  0.89, 0.51),
        (x1 - 0.18,  0.84, 0.38),
        (x1,         0.76, 0.10),
    ]
    secs = []
    for (x, wf, hh) in st:
        ring = rrect(W * wf, hh, min(0.10, hh * 0.26), 4)
        secs.append((x, [(u, y0 + hh / 2 + v) for (u, v) in ring]))
    m.loft(secs, paint)
    hw = W * 0.90 / 2
    for sz in (-1, 1):
        z = sz * (hw - 0.006)
        for (xa, xb) in ((x0 + 0.50, x0 + 1.14), (x0 + 1.26, x1 - 0.44)):
            m.box((xa + xb) / 2, y0 + 0.27, z, xb - xa, 0.30, 0.05, GLASS)
    wf = W * 0.32

    def hh_at(x):
        for i in range(len(st) - 1):
            xa0, _, ha = st[i]
            xb0, _, hb2 = st[i + 1]
            if x <= xb0:
                t = (x - xa0) / max(1e-6, xb0 - xa0)
                return ha + (hb2 - ha) * max(0.0, min(1.0, t))
        return st[-1][2]

    xa, xb = x0 + 0.03, x0 + 0.40
    m.add([(xa - 0.012, y0 + hh_at(xa) + 0.012, -wf), (xa - 0.012, y0 + hh_at(xa) + 0.012, wf),
           (xb - 0.012, y0 + hh_at(xb) + 0.012, wf), (xb - 0.012, y0 + hh_at(xb) + 0.012, -wf)],
          [(0, 1, 2, 3)], GLASS)
    xa, xb = x1 - 0.40, x1 - 0.03
    m.add([(xa + 0.012, y0 + hh_at(xa) + 0.012, -wf), (xa + 0.012, y0 + hh_at(xa) + 0.012, wf),
           (xb + 0.012, y0 + hh_at(xb) + 0.012, wf), (xb + 0.012, y0 + hh_at(xb) + 0.012, -wf)],
          [(0, 1, 2, 3)], GLASS)


def car(kind='sedan', paint=(0.72, 0.10, 0.10)):
    m = Mesh()
    if kind in ('sedan', 'taxi', 'police'):
        L, W, y0, hb = 4.45, 1.80, 0.40, 0.66
        body_loft(m, L, W, y0, hb, paint)
        greenhouse(m, W, y0 + hb, paint)
        m.box(-L / 2 + 0.03, y0 + 0.22, 0, 0.16, 0.34, W * 0.95, DARK)
        m.box(L / 2 - 0.03, y0 + 0.22, 0, 0.16, 0.34, W * 0.95, DARK)
        m.box(-L / 2 + 0.07, y0 + 0.50, 0, 0.07, 0.18, W * 0.60, DARK)
        m.box(0, y0 + 0.06, W / 2 - 0.03, L * 0.60, 0.12, 0.08, DARK)
        m.box(0, y0 + 0.06, -(W / 2 - 0.03), L * 0.60, 0.12, 0.08, DARK)
        for sz in (-1, 1):
            m.box(-L / 2 + 0.05, y0 + 0.52, sz * W * 0.29, 0.07, 0.17, W * 0.26, HEAD)
            m.box(L / 2 - 0.05, y0 + 0.54, sz * W * 0.29, 0.07, 0.16, W * 0.24, TAIL)
            m.box(-L / 2 + 0.06, y0 + 0.34, sz * W * 0.44, 0.06, 0.09, W * 0.10, INDIC)
            m.box(-L / 2 + 1.48, y0 + hb + 0.34, sz * (W * 0.54), 0.13, 0.10, 0.17, paint)
        wheels(m, L, W, r=0.35, w=0.24)
        if kind == 'taxi':
            m.box(0.10, y0 + hb + 0.52, 0, 0.30, 0.15, 0.60, (1.0, 0.86, 0.10))
            m.box(0.10, y0 + hb + 0.44, 0, 0.34, 0.05, 0.66, DARK)
        if kind == 'police':
            m.box(0.10, y0 + hb + 0.50, 0, 0.26, 0.13, 1.00, (0.85, 0.06, 0.06))
            m.box(0.10, y0 + hb + 0.50, 0.30, 0.27, 0.14, 0.34, (0.15, 0.35, 0.95))
            m.box(0.10, y0 + hb + 0.50, -0.30, 0.27, 0.14, 0.34, (0.15, 0.35, 0.95))
    elif kind == 'hatch':
        L, W, y0, hb = 3.72, 1.72, 0.40, 0.60
        body_loft(m, L, W, y0, hb, paint, nose_w=0.88, tail_w=0.96)
        greenhouse(m, W, y0 + hb, paint, x0=-1.30, x1=0.95)
        m.box(-L / 2 + 0.03, y0 + 0.20, 0, 0.15, 0.30, W * 0.95, DARK)
        m.box(L / 2 - 0.03, y0 + 0.20, 0, 0.15, 0.30, W * 0.95, DARK)
        for sz in (-1, 1):
            m.box(-L / 2 + 0.05, y0 + 0.48, sz * W * 0.29, 0.07, 0.16, W * 0.26, HEAD)
            m.box(L / 2 - 0.05, y0 + 0.52, sz * W * 0.31, 0.07, 0.20, W * 0.22, TAIL)
            m.box(-L / 2 + 1.15, y0 + hb + 0.32, sz * (W * 0.55), 0.12, 0.09, 0.16, paint)
        wheels(m, L, W, r=0.32, w=0.22)
    else:
        L, W = 7.20, 2.30
        y0 = 0.52
        m.box(0, y0 + 0.62, 0, L, 0.95, W * 0.98, paint)
        m.box(-L / 2 + 1.20, y0 + 1.45, 0, 2.30, 1.30, W, paint)
        m.box(-L / 2 + 0.10, y0 + 1.55, 0, 0.10, 0.85, W * 0.84, GLASS)
        for sz in (-1, 1):
            m.box(-L / 2 + 1.15, y0 + 1.50, sz * (W / 2 + 0.01), 1.10, 0.62, 0.05, GLASS)
        m.box(L / 2 - 1.95, y0 + 1.75, 0, 4.20, 1.85, W, (0.90, 0.90, 0.92))
        m.box(L / 2 - 1.95, y0 + 2.70, 0, 4.24, 0.06, W * 1.01, (0.74, 0.75, 0.78))
        m.box(-L / 2 + 0.06, y0 + 0.50, 0, 0.14, 0.42, W * 0.96, DARK)
        m.box(L / 2 - 0.06, y0 + 0.36, 0, 0.14, 0.30, W * 0.96, DARK)
        for sz in (-1, 1):
            m.box(-L / 2 + 0.05, y0 + 0.66, sz * W * 0.31, 0.08, 0.22, W * 0.24, HEAD)
            m.box(L / 2 - 0.06, y0 + 0.52, sz * W * 0.33, 0.08, 0.18, W * 0.20, TAIL)
            m.box(-L / 2 + 1.15, y0 + 1.95, sz * (W * 0.55), 0.15, 0.10, 0.20, paint)
        wheels(m, L, W, r=0.46, w=0.30, axles=[L * 0.33, -L * 0.02, -L * 0.20])
    return m


# ---------------------------------------------------------------- glb export
def export_glb(m, path, name):
    pos = b''.join(struct.pack('<3f', *v) for v in m.pos)
    nrm = b''.join(struct.pack('<3f', *v) for v in m.nrm)
    col = b''.join(struct.pack('<3f', *v) for v in m.col)
    idx = b''.join(struct.pack('<I', i) for i in m.idx)
    blob = b''
    views = []
    for data, target in ((pos, 34962), (nrm, 34962), (col, 34962), (idx, 34963)):
        pad = (-len(blob)) % 4
        blob += b'\x00' * pad
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target})
        blob += data
    pad = (-len(blob)) % 4
    blob += b'\x00' * pad
    n = len(m.pos)
    xs = [v[0] for v in m.pos]; ys = [v[1] for v in m.pos]; zs = [v[2] for v in m.pos]
    gltf = {
        'asset': {'version': '2.0', 'generator': 'sheru parametric car builder'},
        'scene': 0,
        'scenes': [{'nodes': [0], 'name': name}],
        'nodes': [{'mesh': 0, 'name': name}],
        'meshes': [{'name': name, 'primitives': [{
            'attributes': {'POSITION': 0, 'NORMAL': 1, 'COLOR_0': 2},
            'indices': 3, 'material': 0}]}],
        'materials': [{
            'name': 'carPaint',
            'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0.35, 'roughnessFactor': 0.45},
            'doubleSided': False}],
        'accessors': [
            {'bufferView': 0, 'componentType': 5126, 'count': n, 'type': 'VEC3',
             'min': [min(xs), min(ys), min(zs)], 'max': [max(xs), max(ys), max(zs)]},
            {'bufferView': 1, 'componentType': 5126, 'count': n, 'type': 'VEC3'},
            {'bufferView': 2, 'componentType': 5126, 'count': n, 'type': 'VEC3'},
            {'bufferView': 3, 'componentType': 5125, 'count': len(m.idx), 'type': 'SCALAR'},
        ],
        'bufferViews': views,
        'buffers': [{'byteLength': len(blob)}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((-len(js)) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(blob), 0x004E4942) + blob
    with open(path, 'wb') as f:
        f.write(out)
    return len(m.idx) // 3


SPECS = [
    ('car_sedan', dict(kind='sedan', paint=(0.70, 0.10, 0.11))),
    ('car_hatch', dict(kind='hatch', paint=(0.16, 0.30, 0.55))),
    ('car_taxi', dict(kind='taxi', paint=(0.09, 0.09, 0.10))),
    ('car_police', dict(kind='police', paint=(0.92, 0.92, 0.94))),
    ('car_truck', dict(kind='truck', paint=(0.20, 0.34, 0.55))),
]

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'out'
    os.makedirs(out, exist_ok=True)
    for name, kw in SPECS:
        m = car(**kw)
        tris = export_glb(m, os.path.join(out, name + '.glb'), name)
        print('%-12s %5d verts %5d tris  %.1f KB' % (
            name, len(m.pos), tris, os.path.getsize(os.path.join(out, name + '.glb')) / 1024))
