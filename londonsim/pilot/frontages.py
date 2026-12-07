#!/usr/bin/env python3
"""Pilot: every building fronting the Strand (Charing Cross -> Aldwych), at true 1:1 scale.
Writes pilot/strand_buildings.json: building outline, the edge(s) that face the Strand, side (north/south), address, shops."""
import json, math, numpy as np
from shapely.geometry import LineString, Polygon, Point, MultiLineString
from shapely.ops import unary_union, nearest_points
D = json.load(open('data/raw_wide.json'))
seg = [LineString(p) for p, t, o in D['highways'] if t.get('name') == 'Strand' and t.get('highway') == 'primary' and all(20 <= x <= 615 and -470 <= z <= 0 for x, z in p)]
road = unary_union(seg)
# a single smooth centreline through the carriageways (for chainage and sides)
pts = np.array([c for s in seg for c in s.coords])
d = pts @ np.array([0.79, -0.61]); order = np.argsort(d); P = pts[order]
from scipy.ndimage import uniform_filter1d
k = 15; Pc = np.c_[uniform_filter1d(P[:, 0], k, mode='nearest'), uniform_filter1d(P[:, 1], k, mode='nearest')]
cl = LineString(Pc[::3]).simplify(2)
print('centreline length', round(cl.length), 'm')
B = []
from shapely.strtree import STRtree
allg = []
for polys, t, oid, kind in D['buildings']:
    c = np.mean(np.asarray(polys[0][0]), axis=0)
    if -80 < c[0] < 700 and -560 < c[1] < 90 and len(polys[0][0]) >= 4: allg.append(Polygon(polys[0][0]).buffer(0))
near = allg
for polys, t, oid, kind in D['buildings']:
    ring = polys[0][0]
    if len(ring) < 4: continue
    c = np.mean(np.asarray(ring), axis=0)
    if not (-20 < c[0] < 640 and -500 < c[1] < 30): continue
    g = Polygon(ring, [h for h in polys[0][1] if len(h) >= 4])
    if not g.is_valid: g = g.buffer(0)
    if g.distance(cl) > 50: continue
    fronts = []
    R = np.asarray(ring)
    for a, b in zip(R[:-1], R[1:]):
        L = math.dist(a, b)
        if L < 2.5: continue
        m = (a + b) / 2
        s = cl.project(Point(m)); q = np.array(cl.interpolate(s).coords[0])
        q2 = np.array(cl.interpolate(min(s + 2, cl.length)).coords[0]); q1 = np.array(cl.interpolate(max(s - 2, 0)).coords[0])
        tdir = (q2 - q1) / (np.linalg.norm(q2 - q1) + 1e-9)
        e = (b - a) / L
        if abs(e @ tdir) < math.cos(math.radians(35)): continue
        dist = np.linalg.norm(m - q)
        if dist > 48: continue
        # the edge must look onto the street: the ray from it to the centreline crosses no other part of this building
        probe = m + (q - m) / (dist + 1e-9) * 1.0
        if g.buffer(-0.05).contains(Point(probe)): continue
        if dist > 22:   # set back (a forecourt): nothing else may stand between it and the street
            ray = LineString([m + (q - m) / dist * 0.6, q])
            if any(o.intersects(ray) for o in near if o is not g): continue
        fronts.append(dict(a=a.round(2).tolist(), b=b.round(2).tolist(), len=round(L, 2), dist=round(dist, 1), s=round(s, 1)))
    if not fronts: continue
    tot = sum(f['len'] for f in fronts)
    if tot < 4: continue
    sc = cl.project(Point(c)); qc = np.array(cl.interpolate(sc).coords[0])
    t2 = np.array(cl.interpolate(min(sc + 3, cl.length)).coords[0]) - np.array(cl.interpolate(max(sc - 3, 0)).coords[0]); t2 /= np.linalg.norm(t2)
    side = 'north' if (c - qc) @ np.array([t2[1], -t2[0]]) > 0 else 'south'
    B.append(dict(osm=oid, kind=kind, tags=t, outline=R.round(2).tolist(), holes=polys[0][1], fronts=fronts, frontage=round(tot, 1),
                  s=round(min(f['s'] for f in fronts), 1), side=side, centroid=c.round(1).tolist()))
# drop buildings hidden behind another building (a front edge must be the closest building edge along its normal)
B.sort(key=lambda b: (b['side'], b['s']))
json.dump(dict(street='Strand', from_='Charing Cross', to='Aldwych / Lancaster Place', centreline=np.asarray(cl.coords).round(2).tolist(), buildings=B), open('pilot/strand_buildings.json', 'w'), indent=0)
for b in B:
    t = b['tags']
    print(f"{b['side']:5s} s={b['s']:6.1f} front {b['frontage']:5.1f} m  osm {b['kind']}{b['osm']}  {t.get('addr:housenumber','')} {t.get('addr:street','')}  {t.get('name','')}  {t.get('building','')} lv={t.get('building:levels','')}")
print(len(B), 'buildings')
