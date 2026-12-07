#!/usr/bin/env python3
"""Render a compressed layout as a GTA-style game map (dark land, light streets, blue water, district names, blips),
plus the companion plan of real London (kept blocks, cuts, moves) and the distances.

  python3 gta_map.py data/raw_wide.json data/raw_c2.json tools/layout_v2.json out_dir v2
"""
import json, math, sys, os
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patheffects as pe
from matplotlib.collections import PolyCollection, LineCollection
from matplotlib.path import Path
from matplotlib.patches import PathPatch, Rectangle, FancyBboxPatch, Circle
sys.path.insert(0, os.path.dirname(__file__))
import review_map as RM

LABELS = [l for l in RM.LABELS if l[0] not in ('HYDE PARK', 'CHELSEA')] + [('HYDE PARK', 51.5070, -0.1615), ('CHELSEA', 51.4932, -0.1585), ('KING\'S CROSS', 51.5315, -0.1225), ('SHOREDITCH', 51.5245, -0.0775), ('BAYSWATER', 51.5115, -0.1800)]
MODERN = [m if m[0] != 22 else (22, 'Mile End Park', 51.5265, -0.0365) for m in RM.MODERN] + [(25, "King's Cross & St Pancras", 51.5308, -0.1238), (26, 'Boxpark Shoreditch', 51.5233, -0.0757)]


def poly_fill(ax, polys_list, fc, zo):
    verts, codes = [], []
    for polys in polys_list:
        for p in polys:
            for ring in [p[0]] + list(p[1]):
                if len(ring) < 3: continue
                c = np.array(ring); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
    if verts: ax.add_patch(PathPatch(Path(verts, codes), fc=fc, ec='none', zorder=zo))


def draw_gta(ax, D, Z):
    for z in Z:
        x0, z0, x1, z1 = z['G'].bounds
        ax.add_patch(Rectangle((x0, z0), x1 - x0, z1 - z0, fc='#2f3533', ec='none', zorder=0.5))
    green = [polys for polys, t, o, k in D['landuse'] if t.get('leisure') in ('park', 'garden', 'common', 'recreation_ground', 'nature_reserve', 'pitch', 'golf_course') or t.get('landuse') in ('grass', 'recreation_ground', 'cemetery', 'village_green', 'allotments') or t.get('natural') in ('wood', 'scrub', 'grassland')]
    poly_fill(ax, green, '#2e5a34', 1)
    poly_fill(ax, [polys for polys, t, o, k in D['water']], '#1d5b86', 2)
    bl = [np.array(polys[0][0]) for polys, t, o, k in D['buildings'] if len(polys[0][0]) >= 3]
    ax.add_collection(PolyCollection(bl, facecolors='#434a47', edgecolors='none', zorder=3))
    W = {'motorway': 5.0, 'trunk': 5.0, 'primary': 4.0, 'secondary': 3.3, 'tertiary': 2.6, 'unclassified': 1.6, 'residential': 1.6, 'living_street': 1.4, 'pedestrian': 1.3, 'service': 0.8}
    C = {'motorway': '#f2c14e', 'trunk': '#f2c14e', 'primary': '#f4f4f0', 'secondary': '#e6e6e2', 'tertiary': '#cfd2d2', 'unclassified': '#a9aeae', 'residential': '#a9aeae',
         'living_street': '#a0a5a5', 'pedestrian': '#8c9a8c', 'service': '#7d8383'}
    for cls_set, zo in ((('service', 'living_street', 'pedestrian'), 4), (('residential', 'unclassified'), 4.5), (('tertiary',), 5), (('secondary',), 6), (('primary',), 7), (('trunk', 'motorway'), 8)):
        sel = [(p, t) for p, t, o in D['highways'] if t.get('highway') in cls_set and t.get('tunnel') != 'yes']
        if not sel: continue
        segs = [np.array(p) for p, t in sel]
        ax.add_collection(LineCollection(segs, colors=[C[t['highway']] for p, t in sel], linewidths=[W[t['highway']] for p, t in sel], zorder=zo, capstyle='round', joinstyle='round'))
    rails = [np.array(p) for p, t, o in D['railways'] if t.get('railway') in ('rail', 'light_rail') and t.get('tunnel') != 'yes' and t.get('service') not in ('yard', 'siding', 'spur')]
    ax.add_collection(LineCollection(rails, colors='#1c201f', linewidths=2.4, zorder=9))
    ax.add_collection(LineCollection(rails, colors='#8a8f8f', linewidths=1.0, linestyles=(0, (4, 3)), zorder=9.1))


def main():
    rawp, cp, layp, out, tag = sys.argv[1:6]
    os.makedirs(out, exist_ok=True)
    R = json.load(open(rawp)); C = json.load(open(cp)); lay = json.load(open(layp)); Z = RM.zones(lay)
    F = C['frame']; pad = 380
    x0, x1, z0, z1 = F['x0'] - pad, F['x1'] + pad + 1750, F['z0'] - pad - 520, F['z1'] + pad
    fig = plt.figure(figsize=((x1 - x0) / 1000 * 3.2, (z1 - z0) / 1000 * 3.2), dpi=150)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); ax.axis('off')
    fig.patch.set_facecolor('#0f1a24'); ax.set_facecolor('#0f1a24')
    draw_gta(ax, C, Z)
    stroke = [pe.withStroke(linewidth=4.5, foreground='#0b0f12')]
    for nm, la, lo in LABELS:
        p = RM.mapxz(Z, *RM.fwd(la, lo))
        if p: ax.text(p[0], p[1], nm, ha='center', va='center', fontsize=17, fontweight='heavy', color='#ffffff', zorder=14, path_effects=stroke, family='DejaVu Sans Condensed' if 'DejaVu Sans Condensed' else None)
    for lst, colr in ((RM.GTA, '#e0262c'), (MODERN, '#2f6fd6')):
        for i, nm, la, lo in lst:
            p = RM.mapxz(Z, *RM.fwd(la, lo))
            if not p: continue
            ax.add_patch(Circle(p, 62, fc=colr, ec='white', lw=2.0, zorder=15))
            ax.text(p[0], p[1], str(i), ha='center', va='center', fontsize=10.5, color='white', fontweight='bold', zorder=16)
    ax.text(F['x0'], z0 + 150, 'PROJECT LONDON', fontsize=44, fontweight='heavy', color='white', va='top', zorder=20, path_effects=[pe.withStroke(linewidth=6, foreground='#0b0f12')])
    ax.text(F['x0'] + 10, z0 + 470, f"GAME MAP {tag.upper()} FOR REVIEW  ·  {(F['x1'] - F['x0']) / 1000:.1f} × {(F['z1'] - F['z0']) / 1000:.1f} km  ·  real streets and buildings at true size, filler cut out",
            fontsize=15, color='#c9d1d6', va='top', zorder=20)
    # legend panel on the right
    lx = F['x1'] + pad + 80
    leg = [('Original map landmarks', '#e0262c', RM.GTA), ('Modern landmarks', '#2f6fd6', MODERN)]
    y = F['z0'] + 40
    ax.add_patch(FancyBboxPatch((lx - 60, y - 80), 1640, F['z1'] - F['z0'] + 60, boxstyle='round,pad=20', fc='#151f29', ec='#3a4652', lw=1.5, zorder=19))
    for title, colr, lst in leg:
        ax.text(lx, y, title.upper(), fontsize=14, fontweight='bold', color='white', va='top', zorder=20); y += 210
        for i, nm, la, lo in lst:
            if not RM.mapxz(Z, *RM.fwd(la, lo)): continue
            ax.add_patch(Circle((lx + 50, y + 30), 45, fc=colr, ec='white', lw=1.5, zorder=20)); ax.text(lx + 50, y + 30, str(i), ha='center', va='center', fontsize=9, color='white', fontweight='bold', zorder=21)
            ax.text(lx + 130, y + 30, nm, fontsize=12.5, color='#e6ebee', va='center', zorder=20); y += 135
        y += 120
    for k, (lab, col, w) in enumerate([('Main roads (red routes)', '#f2c14e', 5), ('A roads', '#f4f4f0', 4), ('Streets', '#a9aeae', 1.8), ('Rail', '#8a8f8f', 1.2)]):
        ax.plot([lx + 10, lx + 150], [y, y], color=col, lw=w * 1.4, zorder=20, solid_capstyle='round'); ax.text(lx + 200, y, lab, fontsize=12.5, color='#e6ebee', va='center', zorder=20); y += 120
    sx, sz = F['x0'] + 60, F['z1'] + 230
    ax.plot([sx, sx + 1000], [sz, sz], color='white', lw=5, zorder=20); ax.text(sx + 500, sz - 90, '1 km', ha='center', fontsize=14, color='white', zorder=20)
    ax.text(F['x1'], sz, 'Map data © OpenStreetMap contributors (ODbL)', ha='right', fontsize=11, color='#8f9aa3', zorder=20, va='center')
    fig.savefig(os.path.join(out, f'gta_map_{tag}.png'), dpi=150, facecolor=fig.get_facecolor()); plt.close(fig)
    # companion plan on real London
    x0, x1, z0, z1 = -3400, 7800, -4400, 5900
    fig = plt.figure(figsize=((x1 - x0) / 1000 * 1.6, (z1 - z0) / 1000 * 1.6), dpi=140)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); ax.axis('off'); fig.patch.set_facecolor('#ebe7df')
    RM.draw_city(ax, R, 0.55)
    from shapely.geometry import box
    from shapely.ops import unary_union
    kept = unary_union([z['R'] for z in Z]); cut = box(x0, z0, x1, z1).difference(kept)
    for g in getattr(cut, 'geoms', [cut]):
        if g.geom_type != 'Polygon': continue
        verts, codes = [], []
        for ring in [g.exterior] + list(g.interiors):
            c = np.array(ring.coords); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
        ax.add_patch(PathPatch(Path(verts, codes), fc='#3a3a3a', ec='none', alpha=0.58, zorder=12))
    cols = ['#c8102e', '#0019a8', '#7a2a90', '#00782a', '#e86a10', '#007d8a', '#6a4b2a', '#9b0058', '#2a6a2a', '#b07000', '#335577', '#aa3366']
    from matplotlib.patches import FancyArrowPatch
    for k, z in enumerate(Z):
        c = cols[k % len(cols)]
        ax.add_patch(Rectangle((z['x0'], z['z0']), z['x1'] - z['x0'], z['z1'] - z['z0'], fc='none', ec=c, lw=2.4, zorder=13))
        cx, cz = (z['x0'] + z['x1']) / 2, (z['z0'] + z['z1']) / 2
        ax.text(cx, cz, z['name'], ha='center', va='center', fontsize=10, fontweight='bold', color='white', zorder=15, bbox=dict(boxstyle='round,pad=0.3', fc=c, ec='none', alpha=0.9))
        if abs(z['dx']) + abs(z['dz']) > 1:
            ax.add_patch(FancyArrowPatch((cx, cz + 140), (cx + z['dx'], cz + z['dz'] + 140), arrowstyle='-|>', mutation_scale=22, lw=2.2, color=c, zorder=16))
    ax.text(x0 + 120, z0 + 120, f'REAL LONDON 1:1 — the blocks the {tag} map keeps (outlined) and cuts (dark); arrows show where each block moves', fontsize=15, fontweight='bold', va='top', zorder=20,
            bbox=dict(boxstyle='square,pad=0.4', fc='white', ec='#1d1d1b'))
    ax.plot([x1 - 1400, x1 - 400], [z1 - 200, z1 - 200], color='black', lw=4, zorder=20); ax.text(x1 - 900, z1 - 280, '1 km', ha='center', fontsize=11, zorder=20)
    fig.savefig(os.path.join(out, f'plan_{tag}.png'), dpi=140, facecolor=fig.get_facecolor()); plt.close(fig)
    pairs = [('Hyde Park (Serpentine)', (51.5053, -0.1650), 'Bow Church', (51.5277, -0.0207)), ('Camden Town station', (51.5392, -0.1426), 'Brixton station', (51.4627, -0.1145)),
             ('Trafalgar Square', (51.5080, -0.1281), 'Tower Bridge', (51.5055, -0.0754)), ('Harrods', (51.4994, -0.1632), 'Bank junction', (51.5133, -0.0890)),
             ('Battersea Power Station', (51.4817, -0.1445), 'Angel junction', (51.5322, -0.1058)), ('Westminster Abbey', (51.4993, -0.1273), 'Camberwell Green', (51.4741, -0.0927))]
    rows = []
    for a, pa, b, pb in pairs:
        ra, rb = RM.fwd(*pa), RM.fwd(*pb); ga, gb = RM.mapxz(Z, *ra), RM.mapxz(Z, *rb)
        rows.append([a, b, round(math.dist(ra, rb) / 1000, 1), round(math.dist(ga, gb) / 1000, 1) if ga and gb else None])
    lost = [nm for i, nm, la, lo in RM.GTA + MODERN if not RM.mapxz(Z, *RM.fwd(la, lo))]
    json.dump(dict(distances=rows, lost=lost), open(os.path.join(out, f'review_{tag}.json'), 'w'), indent=1)
    print(rows, '\nlost', lost, file=sys.stderr)


if __name__ == '__main__':
    main()
