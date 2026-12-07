#!/usr/bin/env python3
"""Render the v3 (continuous warp) game map in GTA pause-map style, plus the companion "how it was squeezed" plan.

  python3 gta_map3.py data/raw_wide.json data/raw_c3.json data/warp_v3.npz tools/outline_v3.json data/review v3 [--quick]
"""
import json, math, sys, os
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patheffects as pe
from matplotlib.collections import PolyCollection, LineCollection
from matplotlib.path import Path
from matplotlib.patches import PathPatch, FancyBboxPatch, Circle, Polygon as MPoly
from scipy.interpolate import splprep, splev
sys.path.insert(0, os.path.dirname(__file__))
import review_map as RM
from warp import Warp

LABELS = [('HYDE PARK', 51.5070, -0.1615), ('KNIGHTSBRIDGE', 51.5005, -0.1640), ('CHELSEA', 51.4880, -0.1690), ('BATTERSEA', 51.4775, -0.1500),
          ('VICTORIA', 51.4965, -0.1405), ('WESTMINSTER', 51.4985, -0.1300), ("ST JAMES'S", 51.5050, -0.1370), ('MAYFAIR', 51.5095, -0.1470), ('SOHO', 51.5135, -0.1335),
          ('COVENT GARDEN', 51.5120, -0.1230), ('BLOOMSBURY', 51.5205, -0.1250), ('SOUTH BANK', 51.5040, -0.1140), ('VAUXHALL', 51.4845, -0.1230),
          ('CAMDEN TOWN', 51.5385, -0.1430), ('ANGEL', 51.5345, -0.1040), ("KING'S CROSS", 51.5325, -0.1225), ('SHOREDITCH', 51.5250, -0.0790),
          ('THE CITY', 51.5150, -0.0890), ('SOUTHWARK', 51.5010, -0.0950), ('BERMONDSEY', 51.4975, -0.0700), ('ELEPHANT & CASTLE', 51.4935, -0.1000),
          ('TOWER HILL', 51.5100, -0.0720), ('BRIXTON', 51.4605, -0.1150), ('CAMBERWELL', 51.4735, -0.0915), ('KENNINGTON', 51.4835, -0.1080),
          ('WHITECHAPEL', 51.5170, -0.0620), ('WAPPING', 51.5040, -0.0580), ('PADDINGTON', 51.5160, -0.1760), ('REGENT\'S PARK', 51.5290, -0.1540),
          ('MARYLEBONE', 51.5200, -0.1500), ('PIMLICO', 51.4895, -0.1370), ('STOCKWELL', 51.4720, -0.1210), ('KENSINGTON', 51.5010, -0.1900), ('PRIMROSE HILL', 51.5394, -0.1608), ('HOXTON', 51.5300, -0.0800)]
GTA = RM.GTA
MODERN = [(13, 'The Shard', 51.5045, -0.0865), (14, 'London Eye', 51.5033, -0.1196), (15, "St Paul's Cathedral", 51.5138, -0.0984), (16, 'Tate Modern', 51.5076, -0.0994),
          (17, 'British Museum', 51.5194, -0.1270), (18, 'Camden Market', 51.5414, -0.1460), (19, '30 St Mary Axe (Gherkin)', 51.5145, -0.0803), (20, 'Brixton Market', 51.4620, -0.1135),
          (21, 'Angel junction', 51.5322, -0.1058), (22, "King's Cross & St Pancras", 51.5308, -0.1238), (23, 'Boxpark Shoreditch', 51.5233, -0.0757), (24, 'Victoria station', 51.4952, -0.1441),
          (25, 'Natural History Museum', 51.4966, -0.1764), (26, 'Royal Albert Hall', 51.5010, -0.1774), (27, 'The Oval', 51.4837, -0.1150), (28, 'St Katharine Docks', 51.5065, -0.0710)]

GREEN = lambda t: t.get('leisure') in ('park', 'garden', 'common', 'recreation_ground', 'nature_reserve', 'pitch', 'golf_course') or t.get('landuse') in ('grass', 'recreation_ground', 'cemetery', 'village_green', 'allotments', 'meadow', 'forest') or t.get('natural') in ('wood', 'scrub', 'grassland', 'heath')


def outline_curve(OL, n=1200):
    P = np.array(OL['pts'], float)
    if len(P) < 4:
        x0, z0, x1, z1 = OL['frame']; return np.array([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]])
    P = np.vstack([P, P[:1]])
    tck, u = splprep([P[:, 0], P[:, 1]], s=OL.get('smooth', 0), per=1)
    x, z = splev(np.linspace(0, 1, n), tck)
    return np.c_[x, z]


def path_of(polys_list):
    verts, codes = [], []
    for polys in polys_list:
        for p in polys:
            for ring in [p[0]] + list(p[1]):
                if len(ring) < 3: continue
                c = np.asarray(ring); verts.extend(c.tolist()); codes.extend([Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY])
    return Path(verts, codes) if verts else None


ROADW = {'motorway': 5.0, 'trunk': 5.0, 'primary': 4.0, 'secondary': 3.3, 'tertiary': 2.6, 'unclassified': 1.6, 'residential': 1.6, 'living_street': 1.4, 'pedestrian': 1.3, 'service': 0.8}
ROADC = {'motorway': '#f2c14e', 'trunk': '#f2c14e', 'primary': '#f4f4f0', 'secondary': '#e6e6e2', 'tertiary': '#cfd2d2', 'unclassified': '#a9aeae', 'residential': '#a9aeae',
         'living_street': '#a0a5a5', 'pedestrian': '#8c9a8c', 'service': '#7d8383'}


def keep_road(t):
    """Generalise: where the map is squeezed, drop the smallest streets so blocks keep a London-sized grain."""
    hw = t.get('highway'); s = t.get('_s', 1)
    if hw not in ROADW or t.get('tunnel') == 'yes' or t.get('area') == 'yes': return False
    if hw == 'service': return s > 0.85 and t.get('service') not in ('parking_aisle', 'driveway')
    return True


PAL_IN = dict(land='#2f3533', green='#2e5a34', water='#1d5b86', bld='#434a47', road=None, rail='#8a8f8f', railbg='#1c201f', a=1.0)
PAL_OUT = dict(land='#1a2023', green='#1c2c22', water='#14324a', bld='#22282a', road='#363d3f', rail='#30373a', railbg='#15191b', a=1.0)


def draw_map(ax, C, clip, pal=PAL_IN, zb=0):
    def clipped(artist):
        artist.set_clip_path(clip); return artist
    ax.add_patch(clipped(PathPatch(clip.get_path(), fc=pal['land'], ec='none', zorder=zb + 0.5, transform=ax.transData)))
    p = path_of([polys for polys, t, o, k in C['landuse'] if GREEN(t)])
    if p: ax.add_patch(clipped(PathPatch(p, fc=pal['green'], ec='none', zorder=zb + 1)))
    p = path_of([polys for polys, t, o, k in C['water']])
    if p: ax.add_patch(clipped(PathPatch(p, fc=pal['water'], ec='none', zorder=zb + 2)))
    bl = [np.asarray(polys[0][0]) for polys, t, o, k in C['buildings'] if len(polys[0][0]) >= 3]
    ax.add_collection(clipped(PolyCollection(bl, facecolors=pal['bld'], edgecolors='none', zorder=zb + 3)))
    for cls_set, zo in ((('service', 'living_street', 'pedestrian'), 4), (('residential', 'unclassified'), 4.5), (('tertiary',), 5), (('secondary',), 6), (('primary',), 7), (('trunk', 'motorway'), 8)):
        sel = [(p, t) for p, t, o in C['highways'] if t.get('highway') in cls_set and keep_road(t)]
        if not sel: continue
        ax.add_collection(clipped(LineCollection([np.asarray(p) for p, t in sel], colors=[pal['road'] or ROADC[t['highway']] for p, t in sel], linewidths=[ROADW[t['highway']] for p, t in sel],
                                                 zorder=zb + zo, capstyle='round', joinstyle='round')))
    rails = [np.asarray(p) for p, t, o in C['railways'] if t.get('railway') in ('rail', 'light_rail') and t.get('tunnel') != 'yes' and t.get('service') not in ('yard', 'siding', 'spur')]
    ax.add_collection(clipped(LineCollection(rails, colors=pal['railbg'], linewidths=2.4, zorder=zb + 9)))
    ax.add_collection(clipped(LineCollection(rails, colors=pal['rail'], linewidths=1.0, linestyles=(0, (4, 3)), zorder=zb + 9.1)))


def main():
    rawp, cp, wp, olp, out, tag = sys.argv[1:7]; quick = '--quick' in sys.argv
    os.makedirs(out, exist_ok=True)
    C = json.load(open(cp)); W = Warp(wp); OL = json.load(open(olp))
    ring = outline_curve(OL)
    x0, z0, x1, z1 = ring[:, 0].min(), ring[:, 1].min(), ring[:, 0].max(), ring[:, 1].max()
    pad = 760; leg_w = 0 if quick else 1900
    X0, X1, Z0, Z1 = (x0 - pad, x1 + pad, z0 - pad, z1 + pad) if quick else (x0 - 450, x1 + 380 + leg_w, z0 - 900, z1 + 520)
    sc = 1.6 if quick else 3.2
    fig = plt.figure(figsize=((X1 - X0) / 1000 * sc, (Z1 - Z0) / 1000 * sc), dpi=100 if quick else 150)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(X0, X1); ax.set_ylim(Z1, Z0); ax.set_aspect('equal'); ax.axis('off')
    fig.patch.set_facecolor('#0f1a24'); ax.set_facecolor('#0f1a24')
    # faint city beyond the edge (out of bounds), then the playable area on top
    # the city carries on beyond the edge: drawn dim, fading out, so the playable area reads as part of London
    ccw = lambda r: r if (np.dot(r[:-1, 0], r[1:, 1]) - np.dot(r[1:, 0], r[:-1, 1])) > 0 else r[::-1]
    fade = 700
    from shapely.geometry import Polygon as SPoly
    outer_r = np.array(SPoly(ring).buffer(fade, resolution=32).exterior.coords)
    out_path = Path(np.vstack([ccw(outer_r), ccw(ring)[::-1]]), [Path.MOVETO] + [Path.LINETO] * (len(outer_r) - 2) + [Path.CLOSEPOLY] + [Path.MOVETO] + [Path.LINETO] * (len(ring) - 2) + [Path.CLOSEPOLY])
    oclip = PathPatch(out_path, transform=ax.transData); ax.add_patch(oclip); oclip.set_visible(False)
    draw_map(ax, C, oclip, PAL_OUT, zb=0)
    for k in range(14):   # fade to the background
        r = np.array(SPoly(ring).buffer(fade * (k + 1) / 14, resolution=32).exterior.coords)
        ax.add_patch(PathPatch(Path(np.vstack([ccw(np.array(SPoly(ring).buffer(fade * 1.02 + 2000).exterior.coords)), ccw(r)[::-1]]),
                                    [Path.MOVETO] + [Path.LINETO] * (len(np.array(SPoly(ring).buffer(fade * 1.02 + 2000).exterior.coords)) - 2) + [Path.CLOSEPOLY] + [Path.MOVETO] + [Path.LINETO] * (len(r) - 2) + [Path.CLOSEPOLY]),
                               fc='#0f1a24', ec='none', alpha=0.13, zorder=10.5))
    clip = MPoly(ring, closed=True, transform=ax.transData); ax.add_patch(clip); clip.set_visible(False)
    draw_map(ax, C, clip, PAL_IN, zb=11)
    # edge line with a soft glow
    for lw, al in ((9, 0.10), (5, 0.18), (2.2, 0.95)):
        ax.plot(ring[:, 0], ring[:, 1], color='#d7e3ea', lw=lw, zorder=22.5, alpha=al, solid_joinstyle='round')
    stroke = [pe.withStroke(linewidth=4.5, foreground='#0b0f12')]
    from matplotlib.path import Path as MP
    inside = MP(ring).contains_point
    for nm, la, lo in LABELS:
        p = W([RM.fwd(la, lo)])[0]
        if inside(p): ax.text(p[0], p[1], nm, ha='center', va='center', fontsize=16 if not quick else 8, fontweight='heavy', color='#ffffff', zorder=24, path_effects=stroke)
    shown = []
    for lst, colr in ((GTA, '#e0262c'), (MODERN, '#2f6fd6')):
        for i, nm, la, lo in lst:
            p = W([RM.fwd(la, lo)])[0]
            if not inside(p): continue
            shown.append(i)
            ax.add_patch(Circle(p, 62, fc=colr, ec='white', lw=2.0, zorder=25))
            ax.text(p[0], p[1], str(i), ha='center', va='center', fontsize=10.5 if not quick else 5, color='white', fontweight='bold', zorder=26)
    area = 0.5 * abs(np.dot(ring[:-1, 0], ring[1:, 1]) - np.dot(ring[1:, 0], ring[:-1, 1])) / 1e6
    if not quick:
        ax.text(x0, Z0 + 120, 'PROJECT LONDON', fontsize=44, fontweight='heavy', color='white', va='top', zorder=30, path_effects=[pe.withStroke(linewidth=6, foreground='#0b0f12')])
        ax.text(x0 + 10, Z0 + 440, f"GAME MAP {tag.upper()} FOR REVIEW  ·  {(x1 - x0) / 1000:.1f} × {(z1 - z0) / 1000:.1f} km  ·  {area:.0f} km² playable  ·  one continuous map, real London gently squeezed",
                fontsize=15, color='#c9d1d6', va='top', zorder=30)
        lx = x1 + 380 + 80; y = z0 + 40
        ax.add_patch(FancyBboxPatch((lx - 60, y - 80), 1760, z1 - z0 - 40, boxstyle='round,pad=20', fc='#151f29', ec='#3a4652', lw=1.5, zorder=29))
        for title, colr, lst in (('Original map landmarks', '#e0262c', GTA), ('Modern landmarks', '#2f6fd6', MODERN)):
            ax.text(lx, y, title.upper(), fontsize=14, fontweight='bold', color='white', va='top', zorder=30); y += 200
            for i, nm, la, lo in lst:
                if i not in shown: continue
                ax.add_patch(Circle((lx + 50, y + 30), 45, fc=colr, ec='white', lw=1.5, zorder=30)); ax.text(lx + 50, y + 30, str(i), ha='center', va='center', fontsize=9, color='white', fontweight='bold', zorder=31)
                ax.text(lx + 130, y + 30, nm, fontsize=12.5, color='#e6ebee', va='center', zorder=30); y += 128
            y += 110
        for lab, col, w in [('Main roads (red routes)', '#f2c14e', 5), ('A roads', '#f4f4f0', 4), ('Streets', '#a9aeae', 1.8), ('Rail', '#8a8f8f', 1.2)]:
            ax.plot([lx + 10, lx + 150], [y, y], color=col, lw=w * 1.4, zorder=30, solid_capstyle='round'); ax.text(lx + 200, y, lab, fontsize=12.5, color='#e6ebee', va='center', zorder=30); y += 115
        sx, sz = x0 + 60, z1 + 330
        ax.plot([sx, sx + 1000], [sz, sz], color='white', lw=5, zorder=30); ax.text(sx + 500, sz - 90, '1 km (game)', ha='center', fontsize=14, color='white', zorder=30)
        ax.text(x1, sz, 'Map data © OpenStreetMap contributors (ODbL)', ha='right', fontsize=11, color='#8f9aa3', zorder=30, va='center')
    else:
        # grid for designing the outline
        for gx in range(int(X0 // 500 * 500), int(X1), 500): ax.axvline(gx, color='#ff4fd8', lw=0.4, alpha=0.5, zorder=27)
        for gz in range(int(Z0 // 500 * 500), int(Z1), 500): ax.axhline(gz, color='#ff4fd8', lw=0.4, alpha=0.5, zorder=27)
        for gx in range(int(X0 // 1000 * 1000), int(X1), 1000):
            for gz in range(int(Z0 // 1000 * 1000), int(Z1), 1000): ax.text(gx + 20, gz + 60, f'{gx},{gz}', fontsize=8, color='#ffffff', zorder=27, bbox=dict(fc='#b0208a', ec='none', pad=0.5))
    fig.savefig(os.path.join(out, f'gta_map_{tag}{"_quick" if quick else ""}.png'), dpi=fig.dpi, facecolor=fig.get_facecolor()); plt.close(fig)
    print('area km2', round(area, 1), 'bbox', round(x1 - x0), round(z1 - z0), 'shown', len(shown), file=sys.stderr)


if __name__ == '__main__':
    main()
