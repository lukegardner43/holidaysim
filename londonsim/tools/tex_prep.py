#!/usr/bin/env python3
"""Pack CC0 Poly Haven PBR sets into the layers of two texture arrays for the London engine.

For each layer:
  alb_NN.jpg  albedo, divided by its own mean colour (in linear light) and scaled to a mid-grey mean of 0.5,
              so the shader multiplies by a tint (a measured facade colour, or the set's own mean) and keeps the
              texture's real variation: bricks of different burns, stains, joints.
  nrm_NN.jpg  R,G = OpenGL normal x,y; B = roughness. Saved without chroma subsampling so channels don't bleed.
Writes tex.json: [{name, src, size_m, mean:[r,g,b] linear}] in layer order.

usage: python3 tex_prep.py SRC_DIR OUT_DIR [--size 1024] [--nsize 512]   (normal maps may be smaller than albedo)
"""
import json, sys, os
import numpy as np
from PIL import Image

LAYERS = [  # name, poly haven id, tile size in metres (from the asset's dimensions); order = OW.PBR_L in 54_ldn_pbr.js
    ('stock',      'yellow_brick',           2.0),
    ('redbrick',   'red_brick',              1.4),
    ('portland',   'sandstone_blocks_08',    3.0),
    ('stucco',     'white_stucco',           2.0),
    ('concrete',   'concrete_wall_001',      1.5),
    ('slate',      'roof_slates_03',         3.0),
    ('asphalt',    'asphalt_07',             2.5),
    ('flags',      'concrete_tiles_02',      1.825),
    ('granite',    'granite_tile_04',        2.0),
]


def s2l(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def l2s(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def main():
    src, out = sys.argv[1], sys.argv[2]
    size = int(sys.argv[sys.argv.index('--size') + 1]) if '--size' in sys.argv else 1024
    nsize = int(sys.argv[sys.argv.index('--nsize') + 1]) if '--nsize' in sys.argv else size
    os.makedirs(out, exist_ok=True)
    info = []
    for i, (name, pid, sz) in enumerate(LAYERS):
        d = Image.open(f'{src}/{pid}_diff.jpg').convert('RGB').resize((size, size), Image.LANCZOS)
        a = s2l(np.asarray(d).astype(np.float64) / 255.0)
        mean = a.reshape(-1, 3).mean(0)
        rel = a / mean * 0.5                     # mean 0.5 linear in every channel
        # keep extremes: compress anything above 1.0 softly instead of clipping flat
        rel = np.where(rel > 0.8, 0.8 + (rel - 0.8) / (1 + (rel - 0.8) * 2.5), rel)
        Image.fromarray((l2s(rel) * 255 + 0.5).astype(np.uint8)).save(f'{out}/alb_{i:02d}.jpg', quality=84, subsampling=0, optimize=True)
        n = np.asarray(Image.open(f'{src}/{pid}_nor_gl.jpg').convert('RGB').resize((nsize, nsize), Image.LANCZOS)).astype(np.uint8)
        r = np.asarray(Image.open(f'{src}/{pid}_rough.jpg').convert('L').resize((nsize, nsize), Image.LANCZOS)).astype(np.uint8)
        pk = np.dstack([n[..., 0], n[..., 1], r])
        Image.fromarray(pk).save(f'{out}/nrm_{i:02d}.jpg', quality=88, subsampling=0, optimize=True)
        info.append({'name': name, 'src': pid, 'size_m': sz, 'mean': [round(float(x), 4) for x in mean],
                     'rough': round(float(r.mean()) / 255, 3)})
        print(name, pid, 'mean', np.round(mean, 3), 'rough', round(float(r.mean()) / 255, 2),
              os.path.getsize(f'{out}/alb_{i:02d}.jpg') // 1024, 'KB +', os.path.getsize(f'{out}/nrm_{i:02d}.jpg') // 1024, 'KB')
    json.dump({'size': size, 'nsize': nsize, 'layers': info}, open(f'{out}/tex.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
