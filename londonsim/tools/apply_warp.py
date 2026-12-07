#!/usr/bin/env python3
"""Push every feature of the real-London extract through the smooth warp, giving the v3 game-map data.

  python3 apply_warp.py data/raw_wide.json data/warp_v3.npz tools/outline_v3.json data/raw_c3.json

Lines and area edges are densified first (<= 15 m) so they follow the warp's curves; buildings move whole. Each road
and building records the local scale (_s, smallest stretch) so later stages can thin streets where the map is
squeezed. Output keeps the raw.json format (so bake.py and the engine take it) plus 'outline' and 'warp'.
"""
import json, sys, math
import numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from warp import Warp

STEP = 15.0


def densify(pts, closed=False):
    P = np.asarray(pts, float)
    if len(P) < 2: return P
    out = [P[0]]
    for a, b in zip(P[:-1], P[1:]):
        L = math.hypot(*(b - a)); n = max(1, int(math.ceil(L / STEP)))
        for k in range(1, n + 1): out.append(a + (b - a) * k / n)
    return np.array(out)


def long_edge(ring):
    for a, b in zip(ring[:-1], ring[1:]):
        if abs(a[0] - b[0]) + abs(a[1] - b[1]) > 40: return True
    return False


def main():
    rawp, wp, outlp, outp = sys.argv[1:5]
    D = json.load(open(rawp)); W = Warp(wp); OL = json.load(open(outlp))
    fx0, fz0, fx1, fz1 = OL['keep_box']
    out = {'origin': D['origin'], 'bounds': D['bounds']}
    def inbox(Q): return (Q[:, 0].max() >= fx0) and (Q[:, 0].min() <= fx1) and (Q[:, 1].max() >= fz0) and (Q[:, 1].min() <= fz1)
    # ---- polygons
    for cat, dens in (('buildings', False), ('parts', False), ('water', True), ('landuse', True), ('hareas', True), ('platforms', True), ('bridges_area', True), ('boundaries', False)):
        rings, owners = [], []
        for fi, (polys, t, oid, kind) in enumerate(D[cat]):
            for pi, p in enumerate(polys):
                for ri, ring in enumerate([p[0]] + list(p[1])):
                    R = densify(ring) if (dens or long_edge(ring)) else np.asarray(ring, float)
                    rings.append(R); owners.append((fi, pi, ri))
        if not rings: out[cat] = []; continue
        lens = [len(r) for r in rings]; allp = np.concatenate([r for r in rings if len(r)]) if sum(lens) else np.zeros((0, 2))
        Q = W(allp); Q = np.round(Q, 1)
        # local scale per feature (at first vertex of outer ring)
        res = {}
        o = 0
        for (fi, pi, ri), n in zip(owners, lens):
            res.setdefault(fi, {}).setdefault(pi, {})[ri] = Q[o:o + n]; o += n
        lst = []
        first = np.array([np.mean(np.asarray(D[cat][fi][0][0][0], float), axis=0) if len(D[cat][fi][0][0][0]) else [0, 0] for fi in sorted(res)])
        s1, s2, det, rot = W.scales(first) if len(first) else ([], [], [], [])
        for k, fi in enumerate(sorted(res)):
            polys, t, oid, kind = D[cat][fi]
            newp = []
            for pi in sorted(res[fi]):
                rr = res[fi][pi]; ext = rr[0]
                if len(ext) < 3: continue
                newp.append([ext.tolist(), [rr[ri].tolist() for ri in sorted(rr) if ri > 0]])
            if not newp: continue
            allq = np.concatenate([np.asarray(p[0]) for p in newp])
            if not inbox(allq): continue
            t = dict(t); t['_s'] = round(float(s2[k]), 2); t['_r'] = round(float(rot[k]), 1)
            lst.append([newp, t, oid, kind])
        out[cat] = lst
        print(cat, len(D[cat]), '->', len(lst), file=sys.stderr)
    # ---- lines
    for cat in ('highways', 'railways', 'waterlines', 'barriers'):
        segs = [densify(pts) for pts, t, oid in D[cat]]
        lens = [len(s) for s in segs]; allp = np.concatenate(segs); Q = np.round(W(allp), 1)
        mids = np.array([s[len(s) // 2] for s in segs]); s1, s2, det, rot = W.scales(mids)
        lst = []; o = 0
        for k, ((pts, t, oid), n) in enumerate(zip(D[cat], lens)):
            q = Q[o:o + n]; o += n
            if n < 2 or not inbox(q): continue
            t = dict(t); t['_s'] = round(float(s2[k]), 2)
            lst.append([q.tolist(), t, oid])
        out[cat] = lst
        print(cat, len(D[cat]), '->', len(lst), file=sys.stderr)
    # ---- points
    for cat in ('nodes', 'places'):
        P = np.array([p for p, t, oid in D[cat]], float); Q = np.round(W(P), 1)
        out[cat] = [[q.tolist(), t, oid] for q, (p, t, oid) in zip(Q, D[cat]) if fx0 <= q[0] <= fx1 and fz0 <= q[1] <= fz1]
        print(cat, len(D[cat]), '->', len(out[cat]), file=sys.stderr)
    out['outline'] = OL
    out['frame'] = dict(zip(('x0', 'z0', 'x1', 'z1'), OL['frame']))
    out['warp'] = wp
    json.dump(out, open(outp, 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
