#!/usr/bin/env python3
"""Neighbourhoods, construction zones, per-district statistics and the rendered master map, from data/raw.json.

  python3 masterplan.py data/raw.json data/heights.npz out_dir

Neighbourhood boundaries: one seed per neighbourhood (its real centre), Voronoi cells computed separately on each
bank (the Thames polygon splits the world), clipped to the world rectangle. Real district edges are fuzzy, so the
cells are a planning partition; the streets inside them are real.
"""
import json, math, sys, os
import numpy as np
from shapely.geometry import Polygon, MultiPolygon, Point, box, LineString
from shapely.ops import unary_union, voronoi_diagram
from shapely import prepared

LAT0, LON0 = 51.50735, -0.12776
K = math.cos(math.radians(LAT0)); RE = 6378137.0
def fwd(lat, lon): return (math.radians(lon - LON0) * RE * K, -math.radians(lat - LAT0) * RE)

# name, lat, lon, zone, character
HOODS = [
    ('Hyde Park & Kensington Gardens', 51.5070, -0.1700, 4, 'park'),
    ('Knightsbridge & Belgravia', 51.4980, -0.1560, 4, 'luxury'),
    ('Chelsea', 51.4860, -0.1700, 4, 'luxury'),
    ('Pimlico', 51.4890, -0.1390, 4, 'residential'),
    ('Victoria', 51.4965, -0.1430, 4, 'business'),
    ('Westminster & Whitehall', 51.5000, -0.1270, 1, 'civic'),
    ("St James's & Green Park", 51.5040, -0.1385, 1, 'park'),
    ('Mayfair', 51.5100, -0.1480, 3, 'luxury'),
    ('Marylebone', 51.5195, -0.1560, 3, 'residential'),
    ("Regent's Park & Primrose Hill", 51.5310, -0.1580, 6, 'park'),
    ('Camden Town', 51.5395, -0.1420, 6, 'high street'),
    ('Fitzrovia', 51.5195, -0.1375, 3, 'mixed'),
    ('Soho & West End', 51.5130, -0.1320, 1, 'nightlife'),
    ('Covent Garden & Strand', 51.5105, -0.1215, 1, 'high street'),
    ('Bloomsbury', 51.5215, -0.1260, 3, 'residential'),
    ("King's Cross & St Pancras", 51.5330, -0.1240, 6, 'business'),
    ('Islington & Angel', 51.5370, -0.1040, 6, 'residential'),
    ('Clerkenwell & Farringdon', 51.5230, -0.1040, 6, 'mixed'),
    ('Holborn & Fleet Street', 51.5155, -0.1110, 3, 'business'),
    ('The City', 51.5135, -0.0870, 2, 'business'),
    ('Shoreditch & Hoxton', 51.5275, -0.0810, 7, 'mixed'),
    ('Spitalfields & Whitechapel', 51.5170, -0.0660, 7, 'high street'),
    ("Tower Hill & St Katharine Docks", 51.5085, -0.0730, 2, 'waterfront'),
    ('Wapping', 51.5050, -0.0580, 7, 'waterfront'),
    ('Shadwell & Stepney', 51.5150, -0.0470, 7, 'residential'),
    ('Bethnal Green', 51.5285, -0.0560, 7, 'residential'),
    ('Mile End & Bow', 51.5265, -0.0300, 7, 'residential'),
    ('Limehouse', 51.5110, -0.0300, 7, 'waterfront'),
    ('Battersea & Nine Elms', 51.4805, -0.1460, 5, 'waterfront'),
    ('Vauxhall & Kennington', 51.4850, -0.1170, 5, 'residential'),
    ('Lambeth & South Bank', 51.5025, -0.1155, 1, 'waterfront'),
    ('Bankside & Borough', 51.5045, -0.0935, 2, 'mixed'),
    ('Elephant & Castle', 51.4945, -0.1000, 5, 'mixed'),
    ('Bermondsey', 51.4985, -0.0720, 2, 'mixed'),
    ('Rotherhithe & Surrey Quays', 51.4975, -0.0450, 8, 'waterfront'),
    ('Walworth', 51.4865, -0.0890, 5, 'residential'),
    ('Clapham & Wandsworth Road', 51.4665, -0.1500, 8, 'residential'),
    ('Stockwell', 51.4725, -0.1240, 8, 'residential'),
    ('Brixton', 51.4615, -0.1140, 8, 'high street'),
    ('Camberwell', 51.4735, -0.0930, 8, 'residential'),
    ('Peckham', 51.4705, -0.0690, 8, 'high street'),
    ('New Cross & South Bermondsey', 51.4810, -0.0420, 8, 'industrial'),
]
ZONES = {1: 'Zone 1 — Westminster & the West End core', 2: 'Zone 2 — The City & the Pool of London',
         3: 'Zone 3 — Mayfair to Holborn', 4: 'Zone 4 — Royal parks, Knightsbridge & Chelsea',
         5: 'Zone 5 — Battersea, Vauxhall & Elephant', 6: "Zone 6 — King's Cross, Camden & Islington",
         7: 'Zone 7 — The East End', 8: 'Zone 8 — South London'}
LANDMARKS = [(1, 'Battersea Power Station', 51.4817, -0.1445), (2, 'Battersea Park', 51.4791, -0.1563),
             (3, 'Westminster Abbey', 51.4993, -0.1273), (4, 'Big Ben & Parliament', 51.5007, -0.1246),
             (5, 'Buckingham Palace', 51.5014, -0.1419), (6, 'Trafalgar Square', 51.5080, -0.1281),
             (7, 'National Gallery', 51.5089, -0.1283), (8, "St James's Square", 51.5074, -0.1355),
             (9, 'Harrods (Jehad’s Dept. Store)', 51.4994, -0.1632), (10, 'Piccadilly Circus', 51.5100, -0.1347),
             (11, 'Tower of London', 51.5081, -0.0759), (12, 'Tower Bridge', 51.5055, -0.0754),
             (13, 'The Shard', 51.5045, -0.0865), (14, 'London Eye', 51.5033, -0.1196), (15, "St Paul's Cathedral", 51.5138, -0.0984),
             (16, 'Tate Modern', 51.5076, -0.0994), (17, 'British Museum', 51.5194, -0.1270), (18, "King's Cross & St Pancras", 51.5308, -0.1238),
             (19, '30 St Mary Axe (Gherkin)', 51.5145, -0.0803), (20, 'Camden Market', 51.5414, -0.1460)]


def poly_of(p):
    try:
        g = Polygon(p[0], [h for h in p[1] if len(h) >= 4])
        return g if g.is_valid else g.buffer(0)
    except Exception:
        return None


def main():
    raw, hz, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    D = json.load(open(raw)); F = D['frame']
    world = box(F['x0'], F['z0'], F['x1'], F['z1'])
    # ---- the Thames and other water
    thames, water = [], []
    for polys, t, oid, kind in D['water']:
        for p in polys:
            g = poly_of(p)
            if g is None or g.is_empty: continue
            water.append(g)
            if t.get('water') == 'river' or 'Thames' in t.get('name', '') or t.get('waterway') == 'riverbank':
                thames.append(g)
    T = unary_union([g for g in thames if g.area > 20000]).intersection(world.buffer(300))
    WAT = unary_union(water)
    print('thames area km2', round(T.area / 1e6, 2), 'water km2', round(WAT.area / 1e6, 2))
    land = world.difference(T)
    parts = sorted(land.geoms if isinstance(land, MultiPolygon) else [land], key=lambda g: -g.area)
    # the two big land masses: whichever contains Trafalgar Square is the north bank
    big = parts[:2]
    nb = big[0] if big[0].contains(Point(0, -100)) else big[1]
    sb = big[1] if nb is big[0] else big[0]
    rest = parts[2:]
    print('banks km2', round(nb.area / 1e6, 1), round(sb.area / 1e6, 1), 'islands', len(rest))
    # ---- neighbourhood cells
    seeds = [dict(name=n, x=fwd(la, lo)[0], z=fwd(la, lo)[1], zone=zn, kind=k) for n, la, lo, zn, k in HOODS]
    for s in seeds: s['bank'] = 'N' if nb.contains(Point(s['x'], s['z'])) else 'S'
    cells = {}
    for bank, geom in (('N', nb), ('S', sb)):
        ss = [s for s in seeds if s['bank'] == bank]
        from shapely.geometry import MultiPoint
        vd = voronoi_diagram(MultiPoint([(s['x'], s['z']) for s in ss]), envelope=world.buffer(2000))
        for cell in vd.geoms:
            s = next(s for s in ss if cell.contains(Point(s['x'], s['z'])))
            cells[s['name']] = cell.intersection(geom)
    # small islands (docks, piers) go to the cell they touch most
    for g in rest:
        if g.area < 50: continue
        best = max(cells, key=lambda n: cells[n].buffer(5).intersection(g).area)
        cells[best] = cells[best].union(g)
    # ---- per-neighbourhood statistics from the real data
    for s in seeds: s.update(geom=cells[s['name']], n_bld=0, foot=0.0, hsum=0.0, hn=0, tall=0, road_km=0.0, pubs=0, shops=0, trees=0, listed=0, green=0.0, maxh=0, maxname='')
    prep = [(s, prepared.prep(s['geom'])) for s in seeds]
    def owner(x, z):
        P = Point(x, z)
        for s, pg in prep:
            if pg.contains(P): return s
        return None
    for polys, t, oid, kind in D['buildings']:
        o = polys[0][0]; cx = sum(p[0] for p in o) / len(o); cz = sum(p[1] for p in o) / len(o)
        s = owner(cx, cz)
        if not s: continue
        g = poly_of(polys[0]); a = g.area if g else 0
        s['n_bld'] += 1; s['foot'] += a
        h = None
        try: h = float(t['height'].split()[0])
        except Exception:
            try: h = float(t['building:levels']) * 3.2 + 1
            except Exception: pass
        if h:
            s['hsum'] += h * a; s['hn'] += a
            if h >= 40: s['tall'] += 1
            if h > s['maxh']: s['maxh'] = h; s['maxname'] = t.get('name', '')
        if 'heritage' in t or 'listed_status' in t: s['listed'] += 1
    for pts, t, oid in D['highways']:
        if t.get('highway') in ('footway', 'path', 'steps', 'cycleway', 'corridor', 'bridleway', 'track', 'construction', 'proposed', 'platform', 'elevator'): continue
        L = LineString(pts)
        mid = L.interpolate(0.5, normalized=True); s = owner(mid.x, mid.y)
        if s: s['road_km'] += L.length / 1000
    for (x, z), t, oid in D['nodes']:
        a = t.get('amenity')
        if a in ('pub', 'bar', 'nightclub', 'restaurant', 'cafe') or 'shop' in t or t.get('natural') == 'tree':
            s = owner(x, z)
            if not s: continue
            if a in ('pub', 'bar', 'nightclub'): s['pubs'] += 1
            elif 'shop' in t or a in ('restaurant', 'cafe'): s['shops'] += 1
            else: s['trees'] += 1
    greens = []
    for polys, t, oid, kind in D['landuse']:
        if t.get('leisure') in ('park', 'garden', 'common', 'nature_reserve', 'recreation_ground') or t.get('landuse') in ('grass', 'recreation_ground', 'cemetery', 'village_green') or t.get('natural') in ('wood', 'scrub', 'grassland'):
            for p in polys:
                g = poly_of(p)
                if g is not None and not g.is_empty and g.area > 200: greens.append(g)
    G = unary_union(greens).intersection(world)
    for s in seeds:
        A = s['geom'].area
        s['area_km2'] = round(A / 1e6, 2)
        s['green_pct'] = round(100 * s['geom'].intersection(G).area / A) if A else 0
        s['cover_pct'] = round(100 * s['foot'] / A) if A else 0
        s['mean_h'] = round(s['hsum'] / s['hn'], 1) if s['hn'] else None
    json.dump([{k: (v if k != 'geom' else [list(map(lambda c: [round(c[0], 1), round(c[1], 1)], gg.exterior.coords)) for gg in (v.geoms if isinstance(v, MultiPolygon) else [v])]) for k, v in s.items() if k not in ('hsum', 'hn', 'foot')} for s in seeds],
              open(os.path.join(out, 'districts.json'), 'w'))
    for s in seeds:
        print(f"{s['zone']} {s['name'][:30]:30s} {s['bank']} {s['area_km2']:5.2f}km2 bld {s['n_bld']:6d} cov {s['cover_pct']:3d}% h {s['mean_h']} tall {s['tall']:3d} max {s['maxh']:.0f} {s['maxname'][:24]:24s} roads {s['road_km']:5.1f} pubs {s['pubs']:3d} shops {s['shops']:4d} green {s['green_pct']:3d}% listed {s['listed']}")
    # ---- master map render
    render(D, seeds, T, WAT, G, F, out)


def render(D, seeds, T, WAT, G, F, out):
    import matplotlib; matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection, LineCollection
    from matplotlib.patches import Polygon as MPoly
    W = F['x1'] - F['x0']; H = F['z1'] - F['z0']
    fig = plt.figure(figsize=(W / 1000 * 2.2, H / 1000 * 2.2), dpi=180)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(F['x0'], F['x1']); ax.set_ylim(F['z1'], F['z0']); ax.set_aspect('equal'); ax.axis('off')
    fig.patch.set_facecolor('#ebe7df'); ax.set_facecolor('#ebe7df')
    def geoms(g): return g.geoms if hasattr(g, 'geoms') else [g]
    from matplotlib.path import Path
    from matplotlib.patches import PathPatch
    def fillg(g, fc, z, ec='none', lw=0):   # polygons WITH holes (a canal loop encloses land as a hole)
        verts, codes = [], []
        for p in geoms(g):
            if p.geom_type != 'Polygon' or p.is_empty: continue
            for ring in [p.exterior] + list(p.interiors):
                c = np.array(ring.coords); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
        if verts: ax.add_patch(PathPatch(Path(verts, codes), fc=fc, ec=ec, lw=lw, zorder=z))
    fillg(G, '#b9d3a0', 1)
    fillg(WAT, '#8fb6cf', 2)
    bl = [np.array(polys[0][0]) for polys, t, o, k in D['buildings']]
    ax.add_collection(PolyCollection(bl, facecolors='#cdc6ba', edgecolors='#b3ab9e', linewidths=0.08, zorder=3))
    RW = {'motorway': 2.4, 'trunk': 2.2, 'primary': 1.9, 'secondary': 1.5, 'tertiary': 1.15, 'unclassified': 0.7, 'residential': 0.7, 'living_street': 0.6, 'pedestrian': 0.6, 'service': 0.35}
    RC = {'motorway': '#e8a05a', 'trunk': '#e8a05a', 'primary': '#f2c46c', 'secondary': '#f7e09a', 'tertiary': '#ffffff'}
    for cls_set, z in ((('service', 'living_street', 'pedestrian', 'residential', 'unclassified'), 4), (('tertiary',), 5), (('secondary',), 6), (('primary',), 7), (('trunk', 'motorway'), 8)):
        segs = [np.array(p) for p, t, o in D['highways'] if t.get('highway') in cls_set and t.get('tunnel') not in ('yes',)]
        cl = [RC.get(t.get('highway'), '#ffffff') for p, t, o in D['highways'] if t.get('highway') in cls_set and t.get('tunnel') not in ('yes',)]
        lw = [RW[t['highway']] for p, t, o in D['highways'] if t.get('highway') in cls_set and t.get('tunnel') not in ('yes',)]
        ax.add_collection(LineCollection(segs, colors='#9a9286', linewidths=[w + 0.5 for w in lw], zorder=z, capstyle='round'))
        ax.add_collection(LineCollection(segs, colors=cl, linewidths=lw, zorder=z + 0.1, capstyle='round'))
    rails = [np.array(p) for p, t, o in D['railways'] if t.get('railway') in ('rail', 'light_rail') and t.get('tunnel') != 'yes' and t.get('service') not in ('yard', 'siding', 'spur')]
    ax.add_collection(LineCollection(rails, colors='#5a5650', linewidths=0.9, zorder=9))
    ax.add_collection(LineCollection(rails, colors='#ffffff', linewidths=0.45, linestyles=(0, (3, 3)), zorder=9.1))
    ZC = {1: '#c8102e', 2: '#0019a8', 3: '#7a2a90', 4: '#00782a', 5: '#e86a10', 6: '#007d8a', 7: '#6a4b2a', 8: '#9b0058'}
    for s in seeds:
        for gg in geoms(s['geom']):
            if gg.geom_type != 'Polygon': continue
            c = np.array(gg.exterior.coords)
            ax.plot(c[:, 0], c[:, 1], color=ZC[s['zone']], lw=1.6, ls=(0, (4, 2)), zorder=11, alpha=0.85)
        rp = s['geom'].representative_point() if not s['geom'].contains(Point(s['x'], s['z'])) else Point(s['x'], s['z'])
        ax.text(rp.x, rp.y, s['name'].replace(' & ', ' &\n'), ha='center', va='center', fontsize=7.5, fontweight='bold', color='#1d1d1b', zorder=14,
                bbox=dict(boxstyle='round,pad=0.25', fc='white', ec=ZC[s['zone']], lw=1.2, alpha=0.88))
    for i, nm, la, lo in LANDMARKS:
        x, z = fwd(la, lo)
        ax.scatter([x], [z], s=95, c='#c8102e' if i <= 12 else '#1f3d7a', edgecolors='white', linewidths=1.2, zorder=15)
        ax.text(x, z, str(i), ha='center', va='center', fontsize=5.6, color='white', fontweight='bold', zorder=16)
    # streaming grid (400 m tiles) and the origin
    for gx in np.arange(math.floor(F['x0'] / 400) * 400, F['x1'], 400): ax.axvline(gx, color='#000000', lw=0.15, alpha=0.25, zorder=10)
    for gz in np.arange(math.floor(F['z0'] / 400) * 400, F['z1'], 400): ax.axhline(gz, color='#000000', lw=0.15, alpha=0.25, zorder=10)
    ax.scatter([0], [0], marker='+', s=160, c='black', lw=1.5, zorder=17)
    ax.text(F['x0'] + 120, F['z0'] + 250, 'PROJECT LONDON — MASTER MAP', fontsize=20, fontweight='bold', color='#1d1d1b', zorder=20, va='top',
            bbox=dict(boxstyle='square,pad=0.4', fc='white', ec='#1d1d1b', lw=1.5))
    leg = '\n'.join(f'{z}  {ZONES[z]}' for z in ZONES)
    ax.text(F['x0'] + 120, F['z1'] - 120, leg + '\n\nRed pins 1–12: the original map\'s landmarks. Blue pins 13–20: modern additions.\nGrid: 400 m streaming tiles. + = origin, Charing Cross. Map data © OpenStreetMap contributors (ODbL).',
            fontsize=8.5, color='#1d1d1b', zorder=20, va='bottom', family='DejaVu Sans', bbox=dict(boxstyle='square,pad=0.5', fc='white', ec='#1d1d1b', lw=1.0, alpha=0.93))
    # scale bar 1 km
    sx, sz = F['x1'] - 1600, F['z1'] - 220
    ax.plot([sx, sx + 1000], [sz, sz], color='black', lw=3, zorder=20); ax.text(sx + 500, sz - 80, '1 km', ha='center', fontsize=9, zorder=20)
    fig.savefig(os.path.join(out, 'master_map.png'), dpi=180, facecolor=fig.get_facecolor())
    print('map', os.path.join(out, 'master_map.png'))


if __name__ == '__main__':
    main()
