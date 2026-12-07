#!/usr/bin/env python3
"""Global extras for the far view: a 16 m ground-cover raster (cover16.bin, one ASCII letter per height-grid cell:
g grass, f woods, p pitch, r residential, . other) and the bridge ends on the Thames (world.json 'bridgeEnds').

  python3 bake_extra.py data game/assets/world
"""
import json, os, sys
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union


def main():
    D, OUT = sys.argv[1], sys.argv[2]
    raw = json.load(open(os.path.join(D, 'raw.json')))
    W = json.load(open(os.path.join(OUT, 'world.json')))
    HM = W['heights']; nx, nz, x0, z0, c = HM['nx'], HM['nz'], HM['x0'], HM['z0'], HM['cell']
    GX, GZ = np.meshgrid(x0 + np.arange(nx) * c, z0 + np.arange(nz) * c)
    cov = np.full((nz, nx), ord('.'), dtype=np.uint8)
    order = []
    for polys, t, oid, kind in raw['landuse']:
        le, lu, na = t.get('leisure'), t.get('landuse'), t.get('natural')
        ch = None
        if lu == 'residential': ch = 'r'
        elif le in ('park', 'garden', 'common', 'nature_reserve', 'recreation_ground', 'golf_course') or lu in ('grass', 'recreation_ground', 'village_green', 'meadow', 'cemetery', 'allotments') or na in ('grassland', 'heath'): ch = 'g'
        elif na in ('wood', 'scrub') or lu == 'forest': ch = 'f'
        elif le in ('pitch', 'stadium', 'track'): ch = 'p'
        if not ch: continue
        for p in polys:
            try:
                g = Polygon(p[0], [h for h in p[1] if len(h) >= 4]).buffer(0)
            except Exception: continue
            if g.area > 300: order.append(('rgfp'.index(ch), ch, g))
    order.sort(key=lambda a: a[0])
    for _, ch, g in order:
        bx0, bz0, bx1, bz1 = g.bounds
        i0, i1 = max(0, int((bx0 - x0) / c)), min(nx - 1, int((bx1 - x0) / c) + 1)
        j0, j1 = max(0, int((bz0 - z0) / c)), min(nz - 1, int((bz1 - z0) / c) + 1)
        if i1 < i0 or j1 < j0: continue
        m = shapely.contains_xy(g, GX[j0:j1 + 1, i0:i1 + 1], GZ[j0:j1 + 1, i0:i1 + 1])
        cov[j0:j1 + 1, i0:i1 + 1][m] = ord(ch)
    cov.tofile(os.path.join(OUT, 'cover16.bin'))
    # bridge ends where bridge ways cross the Thames walls
    th = unary_union([Polygon(b['rings'][0], [r for r in b['rings'][1:] if len(r) >= 6] and [list(zip(r[::2], r[1::2])) for r in b['rings'][1:]]) if False else
                      Polygon(list(zip(b['rings'][0][::2], b['rings'][0][1::2]))) for b in W['water'] if b['kind'] in ('thames', 'dock', 'canal')]).buffer(0)
    ends = []
    for pts, t, oid in raw['highways'] + raw['railways']:
        if t.get('bridge') in (None, 'no'): continue
        L = LineString(pts)
        if not L.intersects(th.boundary): continue
        w = 14.0 if t.get('highway') in ('trunk', 'primary', 'secondary') else 6.0 if 'highway' in t else 10.0
        x = L.intersection(th.boundary)
        for g in getattr(x, 'geoms', [x]):
            if g.geom_type == 'Point': ends.append([round(g.x, 1), round(g.y, 1), w])
    W['bridgeEnds'] = ends
    W['cover'] = 'cover16.bin'
    json.dump(W, open(os.path.join(OUT, 'world.json'), 'w'), separators=(',', ':'))
    print('cover', {chr(k): int(v) for k, v in zip(*np.unique(cov, return_counts=True))}, 'bridge ends', len(ends))


if __name__ == '__main__':
    main()
