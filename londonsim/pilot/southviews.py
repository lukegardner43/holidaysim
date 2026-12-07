#!/usr/bin/env python3
"""Pilot: photos of the Strand's south side from ordinary (non-360) Mapillary images, one per ~12 m."""
import json, math, os, io, sys, time
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photos as PH
H = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(H, 'south'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(f'{H}/strand_buildings.json')); cl = LineString(S['centreline'])
ims = [im for im in json.load(open(f'{H}/photos/index.json')) if not (im.get('is_pano') or im.get('camera_type') in ('spherical', 'equirectangular'))]
picks = []
for s in np.arange(200, 722, 12):
    q = np.array(cl.interpolate(s).coords[0]); t = np.array(cl.interpolate(s + 2).coords[0]) - q; t /= np.linalg.norm(t); n_s = np.array([-t[1], t[0]])  # towards the south side
    target = q + n_s * 11.5; best = None
    for im in ims:
        c, a, _ = PH.pose(im); d = target - c; dist = np.linalg.norm(d)
        if not (8 < dist < 32): continue
        if (c - q) @ n_s > 3: continue                      # camera must be on the north half of the street
        view = np.array([math.sin(a), -math.cos(a)]); cosang = view @ d / dist
        if cosang < math.cos(math.radians(40)): continue
        yrs = (time.time() - im['captured_at'] / 1000) / 3.15e7
        sc = cosang * 2 + (d / dist) @ n_s - 0.03 * yrs - abs(dist - 16) * 0.03
        if best is None or sc > best[0]: best = (sc, im)
    if best: picks.append((s, best[1]))
seen = set(); rows = []
for s, im in picks:
    if im['id'] in seen: continue
    seen.add(im['id'])
    try: img = Image.open(io.BytesIO(PH.get(im['thumb_2048_url']))).convert('RGB')
    except Exception as e: print('fail', e); continue
    img.thumbnail((620, 620)); d = ImageDraw.Draw(img); d.rectangle([0, 0, 620, 15], fill=(0, 0, 0))
    d.text((4, 2), f"south s={s:.0f} {(im.get('creator') or {}).get('username','')} {time.strftime('%Y-%m', time.gmtime(im['captured_at']/1000))}", fill=(255, 255, 0))
    fn = f'south_{int(s):04d}.jpg'; img.save(f'{OUT}/{fn}', quality=85); rows.append({'file': fn, 's': float(s), 'image': im['id'], 'by': (im.get('creator') or {}).get('username', ''), 'captured': im['captured_at']})
json.dump(rows, open(f'{OUT}/index.json', 'w'), indent=1)
for k in range(0, len(rows), 3):
    g = [Image.open(f"{OUT}/{r['file']}") for r in rows[k:k + 3]]; W = sum(i.width for i in g) + 6 * (len(g) - 1); Hh = max(i.height for i in g)
    C = Image.new('RGB', (W, Hh)); x = 0
    for i in g: C.paste(i, (x, 0)); x += i.width + 6
    C.save(f"{OUT}/sheet_{int(rows[k]['s']):03d}.jpg", quality=84)
print(len(rows), 'views:', [int(r['s']) for r in rows])
