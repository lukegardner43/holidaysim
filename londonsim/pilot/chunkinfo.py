#!/usr/bin/env python3
"""Print, for an elevation image, each building's mapped extent in image pixels (left/right as seen) and its shops."""
import json, sys, numpy as np
H = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
Sd = json.loads(open(f'{H}/game/src/strand_data.js').read()[len('const STRAND='):-2]); E = {e['file']: e for e in json.load(open(f'{H}/elev/index.json'))}
for f in sys.argv[1:]:
    e = E[f]; a, b = np.array(e['a']), np.array(e['b']); u = (b - a) / np.linalg.norm(b - a); ppm = e['ppm']
    print(f, 'width px', round(np.linalg.norm(b - a) * ppm), 'top', e['top'])
    for bi in e['buildings']:
        B = Sd['buildings'][bi]; xs = [((np.array(p) - a) @ u) * ppm for F in B['fronts'] for p in (F['a'], F['b'])]
        shops = [x.get('text') for F in B['fronts'] for g in F['segs'] for x in g['ground'].get('units', [])]
        print(f"  {bi:2d} {B['id']:12s} px {min(xs):7.0f} .. {max(xs):7.0f}  ({(max(xs)-min(xs))/ppm:5.1f} m)  {B['name'][:28]:28s} {shops}")
