#!/usr/bin/env python3
"""Pilot: turn the Strand's buildings into façade specs for the 3D generator (engine/59_ldn_facade.js).

  python3 pilot/make_specs.py  ->  pilot/game/src/strand_data.js

Each building starts from data: OSM footprint and street edges, LiDAR height (pilot/lidar/heights.json once fetched,
else OSM levels), OSM shops. Measurements taken from photos (pilot/measure/<osm id>.json) override any field, front
by front, so the model follows the photo wherever there is one. Without a measurement a front gets a plain default
layout, flagged 'measured': false so the review shows which buildings are still guesses.
"""
import json, math, os, glob
import numpy as np
from shapely.geometry import Polygon, Point, LineString

H = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(H, 'strand_buildings.json')))
D = json.load(open(os.path.join(H, '..', 'data', 'raw_wide.json')))
LID = json.load(open(os.path.join(H, 'lidar', 'heights.json'))) if os.path.exists(os.path.join(H, 'lidar', 'heights.json')) else {}
MEAS = {os.path.basename(p)[:-5]: json.load(open(p)) for p in glob.glob(os.path.join(H, 'measure', '*.json'))}
shops = [(np.array(p), t) for p, t, o in D['nodes'] if -100 < p[0] < 750 and -600 < p[1] < 100 and (t.get('shop') or t.get('amenity') in ('cafe', 'restaurant', 'fast_food', 'pub', 'bar', 'bank', 'pharmacy', 'theatre')) and t.get('name')]

MATS = {'brick': 'stock', 'stone': 'portland', 'glass': 'glass', 'concrete': 'concrete', 'plaster': 'stucco', 'stucco': 'stucco', 'sandstone': 'portland', 'limestone': 'portland', 'granite': 'granite'}


def inset_ring(ring, d):
    """Same vertex count, each vertex moved d metres inwards along its bisector (mansard top ring)."""
    R = np.asarray(ring[:-1] if ring[0] == ring[-1] else ring, float); n = len(R)
    area = 0.5 * np.sum(R[:, 0] * np.roll(R[:, 1], -1) - np.roll(R[:, 0], -1) * R[:, 1]); sgn = 1 if area > 0 else -1
    out = []
    for i in range(n):
        p0, p1, p2 = R[i - 1], R[i], R[(i + 1) % n]
        e1 = (p1 - p0) / (np.linalg.norm(p1 - p0) + 1e-9); e2 = (p2 - p1) / (np.linalg.norm(p2 - p1) + 1e-9)
        n1 = np.array([-e1[1], e1[0]]) * sgn; n2 = np.array([-e2[1], e2[0]]) * sgn
        b = n1 + n2; b /= (np.linalg.norm(b) + 1e-9); c = max(0.35, float(b @ n1))
        out.append((p1 + b * d / c).round(2).tolist())
    return out


def seg_from_measure(m, x0, x1):
    """A front segment from a compact by-eye measurement: fractions of the front, storey counts, bays, styles."""
    w = x1 - x0; nf = m.get('floors', 4); gh = m.get('gh', 4.4); fh = m.get('fh', 3.4)
    floors = [gh] + [fh] * (nf - 1); top = m.get('top') or (gh + fh * (nf - 1) + m.get('parapet', 1.0))
    nb = m.get('bays', max(1, round(w / 3))); mg = w * m.get('margin', 0.07); bw = (w - 2 * mg) / max(nb, 1)
    cols = [{'x': round(mg + bw * (i + 0.5), 2), 'w': round(bw * m.get('bayw', 0.5), 2)} for i in range(nb)]
    wh = m.get('winh', 0.58)
    base_win = {'h': round(fh * wh, 2), 'sill': round(fh * (1 - wh) * 0.5, 2), 'bars': m.get('win', '2/2'), 'head': m.get('head', 'flat'), 'sur': m.get('sur', 'none'), 'bal': 'none'}
    win = []
    for f in range(1, nf):
        W = dict(base_win)
        for k, v in (m.get('floor', {}).get(str(f), {})).items():
            if k == 'winh': W['h'] = round(fh * v, 2); W['sill'] = round(fh * (1 - v) * 0.5, 2)
            else: W[k] = v
        if f in m.get('bal', []): W['bal'] = m.get('baltype', 'iron')
        win.append(W)
    G = m.get('ground', {'kind': 'blank'}); ground = {'kind': G.get('kind', 'blank'), 'h': gh}
    if ground['kind'] == 'shop':
        ground['units'] = [{'x0': round(u[1] * w, 2), 'x1': round(u[2] * w, 2), 'text': u[0], 'bg': u[3] if len(u) > 3 else '#22303c', 'fg': u[4] if len(u) > 4 else '#f4f1ea'} for u in G.get('units', [['', 0, 1]])]
    elif ground['kind'] in ('door', 'arcade'):
        ground['doors'] = [{'x': round(d * w, 2), 'w': G.get('dw', 1.6), 'h': G.get('dh', 3.0), 'arch': G.get('arch', False)} for d in G.get('doors', [0.5])]
        if G.get('windows'): ground['windows'] = [{'x': c['x'], 'w': c['w'], 'sill': 1.0, 'h': min(2.2, gh - 1.6), 'bars': base_win['bars']} for c in cols if all(abs(c['x'] - d * w) > G.get('dw', 1.6) for d in G.get('doors', [0.5]))]
    return {'u0': round(x0, 2), 'u1': round(x1, 2), 'mat': m.get('mat', 'stock'), 'col': m.get('col', '#b8a37e'), 'trim': m.get('trim', '#ddd6c8'), 'frame': m.get('frame', '#f1efe8'),
            'door': m.get('doorcol', '#1c2430'), 'rec': m.get('rec', 0.16), 'top': round(top, 2), 'floors': floors, 'cols': cols, 'win': win, 'ground': ground,
            'bands': [round(gh + fh * b, 2) if b > 0 else round(gh, 2) for b in m.get('bands', [0])],
            'cornice': {'z': round(top - m.get('parapet', 1.0) - 0.1, 2), 'd': m.get('cd', 0.5), 'h': m.get('ch', 0.6)} if m.get('cornice', True) else None,
            'pil': {'xs': [round(mg + bw * i, 2) for i in range(nb + 1)], 'w': 0.5} if m.get('pil') else None, 'quoins': m.get('quoins', False), 'rust': m.get('rust', 'none'), 'balus': m.get('balus', False),
            'mansard': ({'h': m['mansard'].get('h', 3.0), 'set': m['mansard'].get('set', 1.3), 'col': m['mansard'].get('col', '#5d636b'), 'dormers': m['mansard'].get('dormers', True)} if m.get('mansard') else None),
            'panels': [dict(P, x0=round(P['f'][0] * w, 2), x1=round(P['f'][1] * w, 2)) for P in m.get('panels', [])],
            'canopy': m.get('canopy'),
            'oriels': [{'x0': round(O['f'][0] * w, 2), 'x1': round(O['f'][1] * w, 2), 'z0': O.get('z0', gh), 'z1': O.get('z1', top - 1.0), 'd': O.get('d', 0.7), 'col': O.get('col'), 'frame': O.get('frame')} for O in m.get('oriels', [])],
            'measured': True}


def merged_front(B, ring):
    """One straight front from the building's Strand edges, ends ordered left->right as seen from the street, and the
    footprint with the vertices between them removed (so the front is a single wall)."""
    g = Polygon(ring).buffer(0)
    pts = [np.array(p) for f in B['fronts'] for p in (f['a'], f['b'])]
    c = np.mean(pts, axis=0); u, sv, vt = np.linalg.svd(np.array(pts) - c); e = vt[0]
    n = np.array([e[1], -e[0]])
    if g.contains(Point(*(c + n * 0.5))): n = -n
    right = np.array([n[1], -n[0]])
    if e @ right < 0: e = -e
    ts = [(p - c) @ e for p in pts]; a = pts[int(np.argmin(ts))]; b = pts[int(np.argmax(ts))]
    ia = min(range(len(ring)), key=lambda i: math.dist(ring[i], a)); ib = min(range(len(ring)), key=lambda i: math.dist(ring[i], b))
    # drop the ring vertices strictly between ia and ib on the side that holds the Strand edges
    n_ = len(ring); path1 = [(ia + k) % n_ for k in range(1, (ib - ia) % n_)]; path2 = [(ib + k) % n_ for k in range(1, (ia - ib) % n_)]
    fp = set(tuple(np.round(p, 1)) for p in pts)
    hit = lambda path: sum(tuple(np.round(ring[i], 1)) in fp for i in path)
    drop = set(path1 if hit(path1) >= hit(path2) and len(path1) < n_ - 2 else path2 if len(path2) < n_ - 2 else [])
    return a, b, [p for i, p in enumerate(ring) if i not in drop]


def main():
    specs = []
    for B in S['buildings']:
        oid = f"{B['kind']}{B['osm']}"; t = B['tags']; ring = B['outline']
        if ring[0] == ring[-1]: ring = ring[:-1]
        lv = t.get('building:levels'); lv = int(float(lv)) if lv and lv.replace('.', '').isdigit() else None
        L = LID.get(oid, {})
        top = L.get('top') or (float(t['height']) if t.get('height', '').replace('.', '').isdigit() else (lv * 3.5 + 1.0 if lv else 17.0))
        floors_n = lv or max(2, round((top - 1.0) / 3.5))
        gh = 4.3
        upper = [(top - gh - 0.8) / max(1, floors_n - 1)] * max(1, floors_n - 1)
        mat = MATS.get(t.get('building:material', ''), 'portland' if t.get('building') in ('office', 'government', 'commercial') else 'stock')
        g = Polygon(ring).buffer(0); gb = g.buffer(4)
        fronts = []
        for k, f in enumerate(B['fronts']):
            a, b = np.array(f['a']), np.array(f['b']); Lf = float(np.linalg.norm(b - a))
            # shops on this front: OSM points inside the building or just in front of it
            units = []
            for p, st in shops:
                if gb.contains(Point(p)):
                    u = float((p - a) @ (b - a) / Lf)
                    if -1 < u < Lf + 1: units.append((u, st))
            units.sort(key=lambda x: x[0])
            ground = {'kind': 'door', 'doors': [{'x': Lf / 2, 'w': 1.4, 'h': 3.0}], 'h': gh}
            if units:
                cuts = [0.0] + [(units[i][0] + units[i + 1][0]) / 2 for i in range(len(units) - 1)] + [Lf]
                ground = {'kind': 'shop', 'h': gh, 'units': [{'x0': round(cuts[i], 2), 'x1': round(cuts[i + 1], 2), 'text': units[i][1]['name'], 'bg': '#22303c'} for i in range(len(units))]}
            elif t.get('building') in ('retail', 'commercial') or t.get('shop'):
                ground = {'kind': 'shop', 'h': gh, 'units': [{'x0': 0, 'x1': Lf, 'text': t.get('name', ''), 'bg': '#22303c'}]}
            nb = max(1, round(Lf / 2.9)); bw = Lf / nb
            seg = {'u0': 0.0, 'u1': round(Lf, 2), 'mat': mat, 'col': '#b8a37e' if mat == 'stock' else '#d7cfbf', 'trim': '#ddd6c8', 'top': round(top, 2),
                   'floors': [gh] + [round(x, 2) for x in upper], 'cols': [{'x': round(bw * (i + 0.5), 2), 'w': 1.15} for i in range(nb)],
                   'win': [{'h': 1.9, 'sill': 0.85, 'bars': '1/1'}], 'ground': ground, 'cornice': {'z': round(top - 1.6, 2), 'd': 0.45, 'h': 0.55}, 'measured': False}
            fronts.append({'a': a.tolist(), 'b': b.tolist(), 'segs': [seg]})
        spec = {'id': oid, 'name': t.get('name', ''), 'side': B['side'], 's': B['s'], 'foot': ring, 'top': round(top, 2),
                'wall': {'mat': mat, 'col': '#9f8b6c'}, 'roof': {'kind': 'flat', 'col': '#6e6a64'}, 'fronts': fronts, 'measured': False}
        if oid in MEAS and 'segs' in MEAS[oid] and MEAS[oid]['segs'] and 'frac' in MEAS[oid]['segs'][0]:
            Mz = MEAS[oid]; a, b, ring2 = merged_front(B, ring); Lf = float(np.linalg.norm(b - a))
            segs = [seg_from_measure(m, m['frac'][0] * Lf, m['frac'][1] * Lf) for m in Mz['segs']]
            top = max(sg['top'] for sg in segs)
            spec.update({'foot': ring2, 'top': round(top, 2), 'fronts': [{'a': a.tolist(), 'b': b.tolist(), 'segs': segs}], 'measured': True, 'src': Mz.get('src', '')})
            spec['wall'] = {'mat': segs[0]['mat'], 'col': Mz.get('sidecol', segs[0]['col'])}
            if Mz.get('roof'): spec['roof'] = Mz['roof']
            if Mz.get('name'): spec['name'] = Mz['name']
        elif oid in MEAS:
            Mz = MEAS[oid]
            for k in ('top', 'wall', 'roof', 'name'):
                if k in Mz: spec[k] = Mz[k]
            for k, mf in enumerate(Mz.get('fronts', [])):
                if k < len(spec['fronts']) and 'segs' in mf: spec['fronts'][k]['segs'] = mf['segs']
            spec['measured'] = True
        if spec['roof'].get('kind') == 'mansard':
            spec['roof']['inner'] = inset_ring(spec['foot'], spec['roof'].get('inset', 1.8))
        specs.append(spec)
    js = 'const STRAND=' + json.dumps({'street': 'Strand', 'centreline': S['centreline'], 'buildings': specs}, separators=(',', ':')) + ';\n'
    os.makedirs(os.path.join(H, 'game', 'src'), exist_ok=True)
    open(os.path.join(H, 'game', 'src', 'strand_data.js'), 'w').write(js)
    print(len(specs), 'specs,', sum(s['measured'] for s in specs), 'measured,', len(js) // 1024, 'KB')


if __name__ == '__main__':
    main()
