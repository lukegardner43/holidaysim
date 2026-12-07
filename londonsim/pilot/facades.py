#!/usr/bin/env python3
"""Pilot: map by-eye façade measurements, taken on the straightened street elevations, onto the mapped buildings.

  python3 pilot/facades.py   (reads pilot/measure/chunks/*.json, writes pilot/measure/<osm id>.json)

A chunk file lists the façades seen in one elevation image, left to right, each with its extent in image pixels and
a compact description (storeys, bays, materials, shopfronts with their names...). Real buildings and mapped footprints
rarely split the street at the same places, so each façade is cut at the mapped boundaries and every piece becomes a
segment of the mapped building it falls in. A building seen in several images keeps the pieces from the image where it
sits nearest the middle.
"""
import json, os, glob, math
import numpy as np
from shapely.geometry import Polygon, Point
import make_specs as MS

H = os.path.dirname(os.path.abspath(__file__))
Sd = json.loads(open(f'{H}/game/src/strand_data.js').read()[len('const STRAND='):-2])
S0 = {f"{b['kind']}{b['osm']}": b for b in json.load(open(f'{H}/strand_buildings.json'))['buildings']}
E = {e['file']: e for e in json.load(open(f'{H}/elev/index.json'))}


def main():
    pieces = {}     # osm id -> list of (centrality, frac0, frac1, seg measure)
    for cf in sorted(glob.glob(f'{H}/measure/chunks/*.json')):
        C = json.load(open(cf)); e = E[C['file']]; a, b = np.array(e['a']), np.array(e['b']); L = np.linalg.norm(b - a); u = (b - a) / L; ppm = e['ppm']
        for F in C['facades']:
            x0, x1 = F['px']; fw = (x1 - x0) / ppm
            P0, P1 = a + u * (x0 / ppm), a + u * (x1 / ppm)
            for bi in e['buildings']:
                B = Sd['buildings'][bi]; oid = B['id']; ring = S0[oid]['outline'][:-1] if S0[oid]['outline'][0] == S0[oid]['outline'][-1] else S0[oid]['outline']
                ba, bb, _ = MS.merged_front(S0[oid], ring); bL = np.linalg.norm(bb - ba); be = (bb - ba) / bL
                bn = np.array([be[1], -be[0]])
                if abs((P0 - ba) @ bn) > 8 and abs((P1 - ba) @ bn) > 8: continue
                t0, t1 = ((P0 - ba) @ be) / bL, ((P1 - ba) @ be) / bL
                f0, f1 = max(0.0, min(t0, t1)), min(1.0, max(t0, t1))
                if (f1 - f0) * bL < 0.8: continue
                m = {k: v for k, v in F.items() if k not in ('px', 'units', 'panels', 'note')}
                # façade-wide things re-expressed for this piece
                s_fac0 = (f0 * bL - t0 * bL) if t1 > t0 else 0; segw = (f1 - f0) * bL
                def refrac(px0, px1):
                    g0 = (px0 - x0) / ppm - s_fac0; g1 = (px1 - x0) / ppm - s_fac0
                    return max(0.0, g0 / segw), min(1.0, g1 / segw)
                if 'bays' in F: m['bays'] = max(1, round(F['bays'] * segw / fw)) if F['bays'] else 0
                if F.get('units'):
                    us = []
                    for un in F['units']:
                        r0, r1 = refrac(un[1], un[2])
                        if r1 - r0 > 0.08: us.append([un[0], round(r0, 3), round(r1, 3)] + list(un[3:]))
                    m['ground'] = dict(F.get('ground', {}), kind='shop', units=us) if us else dict(F.get('ground', {'kind': 'blank'}))
                if F.get('panels'):
                    m['panels'] = []
                    for Pn in F['panels']:
                        r0, r1 = refrac(Pn['px'][0], Pn['px'][1])
                        if r1 - r0 > 0.02: m['panels'].append({k: v for k, v in Pn.items() if k != 'px'} | {'f': [round(r0, 3), round(r1, 3)]})
                if F.get('ground', {}).get('doors') and F['ground'].get('kind') in ('door', 'arcade'):
                    ds = [((d_px - x0) / ppm - s_fac0) / segw for d_px in F['ground']['doors_px']] if F['ground'].get('doors_px') else []
                    m['ground'] = dict(F['ground'], doors=[round(d, 3) for d in ds if 0.02 < d < 0.98] or [0.5])
                    m['ground'].pop('doors_px', None)
                cen = abs((x0 + x1) / 2 / ppm - L / 2) / L
                pieces.setdefault(oid, []).append((C['file'], cen, round(f0, 3), round(f1, 3), m))
    os.makedirs(f'{H}/measure', exist_ok=True); n = 0
    for oid, ps in pieces.items():
        # keep, for each part of the front, the piece from the image that shows it most squarely
        ps.sort(key=lambda p: p[1]); segs = []
        for src, cen, f0, f1, m in ps:
            free = [(f0, f1)]
            for s in segs:
                nf = []
                for a0, a1 in free:
                    if s['frac'][1] <= a0 or s['frac'][0] >= a1: nf.append((a0, a1)); continue
                    if s['frac'][0] > a0: nf.append((a0, s['frac'][0]))
                    if s['frac'][1] < a1: nf.append((s['frac'][1], a1))
                free = nf
            for a0, a1 in free:
                if a1 - a0 > 0.03: segs.append(dict(m, frac=[round(a0, 3), round(a1, 3)], src=src))
        segs.sort(key=lambda s: s['frac'][0])
        # close small gaps by stretching neighbours
        for i in range(len(segs) - 1):
            if segs[i + 1]['frac'][0] - segs[i]['frac'][1] < 0.12: mid = (segs[i]['frac'][1] + segs[i + 1]['frac'][0]) / 2; segs[i]['frac'][1] = segs[i + 1]['frac'][0] = round(mid, 3)
        if segs:
            if segs[0]['frac'][0] < 0.12: segs[0]['frac'][0] = 0.0
            if segs[-1]['frac'][1] > 0.88: segs[-1]['frac'][1] = 1.0
        json.dump({'segs': segs, 'src': sorted({s['src'] for s in segs})}, open(f'{H}/measure/{oid}.json', 'w'), indent=1); n += 1
    print(n, 'buildings measured')


if __name__ == '__main__':
    main()
