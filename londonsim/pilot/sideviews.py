#!/usr/bin/env python3
"""Pilot: square-on photos of both sides of the Strand, every ~14 m, cut from one 360° sequence.

  python3 pilot/sideviews.py  ->  pilot/side/<north|south>_<chainage>.jpg + index.json

Mapillary's stored headings for these panoramas are unreliable, so each image's own street axis is found from the
sky: in a street canyon the open sky lies along the street, so the two columns of most sky, half a turn apart, give
the axis; the travel direction (from the sequence's positions along the Strand) says which side is which. A
perspective view is then cut looking straight at each side (90° wide, from 20° down to 58° up), labelled with its
chainage along the Strand, so every building appears in order, square-on, readable.
"""
import json, math, os, io, sys
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photos as PH

H = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(H, 'side'); os.makedirs(OUT, exist_ok=True)
STEP = 12.0
PLUS = {'ctrzEaPC8S': 'south'}      # checked by eye: which side the view a quarter-turn right of the street axis shows


def sky_axis(A):
    """Column (0..W) of the street axis from sky openness; returns the axis column nearest the image centre."""
    Hh, W, _ = A.shape; band = A[int(Hh * 0.08):int(Hh * 0.34)].astype(np.float32)
    r, g, b = band[..., 0], band[..., 1], band[..., 2]; v = band.max(-1)
    sky = ((v > 150) & (b >= r - 5)).mean(0)
    k = W // 36; sm = np.convolve(np.r_[sky[-k:], sky, sky[:k]], np.ones(k) / k, 'same')[k:-k]
    both = sm + np.roll(sm, -W // 2); c = int(np.argmax(both[:W // 2])); cands = [c, c + W // 2]
    return min(cands, key=lambda x: abs(x - W / 2)), float(both[c])


def perspective(A, yaw_col, hfov=90, v_down=-20, v_up=58, out_w=1000):
    Hh, W, _ = A.shape; f = out_w / 2 / math.tan(math.radians(hfov / 2))
    out_h = int(f * (math.tan(math.radians(v_up)) - math.tan(math.radians(v_down)))); out_h = min(out_h, 1100)
    xs = np.arange(out_w) - out_w / 2; ys = f * math.tan(math.radians(v_up)) - np.arange(out_h)
    X, Y = np.meshgrid(xs, ys); lon = np.arctan2(X, f); lat = np.arctan2(Y, np.hypot(X, f))
    cu = (yaw_col + lon / (2 * math.pi) * W) % W; cv = np.clip((0.5 - lat / math.pi) * Hh, 0, Hh - 1)
    i, j = cu.astype(int), cv.astype(int); return Image.fromarray(A[j, i % W])


def main():
    S = json.load(open(os.path.join(H, 'strand_buildings.json'))); cl = LineString(S['centreline'])
    ims = json.load(open(os.path.join(H, 'photos', 'index.json')))
    seq = {}
    for im in ims:
        if (im.get('is_pano') or im.get('camera_type') in ('spherical', 'equirectangular')) and im['captured_at'] > 1.69e12: seq.setdefault(im.get('sequence'), []).append(im)
    index = []; done = {'north': [], 'south': []}
    for sid, L in sorted(seq.items(), key=lambda kv: (-max(i['captured_at'] for i in kv[1]) // 3e10, -len(kv[1]))):
        L.sort(key=lambda im: im['captured_at'])
        g = lambda im: np.array(PH.fwd(*(im.get('geometry') or im['computed_geometry'])['coordinates'][::-1]))
        ch = [cl.project(Point(*g(im))) for im in L]; off = [abs(Point(*g(im)).distance(cl)) for im in L]
        if len(L) < 5 or (max(ch) - min(ch)) < 40: continue
        east = np.polyfit(np.arange(len(ch)), ch, 1)[0] > 0
        print('sequence', sid, len(L), 'images, travelling', 'east' if east else 'west', f'{min(ch):.0f}-{max(ch):.0f} m')
        # which pavement the camera walks on (median signed offset from the centreline): the far side is the other one
        def soff(im):
            p = g(im); s_ = cl.project(Point(*p)); q = np.array(cl.interpolate(s_).coords[0]); q2 = np.array(cl.interpolate(min(s_ + 2, cl.length)).coords[0])
            t = (q2 - q) / (np.linalg.norm(q2 - q) + 1e-9); return float((p - q) @ np.array([t[1], -t[0]]))
        so = np.median([soff(im) for im in L]); far = 'south' if so > 0 else 'north'
        if sid[:10] not in PLUS: continue
        print('   walks on the', 'north' if so > 0 else 'south', 'side; views of the', far, 'side')
        for im, s, o in zip(L, ch, off):
            if o > 25 or (all(any(abs(s - d) < STEP for d in done[sd]) for sd in ('north', 'south'))): continue
            try: A = np.asarray(Image.open(io.BytesIO(PH.get(im['thumb_2048_url']))).convert('RGB'))
            except Exception as ex: print('download failed', ex); continue
            c, strength = sky_axis(A); W = A.shape[1]
            best = None
            for yaw, lab in ((c + W / 4, PLUS[sid[:10]]), (c - W / 4, 'north' if PLUS[sid[:10]] == 'south' else 'south')):
                V = perspective(A, yaw); Va = np.asarray(V)[:int(V.height * 0.3)].astype(np.float32)
                skyf = ((Va.max(-1) > 150) & (Va[..., 2] >= Va[..., 0] - 5)).mean()          # the far side shows more sky
                if best is None or skyf > best[0]: best = (skyf, V, lab)
            skyf, V, far = best
            if any(abs(s - d) < STEP for d in done[far]): continue
            dr = ImageDraw.Draw(V); dr.rectangle([0, 0, 330, 26], fill=(0, 0, 0)); dr.text((6, 7), f'{far} side, chainage {s:.0f} m, {sid[:8]}', fill=(255, 255, 0))
            fn = f'{far}_{int(round(s)):04d}.jpg'; V.save(os.path.join(OUT, fn), quality=86)
            done[far].append(s); index.append({'file': fn, 'side': far, 's': round(s, 1), 'image': im['id'], 'captured': im['captured_at'], 'sky': round(strength, 2)})
    json.dump(sorted(index, key=lambda r: (r['side'], r['s'])), open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
    for side in ('north', 'south'): print(side, sorted(round(d) for d in done[side]))


if __name__ == '__main__':
    main()
