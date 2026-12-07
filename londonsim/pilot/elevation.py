#!/usr/bin/env python3
"""Pilot: straightened street elevations of the Strand from Mapillary 360° panoramas, for measuring every building.

  python3 pilot/elevation.py  ->  pilot/elev/<side>_<k>.jpg + pilot/elev/index.json

Each side of the street is cut into 40 m stretches. For each stretch the façade plane is fitted through the mapped
fronts, the best panorama across the street is chosen (recent, near the stretch's middle, 8–30 m away, clear line of
sight) and its full-resolution image is projected onto that plane: a flat, square-on elevation. Drawn on top: the
mapped ends of each building (magenta, with its number), a metre ruler along the bottom and up the side (yellow/cyan),
and a 100 px grid for reading positions. Camera positions carry a few metres of error, so measurements are taken
relative to each building's own party walls and scaled by its mapped width.
"""
import json, math, os, sys, io, time
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString, Polygon, Point
from shapely.strtree import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photos as PH

H = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(H, 'elev'); os.makedirs(OUT, exist_ok=True)
CHUNK, OVER, PPM = 40.0, 6.0, 30


def main():
    Sd = json.loads(open(os.path.join(H, 'game', 'src', 'strand_data.js')).read()[len('const STRAND='):-2])
    ims = json.load(open(os.path.join(H, 'photos', 'index.json')))
    panos = [im for im in ims if im.get('is_pano') or im.get('camera_type') in ('spherical', 'equirectangular')]
    xs = [p[0] for b in Sd['buildings'] for p in b['foot']]; zs = [p[1] for b in Sd['buildings'] for p in b['foot']]
    D = json.load(open(os.path.join(H, '..', 'data', 'raw_wide.json')))
    X0, X1, Z0, Z1 = min(xs) - 150, max(xs) + 150, min(zs) - 150, max(zs) + 150
    occ = [Polygon(p[0][0]).buffer(-0.3) for p, t, o, k in D['buildings'] if len(p[0][0]) >= 4 and X0 < p[0][0][0][0] < X1 and Z0 < p[0][0][0][1] < Z1]
    occ = [g for g in occ if not g.is_empty]; OT = STRtree(occ); del D
    hts = np.load(os.path.join(H, '..', 'data', 'heights.npz')); HH, hx0, hz0, hc = hts['H'], float(hts['x0']), float(hts['z0']), float(hts['cell'])
    ground = lambda x, z: float(HH[int((z - hz0) / hc), int((x - hx0) / hc)])
    cl = LineString(Sd['centreline']); index = []
    for side in ('north', 'south'):
        # every mapped front on this side, by chainage along the street
        fr = []
        for bi, B in enumerate(Sd['buildings']):
            if B['side'] != side: continue
            for F in B['fronts']:
                a, b = np.array(F['a']), np.array(F['b']); sa, sb = cl.project(Point(a)), cl.project(Point(b))
                if sa > sb: a, b, sa, sb = b, a, sb, sa
                fr.append((sa, sb, a, b, bi))
        s0, s1 = min(f[0] for f in fr), max(f[1] for f in fr)
        k = 0; s = s0 - 2
        while s < s1:
            inside = [f for f in fr if f[1] > s - OVER and f[0] < s + CHUNK + OVER]
            if not inside: s += CHUNK; continue
            P = np.vstack([np.r_[[f[2] for f in inside], [f[3] for f in inside]]])
            # façade plane: line through the fronts, direction along the street, ordered left->right as seen from the road
            c = P.mean(0); u, sv, vt = np.linalg.svd(P - c); e = vt[0]
            tq = np.array(cl.interpolate(s + CHUNK / 2 + 1).coords[0]) - np.array(cl.interpolate(s + CHUNK / 2 - 1).coords[0])
            if e @ tq < 0: e = -e
            q = np.array(cl.interpolate(s + CHUNK / 2).coords[0]); n = q - c; n = n - (n @ e) * e; n /= np.linalg.norm(n)   # towards the road
            if (e @ np.array([n[1], -n[0]])) < 0: e = -e                                                                    # reads left to right
            ts = [(p - c) @ e for p in P]; t0, t1 = min(ts) - 2, max(ts) + 2
            pa, pb = c + e * t0, c + e * t1; L = t1 - t0; base = ground(*c)
            top = max(Sd['buildings'][f[4]]['top'] for f in inside) + 8
            # best panorama: across the street, near the middle, clear view, recent
            best = None; ranked = []
            for im in panos:
                cam, ang, _ = PH.pose(im); rel = cam - (pa + pb) / 2; off = rel @ n; al = rel @ e
                if not (5 < off < 40) or abs(al) > L * 0.6: continue
                vis = sum(1 for t in (0.15, 0.4, 0.6, 0.85) if not any(occ[i].intersects(LineString([tuple(cam), tuple(pa + e * L * t + n * 0.5)])) for i in OT.query(LineString([tuple(cam), tuple(pa + e * L * t + n * 0.5)]))))
                if vis < 3: continue
                yrs = (time.time() - im['captured_at'] / 1000) / 3.15e7
                sc = vis - abs(al) / L * 3 - 0.15 * yrs - abs(off - 17) * 0.03
                ranked.append((sc, im))
                if best is None or sc > best[0]: best = (sc, im)
            if best is None:      # no panorama: the best ordinary photo of the stretch instead
                PH.OCC, PH.OCC_T = occ, OT
                cands = [(sc, im) for im in ims if not (im.get('is_pano') or im.get('camera_type') in ('spherical', 'equirectangular'))
                         and np.linalg.norm(PH.pose(im)[0] - (pa + pb) / 2) < L / 2 + 50 and (sc := PH.score(im, pa, pb, n, L, base, top - 8)) is not None]
                if cands: best = max(cands, key=lambda t: t[0])
            if best is None: print(side, k, 'no photo'); s += CHUNK; k += 1; continue
            ranked.sort(key=lambda t: -t[0]); trials = [im for _, im in ranked[:4]] or [best[1]]
            chosen = None
            for im in trials:
                url = im.get('thumb_original_url') or im['thumb_2048_url']
                q2 = __import__('urllib.parse').parse.urlencode({'access_token': PH.TOKEN, 'fields': 'thumb_original_url,width,height'})
                try: meta = json.loads(PH.get(f"{PH.API}/{im['id']}?{q2}")); url = meta.get('thumb_original_url') or url
                except Exception as ex: print('meta failed', ex)
                img = Image.open(io.BytesIO(PH.get(url))).convert('RGB')
                if im.get('is_pano') or im.get('camera_type') in ('spherical', 'equirectangular'):
                    posts = [(p[0], p[1], Sd['buildings'][f[4]]['top']) for f in inside for p in (f[2], f[3])]
                    c_new, a_new, sc1, sc0 = PH.refine_pose(img, im, posts, base, e, n, c)
                    im = dict(im); im['_pose'] = (c_new.tolist(), a_new)
                else: sc1 = 0
                if chosen is None or sc1 > chosen[0]: chosen = (sc1, im, img)
            sc1, im, img = chosen
            R, cov = PH.rectify(img, im, pa, pb, base, top - 3, ppm=PPM, ext=0.0)
            dr = ImageDraw.Draw(R); Wp, Hp = R.size
            for x in range(0, Wp, 100): dr.line([(x, 0), (x, Hp)], fill=(255, 255, 255), width=1); dr.text((x + 2, 2), str(x), fill=(255, 255, 255))
            for y in range(0, Hp, 100): dr.line([(0, y), (Wp, y)], fill=(255, 255, 255), width=1); dr.text((2, y + 2), str(y), fill=(255, 255, 255))
            for f in inside:
                for p, lab in ((f[2], f'{f[4]}<'), (f[3], f'>{f[4]}')):
                    X = ((p - pa) @ e) * PPM
                    if 0 <= X <= Wp: dr.line([(X, Hp * 0.55), (X, Hp)], fill=(255, 40, 200), width=3); dr.text((X + 3, Hp * 0.55 + (0 if lab.endswith('<') else 14)), lab, fill=(255, 40, 200))
            fn = f'{side}_{k:02d}.jpg'; R.save(os.path.join(OUT, fn), quality=90)
            index.append({'file': fn, 'side': side, 'a': pa.round(2).tolist(), 'b': pb.round(2).tolist(), 'ppm': PPM, 'top': top - 3, 'base': base, 'buildings': sorted({f[4] for f in inside}),
                          'image': im['id'], 'by': (im.get('creator') or {}).get('username', ''), 'captured': im['captured_at'], 'coverage': round(float(cov), 2)})
            print(fn, 'buildings', sorted({f[4] for f in inside}), 'pano', im['id'], (im.get('creator') or {}).get('username'), time.strftime('%Y-%m', time.gmtime(im['captured_at'] / 1000)), R.size)
            s += CHUNK; k += 1
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
