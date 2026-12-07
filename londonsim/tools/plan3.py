#!/usr/bin/env python3
"""Companion to the v3 game map: real London at 1:1, showing how much each part is squeezed and where the playable edge
falls, with the game's 500 m grid pulled back onto real London (lines bunch up where the map squeezes hardest).

  python3 plan3.py data/raw_wide.json data/warp_v3.npz tools/outline_v3.json data/review v3
"""
import json, math, sys, os
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patheffects as pe
from matplotlib.collections import LineCollection
from scipy.interpolate import griddata
sys.path.insert(0, os.path.dirname(__file__))
import review_map as RM
from warp import Warp
from gta_map3 import outline_curve, LABELS


def main():
    rawp, wp, olp, out, tag = sys.argv[1:6]
    R = json.load(open(rawp)); W = Warp(wp); OL = json.load(open(olp))
    ring = outline_curve(OL)
    # inverse warp by scattered interpolation of a fine forward sample
    gx, gz = np.meshgrid(np.arange(-5000, 8600, 30), np.arange(-5800, 6800, 30)); P = np.c_[gx.ravel(), gz.ravel()]; Q = W(P)
    from scipy.interpolate import LinearNDInterpolator
    keep = (Q[:, 0] > -5000) & (Q[:, 0] < 6000) & (Q[:, 1] > -5000) & (Q[:, 1] < 5500)
    LI = LinearNDInterpolator(Q[keep], P[keep])
    inv = lambda T: LI(np.asarray(T, float))
    ring_r = inv(ring)
    x0, x1 = np.nanmin(ring_r[:, 0]) - 700, np.nanmax(ring_r[:, 0]) + 700; z0, z1 = np.nanmin(ring_r[:, 1]) - 1100, np.nanmax(ring_r[:, 1]) + 600
    fig = plt.figure(figsize=((x1 - x0) / 1000 * 1.55, (z1 - z0) / 1000 * 1.55), dpi=140)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(x0, x1); ax.set_ylim(z1, z0); ax.set_aspect('equal'); ax.axis('off'); fig.patch.set_facecolor('#ebe7df')
    sub = {k: [f for f in R[k] if True] for k in ('landuse', 'water', 'highways', 'railways')}
    sub['buildings'] = [b for b in R['buildings'] if x0 - 200 < b[0][0][0][0][0] < x1 + 200 and z0 - 200 < b[0][0][0][0][1] < z1 + 200]
    RM.draw_city(ax, sub, 0.5)
    # squeeze overlay: linear size in the game / real size
    hx, hz = np.meshgrid(np.arange(x0, x1, 40), np.arange(z0, z1, 40)); H = np.c_[hx.ravel(), hz.ravel()]
    s1, s2, det, rot = W.scales(H); S = np.sqrt(np.maximum(det, 0)).reshape(hx.shape)
    from matplotlib.path import Path as MP
    inside = MP(ring_r[~np.isnan(ring_r).any(1)]).contains_points(H).reshape(hx.shape)
    Sm = np.where(inside, S, np.nan)
    im = ax.imshow(Sm, extent=(x0 - 20, x0 - 20 + 40 * hx.shape[1], z0 - 20, z0 - 20 + 40 * hx.shape[0]), origin='lower', cmap='RdYlBu', vmin=0.35, vmax=0.9, alpha=0.42, zorder=10, interpolation='bilinear')
    ax.add_patch(plt.Polygon(np.vstack([[x0 - 9e3, z0 - 9e3], [x1 + 9e3, z0 - 9e3], [x1 + 9e3, z1 + 9e3], [x0 - 9e3, z1 + 9e3]]), closed=True, fc='none', ec='none'))
    # dim outside the playable edge
    from matplotlib.patches import PathPatch
    from matplotlib.path import Path
    rr = ring_r[~np.isnan(ring_r).any(1)]
    outer = np.array([[x0 - 50, z0 - 50], [x1 + 50, z0 - 50], [x1 + 50, z1 + 50], [x0 - 50, z1 + 50], [x0 - 50, z0 - 50]])
    ccw = lambda r: r if (np.dot(r[:-1, 0], r[1:, 1]) - np.dot(r[1:, 0], r[:-1, 1])) > 0 else r[::-1]
    pth = Path(np.vstack([ccw(outer), ccw(rr)[::-1]]), [Path.MOVETO] + [Path.LINETO] * (len(outer) - 2) + [Path.CLOSEPOLY] + [Path.MOVETO] + [Path.LINETO] * (len(rr) - 2) + [Path.CLOSEPOLY])
    ax.add_patch(PathPatch(pth, fc='#3a3a3a', ec='none', alpha=0.55, zorder=11))
    ax.plot(rr[:, 0], rr[:, 1], color='#111', lw=3.2, zorder=12)
    # game grid (every 500 m of the game map) pulled back onto real London
    lines = []
    gx0, gx1, gz0, gz1 = ring[:, 0].min(), ring[:, 0].max(), ring[:, 1].min(), ring[:, 1].max()
    for c in np.arange(math.floor(gx0 / 500) * 500, gx1 + 1, 500):
        T = np.c_[np.full(200, c), np.linspace(gz0 - 300, gz1 + 300, 200)]; lines.append(inv(T))
    for c in np.arange(math.floor(gz0 / 500) * 500, gz1 + 1, 500):
        T = np.c_[np.linspace(gx0 - 300, gx1 + 300, 200), np.full(200, c)]; lines.append(inv(T))
    lines = [l[~np.isnan(l).any(1)] for l in lines]
    ax.add_collection(LineCollection([l for l in lines if len(l) > 1], colors='#1d1d1b', linewidths=0.7, alpha=0.55, zorder=12.5))
    st = [pe.withStroke(linewidth=3.5, foreground='white')]
    for nm, la, lo in LABELS:
        p = RM.fwd(la, lo)
        if x0 < p[0] < x1 and z0 < p[1] < z1: ax.text(p[0], p[1], nm, ha='center', va='center', fontsize=8.5, fontweight='bold', color='#1d1d1b', zorder=14, path_effects=st)
    ax.text(x0 + 150, z0 + 130, f'REAL LONDON AT 1:1 — HOW MAP {tag.upper()} WAS MADE', fontsize=17, fontweight='bold', va='top', zorder=20)
    ax.text(x0 + 150, z0 + 420, 'Everything inside the black line is in the game. Nothing is cut out: the city is squeezed smoothly, so the river, roads and parks all stay joined.\n'
            'Colour = how much each area shrinks (red: close to real size, blue: squeezed most). Thin lines = the game map\'s 500 m grid laid back on real London.',
            fontsize=10.5, va='top', zorder=20, linespacing=1.5)
    cax = fig.add_axes([0.70, 0.035, 0.25, 0.012]); cb = fig.colorbar(im, cax=cax, orientation='horizontal'); cb.solids.set_alpha(1)
    cb.set_ticks([0.4, 0.5, 0.6, 0.7, 0.8, 0.9]); cb.set_ticklabels(['40%', '50%', '60%', '70%', '80%', '90%']); cb.ax.tick_params(labelsize=8)
    cax.set_title('Game size as % of real size', fontsize=9)
    ax.plot([x0 + 200, x0 + 1200], [z1 - 220, z1 - 220], color='black', lw=4, zorder=20); ax.text(x0 + 700, z1 - 300, '1 km (real)', ha='center', fontsize=10, zorder=20)
    fig.savefig(os.path.join(out, f'plan_{tag}.png'), dpi=140, facecolor=fig.get_facecolor()); plt.close(fig)
    # distances, real vs game
    pairs = [('Hyde Park (Serpentine)', (51.5053, -0.1650), 'Tower Bridge', (51.5055, -0.0754)), ('Camden Town station', (51.5392, -0.1426), 'Brixton station', (51.4627, -0.1145)),
             ('Trafalgar Square', (51.5080, -0.1281), 'Tower Bridge', (51.5055, -0.0754)), ('Harrods', (51.4994, -0.1632), 'Bank junction', (51.5133, -0.0890)),
             ('Battersea Power Station', (51.4817, -0.1445), 'Angel junction', (51.5322, -0.1058)), ('Westminster Abbey', (51.4993, -0.1273), 'Camberwell Green', (51.4741, -0.0927)),
             ('Paddington', (51.5154, -0.1755), 'Whitechapel', (51.5195, -0.0597))]
    rows = []
    for a, pa, b, pb in pairs:
        ra, rb = RM.fwd(*pa), RM.fwd(*pb); ga, gb = W([ra])[0], W([rb])[0]
        rows.append([a, b, round(math.dist(ra, rb) / 1000, 1), round(float(np.hypot(*(ga - gb))) / 1000, 1)])
    area = 0.5 * abs(np.dot(ring[:-1, 0], ring[1:, 1]) - np.dot(ring[1:, 0], ring[:-1, 1])) / 1e6
    area_r = 0.5 * abs(np.dot(rr[:-1, 0], rr[1:, 1]) - np.dot(rr[1:, 0], rr[:-1, 1])) / 1e6
    hx2, hz2 = np.meshgrid(np.arange(gx0, gx1, 50), np.arange(gz0, gz1, 50)); T = np.c_[hx2.ravel(), hz2.ravel()]
    T = T[MP(ring).contains_points(T)]; Pi = inv(T); Pi = Pi[~np.isnan(Pi).any(1)]
    s1, s2, det, rot = W.scales(Pi); lin = np.sqrt(det)
    json.dump(dict(area_game_km2=round(area, 1), area_real_km2=round(area_r, 1), size_km=[round((gx1 - gx0) / 1000, 1), round((gz1 - gz0) / 1000, 1)],
                   scale_pct=dict(p5=round(float(np.percentile(lin, 5)) * 100), median=round(float(np.median(lin)) * 100), p95=round(float(np.percentile(lin, 95)) * 100), min=round(float(lin.min()) * 100)),
                   aniso_p95=round(float(np.percentile(s1 / s2, 95)), 2), distances=rows), open(os.path.join(out, f'review_{tag}.json'), 'w'), indent=1)
    print(open(os.path.join(out, f'review_{tag}.json')).read(), file=sys.stderr)


if __name__ == '__main__':
    main()
