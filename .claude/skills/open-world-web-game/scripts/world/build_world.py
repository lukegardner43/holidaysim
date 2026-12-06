#!/usr/bin/env python3
"""Bake a real place into world data for the open-world engine: terrain heights, land cover, water, buildings, roads
and trees around one point, written as a compact JS constant (const WORLD = {...}).

  python3 build_world.py --lat 47.5622 --lon 13.6493 --radius 1200 --name "Hallstatt" --out mygame/src/world_data.js

Sources (no API keys):
  - heights: AWS Terrain Tiles, Terrarium encoding (s3.amazonaws.com/elevation-tiles-prod), about 5-10 m per pixel at
    zoom 14; sea floor is negative, so the sea comes for free.
  - everything else: OpenStreetMap, through Overpass (public mirrors, tried in turn) or, when those are down or busy,
    the main OSM API's map call in small tiles (fine for a town-sized area; heavy use is against its policy).
    Every response is cached, and only responses that parse are kept.
Credit "Map data (c) OpenStreetMap contributors, ODbL" and "Terrain: Mapzen / AWS Terrain Tiles" in the game.

Coordinates: metres, x east, z south (north is -z, as in three.js with the camera looking north), y up. Origin = the
given point at height h0 (the lowest terrain in the area). Never centre a world on a private home: use a public place.
Pure Python 3 (numpy optional but not needed): the PNG decoder and the polygon rasteriser are built in.
"""
import argparse, json, math, os, struct, sys, time, urllib.parse, urllib.request, zlib, hashlib, base64
import xml.etree.ElementTree as ET

MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
           'https://overpass.private.coffee/api/interpreter']
UA = {'User-Agent': 'open-world-web-game/1.0 (world builder)'}
R_EARTH = 6378137.0


# ------------------------------------------------------------------ fetching (cached)
def fetch(url, cache, data=None, tries=6, ok=None, timeout=180):
    key = hashlib.sha1((url + (data or '')).encode()).hexdigest()[:16]
    path = os.path.join(cache, key)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return open(path, 'rb').read()
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data.encode() if data else None, headers=UA)
            body = urllib.request.urlopen(req, timeout=timeout).read()
            if ok and not ok(body): raise ValueError('unusable response: ' + body[:120].decode('utf-8', 'replace'))
            open(path, 'wb').write(body)
            return body
        except Exception as e:  # servers reset under load: back off and retry
            print('  retry', i + 1, type(e).__name__, str(e)[:80], file=sys.stderr)
            time.sleep(3 + 3 * i)
    raise RuntimeError('failed ' + url)


def is_json(b):
    try: json.loads(b); return True
    except ValueError: return False


def overpass(query, cache):
    for m in MIRRORS:
        try:
            return json.loads(fetch(m, cache, urllib.parse.urlencode({'data': query}), tries=1, ok=is_json, timeout=90))
        except Exception:
            print('  overpass mirror failed:', m, file=sys.stderr)
    return None


def osm_api(P, R, cache, step=0.008):
    """the same elements as the Overpass query (ways with geometry, relations with member geometry, nodes), from the main
    OSM API's map call in tiles of `step` degrees (ways crossing a tile come back whole; duplicates are merged)"""
    s, n, w, e = P.inv(0, R)[0], P.inv(0, -R)[0], P.inv(-R, 0)[1], P.inv(R, 0)[1]   # z is south
    nodes, ways, rels, tagged = {}, {}, {}, {}
    lat = s
    while lat < n:
        lon = w
        while lon < e:
            bb = f'{lon:.5f},{lat:.5f},{min(e, lon + step):.5f},{min(n, lat + step):.5f}'
            body = fetch('https://api.openstreetmap.org/api/0.6/map?bbox=' + bb, cache, ok=lambda b: b.lstrip().startswith(b'<?xml'))
            root = ET.fromstring(body)
            for el in root:
                tags = {t.get('k'): t.get('v') for t in el.findall('tag')}
                if el.tag == 'node':
                    nodes[el.get('id')] = (float(el.get('lat')), float(el.get('lon')))
                    if tags: tagged[el.get('id')] = tags
                elif el.tag == 'way': ways[el.get('id')] = ([nd.get('ref') for nd in el.findall('nd')], tags)
                elif el.tag == 'relation': rels[el.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in el.findall('member')], tags)
            lon += step; time.sleep(1)
        lat += step
    geo = lambda refs: [{'lat': nodes[r][0], 'lon': nodes[r][1]} for r in refs if r in nodes]
    out = [{'type': 'node', 'lat': nodes[i][0], 'lon': nodes[i][1], 'tags': t} for i, t in tagged.items()]
    out += [{'type': 'way', 'id': i, 'geometry': geo(refs), 'tags': t} for i, (refs, t) in ways.items() if t]
    for i, (mem, t) in rels.items():
        if t: out.append({'type': 'relation', 'id': i, 'tags': t, 'members': [{'role': r, 'geometry': geo(ways[ref][0])} for ty, ref, r in mem if ty == 'way' and ref in ways]})
    return {'elements': out}


# ------------------------------------------------------------------ tiny PNG decoder (8-bit RGB/RGBA, non-interlaced)
def png_rgb(buf):
    assert buf[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    i, idat, w = 8, b'', 0
    while i < len(buf):
        n, typ = struct.unpack('>I4s', buf[i:i + 8]); chunk = buf[i + 8:i + 8 + n]; i += 12 + n
        if typ == b'IHDR':
            w, h, depth, ctype, _, _, inter = struct.unpack('>IIBBBBB', chunk)
            assert depth == 8 and ctype in (2, 6) and inter == 0, 'unsupported PNG'
            bpp = 3 if ctype == 2 else 4
        elif typ == b'IDAT':
            idat += chunk
    raw = zlib.decompress(idat); stride = w * bpp; out = bytearray(h * stride); prev = bytearray(stride)
    for y in range(h):
        f = raw[y * (stride + 1)]; line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        if f == 1:
            for x in range(bpp, stride): line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            for x in range(stride): line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride): line[x] = (line[x] + ((line[x - bpp] if x >= bpp else 0) + prev[x]) // 2) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out[y * stride:(y + 1) * stride] = line; prev = line
    return w, h, bpp, out


# ------------------------------------------------------------------ projection
class Proj:
    def __init__(s, lat, lon): s.lat0, s.lon0, s.k = lat, lon, math.cos(math.radians(lat))
    def fwd(s, lat, lon): return (math.radians(lon - s.lon0) * R_EARTH * s.k, -math.radians(lat - s.lat0) * R_EARTH)
    def inv(s, x, z): return (s.lat0 - math.degrees(z / R_EARTH), s.lon0 + math.degrees(x / (R_EARTH * s.k)))


def tile_xy(lat, lon, z):
    n = 2 ** z; x = (lon + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


# ------------------------------------------------------------------ heights
def heights(P, R, cell, zoom, cache, N=None):
    N = N or int(round(2 * R / cell)) + 1
    tiles = {}
    def elev(lat, lon):
        fx, fy = tile_xy(lat, lon, zoom); tx, ty = int(fx), int(fy)
        if (tx, ty) not in tiles:
            w, h, bpp, px = png_rgb(fetch(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png', cache))
            tiles[(tx, ty)] = (w, bpp, px)
        w, bpp, px = tiles[(tx, ty)]
        u = min(w - 1.001, (fx - tx) * w); v = min(w - 1.001, (fy - ty) * w); i0, j0 = int(u), int(v); a, b = u - i0, v - j0
        def at(i, j):
            o = (j * w + i) * bpp; return px[o] * 256 + px[o + 1] + px[o + 2] / 256 - 32768
        return (at(i0, j0) * (1 - a) * (1 - b) + at(i0 + 1, j0) * a * (1 - b) + at(i0, j0 + 1) * (1 - a) * b + at(i0 + 1, j0 + 1) * a * b)
    H = []
    for j in range(N):
        for i in range(N):
            H.append(elev(*P.inv(-R + i * cell, -R + j * cell)))
    return N, H


# ------------------------------------------------------------------ OSM
def osm_query(P, R):
    s, n, w, e = P.inv(0, R)[0], P.inv(0, -R)[0], P.inv(-R, 0)[1], P.inv(R, 0)[1]
    bb = f'{s:.6f},{w:.6f},{n:.6f},{e:.6f}'
    return f"""[out:json][timeout:170];
(
  way["building"]({bb}); relation["building"]({bb});
  way["highway"]({bb});
  way["natural"~"water|wood|scrub|heath|grassland|bare_rock|scree|beach|sand|wetland|glacier"]({bb});
  relation["natural"~"water|wood|glacier"]({bb});
  way["landuse"~"forest|grass|meadow|farmland|orchard|vineyard|residential|commercial|retail|industrial|cemetery|reservoir|basin"]({bb});
  way["leisure"~"park|garden|pitch|golf_course|playground"]({bb});
  way["waterway"="riverbank"]({bb});
  node["natural"="tree"]({bb});
);
out geom tags;"""


COVER = {  # land-cover letter: what paints the terrain (the engine has a colour per letter)
    'water': 'w', 'reservoir': 'w', 'basin': 'w', 'riverbank': 'w',
    'wood': 'f', 'forest': 'f', 'scrub': 's', 'heath': 's', 'wetland': 's',
    'grass': 'g', 'meadow': 'g', 'grassland': 'g', 'park': 'g', 'garden': 'g', 'pitch': 'p', 'golf_course': 'g', 'playground': 'g', 'cemetery': 'g',
    'farmland': 'a', 'orchard': 'a', 'vineyard': 'a',
    'residential': 'r', 'commercial': 'r', 'retail': 'r', 'industrial': 'r',
    'bare_rock': 'k', 'scree': 'k', 'glacier': 'i', 'beach': 'b', 'sand': 'b'}
PRIORITY = 'rapsgfbkiw'   # later letters win where areas overlap (water last)


def rings(el, P):
    """outer rings of a way or multipolygon relation, in local metres"""
    out = []
    if el['type'] == 'way' and 'geometry' in el:
        out.append([P.fwd(g['lat'], g['lon']) for g in el['geometry']])
    elif el['type'] == 'relation':
        for m in el.get('members', []):
            if m.get('role') == 'outer' and 'geometry' in m:
                out.append([P.fwd(g['lat'], g['lon']) for g in m['geometry']])
    return [r for r in out if len(r) >= 3]


def area(r): return 0.5 * sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))


def fit(r, tol, n):
    """simplify a ring until it has at most n points (never truncate: a cut ring closes with a chord across the map)"""
    s = simplify(r, tol)
    while len(s) > n: tol *= 1.5; s = simplify(r, tol)
    return s


def clip_square(r, L):
    """clip a ring to the square |x|,|z| <= L (Sutherland-Hodgman, one edge at a time)"""
    for axis, sign in ((0, 1), (0, -1), (1, 1), (1, -1)):
        if not r: break
        inside = lambda p: p[axis] * sign <= L
        out = []
        for i in range(len(r)):
            a, b = r[i - 1], r[i]
            if inside(b):
                if not inside(a): out.append(cut(a, b, axis, sign * L))
                out.append(b)
            elif inside(a): out.append(cut(a, b, axis, sign * L))
        r = out
    return r


def cut(a, b, axis, v):
    t = (v - a[axis]) / ((b[axis] - a[axis]) or 1e-9)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def simplify(r, tol):
    """Douglas-Peucker on a closed ring"""
    if len(r) < 5: return r
    def dp(pts):
        if len(pts) < 3: return pts
        (x0, z0), (x1, z1) = pts[0], pts[-1]; dx, dz = x1 - x0, z1 - z0; L = math.hypot(dx, dz) or 1e-9
        k, dmax = 0, -1
        for i in range(1, len(pts) - 1):
            d = abs((pts[i][0] - x0) * dz - (pts[i][1] - z0) * dx) / L
            if d > dmax: k, dmax = i, d
        return dp(pts[:k + 1])[:-1] + dp(pts[k:]) if dmax > tol else [pts[0], pts[-1]]
    h = len(r) // 2
    return dp(r[:h + 1])[:-1] + dp(r[h:] + [r[0]])[:-1]


def raster(poly, N, R, cell, grid, letter):
    """paint cells whose centres fall inside poly (even-odd scanline)"""
    zs = [p[1] for p in poly]; j0 = max(0, int((min(zs) + R) / cell)); j1 = min(N - 1, int((max(zs) + R) / cell) + 1)
    for j in range(j0, j1 + 1):
        z = -R + j * cell; xs = []
        for i in range(len(poly)):
            (xa, za), (xb, zb) = poly[i - 1], poly[i]
            if (za <= z < zb) or (zb <= z < za): xs.append(xa + (z - za) / (zb - za) * (xb - xa))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            for i in range(max(0, int(math.ceil((a + R) / cell))), min(N - 1, int((b + R) / cell)) + 1):
                cur = grid[j * N + i]
                if PRIORITY.index(letter) >= PRIORITY.index(cur) if cur in PRIORITY else True: grid[j * N + i] = letter


ROAD_W = {'motorway': 11, 'trunk': 10, 'primary': 9, 'secondary': 7.5, 'tertiary': 6.5, 'unclassified': 5, 'residential': 5,
          'living_street': 4.5, 'service': 3.5, 'pedestrian': 5, 'track': 3, 'footway': 2, 'path': 1.6, 'cycleway': 2, 'steps': 2, 'bridleway': 2}
# road kind for the engine's road shader: 0 asphalt, 1 setts / paving, 2 gravel or compacted track, 3 dirt or grass path, 4 steps
PAVED = ('paving_stones', 'sett', 'cobblestone', 'unhewn_cobblestone', 'bricks', 'stone', 'concrete:plates', 'pebblestone')
LOOSE = ('gravel', 'fine_gravel', 'compacted', 'rock', 'shells')
DIRT = ('ground', 'dirt', 'earth', 'grass', 'mud', 'sand', 'woodchips', 'unpaved', 'grass_paver')


def road_kind(t):
    hw, sf = t.get('highway', ''), t.get('surface', '')
    if hw == 'steps': return 4
    if sf in PAVED: return 1
    if sf in LOOSE: return 2
    if sf in DIRT: return 3
    if sf in ('asphalt', 'concrete', 'paved', 'chipseal', 'metal', 'wood'): return 0
    if hw in ('pedestrian', 'living_street'): return 1
    if hw == 'track': return 2
    if hw in ('path', 'bridleway'): return 3
    if hw in ('footway', 'cycleway'): return 0 if t.get('footway') == 'sidewalk' else 2
    return 0


# building kind for the façade: 0 house or flats, 1 civic or commercial (taller ground floor), 2 church, 3 shed, garage or barn
# (few windows), 4 industrial; wall material 0 auto, 1 plaster, 2 wood, 3 stone, 4 brick; roof material 0 auto, 1 tiles, 2 slate
# or shingles, 3 metal; roof shape 0 auto, 1 gabled, 2 hipped, 3 flat, 4 pyramidal
BKIND = {'church': 2, 'chapel': 2, 'cathedral': 2, 'garage': 3, 'garages': 3, 'shed': 3, 'hut': 3, 'barn': 3, 'farm_auxiliary': 3, 'roof': 3,
         'boathouse': 3, 'cabin': 3, 'industrial': 4, 'warehouse': 4, 'commercial': 1, 'retail': 1, 'hotel': 1, 'school': 1, 'public': 1,
         'civic': 1, 'office': 1, 'train_station': 1, 'kindergarten': 1, 'hospital': 1}
WMAT = {'plaster': 1, 'render': 1, 'stucco': 1, 'wood': 2, 'timber_framing': 2, 'stone': 3, 'sandstone': 3, 'limestone': 3, 'brick': 4}
RMAT = {'roof_tiles': 1, 'tile': 1, 'tiles': 1, 'slate': 2, 'stone': 2, 'wood': 2, 'shingle': 2, 'metal': 3, 'copper': 3, 'tin': 3, 'zinc': 3}
RSHAPE = {'gabled': 1, 'half-hipped': 1, 'gambrel': 1, 'saltbox': 1, 'hipped': 2, 'mansard': 2, 'flat': 3, 'pyramidal': 4, 'dome': 4, 'onion': 4}

DEF_H = {'house': 7.5, 'detached': 7.5, 'residential': 9, 'apartments': 13, 'church': 14, 'chapel': 8, 'cathedral': 25, 'commercial': 10,
         'retail': 7, 'hotel': 13, 'school': 10, 'garage': 3, 'garages': 3, 'shed': 3, 'hut': 3, 'roof': 4, 'barn': 7, 'farm_auxiliary': 6,
         'industrial': 9, 'warehouse': 9, 'boathouse': 4}


def colour(t, key):
    c = t.get(key, '').strip().lower()
    names = {'white': 0xf2f0ea, 'grey': 0x9a9a98, 'gray': 0x9a9a98, 'red': 0xa8442e, 'brown': 0x6e4a32, 'black': 0x2c2c2c, 'yellow': 0xe8d38a,
             'beige': 0xddcfb0, 'orange': 0xd4793a, 'green': 0x5c7a4a, 'blue': 0x4a6a8a, 'cream': 0xefe6cf, 'darkgrey': 0x555555}
    if c.startswith('#') and len(c) in (4, 7):
        c = c[1:]; c = ''.join(ch * 2 for ch in c) if len(c) == 3 else c
        try: return int(c, 16)
        except ValueError: return None
    return names.get(c)


def b64_u16(vals): return base64.b64encode(struct.pack('<%dH' % len(vals), *vals)).decode()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--lat', type=float, required=True); ap.add_argument('--lon', type=float, required=True)
    ap.add_argument('--radius', type=float, default=1200, help='half-size of the square area in metres')
    ap.add_argument('--cell', type=float, default=8, help='terrain grid spacing in metres')
    ap.add_argument('--zoom', type=int, default=14, help='Terrarium zoom (14 is about 6-10 m per pixel)')
    ap.add_argument('--far', type=float, default=4, help='horizon ring out to this many times the radius (coarse heights only; 0 = none)')
    ap.add_argument('--name', default='World'); ap.add_argument('--out', required=True)
    ap.add_argument('--osm', choices=('auto', 'overpass', 'api'), default='auto',
                    help='where map features come from: Overpass (fast), the main OSM API in tiles (slow, complete), or Overpass then the API')
    ap.add_argument('--cache', default=os.path.expanduser('~/.cache/open-world-web-game'))
    a = ap.parse_args(); os.makedirs(a.cache, exist_ok=True)
    P, R, cell = Proj(a.lat, a.lon), a.radius, a.cell
    print('heights…'); N, H = heights(P, R, cell, a.zoom, a.cache)
    far = None
    if a.far > 1:   # the horizon: coarse heights out to far*R (mountains and coast on the skyline), no map features
        R2 = R * a.far; N2 = 161; c2 = 2 * R2 / (N2 - 1); z2 = max(8, min(a.zoom - 2, int(round(math.log2(156543 * math.cos(math.radians(a.lat)) / (c2 * 1.2))))))
        print('horizon heights… zoom', z2); _, H2 = heights(P, R2, c2, z2, a.cache, N2); far = (R2, N2, c2, H2)
    print('OpenStreetMap…'); osm = overpass(osm_query(P, R), a.cache) if a.osm != 'api' else None
    if osm is None: print('  Overpass unavailable: using the OSM API in tiles'); osm = osm_api(P, R, a.cache)
    els = osm.get('elements', [])
    print(' ', len(els), 'elements')
    cover = ['-'] * (N * N); water, bld, roads, trees = [], [], [], []
    for i, h in enumerate(H):
        if h < 0.5: cover[i] = 'w'              # Terrarium bathymetry: below sea level is sea
    for el in els:
        t = el.get('tags', {})
        if 'building' in t and el['type'] in ('way', 'relation'):
            for r in rings(el, P):
                if r[0] == r[-1]: r = r[:-1]
                if len(r) < 3 or abs(area(r)) < 12: continue
                if max(abs(x) for x, _ in r) > R or max(abs(z) for _, z in r) > R: continue
                r = fit(r, 0.35, 40)
                if area(r) > 0: r = r[::-1]                     # clockwise seen from above (x east, z south): walls face out
                kind = t.get('building', 'yes')
                try: h = float(t['height'].split()[0])
                except (KeyError, ValueError): h = None
                lv = t.get('building:levels')
                if h is None and lv:
                    try: h = float(lv) * 3.0 + 1.0
                    except ValueError: pass
                h = h or DEF_H.get(kind, 7.5)
                shape = t.get('roof:shape', '')
                roof = 0 if shape == 'flat' else 1 if shape in ('gabled', 'hipped', 'pyramidal', 'half-hipped', 'gambrel', 'mansard') else (1 if abs(area(r)) < 450 and h < 16 else 0)
                try: lvn = int(float(lv)) if lv else 0
                except ValueError: lvn = 0
                bld.append([round(h, 1), roof, colour(t, 'building:colour') or -1, colour(t, 'roof:colour') or -1, 1 if kind in ('church', 'chapel', 'cathedral') else 0,
                            [round(v, 1) for p in r for v in p], lvn, BKIND.get(kind, 0), RSHAPE.get(shape, 0),
                            WMAT.get(t.get('building:material', ''), 0), RMAT.get(t.get('roof:material', ''), 0)])
            continue
        if 'highway' in t and el['type'] == 'way' and t.get('tunnel') not in ('yes', 'building_passage'):
            w = ROAD_W.get(t['highway'])
            if w and 'geometry' in el:
                pts = [P.fwd(g['lat'], g['lon']) for g in el['geometry']]
                if any(abs(x) < R and abs(z) < R for x, z in pts):
                    roads.append([w, 1 if t.get('bridge') == 'yes' else 0, [round(v, 1) for p in pts for v in p], road_kind(t)])
            continue
        if el['type'] == 'node' and t.get('natural') == 'tree':
            x, z = P.fwd(el['lat'], el['lon'])
            if abs(x) < R and abs(z) < R: trees.append([round(x, 1), round(z, 1)])
            continue
        key = next((t[k] for k in ('natural', 'landuse', 'leisure', 'waterway') if t.get(k) in COVER), None)
        if key:
            for r in rings(el, P):
                raster(r, N, R, cell, cover, COVER[key])
                if COVER[key] == 'w' and abs(area(r)) > 400:
                    wr = clip_square(r, R * 1.02)
                    if len(wr) >= 3: water.append([round(v, 1) for p in fit(wr, 1.0, 900) for v in p])
    # water level per lake: the median terrain height inside it (Terrarium already has the lake surface)
    lakes = []
    for poly in water:
        pts = list(zip(poly[::2], poly[1::2])); xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
        hs = [H[int((z + R) / cell) * N + int((x + R) / cell)] for x, z in pts if abs(x) < R and abs(z) < R]
        if not hs: continue
        hs.sort(); lakes.append([round(hs[len(hs) // 2], 1), poly])
    h0 = math.floor(min(H)); q = [max(0, min(65535, int(round((h - h0) * 10)))) for h in H]
    farW = None
    if far:
        R2, N2, c2, H2 = far; f0 = math.floor(min(H2)); farW = dict(R=round(R2, 1), n=N2, cell=round(c2, 3), h0=f0, heights=b64_u16([max(0, min(65535, int(round((h - f0) * 10)))) for h in H2]))
    cov = ''.join(c if c != '-' else '.' for c in cover)
    rle = []; i = 0
    while i < len(cov):
        j = i
        while j < len(cov) and cov[j] == cov[i] and j - i < 999: j += 1
        rle.append(cov[i] + (str(j - i) if j - i > 1 else '')); i = j
    W = dict(name=a.name, lat=a.lat, lon=a.lon, R=R, cell=cell, n=N, h0=h0, heights=b64_u16(q), cover=''.join(rle),
             lakes=lakes, buildings=bld, roads=roads, trees=trees, far=farW,
             credit='Map data © OpenStreetMap contributors (ODbL); terrain: Mapzen / AWS Terrain Tiles')
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    js = 'const WORLD=' + json.dumps(W, separators=(',', ':')) + ';\n'
    open(a.out, 'w').write(js)
    print(f'{a.out}: {len(js) // 1024} KB | grid {N}x{N} @ {cell} m, h {h0}..{h0 + max(q) / 10:.0f} m | {len(bld)} buildings, '
          f'{len(roads)} roads, {len(lakes)} water areas, {len(trees)} trees')


if __name__ == '__main__':
    main()
