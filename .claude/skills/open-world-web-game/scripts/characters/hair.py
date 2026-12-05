"""Hair cards for the family builder: strands grown over the head (and down the back for long hair), each one a thin
ribbon textured with a clump of strands (RGBA atlas, 4 variants). The ribbons lie on the hair surface and use its
outward normal for shading, so the hair reads as one soft volume with real strands at the edges.
All in the re-posed bind space, metres, Y up, the figure facing +z."""
import math, numpy as np

def hexrgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0

# ------------------------------------------------------------------ strand texture
def strand_texture(col, curly=False, W=256, H=512, cols=4, seed=7):
    """RGBA, `cols` columns of strand clumps; roots at the top (v=1), tips towards v=0 with alpha fading out."""
    rng = np.random.default_rng(seed); base = hexrgb(col); light = base @ [0.3, 0.59, 0.11] > 0.45   # blonde / grey: even strands
    A = np.zeros((H, W)); C = np.zeros((H, W, 3)); Wt = np.zeros((H, W))
    rows = np.arange(H); cw = W // cols
    for c in range(cols):
        n = 80 if c < 3 else 52                                    # the last column is sparser (wispy edges)
        for s in range(n):
            x0 = c * cw + 3 + rng.random() * (cw - 6); Lf = 0.55 + 0.45 * rng.random() ** 0.6
            amp = (2.5 + 3 * rng.random()) if curly else (0.4 + 1.6 * rng.random()); fq = (14 + 10 * rng.random()) if curly else (2 + 3 * rng.random())
            ph = rng.random() * 6.28; b = (0.93 + 0.1 * rng.random()) if light else (0.84 + 0.26 * rng.random())
            t = 1 - rows / H                                        # 0 at root row (top) … 1 at the bottom
            y = H - 1 - rows                                        # draw from the top row down
            xs = x0 + amp * np.sin(t * fq + ph) + (rng.random() - 0.5) * 3 * t
            t0 = 0.2 * rng.random() ** 1.5                              # strands start at uneven heights (no straight root line)
            tip = np.clip((Lf - t) / 0.18, 0, 1) * np.clip((t - t0) / 0.07, 0, 1)
            a = (0.75 if light else 0.62) * tip * (t <= Lf)
            for dx in (-1, 0, 1):
                xi = np.floor(xs).astype(int) + dx; w = np.clip(1 - np.abs(xs - (xi + 0.5)) / 0.95, 0, 1) * a
                ok = (xi >= c * cw) & (xi < (c + 1) * cw)
                yy, xx, ww = y[ok], xi[ok], w[ok]
                A[yy, xx] = 1 - (1 - A[yy, xx]) * (1 - ww)
                shade = (b * ((0.92 if light else 0.78) + (0.08 if light else 0.22) * np.clip(t[ok] * 3, 0, 1)))  # roots a touch darker
                C[yy, xx] += base[None, :] * shade[:, None] * ww[:, None]; Wt[yy, xx] += ww
    rgb = np.where(Wt[..., None] > 0, C / np.maximum(Wt, 1e-6)[..., None], base[None, None, :] * (0.97 if light else 0.85))
    img = np.concatenate([np.clip(rgb, 0, 1), np.clip(A * 1.1, 0, 1)[..., None]], 2)
    return img[::-1].copy()        # row 0 = v 0 (Blender's pixel order)

def col_uv(c, u, v, cols=4):
    """u, v in 0..1 within texture column c → atlas UV (small margin so mip levels don't bleed)."""
    return ((c + 0.04 + 0.92 * u) / cols, 0.01 + 0.98 * v)

# ------------------------------------------------------------------ the head as a radius over directions
class Envelope:
    """outer surface of the head (hair base included) as radius R(theta, phi) about a centre."""
    def __init__(self, P, centre, nt=36, nphi=72):
        self.c = np.asarray(centre, float); self.nt, self.nphi = nt, nphi
        d = P - self.c; r = np.linalg.norm(d, axis=1); th = np.arccos(np.clip(d[:, 1] / np.maximum(r, 1e-9), -1, 1)); ph = np.arctan2(d[:, 0], d[:, 2])
        it = np.clip((th / math.pi * nt).astype(int), 0, nt - 1); ip = np.clip(((ph + math.pi) / (2 * math.pi) * nphi).astype(int), 0, nphi - 1)
        G = np.zeros((nt, nphi)); np.maximum.at(G, (it, ip), r)
        for _ in range(40):                                        # fill empty cells from their neighbours
            z = G == 0
            if not z.any(): break
            Gp = np.pad(G, ((1, 1), (0, 0)), mode='edge'); nb = np.stack([Gp[:-2], Gp[2:], np.roll(G, 1, 1), np.roll(G, -1, 1)])
            G[z] = nb.max(0)[z]
        self.G = (G + np.roll(G, 1, 1) + np.roll(G, -1, 1) + 2 * G) / 5          # soften
    def radius(self, d):
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        th = np.arccos(np.clip(d[..., 1], -1, 1)); ph = np.arctan2(d[..., 0], d[..., 2])
        ft = np.clip(th / math.pi * self.nt - 0.5, 0, self.nt - 1.001); fp = (ph + math.pi) / (2 * math.pi) * self.nphi - 0.5
        i0 = np.floor(ft).astype(int); j0 = np.floor(fp).astype(int); a = ft - i0; b = fp - j0
        g = lambda i, j: self.G[np.clip(i, 0, self.nt - 1), j % self.nphi]
        return (g(i0, j0) * (1 - a) * (1 - b) + g(i0 + 1, j0) * a * (1 - b) + g(i0, j0 + 1) * (1 - a) * b + g(i0 + 1, j0 + 1) * a * b)
    def normal(self, p):
        d = p - self.c; return d / np.linalg.norm(d)
    def push(self, p, off):
        d = p - self.c; n = np.linalg.norm(d); R = self.radius(d) + off
        return self.c + d / n * max(n, R) if n < R else p
    def onto(self, p, off):
        d = p - self.c; return self.c + d / np.linalg.norm(d) * (self.radius(d) + off)

# ------------------------------------------------------------------ cards
class Cards:
    def __init__(self): self.V, self.N, self.UV, self.F, self.J, self.R = [], [], [], [], [], []
    def ribbon(self, pts, nrm, width, col, joint, taper=0.55, flip=False):
        """a strip along pts (≥2) lying across the surface normals nrm; one texture column, root at v=1."""
        P = np.asarray(pts, float); Nn = np.asarray(nrm, float); n = len(P)
        if n < 2: return
        T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
        B = np.cross(Nn, T); B /= np.maximum(np.linalg.norm(B, axis=1), 1e-9)[:, None]
        o = len(self.V); self.R.append((o, n)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; L = L / max(L[-1], 1e-9)
        for i in range(n):
            w = width * (1 - taper * L[i] ** 1.5) * 0.5
            for s in (-1, 1):
                self.V.append(P[i] + B[i] * w * s); self.N.append(Nn[i]); self.UV.append(col_uv(col, 0.5 + 0.5 * s * (-1 if flip else 1), 1 - L[i])); self.J.append(joint(P[i]) if callable(joint) else joint)
        for i in range(n - 1):
            a = o + 2 * i; self.F.append([a, a + 2, a + 3, a + 1])          # wound to face out along the normals

def tangent_step(env, p, d, step, off):
    n = env.normal(p); d = d - n * np.dot(d, n); l = np.linalg.norm(d)
    if l < 1e-9: return None
    return env.onto(p + d / l * step, off)

def scalp_roots(Vs, F, dist, count, rng, min_d=0.003):
    """random points inside the hairline, spread by area over the given faces (Vs = surface positions)."""
    tris = []
    for f in F:
        for k in range(1, len(f) - 1): tris.append((f[0], f[k], f[k + 1]))
    tris = np.array(tris); a, b, c = Vs[tris[:, 0]], Vs[tris[:, 1]], Vs[tris[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    cen = (a + b + c) / 3; ok = dist(cen) > min_d; tris, area = tris[ok], area[ok]
    pick = rng.choice(len(tris), size=count, p=area / area.sum()); r1, r2 = rng.random(count), rng.random(count)
    s = np.sqrt(r1); w = np.stack([1 - s, s * (1 - r2), s * r2], 1)
    return np.einsum('ij,ijk->ik', w, Vs[tris[pick]])

def grow(spec, Vs, F, scalp_f, dist, centre, top_y, Ey, k, jidx, J, extra=None, seed=11):
    """all the cards for a person: returns V, N, UV, faces, per-vertex joint weight rows (len(GAME_JOINTS))."""
    import mh
    st = spec['style']; rng = np.random.default_rng(seed)
    hv = np.unique(np.concatenate([F[i] for i in scalp_f]))
    env = Envelope(Vs[hv], centre)
    crown = np.array([0.0, top_y, centre[2] - 0.03 * k])
    C = Cards(); head = jidx['head']
    def jw(j): return j
    if st in ('short', 'tuft', 'bald', 'curly'):
        n_roots, L, wid, offs = {'short': (1100, 0.05, 0.016, (0.001, 0.0065)), 'tuft': (760, 0.03, 0.0085, (0.0005, 0.0035)),
                                 'bald': (520, 0.032, 0.009, (0.0005, 0.004)), 'curly': (760, 0.028, 0.012, (0.002, 0.011))}[st]
        R = scalp_roots(Vs, [F[i] for i in scalp_f], dist, n_roots, rng)
        for r in R:
            off = offs[0] + (offs[1] - offs[0]) * rng.random() ** 0.8; p = env.onto(r, off); pts = [p]; nr = [env.normal(p)]
            ln = L * k * (0.6 + 0.6 * rng.random()); nseg = 6 if st != 'curly' else 8; stp = ln / nseg
            if st == 'curly':
                n0 = env.normal(p); t0 = np.cross(n0, rng.normal(size=3)); t0 /= np.linalg.norm(t0); b0 = np.cross(n0, t0); w = 2 * math.pi * (0.8 + 0.5 * rng.random())
            for i in range(nseg):
                q = pts[-1]
                if st == 'curly':
                    a_ = w * (i + 1) / nseg; d = math.cos(a_) * t0 + math.sin(a_) * b0
                    o2 = off + 0.005 * k * math.sin(math.pi * (i + 1) / nseg)
                else:
                    d = q - crown; d[1] *= 0.6                         # flows out from the crown whorl
                    d = d - np.array([0, 0.25 * np.linalg.norm(d), 0])   # and a little downward
                    o2 = off * (1 - 0.3 * (i + 1) / nseg)
                    if st == 'bald': d = d + np.array([0, -0.5, -0.2]) * np.linalg.norm(d)
                nq = tangent_step(env, q, d, stp, o2)
                if nq is None or dist(nq[None])[0] < 0.002: break      # stop at the hairline
                pts.append(nq); nr.append(env.normal(nq))
            if len(pts) >= 3: C.ribbon(pts, nr, wid * k * (0.8 + 0.4 * rng.random()), rng.integers(0, 4), head)
    if st == 'ponytail':
        A = extra['anchor']
        R = scalp_roots(Vs, [F[i] for i in scalp_f], dist, 700, rng)
        for r in R:
            off = 0.0008 + 0.004 * rng.random(); p = env.onto(r, off); pts = [p]; nr = [env.normal(p)]
            over = np.array([0.0, top_y + 0.01 * k, A[2] + 0.02 * k])         # front hair goes up over the top first
            for i in range(16):
                q = pts[-1]; wf = min(1.0, max(0.0, (q[2] - (A[2] + 0.05 * k)) / (0.06 * k)))
                d = wf * (over - q) / max(np.linalg.norm(over - q), 1e-6) + (1 - wf) * (A - q) / max(np.linalg.norm(A - q), 1e-6)
                if np.linalg.norm(A - q) < 0.016 * k: break
                nq = tangent_step(env, q, d, 0.012 * k, off * 0.8)
                if nq is None or dist(nq[None])[0] < 0.0015: break
                pts.append(nq); nr.append(env.normal(nq))
            if len(pts) >= 3: C.ribbon(pts, nr, 0.017 * k, rng.integers(0, 3), head, taper=0.3)
        # the tail: a bundle of ribbons round the tail's axis, bound to the pony joint
        path = np.array(extra['path']); pj = jidx['pony']
        for s in range(46):
            ang = rng.random() * 2 * math.pi; rad0 = (0.004 + 0.016 * rng.random()) * k; lf = 0.7 + 0.3 * rng.random()
            pts, nr = [], []
            for i in range(9):
                t = i / 8 * lf; seg = t * (len(path) - 1); i0 = min(int(seg), len(path) - 2); f = seg - i0
                c = path[i0] * (1 - f) + path[i0 + 1] * f; dd = path[i0 + 1] - path[i0]; dd /= np.linalg.norm(dd)
                a = np.cross(dd, [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(dd, a)
                rad = rad0 * (1.0 + 0.35 * math.sin(math.pi * t)) * (1 - 0.55 * t) + 0.003 * k
                radial = a * math.cos(ang + 0.6 * t) + b * math.sin(ang + 0.6 * t)
                pts.append(c + radial * rad); nr.append(radial)
            C.ribbon(pts, nr, 0.022 * k, rng.integers(0, 4), pj, taper=0.7)
    if st == 'long':
        cyl = extra['cyl']                                          # (radius(phi, y), yEnd(phi)) of the hanging sheet
        R = scalp_roots(Vs, [F[i] for i in scalp_f], dist, 760, rng)
        for r in R:
            off = 0.001 + 0.006 * rng.random(); p = env.onto(r, off); pts = [p]; nr = [env.normal(p)]
            side = 1.0 if p[0] >= 0 else -1.0; ph = math.atan2(p[0] - centre[0], p[2] - centre[2]); yEnd = cyl.yend(ph) - 0.03 * rng.random()
            for i in range(40):
                q = pts[-1]
                if q[1] > Ey - 0.01:                                 # over the head: away from the parting, then down
                    d = np.array([side * 0.6, -1.0, -0.15]); nq = tangent_step(env, q, d, 0.014 * k, off)
                    if nq is None: break
                    nn = env.normal(nq)
                else:                                                # below: straight down, outside the sheet
                    phq = math.atan2(q[0] - centre[0], q[2] - centre[2]); y2 = q[1] - 0.016 * k
                    rp = math.hypot(q[0] - centre[0], q[2] - centre[2]); rr = cyl.radius(phq, y2) + 0.002 + off
                    rr = rp + min(max(rr - rp, -0.003 * k), 0.005 * k)       # ease onto the sheet, no sudden jumps
                    nq = np.array([centre[0] + math.sin(phq) * rr, y2, centre[2] + math.cos(phq) * rr]); nn = np.array([math.sin(phq), 0.0, math.cos(phq)])
                if nq[1] < yEnd: break
                pts.append(nq); nr.append(nn)
            if len(pts) >= 3:
                neck = J['neck'][1]
                def jfun(pp, neck=neck): kk = min(1, max(0, (neck + 0.03 * k - pp[1]) / (0.12 * k))); return ('blend', kk)
                C.ribbon(pts, nr, 0.03 * k, rng.integers(0, 4), jfun, taper=0.35)
    # per-vertex joint weights
    Wt = np.zeros((len(C.V), len(mh.GAME_JOINTS)))
    for i, j in enumerate(C.J):
        if isinstance(j, tuple): Wt[i, jidx['head']] = 1 - j[1]; Wt[i, jidx['spine']] = j[1]
        else: Wt[i, j] = 1
    return np.array(C.V), np.array(C.N), np.array(C.UV), C.F, Wt, C.R

def lod(V, N, UV, W, R, keep=3, widen=1.75, step=2):
    """a light set of cards for the middle distance: every `keep`-th ribbon, `widen`ed, with every `step`-th point
    along it (always the tip). Same texture and weights; returns V, N, UV, faces, W like grow()."""
    oV, oN, oUV, oW, oF = [], [], [], [], []
    for r, (o, n) in enumerate(R):
        if r % keep: continue
        ids = list(range(0, n, step)); ids = ids if ids[-1] == n - 1 else ids + [n - 1]
        if len(ids) < 2: continue
        b = len(oV)
        for i in ids:
            a0, a1 = o + 2 * i, o + 2 * i + 1; m = (V[a0] + V[a1]) / 2; h = (V[a1] - V[a0]) / 2 * widen
            for a, sg in ((a0, -1), (a1, 1)):
                oV.append(m + h * sg); oN.append(N[a]); oUV.append(UV[a]); oW.append(W[a])
        for i in range(len(ids) - 1):
            q = b + 2 * i; oF.append([q, q + 2, q + 3, q + 1])
    return np.array(oV), np.array(oN), np.array(oUV), oF, np.array(oW)
