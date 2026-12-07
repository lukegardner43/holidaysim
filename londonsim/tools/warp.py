#!/usr/bin/env python3
"""Smooth "rubber-sheet" warp of real London into a compact GTA-style map, with no cuts.

  python3 warp.py tools/warp_v3.json data/warp_v3.npz [preview.png]

Instead of cutting rectangles out and sliding them together (which leaves steps in the river and roads), the map is
one continuous deformation of real London. A grid over the real city is solved by least squares so that:
  - inside the important districts the warp is the identity (true scale, north up)        -> 'rigid' regions
  - the named anchors land where the layout wants them (outer districts pulled in)          -> 'anchors'
  - everywhere else the warp stays as close to a similarity (no shear) and as smooth as possible
Every road, bank and building is then pushed through the same smooth map, so nothing breaks.
"""
import json, sys, math, time
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spla
from scipy.interpolate import RectBivariateSpline
from matplotlib.path import Path

LAT0, LON0 = 51.50735, -0.12776
K = math.cos(math.radians(LAT0)); RE = 6378137.0
def fwd(lat, lon): return (math.radians(lon - LON0) * RE * K, -math.radians(lat - LAT0) * RE)


def region_mask(reg, X, Z):
    if 'box' in reg:
        x0, z0, x1, z1 = reg['box']; return (X >= x0) & (X <= x1) & (Z >= z0) & (Z <= z1)
    if 'circle' in reg:
        cx, cz, r = reg['circle']
        if 'lat' in reg: cx, cz = fwd(reg['lat'], reg['lon'])
        return (X - cx) ** 2 + (Z - cz) ** 2 <= r * r
    if 'poly' in reg:
        P = Path(np.array(reg['poly'])); return P.contains_points(np.c_[X.ravel(), Z.ravel()]).reshape(X.shape)
    raise ValueError(reg)


def solve(cfg):
    h = cfg['cell']; x0, z0, x1, z1 = cfg['extent']
    xs = np.arange(x0, x1 + h / 2, h); zs = np.arange(z0, z1 + h / 2, h); nx, nz = len(xs), len(zs); N = nx * nz
    idx = lambda i, j: j * nx + i
    # cell centres and the rigidity weight field
    cx = (xs[:-1] + xs[1:]) / 2; cz = (zs[:-1] + zs[1:]) / 2; CX, CZ = np.meshgrid(cx, cz)          # [nz-1, nx-1]
    wid = np.full(CX.shape, cfg.get('w_base', 0.05))
    for reg in cfg['rigid']:
        m = region_mask(reg, CX, CZ)
        if reg.get('feather'):
            from scipy.ndimage import gaussian_filter
            m = np.clip(gaussian_filter(m.astype(float), reg['feather'] / h) * 2, 0, 1)
        wid = np.maximum(wid, reg['w'] * m)
    rows, cols, vals, rhs = [], [], [], []
    r = [0]
    def add(terms, b):
        for c, v in terms: rows.append(r[0]); cols.append(c); vals.append(v)
        rhs.append(b); r[0] += 1
    wcr = cfg.get('w_conformal', 0.6); ws = cfg.get('w_smooth', 1.0)
    I, J = np.meshgrid(np.arange(nx - 1), np.arange(nz - 1))
    I = I.ravel(); J = J.ravel(); WID = wid.ravel()
    a, b, c, d = idx(I, J), idx(I + 1, J), idx(I, J + 1), idx(I + 1, J + 1)
    # vectorised term assembly: each term is 4 node coefficients on U (offset 0) or V (offset N)
    T_rows, T_cols, T_vals, T_rhs = [], [], [], []
    nrow = [0]
    def addv(coef_list, b, w):
        # coef_list: list of (node_array, offset, coef_scalar); w: weights array
        m = len(w); rr = nrow[0] + np.arange(m)
        for nodes, off, cf in coef_list:
            T_rows.append(rr); T_cols.append(nodes + off); T_vals.append(w * cf)
        T_rhs.append(w * b); nrow[0] += m
    k = 1.0 / (2 * h)
    dx = lambda off: [(b, off, k), (a, off, -k), (d, off, k), (c, off, -k)]     # d/dx on cell
    dz = lambda off: [(c, off, k), (a, off, -k), (d, off, k), (b, off, -k)]     # d/dz on cell
    ones = np.ones(len(a))
    # conformal: u_x - v_z = 0 ; u_z + v_x = 0
    addv(dx(0) + [(n, o, -cf) for n, o, cf in dz(N)], np.zeros(len(a)), wcr * ones)
    addv(dz(0) + dx(N), np.zeros(len(a)), wcr * ones)
    # rigidity (identity jacobian), weighted
    addv(dx(0), np.ones(len(a)), WID); addv(dz(0), np.zeros(len(a)), WID)
    addv(dx(N), np.zeros(len(a)), WID); addv(dz(N), np.ones(len(a)), WID)
    # smoothness: second differences along x and z, both components
    for off in (0, N):
        Ii, Jj = np.meshgrid(np.arange(1, nx - 1), np.arange(nz)); Ii = Ii.ravel(); Jj = Jj.ravel()
        addv([(idx(Ii - 1, Jj), off, 1 / h), (idx(Ii, Jj), off, -2 / h), (idx(Ii + 1, Jj), off, 1 / h)], np.zeros(len(Ii)), ws * np.ones(len(Ii)))
        Ii, Jj = np.meshgrid(np.arange(nx), np.arange(1, nz - 1)); Ii = Ii.ravel(); Jj = Jj.ravel()
        addv([(idx(Ii, Jj - 1), off, 1 / h), (idx(Ii, Jj), off, -2 / h), (idx(Ii, Jj + 1), off, 1 / h)], np.zeros(len(Ii)), ws * np.ones(len(Ii)))
        Ii, Jj = np.meshgrid(np.arange(nx - 1), np.arange(nz - 1)); Ii = Ii.ravel(); Jj = Jj.ravel()
        addv([(idx(Ii, Jj), off, 1 / h), (idx(Ii + 1, Jj), off, -1 / h), (idx(Ii, Jj + 1), off, -1 / h), (idx(Ii + 1, Jj + 1), off, 1 / h)], np.zeros(len(Ii)), ws * np.ones(len(Ii)))
    # anchors
    wa = cfg.get('w_anchor', 0.2)
    for an in cfg['anchors']:
        px, pz = fwd(an['lat'], an['lon']) if 'lat' in an else an['real']
        tx, tz = an['to']
        fi = (px - x0) / h; fj = (pz - z0) / h; i0 = int(fi); j0 = int(fj); u = fi - i0; v = fj - j0
        nodes = [(idx(i0, j0), (1 - u) * (1 - v)), (idx(i0 + 1, j0), u * (1 - v)), (idx(i0, j0 + 1), (1 - u) * v), (idx(i0 + 1, j0 + 1), u * v)]
        w = an.get('w', 1.0) * wa
        for off, t in ((0, tx), (N, tz)):
            addv([(np.array([n]), off, cf) for n, cf in nodes], np.array([t]), np.array([w]))
    A = sp.csr_matrix((np.concatenate(T_vals), (np.concatenate(T_rows), np.concatenate(T_cols))), shape=(nrow[0], 2 * N))
    bvec = np.concatenate(T_rhs)
    t = time.time()
    AtA = (A.T @ A).tocsc(); Atb = A.T @ bvec
    sol = spla.spsolve(AtA, Atb)
    print(f'solve {2 * N} unknowns, {nrow[0]} rows: {time.time() - t:.1f}s', file=sys.stderr)
    U = sol[:N].reshape(nz, nx); V = sol[N:].reshape(nz, nx)
    g = cfg.get('global_scale', 1.0)          # the whole solution scales linearly (every term is homogeneous)
    return xs, zs, U * g, V * g, wid


class Warp:
    def __init__(self, path):
        W = np.load(path); self.xs, self.zs, self.U, self.V = W['xs'], W['zs'], W['U'], W['V']
        self.fu = RectBivariateSpline(self.zs, self.xs, self.U, kx=3, ky=3); self.fv = RectBivariateSpline(self.zs, self.xs, self.V, kx=3, ky=3)

    def __call__(self, P):
        P = np.asarray(P, float).reshape(-1, 2)
        return np.c_[self.fu.ev(P[:, 1], P[:, 0]), self.fv.ev(P[:, 1], P[:, 0])]

    def jac(self, P):
        P = np.asarray(P, float).reshape(-1, 2)
        ux = self.fu.ev(P[:, 1], P[:, 0], dy=1); uz = self.fu.ev(P[:, 1], P[:, 0], dx=1)
        vx = self.fv.ev(P[:, 1], P[:, 0], dy=1); vz = self.fv.ev(P[:, 1], P[:, 0], dx=1)
        return ux, uz, vx, vz

    def scales(self, P):
        ux, uz, vx, vz = self.jac(P)
        # singular values of [[ux, uz],[vx, vz]]
        a = ux * ux + vx * vx; b = ux * uz + vx * vz; c = uz * uz + vz * vz
        tr = (a + c) / 2; dd = np.sqrt(np.maximum(((a - c) / 2) ** 2 + b * b, 0))
        s1 = np.sqrt(tr + dd); s2 = np.sqrt(np.maximum(tr - dd, 0)); det = ux * vz - uz * vx
        rot = np.degrees(np.arctan2(vx - uz, ux + vz))
        return s1, s2, det, rot


def main():
    cfg = json.load(open(sys.argv[1])); out = sys.argv[2]
    xs, zs, U, V, wid = solve(cfg)
    np.savez_compressed(out, xs=xs, zs=zs, U=U, V=V, wid=wid)
    Wp = Warp(out)
    # report over the area of interest
    x0, z0, x1, z1 = cfg['aoi_box']
    gx, gz = np.meshgrid(np.arange(x0, x1, 50), np.arange(z0, z1, 50)); P = np.c_[gx.ravel(), gz.ravel()]
    s1, s2, det, rot = Wp.scales(P)
    print(f'AOI scale: min {s2.min():.2f}  p5 {np.percentile(s2, 5):.2f}  median {np.median(np.sqrt(s1 * s2)):.2f}  max {s1.max():.2f}  det min {det.min():.3f}  |rot| max {np.abs(rot).max():.1f} deg', file=sys.stderr)
    print(f'anisotropy (s1/s2) p95 {np.percentile(s1 / np.maximum(s2, 1e-6), 95):.2f}', file=sys.stderr)
    for an in cfg['anchors']:
        p = fwd(an['lat'], an['lon']) if 'lat' in an else an['real']
        q = Wp([p])[0]; s1_, s2_, _, r_ = Wp.scales([p])
        g = cfg.get('global_scale', 1.0)
        print(f"  {an['name']:16s} real ({p[0]:6.0f},{p[1]:6.0f}) -> ({q[0]:6.0f},{q[1]:6.0f})  want ({an['to'][0] * g:6.0f},{an['to'][1] * g:6.0f})  scale {s2_[0]:.2f}-{s1_[0]:.2f} rot {r_[0]:.1f}", file=sys.stderr)


if __name__ == '__main__':
    main()
