#!/usr/bin/env python3
"""Real ground heights for the whole world rectangle from AWS Terrain Tiles (Terrarium, zoom 14), in the global frame.

  python3 terrain.py data/raw.json data/heights.npz [--cell 8]

The tiles are a surface model in places (SRTM/EU-DEM blend), so central London shows building and tree canopy as
metre-scale bumps. London's real topography is gentle (Thames at ~0-4 m OD, Islington ~30 m, Camden ~35 m), so the
grid is smoothed (a 48 m Gaussian) and clipped below at -2 m; the river itself is flattened later from the water
polygons. Output: heights in metres above OD on an (nz, nx) grid from (x0, z0) at `cell` metres.
"""
import json, math, os, sys, urllib.request, io
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

LAT0, LON0 = 51.50735, -0.12776
R_EARTH = 6378137.0
K = math.cos(math.radians(LAT0))
CACHE = os.path.expanduser('~/.cache/open-world-web-game/terrarium')


def inv(x, z):
    return LAT0 - math.degrees(z / R_EARTH), LON0 + math.degrees(x / (R_EARTH * K))


def tile(z, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f'{z}_{x}_{y}.png')
    if not os.path.exists(p):
        body = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=60).read()
        open(p, 'wb').write(body)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    return a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768


def main():
    raw, out = sys.argv[1], sys.argv[2]
    cell = float(sys.argv[sys.argv.index('--cell') + 1]) if '--cell' in sys.argv else 8.0
    F = json.load(open(raw))['frame']
    x0, x1, z0, z1 = F['x0'] - 400, F['x1'] + 400, F['z0'] - 400, F['z1'] + 400   # a skirt beyond the edge
    nx, nz = int((x1 - x0) / cell) + 1, int((z1 - z0) / cell) + 1
    Z = 14; n = 2 ** Z
    xs = x0 + np.arange(nx) * cell; zs = z0 + np.arange(nz) * cell
    lat = LAT0 - np.degrees(zs / R_EARTH); lon = LON0 + np.degrees(xs / (R_EARTH * K))
    fx = (lon + 180) / 360 * n
    fy = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
    FX, FY = np.meshgrid(fx, fy)
    tx, ty = np.floor(FX).astype(int), np.floor(FY).astype(int)
    H = np.zeros((nz, nx))
    for (a, b) in sorted(set(zip(tx.ravel().tolist(), ty.ravel().tolist()))):
        T = tile(Z, a, b)
        m = (tx == a) & (ty == b)
        u = np.clip((FX[m] - a) * 256, 0, 254.999); v = np.clip((FY[m] - b) * 256, 0, 254.999)
        i0, j0 = u.astype(int), v.astype(int); du, dv = u - i0, v - j0
        H[m] = (T[j0, i0] * (1 - du) * (1 - dv) + T[j0, i0 + 1] * du * (1 - dv) + T[j0 + 1, i0] * (1 - du) * dv + T[j0 + 1, i0 + 1] * du * dv)
    print('raw heights', H.min().round(1), H.max().round(1), 'tiles', len(set(zip(tx.ravel().tolist(), ty.ravel().tolist()))))
    Hs = gaussian_filter(H, 48 / cell / 2.0)
    Hs = np.maximum(Hs, -2.0)
    np.savez_compressed(out, H=Hs.astype(np.float32), raw=H.astype(np.float32), x0=x0, z0=z0, cell=cell)
    print(out, Hs.shape, 'smoothed', Hs.min().round(1), Hs.max().round(1))


if __name__ == '__main__':
    main()
