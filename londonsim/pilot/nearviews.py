#!/usr/bin/env python3
"""South side from the 360° walk along the south pavement: oblique views up at the near façades (45° along the street)."""
import json, math, os, io, sys
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photos as PH, sideviews as SV
H = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(H, 'near'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(f'{H}/strand_buildings.json')); cl = LineString(S['centreline'])
L = sorted([im for im in json.load(open(f'{H}/photos/index.json')) if (im.get('sequence') or '').startswith('ctrzEaPC8S')], key=lambda i: i['captured_at'])
done = []; rows = []
for im in L:
    s = cl.project(Point(*PH.fwd(*im['geometry']['coordinates'][::-1])))
    if not (215 < s < 725) or any(abs(s - d) < 20 for d in done): continue
    A = np.asarray(Image.open(io.BytesIO(PH.get(im['thumb_2048_url']))).convert('RGB')); c, _ = SV.sky_axis(A); W = A.shape[1]
    # the near side has less sky; look 45 degrees either way along it, tilted up
    sk = []
    for yaw in (c - W / 4, c + W / 4):
        V = SV.perspective(A, yaw, hfov=80, v_down=-10, v_up=70, out_w=700); Va = np.asarray(V)[:int(V.height * 0.3)].astype(np.float32)
        sk.append(((Va.max(-1) > 150) & (Va[..., 2] >= Va[..., 0] - 5)).mean())
    near = (c - W / 4) if sk[0] < sk[1] else (c + W / 4)
    vs = [SV.perspective(A, near + k * W / 8, hfov=80, v_down=-12, v_up=68, out_w=600) for k in (-1, 1)]
    C = Image.new('RGB', (1206, vs[0].height)); C.paste(vs[0], (0, 0)); C.paste(vs[1], (606, 0)); d = ImageDraw.Draw(C)
    d.rectangle([0, 0, 300, 15], fill=(0, 0, 0)); d.text((4, 2), f'near side s={s:.0f}', fill=(255, 255, 0))
    C.thumbnail((1100, 700)); fn = f'near_{int(s):04d}.jpg'; C.save(f'{OUT}/{fn}', quality=84); done.append(s); rows.append(fn)
print(sorted(rows))
