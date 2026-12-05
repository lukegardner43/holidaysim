"""Clothes, face paint, hair and texture baking for the family builder (all in the re-posed bind space, metres)."""
import math, numpy as np

def hexrgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0

def vertex_normals(V, F):
    N = np.zeros_like(V)
    for f in F:
        a, b, c = V[f[0]], V[f[1]], V[f[2]]; n = np.cross(b - a, c - a)
        for i in f: N[i] += n
    l = np.linalg.norm(N, axis=1); l[l == 0] = 1; return N / l[:, None]

def masks(spec, V, W, J, joints_idx):
    """per-vertex coverage 0..1 for top, bottom, shoe, sock (body verts)."""
    n = len(V); dom = np.argmax(W, 1); jn = lambda k: joints_idx[k]
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    yH, yN = J['hips'][1], J['neck'][1]; tl = yN - yH; yWaist = yH + 0.17 * tl
    top = np.zeros(n); bot = np.zeros(n); shoe = np.zeros(n); sock = np.zeros(n)
    torso = np.isin(dom, [jn('spine'), jn('hips')]); neckish = torso | (dom == jn('neck'))
    t = spec.get('top'); b = spec.get('bottom')
    if t:
        tt = t['type']; sleeve = tt in ('tee', 'polo') or t.get('sleeves')
        # a round neckline: deepest at the front, shallow at the sides and back, open to the shoulders
        nz = J['neck'][2]; ph = np.arctan2(x, z - nz); rr = np.hypot(x, z - nz); cf = np.maximum(np.cos(ph), 0) ** 2; cb = np.maximum(-np.cos(ph), 0) ** 2
        df, db = {'tee': (0.042, 0.012), 'polo': (0.03, 0.008), 'tank': (0.1, 0.05), 'dress': (0.085, 0.04)}.get(tt, (0.05, 0.015))
        hN = yN - 0.006 - df * cf - db * cb; rN = 0.14 * tl
        body_cov = neckish & (y > yWaist - 0.02) & ((y < hN) | ((rr > rN) & (dom != jn('neck'))))
        if tt in ('tank', 'dress') and not sleeve:
            arm_w = W[:, jn('lSh')] + W[:, jn('rSh')]
            hole = (np.abs(x) > J['lSh'][0] * 0.7) & (y > J['lSh'][1] - 0.13)
            body_cov = neckish & (y > yWaist - 0.02) & (arm_w < 0.3) & ~hole & (y < hN)
        top[body_cov] = 1
        if sleeve:
            for s in 'lr':
                Sh, El = J[s + 'Sh'], J[s + 'El']; ta = (Sh[1] - y) / (Sh[1] - El[1])
                top[(dom == jn(s + 'Sh')) & (ta < (0.62 if tt == 'dress' else 0.5))] = 1
        if tt == 'dress': top[torso & (y <= yWaist)] = 1          # under the skirt
    if b:
        th = J['lHip'][1] - J['lKn'][1]
        legs = np.isin(dom, [jn('lHip'), jn('rHip')]); shins = np.isin(dom, [jn('lKn'), jn('rKn')])
        cov = (torso & (y <= yWaist + 0.005)) | (legs & (y > J['lKn'][1] + (0.5 if b['type'] == 'shorts' else -1) * th))
        if b['type'] == 'trousers': cov = cov | shins
        bot[cov] = 1; top[cov & (top > 0)] = 0 if b else top[cov & (top > 0)]
    s = spec.get('shoes', {'type': 'bare'}); feet = np.isin(dom, [jn('lAn'), jn('rAn')])
    ya = J['lAn'][1]
    if s['type'] == 'trainer': shoe[feet & (y < ya + 0.035)] = 1
    elif s['type'] == 'flat': shoe[feet & (y < ya - 0.012)] = 1
    if spec.get('socks'): sock[(feet | np.isin(dom, [jn('lKn'), jn('rKn')])) & (y < ya + 0.11) & (shoe < 0.5)] = 1
    return top, bot, shoe, sock

# ---------- 3D patterns (bind-space position → pattern mask) ----------
def _hash(a, b): return np.mod(np.sin(a * 127.1 + b * 311.7) * 43758.5453, 1.0)
def pattern(kind, P):
    if kind is None: return np.zeros(len(P))
    u = np.arctan2(P[:, 0], P[:, 2]) * 0.13; v = P[:, 1]
    if kind == 'dots':
        g = 0.042; vv = v / g; row = np.floor(vv); uu = u / g + 0.5 * np.mod(row, 2)
        d = np.hypot(uu - np.floor(uu) - 0.5, vv - row - 0.5) * g; return (d < 0.0085).astype(float)
    if kind == 'stripes': return (np.mod(v / 0.028, 1.0) < 0.42).astype(float)
    cell = 0.05 if kind == 'floral' else 0.085; pr = 0.009 if kind == 'floral' else 0.016
    cu, cv = np.floor(u / cell), np.floor(v / cell); ox = 0.25 + 0.5 * _hash(cu, cv); oy = 0.25 + 0.5 * _hash(cv + 3.1, cu)
    du = (u / cell - cu - ox) * cell; dv = (v / cell - cv - oy) * cell; r = np.hypot(du, dv); a = np.arctan2(dv, du) + _hash(cu, cv + 7) * 6
    petal = r < pr * (1.0 + 0.55 * np.cos(5 * a)); centre = r < pr * 0.32
    out = petal.astype(float); out[centre] = 2.0
    if kind == 'hibiscus':
        lu = du + cell * 0.32; lv = dv - cell * 0.18; leaf = ((lu / (pr * 1.3)) ** 2 + (lv / (pr * 0.55)) ** 2 < 1) & ~petal
        out[leaf] = 3.0
    return out

def _ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def _mix(col, c, a): return col * (1 - a[:, None]) + np.asarray(c) * a[:, None] if np.ndim(c) == 1 else col * (1 - a[:, None]) + c * a[:, None]

def hair_strands(P, crown, scale=1.0):
    """brightness of combed strands radiating from the crown (bind-space positions)."""
    dx, dz = P[:, 0] - crown[0], P[:, 2] - crown[2]; ang = np.arctan2(dx, dz); rad = np.hypot(dx, dz) + (crown[1] - P[:, 1]) * 0.5
    s1 = np.sin(ang * 150 * scale + 5 * np.sin(rad * 80)); s2 = np.sin(ang * 430 * scale + rad * 260); s3 = np.sin(ang * 23 + rad * 40)
    return 0.86 + 0.07 * s1 + 0.05 * s2 + 0.05 * s3

def face_paint(spec, P, col, face):
    """brows, lash lines, lips, mouth, cheeks, moustache, hair on the scalp: all soft-edged, from bind-space positions."""
    E = face['eyes']; mouth = face['mouth']; hair = hexrgb(spec['hair']); skin = hexrgb(spec['skin'])
    k = (face['top'] - (E[0][1] + E[1][1]) / 2) / 0.115
    for s, ec in ((1, E[0]), (-1, E[1])):
        fwd = _ss(ec[2] - 0.02, ec[2] - 0.008, P[:, 2])
        # brow: thick at the inner end, arched, tapering to the tail, made of slanted hairs
        dx = (P[:, 0] - ec[0]) * s / k; t = np.clip((dx + 0.014) / 0.046, 0, 1)
        cy = ec[1] + (0.0215 + 0.0062 * np.sin(np.pi * t ** 0.85) - 0.003 * t) * k
        th = (0.0047 - 0.0029 * t) * k; dy = P[:, 1] - cy
        a = _ss(th + 0.0011, th - 0.0006, np.abs(dy)) * _ss(-0.016, -0.012, dx) * _ss(0.034, 0.029, dx) * fwd
        hairs = 0.72 + 0.28 * np.sin((dx * 0.55 + dy * 1.0) * 2600 + np.sin(dx * 900) * 2)
        col = _mix(col, hexrgb(spec['brows']), np.clip(a * hairs * 0.95, 0, 1))
        # lash line along the upper lid and a faint one under the eye
        ld = (P[:, 0] - ec[0]) * s; lt = ld / 0.0175
        ly = P[:, 1] - (ec[1] + (0.0052 - 0.0046 * lt ** 2) * k)
        a = _ss(0.0013, 0.0005, np.abs(ly)) * _ss(1.02, 0.85, np.abs(lt)) * _ss(ec[2] + 0.002, ec[2] + 0.006, P[:, 2])
        col = _mix(col, np.array([0.07, 0.05, 0.045]), a * 0.9)
        ly2 = P[:, 1] - (ec[1] - (0.0062 - 0.004 * lt ** 2) * k)
        a2 = _ss(0.0012, 0.0004, np.abs(ly2)) * _ss(0.95, 0.6, np.abs(lt)) * _ss(ec[2] + 0.002, ec[2] + 0.006, P[:, 2])
        col = _mix(col, col * 0.72, a2 * 0.6)
        if spec.get('cheeks'):
            bl = np.exp(-(((P[:, 0] - (ec[0] + 0.008 * s)) / 0.018) ** 2 + ((P[:, 1] - (ec[1] - 0.034 * k)) / 0.013) ** 2)) * fwd
            col = _mix(col, np.array([0.93, 0.52, 0.5]), 0.3 * bl)
    # lips: a cupid's-bow upper lip and a fuller lower lip
    lx = P[:, 0] / (0.026 * k); front = _ss(mouth[2] - 0.016, mouth[2] - 0.008, P[:, 2])
    up = (mouth[1] + (0.0075 - 0.0018 * np.cos(lx * np.pi * 2.2) * (np.abs(lx) < 0.45)) * k * np.clip(1 - lx ** 2, 0, 1) ** 0.5)
    lo = (mouth[1] - 0.0095 * k * np.clip(1 - lx ** 2, 0, 1) ** 0.6)
    inside = np.minimum(up - P[:, 1], P[:, 1] - lo)
    a = _ss(-0.0012, 0.0008, inside) * (np.abs(lx) < 1) * front
    col = _mix(col, col * 0.5 + hexrgb(spec['lips']) * 0.55, a * 0.85)
    # the mouth's inside: dark and red
    deep = (np.abs(P[:, 0]) < 0.026 * k) & (np.abs(P[:, 1] - mouth[1]) < 0.013 * k) & (P[:, 2] < mouth[2] - 0.01) & (P[:, 2] > mouth[2] - 0.04)
    col[deep] = [0.32, 0.12, 0.11]
    if spec.get('moustache'):
        mx = np.abs(P[:, 0]) / 0.03; my0 = mouth[1] + 0.0075; my1 = mouth[1] + 0.019 - np.abs(P[:, 0]) * 0.12
        a = _ss(1.05, 0.9, mx) * _ss(my0 - 0.001, my0 + 0.0015, P[:, 1]) * _ss(my1 + 0.001, my1 - 0.0015, P[:, 1]) * front
        st = 0.8 + 0.2 * np.sin(P[:, 0] * 2400 + P[:, 1] * 900)
        col = _mix(col, hair[None, :] * st[:, None] * 0.95, a)
    # hair on the scalp
    crown = np.array([0.0, face['top'], face['centre'][2] - 0.025])
    ah = face['hair_alpha'](P)
    if ah.any():
        hc = hair[None, :] * ((1.1 if hair @ [0.3, 0.59, 0.11] > 0.45 else 0.82) * hair_strands(P, crown))[:, None]   # the scalp under the cards
        if spec['style'] == 'curly':
            lump = 0.5 + 0.5 * np.sin(P[:, 0] * 190 + 1.3) * np.sin(P[:, 1] * 175) * np.sin(P[:, 2] * 205 + 0.4)
            wig = np.sin(P[:, 0] * 900 + np.sin(P[:, 1] * 700) * 3) * np.sin(P[:, 1] * 850 + np.sin(P[:, 2] * 600) * 3)
            hc = hair[None, :] * (0.68 + 0.3 * lump + 0.07 * wig)[:, None]
        col = _mix(col, hc, ah)
    return col

def bake(spec, V, UV, tris, tri_uv, region, M, face, size=1024, ss=2, rig=None):
    """rasterise triangles into a size² sRGB texture (ss² samples per texel); colour from each sample's bind-space position."""
    acc = np.zeros((size * size, 3)); cnt = np.zeros(size * size)
    skin = hexrgb(spec['skin'])
    top = spec.get('top') or {}; bot = spec.get('bottom') or {}; shoes = spec.get('shoes', {'type': 'bare'})
    E = face['eyes']; head_y = min(e[1] for e in E) - 0.16
    off = (np.arange(ss) + 0.5) / ss
    for ti in range(len(tris)):
        tv = tris[ti]; tu = tri_uv[ti]
        p = UV[tu] * size
        x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int)
        x0 = max(x0, 0); y0 = max(y0, 0); x1 = min(x1, size - 1); y1 = min(y1, size - 1)
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid((np.arange(x0, x1 + 1)[:, None] + off[None, :]).ravel(), (np.arange(y0, y1 + 1)[:, None] + off[None, :]).ravel())
        a, b, c = p
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12: continue
        l0 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        l1 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        l2 = 1 - l0 - l1; e = -0.03
        inside = (l0 >= e) & (l1 >= e) & (l2 >= e)
        if not inside.any(): continue
        L = np.clip(np.stack([l0[inside], l1[inside], l2[inside]], 1), 0, 1); L /= L.sum(1)[:, None]
        P = L @ V[tv]; Mk = L @ M[tv]
        rg = region[tv[0]]
        col = np.tile(skin, (len(P), 1))
        if rg == 'teeth': col = np.tile([0.93, 0.91, 0.84], (len(P), 1))
        else:
            if P[:, 1].max() > head_y: col = face_paint(spec, P, col, face)
            # clothes
            if rig is not None:                                      # clothes edges per sample, not per vertex
                Vr, Wr, Jr, jx = rig; cm = masks(spec, L @ Vr[tv], L @ Wr[tv], Jr, jx)
                tp, bp, sh, so = (cm[0] > 0.5), (cm[1] > 0.5), (cm[2] > 0.5), (cm[3] > 0.5)
            else:
                tp = Mk[:, 0] > 0.5; bp = Mk[:, 1] > 0.5; sh = Mk[:, 2] > 0.5; so = Mk[:, 3] > 0.5
            if top and tp.any():
                tc = np.tile(hexrgb(top['col']), (len(P), 1)); pt = pattern(top.get('pat'), P)
                if top.get('pat'): tc[pt >= 1] = hexrgb(top['pat2']); tc[pt == 2] = [0.98, 0.82, 0.3]
                col[tp] = tc[tp]
            if bot and bp.any():
                bc = np.tile(hexrgb(bot['col']), (len(P), 1)); pb = pattern(bot.get('pat'), P)
                if bot.get('pat'): bc[pb >= 1] = hexrgb(bot['pat2']); bc[pb == 2] = [0.95, 0.75, 0.3]; bc[pb == 3] = [0.25, 0.5, 0.25]
                col[bp] = bc[bp]
            if spec.get('socks'): col[so] = hexrgb(spec['socks'])
            if shoes['type'] != 'bare':
                scol = hexrgb(shoes.get('col', 0x333333)); ya = face['ankleY']; zA = face['ankleZ']
                sole = P[:, 1] < 0.012
                if shoes['type'] == 'sandal':
                    strap = (P[:, 1] < ya - 0.008) & ((np.abs(P[:, 2] - (zA + 0.05)) < 0.011) | (np.abs(P[:, 2] - (zA + 0.11)) < 0.009))
                    col[sole | strap] = scol
                elif shoes['type'] == 'slider':
                    band = (P[:, 1] < ya - 0.004) & (P[:, 2] > zA + 0.025) & (P[:, 2] < zA + 0.1); col[sole | band] = scol
                else:
                    col[sh | sole] = scol
                    if shoes['type'] == 'trainer': col[P[:, 1] < 0.022] = [0.9, 0.9, 0.88]
            # baked crease occlusion
            col = col * (1 - 0.42 * Mk[:, 4:5])
        idx = (gy[inside]).astype(int) * size + (gx[inside]).astype(int)
        np.add.at(acc, idx, np.clip(col, 0, 1)); np.add.at(cnt, idx, 1)
    cov = (cnt > 0).reshape(size, size); img = (acc / np.maximum(cnt, 1)[:, None]).reshape(size, size, 3)
    # dilate a few texels so mip levels don't pull in black
    for _ in range(6):
        sh = [np.roll(img, k, a) for a in (0, 1) for k in (1, -1)]; sc = [np.roll(cov, k, a) for a in (0, 1) for k in (1, -1)]
        acc2 = np.zeros_like(img); cn = np.zeros(cov.shape)
        for i_, c_ in zip(sh, sc): acc2 += i_ * c_[..., None]; cn += c_
        fill = (~cov) & (cn > 0); img[fill] = acc2[fill] / cn[fill][:, None]; cov = cov | fill
    return img

def paint_eye(img, spec, disc):
    """the shared eye disc: azimuthal map of the eyeball (centre = looking straight ahead)."""
    size = img.shape[0]; cu, cv, R = disc
    x0, x1 = int((cu - R * 1.08) * size), int((cu + R * 1.08) * size) + 1; y0, y1 = int((cv - R * 1.08) * size), int((cv + R * 1.08) * size) + 1
    yy, xx = np.mgrid[y0:y1, x0:x1]; u = (xx + 0.5) / size - cu; v = (yy + 0.5) / size - cv
    rho = np.clip(np.hypot(u, v) / R, 0, 1); th = 180 * rho ** (1 / 0.6); ph = np.arctan2(v, u)
    iris = hexrgb(spec['iris'])
    sclera = np.array([0.93, 0.9, 0.86]) * (1 - 0.18 * _ss(40, 85, th))[..., None] + np.array([0.06, -0.02, -0.02]) * _ss(55, 90, th)[..., None]
    fib = 0.8 + 0.16 * np.sin(ph * 41 + np.sin(ph * 7) * 2) + 0.08 * np.sin(ph * 97)
    ic = iris[None, None, :] * (fib * (0.78 + 0.5 * _ss(19, 9, th)))[..., None]          # lighter collarette round the pupil
    ic = ic * (1 - 0.55 * _ss(16, 21, th))[..., None]                                     # dark limbal ring
    col = np.where((th < 21)[..., None], ic, sclera)
    a = _ss(21.5, 20, th); col = col * (1 - a[..., None]) + ic * a[..., None]
    pa = _ss(8.2, 7, th); col = col * (1 - pa[..., None]) + np.array([0.02, 0.018, 0.016]) * pa[..., None]
    # a catchlight up and to one side
    cl = np.exp(-((u / R - 0.11 * np.cos(2.3)) ** 2 + (v / R - 0.11 * np.sin(2.3)) ** 2) / (2 * 0.022 ** 2))
    col = col + (1 - col) * (0.85 * cl)[..., None]
    img[y0:y1, x0:x1] = np.clip(col, 0, 1)

def paint_hair(img, spec, rect):
    """a swatch of strands running along v, for ponytails, long hair and tufts; plus a scrunchie dot."""
    size = img.shape[0]; u0, v0, u1, v1 = rect
    x0, x1, y0, y1 = int(u0 * size) - 3, int(u1 * size) + 3, int(v0 * size) - 3, int(v1 * size) + 3
    yy, xx = np.mgrid[y0:y1, x0:x1]; u = (xx - x0) / (x1 - x0); v = (yy - y0) / (y1 - y0)
    b = 0.85 + 0.08 * np.sin(u * 2 * np.pi * 23 + np.sin(v * 9) * 1.5) + 0.06 * np.sin(u * 2 * np.pi * 61 + v * 4) + 0.05 * np.sin(u * 2 * np.pi * 7)
    b = b * (0.88 + 0.12 * v)
    img[y0:y1, x0:x1] = np.clip(hexrgb(spec['hair'])[None, None, :] * b[..., None], 0, 1)
    sx, sy = int(0.75 * size), int(0.88 * size); img[sy - 3:sy + 4, sx - 3:sx + 4] = hexrgb(0xe0654f)

def pattern_tex(kind, col, col2, size=256):
    """tileable pattern for a skirt (cylindrical UVs)."""
    img = np.tile(hexrgb(col), (size, size, 1)).astype(float)
    if not kind: return img
    yy, xx = np.mgrid[0:size, 0:size] / size
    P = np.stack([np.sin(xx * 2 * np.pi) * 0.0, yy * 0.21, xx * 0.0], -1).reshape(-1, 3)
    # reuse the 3D patterns with u = x, v = y over one tile
    u = (xx * 0.21).reshape(-1); v = (yy * 0.21).reshape(-1)
    P = np.stack([np.sin(u / 0.13) * 1.0, v, np.cos(u / 0.13) * 1.0], 1)
    pt = pattern(kind, P).reshape(size, size)
    img[pt >= 1] = hexrgb(col2); img[pt == 2] = [0.98, 0.82, 0.3]
    return img
