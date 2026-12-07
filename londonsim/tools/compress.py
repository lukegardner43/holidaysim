#!/usr/bin/env python3
"""Compress real London into a GTA-style game map: real streets and buildings at 1:1, filler cut out between them.

  python3 compress.py data/raw.json tools/layout.json data/raw_c.json

The layout is a list of zones: rectangles of real London (metres in the Charing Cross frame) and the offset each is
moved by. Zones tile the game map edge to edge; the strips of real London between them are dropped. Then:
  - buildings are kept whole only if they sit entirely inside one zone, clear of its edges (room for the seam road);
  - roads, rail, walls and rivers are clipped to each zone and moved, so they end exactly on the zone edge;
  - every edge two zones share becomes a seam road (an arterial street) through every road end that meets it, so the
    network stays connected; where a seam crosses water it stops at the bank;
  - areas (water, parks, squares) are clipped and moved; points (trees, lamps, shops) are moved.
Output has the same format as raw.json (so bake.py and the 3D engine take it unchanged) plus 'layout' and 'seams'.
"""
import json, sys, math
from shapely.geometry import Polygon, LineString, Point, box, MultiLineString
from shapely.ops import unary_union
from shapely.strtree import STRtree

MARGIN = 7.0     # buildings must clear a zone edge by this much (the seam road needs the room)


def main():
    raw_p, lay_p, out_p = sys.argv[1:4]
    D = json.load(open(raw_p)); LAY = json.load(open(lay_p))
    Z = []
    for z in LAY['zones']:
        R = box(z['x0'], z['z0'], z['x1'], z['z1'])
        G = box(z['x0'] + z['dx'], z['z0'] + z['dz'], z['x1'] + z['dx'], z['z1'] + z['dz'])
        Z.append(dict(z, R=R, G=G, inner=R.buffer(-MARGIN, join_style=2)))
    # zones must not overlap in the game map
    for i in range(len(Z)):
        for j in range(i + 1, len(Z)):
            ov = Z[i]['G'].intersection(Z[j]['G']).area
            if ov > 1: print('WARNING overlap', Z[i]['name'], Z[j]['name'], round(ov), file=sys.stderr)
    rtree = STRtree([z['R'] for z in Z])
    def zone_of(x, y):
        P = Point(x, y)
        for k in rtree.query(P):
            zz = Z[k]
            if zz['x0'] <= x < zz['x1'] and zz['z0'] <= y < zz['z1']: return zz
        return None
    mv = lambda pts, z: [(round(x + z['dx'], 1), round(y + z['dz'], 1)) for x, y in pts]
    out = {k: [] for k in ('buildings', 'parts', 'highways', 'hareas', 'railways', 'waterlines', 'water', 'landuse', 'barriers', 'nodes', 'places', 'boundaries', 'platforms', 'bridges_area')}
    # ---- polygons kept whole (buildings)
    for cat in ('buildings', 'parts'):
        for polys, t, oid, kind in D[cat]:
            o = polys[0][0]
            z = zone_of(o[0][0], o[0][1])
            if not z: continue
            try: g = Polygon(o)
            except Exception: continue
            if not z['inner'].contains(g.centroid) or not all(z['inner'].covers(Point(p)) for p in o): continue
            out[cat].append([[[mv(polys[0][0], z), [mv(h, z) for h in polys[0][1]]]], t, oid, kind])
    # ---- areas clipped per zone
    def clip_poly(polys):
        res = []
        for p in polys:
            try:
                g = Polygon(p[0], [h for h in p[1] if len(h) >= 4]).buffer(0)
            except Exception: continue
            for k in rtree.query(g):
                z = Z[k]; c = g.intersection(z['R'])
                for pg in getattr(c, 'geoms', [c]):
                    if pg.geom_type != 'Polygon' or pg.area < 1: continue
                    res.append([mv(list(pg.exterior.coords), z), [mv(list(r.coords), z) for r in pg.interiors]])
        return res
    for cat in ('water', 'landuse', 'hareas', 'platforms', 'bridges_area', 'boundaries'):
        for polys, t, oid, kind in D[cat]:
            ps = clip_poly(polys)
            if ps: out[cat].append([ps, t, oid, kind])
    # ---- lines clipped per zone
    ends = []   # road ends that land on a zone edge: (game x, game z, class)
    CLS = {'motorway': 5, 'trunk': 5, 'primary': 4, 'secondary': 3, 'tertiary': 2, 'unclassified': 1, 'residential': 1, 'living_street': 1, 'service': 0}
    for cat in ('highways', 'railways', 'barriers', 'waterlines'):
        for pts, t, oid in D[cat]:
            if len(pts) < 2: continue
            L = LineString(pts)
            for k in rtree.query(L):
                z = Z[k]; c = L.intersection(z['R'])
                for ln in getattr(c, 'geoms', [c]):
                    if ln.geom_type != 'LineString' or ln.length < 0.5: continue
                    cs = mv(list(ln.coords), z)
                    out[cat].append([cs, t, oid])
                    if cat == 'highways' and t.get('highway') in CLS and t.get('tunnel') != 'yes' and t.get('bridge') in (None, 'no'):
                        for (x, y), (gx, gy) in ((ln.coords[0], cs[0]), (ln.coords[-1], cs[-1])):
                            if not z['R'].exterior.distance(Point(x, y)) < 0.05: continue
                            ends.append((gx, gy, CLS[t['highway']]))
    # ---- points
    for cat in ('nodes', 'places'):
        for (x, y), t, oid in D[cat]:
            z = zone_of(x, y)
            if z: out[cat].append([[round(x + z['dx'], 1), round(y + z['dz'], 1)], t, oid])
    # ---- seams: shared edges between zones in the game map, as arterial roads through the road ends on them
    water = unary_union([Polygon(p[0]).buffer(0) for polys, t, o, k in out['water'] for p in polys if len(p[0]) >= 3])
    seams = []
    for i in range(len(Z)):
        for j in range(i + 1, len(Z)):
            sh = Z[i]['G'].boundary.intersection(Z[j]['G'].boundary)
            for ln in getattr(sh, 'geoms', [sh]):
                if ln.geom_type != 'LineString' or ln.length < 40: continue
                (ax, ay), (bx, by) = ln.coords[0], ln.coords[-1]
                ux, uy = (bx - ax) / ln.length, (by - ay) / ln.length
                on = sorted({round((ex - ax) * ux + (ey - ay) * uy, 1) for ex, ey, c in ends if abs((ex - ax) * -uy + (ey - ay) * ux) < 0.3 and -1 <= (ex - ax) * ux + (ey - ay) * uy <= ln.length + 1})
                ts = sorted(set([0.0, round(ln.length, 1)] + on))
                pts = [(round(ax + ux * t, 1), round(ay + uy * t, 1)) for t in ts]
                for piece in getattr(LineString(pts).difference(water), 'geoms', [LineString(pts).difference(water)]):
                    if piece.geom_type != 'LineString' or piece.length < 20: continue
                    cs = [(round(x, 1), round(y, 1)) for x, y in piece.coords]
                    out['highways'].append([cs, {'highway': 'secondary', 'name': 'Seam ' + Z[i]['name'] + '/' + Z[j]['name'], 'lanes': '2', 'sidewalk': 'both', 'seam': 'yes'}, -len(seams) - 1])
                    seams.append(dict(a=Z[i]['name'], b=Z[j]['name'], pts=cs, n=len(on)))
    gx0 = min(z['G'].bounds[0] for z in Z); gz0 = min(z['G'].bounds[1] for z in Z); gx1 = max(z['G'].bounds[2] for z in Z); gz1 = max(z['G'].bounds[3] for z in Z)
    res = dict(origin=D['origin'], bounds=D['bounds'], frame=dict(x0=gx0, x1=gx1, z0=gz0, z1=gz1), **out,
               layout=[{k: v for k, v in z.items() if k not in ('R', 'G', 'inner')} for z in Z], seams=seams)
    json.dump(res, open(out_p, 'w'), separators=(',', ':'))
    area = unary_union([z['G'] for z in Z]).area
    print(f'game map {gx1 - gx0:.0f} x {gz1 - gz0:.0f} m, {area / 1e6:.1f} km2 of real London kept; buildings {len(out["buildings"])}, roads {len(out["highways"])}, seams {len(seams)}', file=sys.stderr)


if __name__ == '__main__':
    main()
