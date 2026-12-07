#!/usr/bin/env python3
"""Render the compressed London map for review, and a companion map of real London showing what was kept and cut.

  python3 review_map.py data/raw.json data/raw_c.json tools/layout.json out_dir
"""
import json, math, sys, os
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection, LineCollection
from matplotlib.path import Path
from matplotlib.patches import PathPatch, Rectangle, FancyArrowPatch
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

LAT0, LON0 = 51.50735, -0.12776
K = math.cos(math.radians(LAT0)); RE = 6378137.0
def fwd(lat, lon): return (math.radians(lon - LON0) * RE * K, -math.radians(lat - LAT0) * RE)

GTA = [(1, 'Battersea Power Station', 51.4817, -0.1445), (2, 'Battersea Park', 51.4790, -0.1540), (3, 'Westminster Abbey', 51.4993, -0.1273),
       (4, 'Big Ben & Parliament', 51.5007, -0.1246), (5, 'Buckingham Palace', 51.5014, -0.1419), (6, 'Trafalgar Square', 51.5080, -0.1281),
       (7, 'National Gallery', 51.5089, -0.1283), (8, "St James's Square", 51.5074, -0.1355), (9, "Harrods (Jehad's Dept. Store)", 51.4994, -0.1632),
       (10, 'Piccadilly Circus', 51.5100, -0.1347), (11, 'Tower of London', 51.5081, -0.0759), (12, 'Tower Bridge', 51.5055, -0.0754)]
MODERN = [(13, 'The Shard', 51.5045, -0.0865), (14, 'London Eye', 51.5033, -0.1196), (15, "St Paul's Cathedral", 51.5138, -0.0984), (16, 'Tate Modern', 51.5076, -0.0994),
          (17, 'British Museum', 51.5194, -0.1270), (18, 'Camden Market', 51.5414, -0.1460), (19, '30 St Mary Axe (Gherkin)', 51.5145, -0.0803), (20, 'Brixton Market', 51.4620, -0.1135),
          (21, 'Angel junction', 51.5322, -0.1058), (22, 'Mile End Park', 51.5225, -0.0350), (23, 'Bow Church', 51.5277, -0.0207), (24, 'Victoria station', 51.4952, -0.1441)]
LABELS = [('HYDE PARK', 51.5075, -0.1660), ('KNIGHTSBRIDGE', 51.5005, -0.1640), ('CHELSEA', 51.4880, -0.1690), ('BATTERSEA', 51.4790, -0.1500), ('VICTORIA', 51.4965, -0.1405),
          ('WESTMINSTER', 51.4985, -0.1300), ('ST JAMES\'S', 51.5050, -0.1370), ('MAYFAIR', 51.5090, -0.1450), ('SOHO', 51.5135, -0.1335), ('COVENT GARDEN', 51.5120, -0.1230),
          ('BLOOMSBURY', 51.5185, -0.1250), ('SOUTH BANK', 51.5040, -0.1140), ('VAUXHALL', 51.4840, -0.1230), ('CAMDEN TOWN', 51.5385, -0.1430), ('ANGEL', 51.5335, -0.1040),
          ('THE CITY', 51.5135, -0.0870), ('SOUTHWARK', 51.5020, -0.0950), ('BERMONDSEY', 51.4980, -0.0760), ('ELEPHANT & CASTLE', 51.4950, -0.1000), ('TOWER HILL', 51.5100, -0.0720),
          ('MILE END', 51.5245, -0.0390), ('BOW', 51.5285, -0.0230), ('BRIXTON', 51.4610, -0.1150), ('CAMBERWELL', 51.4735, -0.0915), ('PECKHAM', 51.4710, -0.0660)]


def zones(lay):
    for z in lay['zones']:
        z['R'] = box(z['x0'], z['z0'], z['x1'], z['z1']); z['G'] = box(z['x0'] + z['dx'], z['z0'] + z['dz'], z['x1'] + z['dx'], z['z1'] + z['dz'])
    return lay['zones']


def mapxz(Z, x, y):
    for z in Z:
        if z['x0'] <= x < z['x1'] and z['z0'] <= y < z['z1']: return (x + z['dx'], y + z['dz'])
    return None


def draw_city(ax, D, sc=1.0):
    def fill(polys_list, fc, zo, ec='none', lw=0):
        verts, codes = [], []
        for polys in polys_list:
            for p in polys:
                for ring in [p[0]] + list(p[1]):
                    if len(ring) < 3: continue
                    c = np.array(ring); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
        if verts: ax.add_patch(PathPatch(Path(verts, codes), fc=fc, ec=ec, lw=lw, zorder=zo))
    green = [polys for polys, t, o, k in D['landuse'] if t.get('leisure') in ('park', 'garden', 'common', 'recreation_ground', 'nature_reserve') or t.get('landuse') in ('grass', 'recreation_ground', 'cemetery', 'village_green') or t.get('natural') in ('wood', 'scrub', 'grassland')]
    fill(green, '#b9d3a0', 1)
    fill([polys for polys, t, o, k in D['water']], '#8fb6cf', 2)
    bl = [np.array(polys[0][0]) for polys, t, o, k in D['buildings'] if len(polys[0][0]) >= 3]
    ax.add_collection(PolyCollection(bl, facecolors='#cdc6ba', edgecolors='#b3ab9e', linewidths=0.06 * sc, zorder=3))
    RW = {'motorway': 2.4, 'trunk': 2.2, 'primary': 1.9, 'secondary': 1.5, 'tertiary': 1.15, 'unclassified': 0.7, 'residential': 0.7, 'living_street': 0.6, 'pedestrian': 0.6, 'service': 0.35}
    RC = {'motorway': '#e8a05a', 'trunk': '#e8a05a', 'primary': '#f2c46c', 'secondary': '#f7e09a', 'tertiary': '#ffffff'}
    for cls_set, zo in ((('service', 'living_street', 'pedestrian', 'residential', 'unclassified'), 4), (('tertiary',), 5), (('secondary',), 6), (('primary',), 7), (('trunk', 'motorway'), 8)):
        sel = [(p, t) for p, t, o in D['highways'] if t.get('highway') in cls_set and t.get('tunnel') != 'yes' and t.get('seam') != 'yes']
        segs = [np.array(p) for p, t in sel]; lw = [RW[t['highway']] * sc for p, t in sel]; cl = [RC.get(t['highway'], '#ffffff') for p, t in sel]
        ax.add_collection(LineCollection(segs, colors='#9a9286', linewidths=[w + 0.5 * sc for w in lw], zorder=zo, capstyle='round'))
        ax.add_collection(LineCollection(segs, colors=cl, linewidths=lw, zorder=zo + 0.1, capstyle='round'))
    rails = [np.array(p) for p, t, o in D['railways'] if t.get('railway') in ('rail', 'light_rail') and t.get('tunnel') != 'yes' and t.get('service') not in ('yard', 'siding', 'spur')]
    ax.add_collection(LineCollection(rails, colors='#5a5650', linewidths=0.9 * sc, zorder=9))
    ax.add_collection(LineCollection(rails, colors='#ffffff', linewidths=0.45 * sc, linestyles=(0, (3, 3)), zorder=9.1))


def main():
    rawp, cp, layp, out = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    R = json.load(open(rawp)); C = json.load(open(cp)); lay = json.load(open(layp)); Z = zones(lay)
    F = C['frame']; pad = 250
    x0, x1, z0, z1 = F['x0'] - pad, F['x1'] + pad + 1500, F['z0'] - pad - 450, F['z1'] + pad
    W, H = x1 - x0, z1 - z0
    fig = plt.figure(figsize=(W / 1000 * 3.0, H / 1000 * 3.0), dpi=160)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); ax.axis('off')
    fig.patch.set_facecolor('#d9d4ca'); ax.set_facecolor('#d9d4ca')
    for z in Z:
        gx0, gz0, gx1, gz1 = z['G'].bounds
        ax.add_patch(Rectangle((gx0, gz0), gx1 - gx0, gz1 - gz0, fc='#ebe7df', ec='none', zorder=0.5))
    draw_city(ax, C, 1.2)
    # seams: the new arterial roads
    segs = [np.array(s['pts']) for s in C['seams']]
    ax.add_collection(LineCollection(segs, colors='#7a2a10', linewidths=4.6, zorder=10, capstyle='round'))
    ax.add_collection(LineCollection(segs, colors='#ff6a2a', linewidths=3.2, zorder=10.1, capstyle='round'))
    for z in Z:
        gx0, gz0, gx1, gz1 = z['G'].bounds
        ax.add_patch(Rectangle((gx0, gz0), gx1 - gx0, gz1 - gz0, fc='none', ec='#1d1d1b', lw=0.6, ls=(0, (2, 3)), zorder=11, alpha=0.6))
    for nm, la, lo in LABELS:
        p = mapxz(Z, *fwd(la, lo))
        if p: ax.text(p[0], p[1], nm, ha='center', va='center', fontsize=10, fontweight='bold', color='#1d1d1b', zorder=14,
                      bbox=dict(boxstyle='round,pad=0.25', fc='white', ec='#1d1d1b', lw=0.8, alpha=0.85))
    for lst, colr in ((GTA, '#c8102e'), (MODERN, '#1f3d7a')):
        for i, nm, la, lo in lst:
            p = mapxz(Z, *fwd(la, lo))
            if not p: continue
            ax.scatter([p[0]], [p[1]], s=170, c=colr, edgecolors='white', linewidths=1.6, zorder=15)
            ax.text(p[0], p[1], str(i), ha='center', va='center', fontsize=7.5, color='white', fontweight='bold', zorder=16)
    ax.text(x0 + 140, z0 + 120, 'PROJECT LONDON — COMPRESSED GAME MAP v1 (for review)', fontsize=22, fontweight='bold', color='#1d1d1b', va='top', zorder=20)
    ax.text(x0 + 140, z0 + 380, f"{(F['x1'] - F['x0']) / 1000:.1f} km × {(F['z1'] - F['z0']) / 1000:.1f} km · every street and building at true size · orange = new seam roads where filler was cut",
            fontsize=12, color='#1d1d1b', va='top', zorder=20)
    leg = '\n'.join(f'{i:>2}  {nm}' for i, nm, la, lo in GTA if mapxz(Z, *fwd(la, lo))) + '\n' + '\n'.join(f'{i:>2}  {nm}' for i, nm, la, lo in MODERN if mapxz(Z, *fwd(la, lo)))
    ax.text(x1 - 60, z0 + 700, 'Red: the original map\'s landmarks\nBlue: modern landmarks\n\n' + leg, fontsize=10.5, family='DejaVu Sans Mono', ha='right', va='top', zorder=20,
            bbox=dict(boxstyle='square,pad=0.6', fc='white', ec='#1d1d1b', lw=1.0, alpha=0.93))
    sx, sz = x0 + 200, z1 - 160
    ax.plot([sx, sx + 1000], [sz, sz], color='black', lw=4, zorder=20); ax.text(sx + 500, sz - 70, '1 km', ha='center', fontsize=12, zorder=20)
    ax.text(sx, sz - 180, 'Map data © OpenStreetMap contributors (ODbL)', fontsize=9, zorder=20)
    fig.savefig(os.path.join(out, 'compressed_map.png'), dpi=160, facecolor=fig.get_facecolor()); plt.close(fig)
    # ---- companion: real London with the kept zones, the cut strips and the moves
    Fr = R['frame']; x0, x1, z0, z1 = -3400, 7800, -4200, 5700
    fig = plt.figure(figsize=((x1 - x0) / 1000 * 1.6, (z1 - z0) / 1000 * 1.6), dpi=140)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); ax.axis('off'); fig.patch.set_facecolor('#ebe7df')
    draw_city(ax, R, 0.55)
    kept = unary_union([z['R'] for z in Z])
    cut = box(x0, z0, x1, z1).difference(kept)
    for g in getattr(cut, 'geoms', [cut]):
        if g.geom_type != 'Polygon': continue
        verts, codes = [], []
        for ring in [g.exterior] + list(g.interiors):
            c = np.array(ring.coords); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
        ax.add_patch(PathPatch(Path(verts, codes), fc='#3a3a3a', ec='none', alpha=0.55, zorder=12))
    cols = ['#c8102e', '#0019a8', '#7a2a90', '#00782a', '#e86a10', '#007d8a', '#6a4b2a', '#9b0058', '#2a6a2a', '#b07000']
    for k, z in enumerate(Z):
        ax.add_patch(Rectangle((z['x0'], z['z0']), z['x1'] - z['x0'], z['z1'] - z['z0'], fc='none', ec=cols[k % len(cols)], lw=2.4, zorder=13))
        cx, cz = (z['x0'] + z['x1']) / 2, (z['z0'] + z['z1']) / 2
        ax.text(cx, cz, z['name'], ha='center', va='center', fontsize=10, fontweight='bold', color='white', zorder=15, bbox=dict(boxstyle='round,pad=0.3', fc=cols[k % len(cols)], ec='none', alpha=0.9))
        if abs(z['dx']) + abs(z['dz']) > 1:
            ax.add_patch(FancyArrowPatch((cx, cz + 140), (cx + z['dx'], cz + z['dz'] + 140), arrowstyle='-|>', mutation_scale=22, lw=2.2, color=cols[k % len(cols)], zorder=16))
    ax.text(x0 + 120, z0 + 120, 'REAL LONDON 1:1 — what the compressed map keeps (outlined) and cuts (dark); arrows show each block\'s move', fontsize=15, fontweight='bold', va='top', zorder=20,
            bbox=dict(boxstyle='square,pad=0.4', fc='white', ec='#1d1d1b'))
    ax.plot([x1 - 1400, x1 - 400], [z1 - 200, z1 - 200], color='black', lw=4, zorder=20); ax.text(x1 - 900, z1 - 280, '1 km', ha='center', fontsize=11, zorder=20)
    fig.savefig(os.path.join(out, 'compression_plan.png'), dpi=140, facecolor=fig.get_facecolor()); plt.close(fig)
    # distances
    pairs = [('Hyde Park (Serpentine)', (51.5053, -0.1650), 'Bow Church', (51.5277, -0.0207)), ('Camden Town station', (51.5392, -0.1426), 'Brixton station', (51.4627, -0.1145)),
             ('Trafalgar Square', (51.5080, -0.1281), 'Tower Bridge', (51.5055, -0.0754)), ('Harrods', (51.4994, -0.1632), 'Bank junction', (51.5133, -0.0890)),
             ('Battersea Power Station', (51.4817, -0.1445), 'Angel junction', (51.5322, -0.1058)), ('Westminster Abbey', (51.4993, -0.1273), 'Camberwell Green', (51.4741, -0.0927))]
    rows = []
    for a, pa, b, pb in pairs:
        ra, rb = fwd(*pa), fwd(*pb); ga, gb = mapxz(Z, *ra), mapxz(Z, *rb)
        rd = math.dist(ra, rb); gd = math.dist(ga, gb) if ga and gb else None
        rows.append([a, b, round(rd / 1000, 1), round(gd / 1000, 1) if gd else None])
    json.dump(dict(size=[round((F['x1'] - F['x0']) / 1000, 2), round((F['z1'] - F['z0']) / 1000, 2)], kept_km2=round(kept.area / 1e6, 1), distances=rows,
                   landmarks=[(i, nm, bool(mapxz(Z, *fwd(la, lo)))) for i, nm, la, lo in GTA + MODERN]), open(os.path.join(out, 'review.json'), 'w'), indent=1)
    print(json.dumps(rows), file=sys.stderr)
    print('lost landmarks', [nm for i, nm, la, lo in GTA + MODERN if not mapxz(Z, *fwd(la, lo))], file=sys.stderr)


if __name__ == '__main__':
    main()
