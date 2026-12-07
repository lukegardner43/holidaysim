#!/usr/bin/env python3
"""Pilot: street photos for every Strand frontage from Mapillary (CC BY-SA 4.0), straightened onto the façade plane.

  MAPILLARY_TOKEN=MLY|... python3 pilot/photos.py [--limit N] [--only osmid]

1. Lists every Mapillary image in the Strand's bounding box (Graph API v4, tiled bbox queries).
2. For each frontage picks the best few views: camera across the street, facing the front, within 8–45 m, recent.
3. Downloads them (2048 px) and projects the façade plane into each, using the image's computed position and compass
   angle (perspective cameras with their focal length, or 360° panoramas), giving a straightened façade at 40 px/m.
4. Writes pilot/photos/<osm id>/: view_k.jpg (photo with the façade outline drawn), rect_k.jpg (straightened façade),
   and credits.json (photographer, image id, date, licence) for the in-game credits.
Pose errors of a few metres or degrees are common, so the outline drawn on each photo shows how well a view lines up.
"""
import json, math, os, sys, time, io, urllib.request, urllib.parse
import numpy as np
from shapely.geometry import LineString
from PIL import Image, ImageDraw

H = os.path.dirname(os.path.abspath(__file__))
LAT0, LON0 = 51.50735, -0.12776; K = math.cos(math.radians(LAT0)); RE = 6378137.0
fwd = lambda lat, lon: (math.radians(lon - LON0) * RE * K, -math.radians(lat - LAT0) * RE)
inv = lambda x, z: (LAT0 - math.degrees(z / RE), LON0 + math.degrees(x / (RE * K)))
TOKEN = os.environ.get('MAPILLARY_TOKEN') or (open(os.path.join(H, '.mapillary_token')).read().strip() if os.path.exists(os.path.join(H, '.mapillary_token')) else None)
API = 'https://graph.mapillary.com'
FIELDS = 'id,sequence,captured_at,computed_compass_angle,compass_angle,computed_geometry,geometry,camera_type,camera_parameters,is_pano,width,height,thumb_2048_url,creator'
CAM_H = 2.2     # camera height above the road, metres (most London sequences are car- or bike-mounted)


def get(url, tries=4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'ProjectLondonPilot/0.1'}), timeout=60) as r: return r.read()
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(3 * (k + 1))


def list_images(bbox):
    """All images in bbox (lon0, lat0, lon1, lat1), queried in small tiles (the API caps results per call)."""
    out = {}; lo0, la0, lo1, la1 = bbox; st = 0.0015
    for lo in np.arange(lo0, lo1, st):
        for la in np.arange(la0, la1, st):
            q = urllib.parse.urlencode({'access_token': TOKEN, 'fields': FIELDS, 'bbox': f'{lo:.6f},{la:.6f},{min(lo + st, lo1):.6f},{min(la + st, la1):.6f}', 'limit': 2000})
            d = json.loads(get(f'{API}/images?{q}'))
            for im in d.get('data', []): out[im['id']] = im
            time.sleep(0.2)
    return list(out.values())


def pose(im):
    if '_pose' in im: return np.array(im['_pose'][0]), im['_pose'][1], True
    g = (im.get('computed_geometry') or im.get('geometry'))['coordinates']; x, z = fwd(g[1], g[0])
    a = im.get('computed_compass_angle', im.get('compass_angle')) or 0.0
    pano = bool(im.get('is_pano')) or im.get('camera_type') in ('spherical', 'equirectangular')
    return np.array([x, z]), math.radians(a), pano


def project(im, P, W, Hh, base):
    """World points P [n,3] (x, y up, z) -> image pixel coords [n,2] (NaN when behind the camera)."""
    c, a, pano = pose(im); f_dir = np.array([math.sin(a), -math.cos(a)]); r_dir = np.array([math.cos(a), math.sin(a)])
    d = P[:, [0, 2]] - c; dy = P[:, 1] - (base + CAM_H)
    xf, xr = d @ f_dir, d @ r_dir
    if pano:
        lon = np.arctan2(xr, xf); lat = np.arctan2(dy, np.hypot(xf, xr))
        return np.c_[W * (0.5 + lon / (2 * math.pi)), Hh * (0.5 - lat / math.pi)]
    cp = im.get('camera_parameters') or [0.8, 0, 0]; f = cp[0] * max(W, Hh); k1 = cp[1] if len(cp) > 1 else 0; k2 = cp[2] if len(cp) > 2 else 0
    with np.errstate(divide='ignore', invalid='ignore'):
        x, y = xr / xf, -dy / xf; r2 = x * x + y * y; dist = 1 + k1 * r2 + k2 * r2 * r2
        uv = np.c_[W / 2 + f * x * dist, Hh / 2 + f * y * dist]
    uv[xf <= 0.5] = np.nan
    return uv


def refine_pose(img, im, posts, base, e, n, q):
    """Correct a panorama's place in the street (along it, and how far from the façade) and a little heading, so the
    mapped building edges on this side line up with vertical edges in it. posts: [(x, z, top)] on the façade line
    through q (direction e, n pointing to the road). In a level 360° image a vertical line in the world is a single
    column, so a pose is scored by the edge strength along the columns where it puts the posts."""
    A = np.asarray(img.convert('L').resize((2048, 1024)), np.float32); W, Hh = 2048, 1024
    G = np.abs(A[:, 2:] - A[:, :-2]); G = np.pad(G, ((0, 0), (1, 1))); G = np.maximum(G, np.roll(G, 1, 1)); G = np.maximum(G, np.roll(G, -1, 1))
    c0, a0, _ = pose(im); P = np.array(posts, float); t0 = (c0 - q) @ e
    def evaluate(cands, angs):
        best = (-1, None, None)
        for c in cands:
            d = P[:, :2] - c; dist = np.hypot(d[:, 0], d[:, 1])
            ts = np.linspace(0.12, 0.85, 20); hy = P[:, 2][:, None] * ts[None, :] - CAM_H
            lat = np.arctan2(hy, dist[:, None]); rows = np.clip((Hh * (0.5 - lat / math.pi)).astype(int), 0, Hh - 1)
            for ang in angs:
                f = np.array([math.sin(ang), -math.cos(ang)]); r = np.array([math.cos(ang), math.sin(ang)])
                col = ((W * (0.5 + np.arctan2(d @ r, d @ f) / (2 * math.pi))).astype(int)) % W
                sc = G[rows, col[:, None]].mean()
                if sc > best[0]: best = (sc, c, ang)
        return best
    cands = [q + e * (t0 + da) + n * off for da in np.arange(-12, 12.01, 1.0) for off in np.arange(4, 27, 1.0)]
    b = evaluate(cands, [a0 + math.radians(t) for t in np.arange(-10, 10.01, 1.0)])
    t1, o1 = (b[1] - q) @ e, (b[1] - q) @ n
    b = evaluate([q + e * (t1 + da) + n * (o1 + do) for da in np.arange(-1, 1.01, 0.25) for do in np.arange(-1, 1.01, 0.25)], [b[2] + math.radians(t) for t in np.arange(-1, 1.01, 0.25)])
    b0 = evaluate([c0], [a0])
    return b[1], b[2], b[0], b0[0]


def score(im, a, b, n, L, base, top):
    """How well this photo shows the front: share of the façade in frame x pixels per metre x squareness x recency."""
    c, ang, pano = pose(im); m = (a + b) / 2; e = (b - a) / L; rel = c - m
    off = rel @ n; along = rel @ e
    if not (5 < off < 35) or not (-60 < along < L + 60): return None
    # line of sight: most of the front must be visible past the other buildings
    vis = 0
    for t in (0.1, 0.3, 0.5, 0.7, 0.9):
        pt = a + e * (L * t) + n * 0.4
        ray = LineString([tuple(c), tuple(pt)])
        if not any(OCC[i].intersects(ray) for i in OCC_T.query(ray)): vis += 1
    if vis < 3: return None
    W, Hh = im.get('width') or 2048, im.get('height') or 1536
    us = np.linspace(0.3, L - 0.3, 9); vs = np.linspace(0.5, top - 0.3, 7); U, V = np.meshgrid(us, vs)
    P = np.c_[(a[0] + e[0] * U).ravel(), (base + V).ravel(), (a[1] + e[1] * U).ravel()]
    uv = project(im, P, W, Hh, base)
    ok = np.isfinite(uv).all(1) & (uv[:, 0] >= 0) & (uv[:, 0] < W) & (uv[:, 1] >= 0) & (uv[:, 1] < Hh)
    cov = ok.mean()
    if cov < 0.25: return None
    G = uv.reshape(U.shape + (2,)); du = np.linalg.norm(np.diff(G, axis=1), axis=2) / (us[1] - us[0]); dv = np.linalg.norm(np.diff(G, axis=0), axis=2) / (vs[1] - vs[0])
    okm = ok.reshape(U.shape); ppm = np.nanmedian(np.r_[du[okm[:, 1:] & okm[:, :-1]], dv[okm[1:] & okm[:-1]]]) * 2048 / max(W, Hh)
    if not np.isfinite(ppm): return None
    look = -rel / np.linalg.norm(rel); head_on = abs(look @ n)
    yrs = (time.time() - (im.get('captured_at') or 0) / 1000) / 3.15e7
    return cov * min(ppm, 50) / 50 * (0.35 + 0.65 * head_on) * (1.0 if yrs < 4 else 0.75 if yrs < 8 else 0.5) * (1.5 if pano else 1.0)


def rectify(img, im, a, b, base, top, ppm=40, ext=6.0):
    """Straighten the front onto its plane, with ext metres of the neighbours either side, a metre ruler along the
    bottom and up the left, and magenta lines at the front's mapped ends."""
    W, Hh = img.size; L = float(np.linalg.norm(b - a)); e = (b - a) / L; a = a - e * ext
    us = np.arange(0, L + 2 * ext, 1 / ppm); vs = np.arange(top + 3.0, -0.2, -1 / ppm)
    U, V = np.meshgrid(us, vs); P = np.c_[(a[0] + e[0] * U).ravel(), (base + V).ravel(), (a[1] + e[1] * U).ravel()]
    uv = project(im, P, W, Hh, base)
    A = np.asarray(img).astype(np.float32); out = np.zeros((len(P), 3), np.float32)
    ok = np.isfinite(uv).all(1) & (uv[:, 0] >= 0) & (uv[:, 0] < W - 1) & (uv[:, 1] >= 0) & (uv[:, 1] < Hh - 1)
    u, v = uv[ok, 0], uv[ok, 1]; i, j = u.astype(int), v.astype(int); fu, fv = (u - i)[:, None], (v - j)[:, None]
    out[ok] = A[j, i] * (1 - fu) * (1 - fv) + A[j, i + 1] * fu * (1 - fv) + A[j + 1, i] * (1 - fu) * fv + A[j + 1, i + 1] * fu * fv
    R = Image.fromarray(out.reshape(U.shape + (3,)).clip(0, 255).astype(np.uint8)); dr = ImageDraw.Draw(R); Hp = R.size[1]
    y0 = lambda v: Hp - 1 - (v + 0.2) * ppm
    for x in (ext, ext + L): dr.line([(x * ppm, 0), (x * ppm, Hp)], fill=(255, 40, 200), width=2)
    for m in range(0, int(L + 2 * ext) + 1):
        X = m * ppm; dr.line([(X, Hp - 1), (X, Hp - (14 if m % 5 == 0 else 6))], fill=(255, 255, 0), width=2)
        if m % 5 == 0: dr.text((X + 2, Hp - 26), str(m - int(ext)), fill=(255, 255, 0))
    for v in range(0, int(top + 3) + 1):
        Y = y0(v); dr.line([(0, Y), ((14 if v % 5 == 0 else 6), Y)], fill=(0, 255, 255), width=2)
        if v % 5 == 0: dr.text((16, Y - 6), f'{v}m', fill=(0, 255, 255))
    return R, ok.mean()


def main():
    if not TOKEN: sys.exit('No Mapillary token: set MAPILLARY_TOKEN or write it to pilot/.mapillary_token')
    args = sys.argv[1:]; lim = int(args[args.index('--limit') + 1]) if '--limit' in args else 3; only = args[args.index('--only') + 1] if '--only' in args else None
    Sd = json.loads(open(os.path.join(H, 'game', 'src', 'strand_data.js')).read()[len('const STRAND='):-2])
    xs = [p[0] for b in Sd['buildings'] for p in b['foot']]; zs = [p[1] for b in Sd['buildings'] for p in b['foot']]
    la1, lo0 = inv(min(xs) - 60, min(zs) - 60); la0, lo1 = inv(max(xs) + 60, max(zs) + 60)
    cache = os.path.join(H, 'photos', 'index.json'); os.makedirs(os.path.dirname(cache), exist_ok=True)
    ims = json.load(open(cache)) if os.path.exists(cache) else list_images((lo0, la0, lo1, la1))
    json.dump(ims, open(cache, 'w')); print(len(ims), 'Mapillary images in the pilot area')
    global OCC, OCC_T
    from shapely.geometry import Polygon as SP
    from shapely.strtree import STRtree
    D = json.load(open(os.path.join(H, '..', 'data', 'raw_wide.json')))
    X0, X1, Z0, Z1 = min(xs) - 150, max(xs) + 150, min(zs) - 150, max(zs) + 150
    OCC = [SP(p[0][0]).buffer(-0.3) for p, t, o, k in D['buildings'] if len(p[0][0]) >= 4 and X0 < p[0][0][0][0] < X1 and Z0 < p[0][0][0][1] < Z1]
    OCC = [g for g in OCC if not g.is_empty]; OCC_T = STRtree(OCC); del D
    hts = np.load(os.path.join(H, '..', 'data', 'heights.npz')); HH, hx0, hz0, hc = hts['H'], float(hts['x0']), float(hts['z0']), float(hts['cell'])
    ground = lambda x, z: float(HH[int((z - hz0) / hc), int((x - hx0) / hc)])
    for B in Sd['buildings']:
        if only and B['id'] != only: continue
        od = os.path.join(H, 'photos', B['id']); os.makedirs(od, exist_ok=True); credits = []
        for k, F in enumerate(B['fronts']):
            a, b = np.array(F['a']), np.array(F['b']); L = float(np.linalg.norm(b - a)); e = (b - a) / L
            from shapely.geometry import Polygon as SP, Point as SPt
            n = np.array([e[1], -e[0]])
            if SP(B['foot']).buffer(0).contains(SPt(*((a + b) / 2 + n * 0.4))): n = -n      # the outward normal points to the street
            base = ground(*((a + b) / 2)); top = B['top']
            if (b - a) @ np.array([n[1], -n[0]]) < 0: a, b = b, a; e = -e; flipped = True     # straightened images read left to right as seen from the street
            else: flipped = False
            near = [im for im in ims if np.linalg.norm(pose(im)[0] - (a + b) / 2) < L / 2 + 65]
            sc = sorted([(s, im) for im in near if (s := score(im, a, b, n, L, base, top)) is not None], key=lambda t: -t[0])
            cand, seqs = [], set()
            for s_, im in sc:                         # one view per sequence, so the picks are independent looks
                if im.get('sequence') in seqs and im.get('sequence'): continue
                cand.append((s_, im)); seqs.add(im.get('sequence'))
                if len(cand) >= lim: break
            for r, (s, im) in enumerate(cand):
                try: img = Image.open(io.BytesIO(get(im['thumb_2048_url']))).convert('RGB')
                except Exception as ex: print('  download failed', im['id'], ex); continue
                rect, cov = rectify(img, im, a, b, base, top)
                rect.save(os.path.join(od, f'rect_f{k}_{r}.jpg'), quality=88)
                W, Hh = img.size; dr = ImageDraw.Draw(img)
                corners = np.array([[a[0], base, a[1]], [b[0], base, b[1]], [b[0], base + top, b[1]], [a[0], base + top, a[1]]])
                uv = project(im, corners, W, Hh, base)
                if np.isfinite(uv).all() and not pose(im)[2]: dr.line([tuple(p) for p in uv] + [tuple(uv[0])], fill=(255, 40, 200), width=4)
                img.thumbnail((1400, 1400)); img.save(os.path.join(od, f'view_f{k}_{r}.jpg'), quality=85)
                credits.append({'flipped': flipped, 'image': im['id'], 'by': (im.get('creator') or {}).get('username', ''), 'captured': im.get('captured_at'), 'licence': 'CC BY-SA 4.0', 'front': k, 'score': round(s, 2), 'coverage': round(float(cov), 2)})
        json.dump(credits, open(os.path.join(od, 'credits.json'), 'w'), indent=1)
        print(B['id'], B['name'] or '', len(credits), 'views')


if __name__ == '__main__':
    main()
