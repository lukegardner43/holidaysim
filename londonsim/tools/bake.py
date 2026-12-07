#!/usr/bin/env python3
"""Bake the London world for the engine: global layers + streamed tiles, from data/raw.json, data/heights.npz and
data/plan/districts.json.

  python3 bake.py data out/assets/world

Writes:
  world.json      frame, tile grid, height-grid meta, water bodies, districts, landmarks, the pack index
  heights.bin     Uint16 decimetres above -20 m OD on a 16 m grid (smoothed real heights)
  massing.json    every building, simplified, for the far city (per tile, decimetres from the tile corner)
  packs/p_I_J.json   2x2 tiles each: buildings in detail, carriageways, pavements, kerbs, marking ribbons, paths,
                  crossings, signals, ground cover, water-edge cells, rail, props, trees

Coordinates in tiles are integers in decimetres from the tile's north-west corner (x east, z south).
"""
import json, math, os, sys, time, collections, random
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, Point, box, GeometryCollection
from shapely.ops import unary_union, linemerge
from shapely.strtree import STRtree
from shapely import prepared
from scipy.spatial import cKDTree

TILE = 400.0
PACK = 2                     # tiles per pack side
CELL = 8.0                   # terrain cell (runtime mesh); water-edge cells are clipped to this grid
HCELL = 16.0                 # shipped height grid

t0 = time.time()
def log(*a): print(f'[{time.time() - t0:6.1f}s]', *a, file=sys.stderr, flush=True)


def poly_of(p):
    try:
        g = Polygon(p[0], [h for h in p[1] if len(h) >= 4])
        if not g.is_valid: g = g.buffer(0)
        if g.geom_type == 'MultiPolygon': g = max(g.geoms, key=lambda p: p.area)
        return g if not g.is_empty and g.geom_type == 'Polygon' else None
    except Exception:
        return None


def geoms(g):
    if g is None or g.is_empty: return []
    if isinstance(g, (MultiPolygon, MultiLineString, GeometryCollection)): return [x for x in g.geoms]
    return [g]


def polys_only(g): return [p for p in geoms(g) if p.geom_type == 'Polygon' and p.area > 0.05]


def lines_only(g):
    out = []
    for x in geoms(g):
        if x.geom_type == 'LineString': out.append(x)
        elif x.geom_type == 'MultiLineString': out.extend(x.geoms)
        elif x.geom_type == 'GeometryCollection': out.extend(lines_only(x))
    return out


class Heights:
    def __init__(s, npz):
        Z = np.load(npz); H = Z['H'].astype(np.float64); s.x0 = float(Z['x0']); s.z0 = float(Z['z0']); c = float(Z['cell'])
        k = int(round(HCELL / c)); s.H = H[::k, ::k].copy(); s.cell = HCELL; s.nz, s.nx = s.H.shape
    def at(s, x, z):
        u = (x - s.x0) / s.cell; v = (z - s.z0) / s.cell
        i = min(max(int(math.floor(u)), 0), s.nx - 2); j = min(max(int(math.floor(v)), 0), s.nz - 2); a = min(max(u - i, 0), 1); b = min(max(v - j, 0), 1)
        H = s.H
        return H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b


# ------------------------------------------------------------------ building rules
STYLE = dict(stock=0, red=1, stucco=2, stone=3, glass=4, concrete=5, modern=6, office=7, shed=8)
ROOF = dict(flat=0, gabled=1, hipped=2, pyramidal=3, mansard=4, dome=5, none=6, skillion=0)
HOUSE = ('house', 'terrace', 'semidetached_house', 'detached', 'semi')
RS_MAP = {'flat': 'flat', 'gabled': 'gabled', 'half-hipped': 'gabled', 'gambrel': 'mansard', 'saltbox': 'gabled', 'double_saltbox': 'gabled',
          'quadruple_saltbox': 'hipped', 'hipped': 'hipped', 'mansard': 'mansard', 'pyramidal': 'pyramidal', 'dome': 'dome', 'onion': 'dome',
          'skillion': 'flat', 'round': 'flat', 'cone': 'pyramidal', 'side_hipped': 'hipped', 'crosspitched': 'hipped', 'many': 'hipped'}
# district character -> style weights for ordinary buildings (house-type and non-house)
CHAR_STYLES = {
    'civic': ({'stone': 5, 'red': 2, 'stock': 2, 'stucco': 1, 'office': 2}, {'stock': 6, 'red': 2, 'stucco': 2}),
    'park': ({'stucco': 4, 'stock': 3, 'stone': 2, 'red': 2}, {'stucco': 5, 'stock': 4, 'red': 1}),
    'nightlife': ({'stock': 5, 'red': 3, 'stucco': 2, 'stone': 2, 'office': 1}, {'stock': 6, 'red': 3, 'stucco': 1}),
    'high street': ({'stock': 4, 'red': 4, 'stucco': 2, 'stone': 1, 'modern': 1}, {'stock': 6, 'red': 3, 'stucco': 1}),
    'waterfront': ({'stock': 3, 'modern': 4, 'concrete': 2, 'red': 2, 'glass': 1}, {'stock': 6, 'red': 2, 'stucco': 1}),
    'business': ({'office': 4, 'stone': 3, 'glass': 2, 'stock': 2, 'red': 2}, {'stock': 6, 'red': 3, 'stucco': 1}),
    'luxury': ({'stucco': 4, 'red': 4, 'stone': 2, 'stock': 2}, {'stucco': 5, 'red': 3, 'stock': 3}),
    'residential': ({'stock': 4, 'red': 3, 'concrete': 2, 'modern': 2, 'stucco': 1}, {'stock': 7, 'red': 2, 'stucco': 1}),
    'mixed': ({'stock': 4, 'red': 3, 'modern': 2, 'office': 2, 'concrete': 1}, {'stock': 7, 'red': 2, 'stucco': 1}),
    'industrial': ({'shed': 4, 'stock': 2, 'modern': 2, 'concrete': 1}, {'stock': 6, 'red': 3, 'stucco': 1}),
}
STUCCO_HOODS = ('Knightsbridge & Belgravia', 'Pimlico', "Regent's Park & Primrose Hill", 'Hyde Park & Kensington Gardens')
RED_HOODS = ('Chelsea', 'Mayfair', 'Marylebone', 'Bloomsbury', 'Bethnal Green', 'Holborn & Fleet Street')
CENTRAL_ZONES = (1, 2, 3)


def wpick(rng, weights):
    tot = sum(weights.values()); r = rng.random() * tot
    for k, w in weights.items():
        r -= w
        if r <= 0: return k
    return k


def parse_h(v):
    try: return float(str(v).replace('m', '').split(';')[0].split()[0])
    except Exception: return None


def parse_i(v):
    try: return float(str(v).split(';')[0])
    except Exception: return None


# ------------------------------------------------------------------ roads
CAR = {'motorway': 13, 'trunk': 12.5, 'primary': 10.5, 'secondary': 9.0, 'tertiary': 8.0, 'unclassified': 6.5, 'residential': 6.8,
       'living_street': 5.5, 'service': 4.5, 'motorway_link': 6.5, 'trunk_link': 6.5, 'primary_link': 6.5, 'secondary_link': 6.0, 'tertiary_link': 6.0, 'busway': 6.5, 'road': 6}
PATHS = {'footway': 2.2, 'path': 2.0, 'cycleway': 2.4, 'bridleway': 3, 'track': 3, 'steps': 2.4, 'pedestrian': 6}
RCLASS = {'motorway': 5, 'trunk': 5, 'primary': 4, 'secondary': 3, 'tertiary': 2, 'motorway_link': 4, 'trunk_link': 4, 'primary_link': 3, 'secondary_link': 2,
          'tertiary_link': 2, 'unclassified': 1, 'residential': 1, 'living_street': 1, 'busway': 2, 'road': 1, 'service': 0}


def road_width(t):
    hw = t['highway']
    w = parse_h(t.get('width'))
    if w and 2.5 <= w <= 30 and hw in CAR: return w
    ln = parse_i(t.get('lanes'))
    base = CAR.get(hw, 6)
    if ln:
        lw = 3.2 if hw in ('trunk', 'primary', 'motorway') else 3.0
        w = ln * lw + (1.0 if hw in ('residential', 'unclassified', 'tertiary') and ln <= 2 else 0.4)
        if t.get('oneway') == 'yes' and ln == 1 and hw in ('residential', 'unclassified', 'tertiary'): w += 2.0   # parking lane
        return max(3.2, min(w, 26))
    if t.get('oneway') == 'yes' and hw in ('residential', 'unclassified', 'tertiary', 'secondary', 'primary'): base *= 0.75
    if t.get('service') in ('parking_aisle', 'driveway', 'alley'): base = 3.5
    return base


def bus_lane(t):
    """0 none, 1 forward (left side of travel), 2 backward, 3 both"""
    f = 0
    for k, v in t.items():
        if 'bus' in k and 'lane' in v.lower() or k in ('busway', 'busway:left', 'busway:right', 'busway:both') and v == 'lane':
            if 'backward' in k: f |= 2
            elif 'forward' in k: f |= 1
            else: f |= 3 if t.get('oneway') != 'yes' else 1
        if k == 'bus:lanes' or k == 'lanes:bus':
            if 'designated' in v: f |= 1
    return f


def main():
    D = sys.argv[1]; OUT = sys.argv[2]
    os.makedirs(os.path.join(OUT, 'packs'), exist_ok=True)
    raw = json.load(open(os.path.join(D, 'raw.json'))); F = raw['frame']
    districts = json.load(open(os.path.join(D, 'plan', 'districts.json')))
    HG = Heights(os.path.join(D, 'heights.npz'))
    log('loaded', {k: len(v) for k, v in raw.items() if isinstance(v, list)})
    WORLD = box(F['x0'], F['z0'], F['x1'], F['z1'])
    ti0, ti1 = int(math.floor(F['x0'] / TILE)), int(math.ceil(F['x1'] / TILE)) - 1
    tj0, tj1 = int(math.floor(F['z0'] / TILE)), int(math.ceil(F['z1'] / TILE)) - 1
    tiles = {(i, j): collections.defaultdict(list) for i in range(ti0, ti1 + 1) for j in range(tj0, tj1 + 1)}
    tkey = lambda x, z: (int(math.floor(x / TILE)), int(math.floor(z / TILE)))
    q = lambda v: int(round(v * 10))

    # ---- districts (style context)
    dpolys = []
    for d in districts:
        g = unary_union([Polygon(r) for r in d['geom'] if len(r) >= 4])
        dpolys.append((prepared.prep(g), d))
    def district_at(x, z):
        P = Point(x, z)
        for pg, d in dpolys:
            if pg.contains(P): return d
        return None

    # ---- heights
    hb = np.clip(np.round((HG.H + 20) * 10), 0, 65535).astype('<u2')
    hb.tofile(os.path.join(OUT, 'heights.bin'))
    log('heights', HG.H.shape)

    # ---- water bodies
    water = []
    th = []
    for polys, t, oid, kind in raw['water']:
        for p in polys:
            g = poly_of(p)
            if g is None or g.area < 30: continue
            river = t.get('water') == 'river' or 'Thames' in t.get('name', '') or t.get('waterway') == 'riverbank'
            if river and g.area > 20000: th.append(g); continue
            wt = 'dock' if (t.get('waterway') == 'dock' or t.get('water') in ('basin', 'dock', 'reservoir') or t.get('landuse') == 'basin') else 'canal' if t.get('water') in ('canal', 'lock') else 'river' if river else 'lake'
            water.append((g, wt, t.get('name', '')))
    T = unary_union(th)
    water = [(T, 'thames', 'River Thames')] + water
    # merge overlapping small bodies of the same type (canal segments)
    bodies = []
    for wt in ('thames', 'dock', 'canal', 'river', 'lake'):
        gs = [g for g, k, n in water if k == wt]
        if not gs: continue
        U = unary_union(gs)
        for g in polys_only(U):
            if not g.intersects(WORLD.buffer(400)): continue
            g = g.intersection(WORLD.buffer(600)).buffer(0)
            for gg in polys_only(g):
                ring = list(gg.exterior.coords)
                bank = [HG.at(x, z) for x, z in ring[::max(1, len(ring) // 60)]]
                bank.sort(); bmed = bank[len(bank) // 2]; bmin = bank[max(0, len(bank) // 10)]
                if wt == 'thames': lvl = 0.6
                elif wt == 'dock': lvl = min(bmin - 1.8, 2.0)
                elif wt == 'canal': lvl = bmin - 1.3
                else: lvl = bmin - 0.45
                wall = 1 if wt in ('thames', 'dock', 'canal') else 0
                bodies.append(dict(g=gg.simplify(0.4), kind=wt, level=round(lvl, 2), wall=wall))
    log('water bodies', len(bodies), collections.Counter(b['kind'] for b in bodies))
    WAT = unary_union([b['g'] for b in bodies])
    WATp = prepared.prep(WAT)

    # ---- buildings and parts
    def rec_of(polys, t):
        g = poly_of(polys[0])
        return g
    blds = []
    for polys, t, oid, kind in raw['buildings']:
        g = poly_of(polys[0])
        if g is None or g.area < 8: continue
        if t.get('building') in ('no', 'construction', 'collapsed', 'ruins', 'demolished', 'proposed'): continue
        blds.append(dict(g=g, t=t, id=oid, part=False))
    parts = []
    for polys, t, oid, kind in raw['parts']:
        g = poly_of(polys[0])
        if g is None or g.area < 2: continue
        parts.append(dict(g=g, t=t, id=oid, part=True))
    tree = STRtree([b['g'] for b in blds])
    hidden = set()
    for p in parts:
        rp = p['g'].representative_point()
        for k in tree.query(rp):
            if blds[k]['g'].contains(rp): hidden.add(k); p['host'] = k; break
    log('buildings', len(blds), 'parts', len(parts), 'outlines replaced by parts', len(hidden))

    # heights: tagged first, then neighbour estimate
    def tagged_h(t, is_part):
        h = parse_h(t.get('height')); lv = parse_i(t.get('building:levels')); rl = parse_i(t.get('roof:levels')) or 0
        if h is None and lv is not None: h = lv * 3.25 + rl * 2.6 + (0.9 if not rl else 0)
        return h, lv
    pts_known, h_known = [], []
    for b in blds:
        h, lv = tagged_h(b['t'], False); b['h'], b['lv'] = h, lv
        if h: c = b['g'].centroid; pts_known.append((c.x, c.y)); h_known.append(h)
    KD = cKDTree(np.array(pts_known)); HK = np.array(h_known)
    nh_est = 0
    for b in blds:
        c = b['g'].centroid; b['cx'], b['cz'] = c.x, c.y
        d = district_at(c.x, c.y); b['d'] = d
        if b['h']: continue
        bt = b['t'].get('building', 'yes'); zone = d['zone'] if d else 8; ch = d['kind'] if d else 'residential'
        idx = KD.query_ball_point((c.x, c.y), 70)
        if bt in HOUSE: default = 9.0
        elif bt in ('garage', 'garages', 'shed', 'hut', 'carport', 'kiosk', 'toilets', 'service', 'bunker'): default = 3.0
        elif bt in ('roof',): default = 5.0
        elif bt in ('industrial', 'warehouse', 'storage_tank'): default = 8.0
        elif bt in ('church', 'cathedral', 'chapel'): default = 16.0
        elif bt in ('apartments', 'residential', 'flats'): default = 16.0 if zone in CENTRAL_ZONES else 13.0
        elif bt in ('commercial', 'office', 'retail', 'hotel', 'yes', 'civic', 'public', 'government', 'university', 'college', 'hospital', 'school', 'train_station', 'transportation'):
            default = 18.0 if zone in CENTRAL_ZONES or ch == 'business' else 11.0
            if bt == 'yes' and zone not in CENTRAL_ZONES and b['g'].area < 150: default = 9.0
        else: default = 10.0
        if len(idx) >= 3 and bt not in ('garage', 'garages', 'shed', 'hut', 'roof', 'carport', 'kiosk'):
            hs = np.sort(HK[idx]); med = float(np.median(hs))
            # keep houses low and big untagged blocks mid-rise; never copy a skyscraper onto its neighbours
            med = min(med, 30.0 if b['g'].area > 400 else 20.0)
            h = 0.6 * med + 0.4 * default if bt not in HOUSE else min(med, 13.0)
        else: h = default
        b['h'] = round(h, 1); nh_est += 1
    log('heights estimated', nh_est)

    # ---- POIs for shopfronts (chains get a generic label: brand names are not painted)
    POI_AM = {'pub': 'pub', 'bar': 'bar', 'restaurant': 'food', 'cafe': 'cafe', 'fast_food': 'food', 'bank': 'bank', 'pharmacy': 'chemist',
              'nightclub': 'club', 'theatre': 'theatre', 'cinema': 'cinema', 'post_office': 'post', 'betting': 'shop', 'bureau_de_change': 'shop'}
    btree_all = STRtree([b['g'] for b in blds])
    shopfronts = collections.defaultdict(list)
    labels = []
    for (x, z), t, oid in raw['nodes']:
        cat = POI_AM.get(t.get('amenity')) or ('shop' if 'shop' in t else None)
        if not cat: continue
        P = Point(x, z); best, bd = None, 9.0
        for k in btree_all.query(P.buffer(9)):
            dd = blds[k]['g'].distance(P)
            if dd < bd: best, bd = k, dd
        if best is None: continue
        nm = t.get('name', '')
        if 'brand' in t or not nm or len(nm) > 26: nm = {'pub': 'PUB', 'bar': 'BAR', 'food': 'RESTAURANT', 'cafe': 'CAFE', 'bank': 'BANK', 'chemist': 'PHARMACY', 'club': 'CLUB',
                                                         'theatre': 'THEATRE', 'cinema': 'CINEMA', 'post': 'POST OFFICE', 'shop': (t.get('shop') or 'SHOP').replace('_', ' ').upper()[:18]}[cat]
        shopfronts[best].append((x, z, cat, nm))
    log('shopfronts on', len(shopfronts), 'buildings')

    # ---- roads: per-way records
    cars, paths, bridges = [], [], []
    for pts, t, oid in raw['highways']:
        hw = t.get('highway')
        if t.get('tunnel') in ('yes', 'building_passage', 'covered') or t.get('covered') == 'yes' or t.get('indoor') == 'yes' or t.get('location') == 'underground': continue
        if hw in ('construction', 'proposed', 'corridor', 'elevator', 'platform', 'raceway', 'bus_stop', 'escape', 'emergency_bay', 'abandoned', 'razed', 'disused'): continue
        L = LineString(pts)
        if L.length < 0.5: continue
        br = t.get('bridge') not in (None, 'no')
        lyr = parse_i(t.get('layer')) or 0
        if hw in CAR:
            w = road_width(t)
            rec = dict(L=L, t=t, w=w, cls=RCLASS.get(hw, 1), bridge=br, layer=lyr, oneway=1 if t.get('oneway') in ('yes', '1') or t.get('junction') == 'roundabout' else (-1 if t.get('oneway') == '-1' else 0),
                       red=1 if hw in ('trunk', 'trunk_link') else 0, bus=bus_lane(t), id=oid)
            (bridges if br else cars).append(rec)
        elif hw in PATHS:
            if t.get('footway') in ('sidewalk', 'crossing') or t.get('cycleway') in ('crossing',) or t.get('path') == 'sidewalk': continue
            if t.get('area') == 'yes': continue
            w = parse_h(t.get('width')) or PATHS[hw]
            kind = 4 if hw == 'steps' else 1 if hw == 'pedestrian' or t.get('surface') in ('paving_stones', 'sett', 'concrete', 'concrete:plates', 'cobblestone') else 0 if t.get('surface') == 'asphalt' or hw == 'cycleway' else 2 if t.get('surface') in ('gravel', 'fine_gravel', 'compacted') else 3 if t.get('surface') in ('grass', 'dirt', 'ground', 'earth', 'mud', 'woodchips') else 0
            (bridges if br else paths).append(dict(L=L, t=t, w=min(w, 12), kind=kind, ped=1, bridge=br, layer=lyr, id=oid, hw=hw))
    log('cars', len(cars), 'paths', len(paths), 'bridges', len(bridges))
    cartree = STRtree([r['L'] for r in cars])
    ped_areas = []
    for polys, t, oid, kind in raw['hareas']:
        for p in polys:
            g = poly_of(p)
            if g is not None and g.area > 4: ped_areas.append((g, t))
    pedtree = STRtree([g for g, t in ped_areas]) if ped_areas else None
    # green and other cover
    COVER = []
    for polys, t, oid, kind in raw['landuse']:
        le, lu, na, am = t.get('leisure'), t.get('landuse'), t.get('natural'), t.get('amenity')
        c = None
        if le in ('park', 'garden', 'common', 'nature_reserve', 'recreation_ground', 'dog_park', 'golf_course') or lu in ('grass', 'recreation_ground', 'village_green', 'meadow', 'cemetery', 'allotments', 'flowerbed', 'greenfield') or na in ('grassland', 'heath'): c = 'g'
        elif na in ('wood', 'scrub') or lu in ('forest',): c = 'f'
        elif le in ('pitch', 'sports_centre', 'track', 'playground', 'stadium'): c = 'p'
        elif lu in ('construction', 'brownfield'): c = 'c'
        elif lu in ('railway',): c = 'k'
        elif lu in ('residential',): c = 'r'
        elif lu in ('commercial', 'retail', 'industrial', 'garages', 'depot') or am in ('parking',) or t.get('parking') == 'surface': c = 'i'
        elif na in ('sand', 'beach') or t.get('surface') == 'sand': c = 'b'
        if not c: continue
        for p in polys:
            g = poly_of(p)
            if g is not None and g.area > 30: COVER.append((g, c, le))
    log('cover polys', len(COVER))
    covtree = STRtree([g for g, c, l in COVER])
    # props from nodes
    PROP = {}
    for (x, z), t, oid in raw['nodes']:
        k = None
        if t.get('natural') == 'tree': k = 'tree'
        elif t.get('highway') == 'street_lamp': k = 'lamp'
        elif t.get('highway') == 'traffic_signals': k = 'sig'
        elif t.get('highway') == 'crossing': k = 'cross'
        elif t.get('highway') == 'bus_stop': k = 'bus'
        elif t.get('amenity') == 'post_box': k = 'post'
        elif t.get('amenity') == 'telephone': k = 'phone'
        elif t.get('barrier') in ('bollard',): k = 'bollard'
        elif t.get('amenity') == 'bench': k = 'bench'
        elif t.get('amenity') == 'waste_basket': k = 'bin'
        elif t.get('amenity') == 'bicycle_rental': k = 'bikes'
        elif t.get('railway') == 'subway_entrance': k = 'tube'
        elif t.get('historic') in ('memorial', 'monument') or t.get('tourism') == 'artwork': k = 'statue'
        elif t.get('amenity') == 'fountain': k = 'fountain'
        elif t.get('amenity') == 'taxi': k = 'taxi'
        if k: PROP.setdefault(k, []).append((x, z, t, oid))
    log('props', {k: len(v) for k, v in PROP.items()})
    pathtree = STRtree([r['L'] for r in paths]); bridgetree = STRtree([r['L'] for r in bridges])
    rails = [(LineString(p), t) for p, t, o in raw['railways'] if t.get('railway') in ('rail', 'light_rail', 'narrow_gauge', 'subway', 'tram') and t.get('tunnel') not in ('yes',) and t.get('location') != 'underground']
    barriers = [(LineString(p), t) for p, t, o in raw['barriers'] if t.get('barrier') in ('railing', 'fence', 'wall', 'hedge', 'retaining_wall')]
    railtree = STRtree([L for L, t in rails]); bartree = STRtree([L for L, t in barriers])

    # ---- per building: style, roof, flags; assign to tiles; massing
    rng_of = lambda oid: random.Random(oid * 2654435761 % 2 ** 32)
    massing = collections.defaultdict(list)
    nb_det = 0
    def style_of(b):
        t = b['t']; R = rng_of(b['id']); d = b.get('d') or (blds[b['host']]['d'] if 'host' in b else None)
        ch = d['kind'] if d else 'residential'; dn = d['name'] if d else ''
        bt = t.get('building', 'yes'); mat = t.get('building:material', ''); h = b['h']; A = b['g'].area
        if mat in ('glass',): s = 'glass'
        elif mat in ('stone', 'sandstone', 'limestone', 'marble'): s = 'stone'
        elif mat in ('plaster', 'stucco', 'render'): s = 'stucco'
        elif mat in ('concrete', 'reinforced_concrete'): s = 'concrete'
        elif mat in ('metal', 'steel'): s = 'shed' if h < 15 else 'glass'
        elif mat == 'brick': s = 'red' if (dn in RED_HOODS or R.random() < 0.3) else 'stock'
        elif bt in ('garage', 'garages', 'shed', 'industrial', 'warehouse', 'storage_tank', 'hut', 'roof', 'carport', 'service', 'transformer_tower'): s = 'shed' if bt not in ('garage', 'garages') else 'stock'
        elif h >= 60: s = 'glass' if R.random() < 0.7 else 'office' if ch == 'business' else 'concrete'
        elif h >= 34 and bt in ('apartments', 'residential', 'yes', 'flats') and ch not in ('business', 'civic'): s = R.choice(['concrete', 'modern', 'modern', 'glass'])
        elif h >= 30 and ch in ('business',): s = R.choice(['glass', 'office', 'office', 'stone'])
        elif bt in HOUSE:
            s = wpick(R, CHAR_STYLES[ch][1])
            if dn in STUCCO_HOODS and R.random() < 0.6: s = 'stucco'
            if dn in RED_HOODS and R.random() < 0.4: s = 'red'
        elif bt in ('church', 'cathedral', 'chapel'): s = 'stone' if R.random() < 0.6 else 'stock'
        elif bt in ('school', 'hospital', 'university', 'college'): s = R.choice(['red', 'stock', 'modern', 'concrete'])
        elif bt in ('apartments', 'residential') and A > 600 and h > 12 and ch in ('residential', 'mixed', 'high street', 'waterfront', 'industrial'): s = R.choice(['concrete', 'red', 'stock', 'modern', 'concrete'])
        else:
            s = wpick(R, CHAR_STYLES[ch][0])
            if dn in STUCCO_HOODS and R.random() < 0.5: s = 'stucco'
            if dn in RED_HOODS and R.random() < 0.35: s = 'red'
        return s, ch, d
    def roof_of(b, s):
        t = b['t']; rs = RS_MAP.get(t.get('roof:shape', ''), None); bt = t.get('building', 'yes'); A = b['g'].area; h = b['h']; R = rng_of(b['id'] + 7)
        if rs: return rs
        if bt in HOUSE and A < 260: return 'gabled' if R.random() < 0.85 else 'hipped'
        if s in ('glass', 'office', 'concrete', 'modern', 'shed'): return 'flat' if s != 'shed' or A > 300 else 'gabled'
        if s in ('stucco', 'stone', 'stock', 'red') and h < 26 and A < 700:
            r = R.random()
            if r < 0.28: return 'mansard'
            if r < 0.45 and A < 300: return 'gabled'
        if bt in ('church', 'chapel'): return 'gabled'
        return 'flat'
    for bi, b in enumerate(blds + parts):
        isp = b['part']
        if not isp and bi in hidden: continue
        g = b['g']
        if isp:
            h, lv = tagged_h(b['t'], True)
            host = blds[b['host']] if 'host' in b else None
            if h is None: h = host['h'] if host else 10.0
            b['h'], b['lv'] = h, lv
            c = g.centroid; b['cx'], b['cz'] = c.x, c.y
        mh = parse_h(b['t'].get('min_height'))
        if mh is None:
            ml = parse_i(b['t'].get('building:min_level'))
            mh = ml * 3.25 if ml else 0.0
        if b['t'].get('building') == 'roof' and not mh: mh = max(0.0, b['h'] - 1.0)
        if mh >= b['h']: continue
        s, ch, d = style_of(b) if not isp else style_of(dict(b, d=b.get('d') or (blds[b['host']]['d'] if 'host' in b else None)))
        rf = roof_of(b, s) if not isp else RS_MAP.get(b['t'].get('roof:shape', ''), 'flat')
        rh = parse_h(b['t'].get('roof:height'))
        lvl = b['lv']
        k = tkey(b['cx'], b['cz'])
        if k not in tiles: continue
        tx, tz = k[0] * TILE, k[1] * TILE
        ext = list(g.exterior.coords)[:-1]
        if len(ext) > 60: ext = list(g.simplify(0.3).exterior.coords)[:-1]
        if len(ext) > 80: ext = list(g.simplify(1.0).exterior.coords)[:-1]
        if len(ext) < 3: continue
        holes = [list(r.coords)[:-1] for r in g.interiors if Polygon(r).area > 6][:12]
        R = rng_of(b['id'])
        bt = b['t'].get('building', 'yes')
        flags = 0
        if bt in HOUSE or bt == 'terrace': flags |= 1                         # house: one door, front garden setback
        if (d and d['kind'] in ('nightlife', 'high street')) or bt in ('retail', 'commercial'): flags |= 2   # ground floor commercial
        if b['t'].get('heritage') or b['t'].get('listed_status'): flags |= 4
        if isp: flags |= 8
        if b['t'].get('building') in ('church', 'cathedral', 'chapel') or b['t'].get('amenity') == 'place_of_worship': flags |= 16
        sf = []
        for (px, pz, cat, nm) in shopfronts.get(bi if not isp else -1, []):
            # the wall nearest the POI
            best, bd = 0, 1e9
            for i in range(len(ext)):
                a, c2 = ext[i], ext[(i + 1) % len(ext)]
                dd = LineString([a, c2]).distance(Point(px, pz))
                if dd < bd: best, bd = i, dd
            if nm not in labels: labels.append(nm)
            sf.append([best, ['shop', 'pub', 'bar', 'food', 'cafe', 'bank', 'chemist', 'club', 'theatre', 'cinema', 'post'].index(cat), labels.index(nm)])
        rec = dict(p=[c for pt in ext for c in (q(pt[0] - tx), q(pt[1] - tz))], h=round(b['h'], 1), b=round(mh, 1), lv=int(lvl) if lvl else 0,
                   s=STYLE[s], r=ROOF[rf], f=flags, v=R.randrange(8))
        if holes: rec['o'] = [[c for pt in hr for c in (q(pt[0] - tx), q(pt[1] - tz))] for hr in holes]
        if rh: rec['rh'] = round(rh, 1)
        if sf: rec['sf'] = sf[:6]
        if b['t'].get('roof:colour'): rec['rc'] = b['t']['roof:colour']
        if b['t'].get('building:colour'): rec['wc'] = b['t']['building:colour']
        if b['t'].get('name') and (b['h'] > 40 or flags & 4): rec['n'] = b['t']['name'][:40]
        tiles[k]['b'].append(rec); nb_det += 1
        # far massing: simplified outline, height, base, style
        if b['h'] >= 3.5 and g.area >= 25:
            mg = g.simplify(1.2)
            mp = list(mg.exterior.coords)[:-1] if not mg.is_empty and mg.geom_type == 'Polygon' else ext
            if len(mp) > 18: mp = list(g.minimum_rotated_rectangle.exterior.coords)[:-1]
            if len(mp) >= 3:
                massing[k].append([[c for pt in mp for c in (q(pt[0] - tx), q(pt[1] - tz))], round(b['h'], 1), round(mh, 1), STYLE[s], ROOF[rf], R.randrange(8)])
    log('detail buildings', nb_det, 'labels', len(labels))

    # ---- per tile streets
    PW = {5: 4.0, 4: 3.6, 3: 3.2, 2: 3.0, 1: 2.4, 0: 1.2}
    nT = 0
    for (ti, tj), T_ in tiles.items():
        tx, tz = ti * TILE, tj * TILE
        TB = box(tx, tz, tx + TILE, tz + TILE)
        if not TB.intersects(WORLD.buffer(50)): continue
        MB = TB.buffer(40, join_style=2)
        near_c = [cars[i] for i in cartree.query(MB)]
        Cparts, Pparts = [], []
        for r in near_c:
            if r['layer'] > 0 and not r['bridge']: pass
            Cparts.append(r['L'].buffer(r['w'] / 2, cap_style=2 if False else 1, join_style=1, resolution=6))
            sw = r['t'].get('sidewalk', 'both')
            pw = 0 if sw == 'no' or r['t'].get('highway') == 'service' and r['t'].get('service') in ('parking_aisle', 'driveway') else PW[r['cls']]
            if r['t'].get('highway') == 'service' and pw: pw = 1.0
            if pw: Pparts.append(r['L'].buffer(r['w'] / 2 + pw, cap_style=1, join_style=1, resolution=6))
        C = unary_union(Cparts) if Cparts else Polygon()
        if not C.is_empty: C = C.buffer(3.2, resolution=6).buffer(-3.2, resolution=6)       # rounded kerb corners at junctions
        # pedestrian streets and squares are pavement (raised paving, no kerb)
        peds = []
        if pedtree is not None:
            peds += [ped_areas[i][0] for i in pedtree.query(MB)]
        P = unary_union(Pparts + peds) if (Pparts or peds) else Polygon()
        # buildings and water cut the pavement
        bl_here = [Polygon([(x / 10 + ti2 * TILE, z / 10 + tj2 * TILE) for x, z in zip(rr['p'][::2], rr['p'][1::2])]) for (ti2, tj2) in
                   [(ti + a, tj + c) for a in (-1, 0, 1) for c in (-1, 0, 1)] if (ti2, tj2) in tiles for rr in tiles[(ti2, tj2)]['b'] if rr['b'] < 2.5]
        BU = unary_union([g.buffer(0) for g in bl_here if g.is_valid or True]).intersection(MB) if bl_here else Polygon()
        if not P.is_empty: P = P.difference(C).difference(BU).difference(WAT)
        Cc = C.difference(WAT).intersection(TB) if not C.is_empty else C
        Pc = P.intersection(TB) if not P.is_empty else P
        def ring_list(g, tol):
            out = []
            for pg in polys_only(g):
                pg = pg.simplify(tol)
                if pg.is_empty or pg.geom_type != 'Polygon' or pg.area < 0.4: continue
                out.append([[c for pt in list(pg.exterior.coords)[:-1] for c in (q(pt[0] - tx), q(pt[1] - tz))]] +
                           [[c for pt in list(r.coords)[:-1] for c in (q(pt[0] - tx), q(pt[1] - tz))] for r in pg.interiors if Polygon(r).area > 0.4])
            return out
        T_['C'] = ring_list(Cc, 0.12)
        T_['P'] = ring_list(Pc, 0.15)
        # kerb lines: the carriageway edge where it meets pavement (not where it meets a pedestrian area or water)
        if not C.is_empty:
            kb = C.boundary.intersection(TB)
            if not P.is_empty: kb = kb.intersection(P.buffer(0.6))
            T_['K'] = [[c for pt in ln.simplify(0.1).coords for c in (q(pt[0] - tx), q(pt[1] - tz))] for ln in lines_only(kb) if ln.length > 0.4]
        # marking ribbons: car roads clipped to the tile (shared vertices stay exact)
        for r in near_c:
            for ln in lines_only(r['L'].intersection(TB.buffer(1.0, join_style=2))):
                if ln.length < 1: continue
                T_['r'].append([[c for pt in ln.coords for c in (q(pt[0] - tx), q(pt[1] - tz))], round(r['w'], 1), r['cls'], r['oneway'], r['red'], r['bus'], 0])
        for r in [bridges[i] for i in bridgetree.query(TB)]:
            for ln in lines_only(r['L'].intersection(TB.buffer(1.0, join_style=2))):
                if ln.length < 1: continue
                T_['br'].append([[c for pt in ln.coords for c in (q(pt[0] - tx), q(pt[1] - tz))], round(r['w'], 1), r.get('cls', 0), r.get('ped', 0), r.get('kind', 0), r['layer'],
                                 [round(HG.at(*r['L'].coords[0]), 1), round(HG.at(*r['L'].coords[-1]), 1)], round(r['L'].length, 1),
                                 round(r['L'].project(Point(ln.coords[0])), 1)])
        # paths (park paths, alleys, steps) not under the pavement
        for r in [paths[i] for i in pathtree.query(MB)]:
            for ln in lines_only(r['L'].intersection(TB.buffer(1.0, join_style=2))):
                if ln.length < 1: continue
                if not P.is_empty and P.buffer(0.5).contains(ln): continue
                if not C.is_empty and C.contains(ln): continue
                T_['pa'].append([[c for pt in ln.coords for c in (q(pt[0] - tx), q(pt[1] - tz))], round(r['w'], 1), r['kind']])
        # ground cover raster, 4 m: g grass, f woods, p pitch, c construction, k rail land, r residential gardens, i hard standing, b sand
        cov = []
        cand = [COVER[i] for i in covtree.query(TB)]
        cand.sort(key=lambda c: 'rikcbgfp'.index(c[1]) if c[1] in 'rikcbgfp' else 0)
        N4 = int(TILE / 4)
        grid = [['.'] * N4 for _ in range(N4)]
        GX, GZ = np.meshgrid(tx + np.arange(N4) * 4 + 2, tz + np.arange(N4) * 4 + 2)
        for g, c, le in cand:
            gg = g.intersection(TB)
            if gg.is_empty: continue
            m = shapely.contains_xy(gg, GX, GZ)
            for j, i in zip(*np.nonzero(m)): grid[j][i] = c
        s = ''.join(''.join(r) for r in grid)
        if s.strip('.'):
            rle = []; i = 0
            while i < len(s):
                j = i
                while j < len(s) and s[j] == s[i] and j - i < 9999: j += 1
                rle.append(s[i] + (str(j - i) if j - i > 1 else '')); i = j
            T_['g'] = ''.join(rle)
        # water-edge terrain cells (8 m): cells fully in water are skipped, edge cells come as clipped land rings
        wb = [b for b in bodies if b['g'].intersects(TB)]
        if wb:
            NW = int(TILE / CELL)
            Wt = unary_union([b['g'] for b in wb]).intersection(TB)
            pW = prepared.prep(Wt)
            full, edges = [], []
            for j in range(NW):
                for i in range(NW):
                    cb = box(tx + i * CELL, tz + j * CELL, tx + (i + 1) * CELL, tz + (j + 1) * CELL)
                    if not pW.intersects(cb): continue
                    if pW.contains(cb): full.append(j * NW + i); continue
                    land = cb.difference(Wt)
                    for pg in polys_only(land):
                        if pg.area < 0.05: continue
                        edges.append([j * NW + i, [c for pt in list(pg.exterior.coords)[:-1] for c in (q(pt[0] - tx), q(pt[1] - tz))]])
                    full.append(j * NW + i)
            T_['wf'] = full; T_['we'] = edges
        # rail (surface, viaducts flagged)
        for L, t in [rails[i] for i in railtree.query(TB)]:
            for ln in lines_only(L.intersection(TB.buffer(1.0, join_style=2))):
                if ln.length < 1: continue
                T_['rl'].append([[c for pt in ln.coords for c in (q(pt[0] - tx), q(pt[1] - tz))], 1 if t.get('bridge') not in (None, 'no') else 0, 1 if t.get('railway') == 'light_rail' else 0])
        for L, t in [barriers[i] for i in bartree.query(TB)]:
            k = {'railing': 0, 'fence': 1, 'wall': 2, 'hedge': 3, 'retaining_wall': 2}[t['barrier']]
            for ln in lines_only(L.intersection(TB)):
                if ln.length < 1: continue
                T_['ba'].append([[c for pt in ln.simplify(0.2).coords for c in (q(pt[0] - tx), q(pt[1] - tz))], k])
        nT += 1
        if nT % 60 == 0: log('streets', nT, 'tiles')
    log('streets done', nT)

    # ---- props per tile, with road direction where it matters
    def road_dir(x, z):
        P = Point(x, z); best, bd = None, 6.0
        for i in cartree.query(P.buffer(6)):
            d = cars[i]['L'].distance(P)
            if d < bd: best, bd = cars[i], d
        if best is None: return None
        L = best['L']; s = L.project(P); a = L.interpolate(max(0, s - 1.5)); b2 = L.interpolate(min(L.length, s + 1.5))
        return math.atan2(b2.y - a.y, b2.x - a.x), best['w'], best
    for k, items in PROP.items():
        for (x, z, t, oid) in items:
            kk = tkey(x, z)
            if kk not in tiles: continue
            tx, tz = kk[0] * TILE, kk[1] * TILE
            rec = [q(x - tx), q(z - tz)]
            if k in ('cross', 'sig'):
                rd = road_dir(x, z)
                if rd is None: continue
                ang, w, road = rd
                if k == 'cross':
                    cr = t.get('crossing', '')
                    ref = t.get('crossing_ref', '')
                    typ = 2 if cr == 'traffic_signals' or ref in ('pelican', 'puffin', 'toucan', 'pegasus') else 1 if cr in ('zebra', 'marked', 'uncontrolled') or ref == 'zebra' else 0
                    if typ == 0: continue
                    rec += [round(ang, 3), round(w, 1), typ]
                else:
                    rec += [round(ang, 3), round(w, 1), road['oneway']]
            elif k == 'bus':
                rd = road_dir(x, z)
                rec += [round(rd[0], 3) if rd else 0.0, 1 if t.get('shelter') == 'yes' else 0]
            elif k == 'tree':
                rec += [random.Random(oid).randrange(4)]
            elif k == 'statue':
                rec += [1 if t.get('historic') == 'monument' else 0]
            tiles[kk][k].append(rec)
    # generated street lamps along car roads (the map has only a few thousand): every ~30 m, alternate sides, on the pavement
    nl = 0
    for (ti, tj), T_ in tiles.items():
        tx, tz = ti * TILE, tj * TILE
        TB = box(tx, tz, tx + TILE, tz + TILE)
        Pp = None
        prs = T_.get('P')
        if not prs: continue
        polys = []
        for pr in prs:
            try:
                polys.append(Polygon([(pr[0][i] / 10 + tx, pr[0][i + 1] / 10 + tz) for i in range(0, len(pr[0]), 2)],
                                     [[(h[i] / 10 + tx, h[i + 1] / 10 + tz) for i in range(0, len(h), 2)] for h in pr[1:] if len(h) >= 6]).buffer(0))
            except Exception: pass
        if not polys: continue
        PU = prepared.prep(unary_union(polys))
        lamps = []
        for r in [cars[i] for i in cartree.query(TB)]:
            if r['cls'] == 0: continue
            L = r['L']; sp = 32.0 if r['cls'] >= 3 else 36.0; side = 1
            s0 = (hash((r['id'], 'l')) % 100) / 100 * sp
            s = s0
            while s < L.length:
                p = L.interpolate(s); a = L.interpolate(max(0, s - 1)); b2 = L.interpolate(min(L.length, s + 1))
                dx, dz = b2.x - a.x, b2.y - a.y; l = math.hypot(dx, dz) or 1
                nx, nz = -dz / l, dx / l
                for sd in ((side, -side) if r['cls'] >= 4 else (side,)):
                    off = r['w'] / 2 + 0.55
                    x, z = p.x + nx * off * sd, p.y + nz * off * sd
                    if TB.contains(Point(x, z)) and PU.contains(Point(x, z)):
                        lamps.append([q(x - tx), q(z - tz), round(math.atan2(-nz * sd, -nx * sd), 2), r['cls']])
                side = -side; s += sp
        T_['lp'] = lamps; nl += len(lamps)
    log('generated lamps', nl)

    # ---- write packs and massing
    index = {}
    for pi in range(math.floor(ti0 / PACK), math.floor(ti1 / PACK) + 1):
        for pj in range(math.floor(tj0 / PACK), math.floor(tj1 / PACK) + 1):
            pack = {}
            for a in range(PACK):
                for c in range(PACK):
                    k = (pi * PACK + a, pj * PACK + c)
                    if k in tiles and any(tiles[k].values()):
                        pack[f'{k[0]},{k[1]}'] = {kk: vv for kk, vv in tiles[k].items() if vv}
            if not pack: continue
            fn = f'p_{pi}_{pj}.json'
            js = json.dumps(pack, separators=(',', ':'))
            open(os.path.join(OUT, 'packs', fn), 'w').write(js)
            for tk in pack: index[tk] = fn
    ms = {f'{k[0]},{k[1]}': v for k, v in massing.items()}
    open(os.path.join(OUT, 'massing.json'), 'w').write(json.dumps(ms, separators=(',', ':')))
    W = dict(name='Project London', origin=raw['origin'], frame=F, tile=TILE, cell=CELL,
             heights=dict(file='heights.bin', nx=HG.nx, nz=HG.nz, x0=HG.x0, z0=HG.z0, cell=HG.cell, off=-20.0, scale=0.1),
             water=[dict(kind=b['kind'], level=b['level'], wall=b['wall'], rings=[[round(v, 1) for pt in list(b['g'].exterior.coords)[:-1] for v in pt]] +
                         [[round(v, 1) for pt in list(r.coords)[:-1] for v in pt] for r in b['g'].interiors]) for b in bodies],
             districts=[dict(name=d['name'], zone=d['zone'], kind=d['kind'], x=round(d['x']), z=round(d['z']), poly=d['geom']) for d in districts],
             labels=labels, packs=index,
             credit='Map data © OpenStreetMap contributors (ODbL); terrain: Mapzen / AWS Terrain Tiles')
    open(os.path.join(OUT, 'world.json'), 'w').write(json.dumps(W, separators=(',', ':')))
    tot = sum(os.path.getsize(os.path.join(OUT, 'packs', f)) for f in os.listdir(os.path.join(OUT, 'packs')))
    log('packs', len(set(index.values())), 'tiles', len(index), f'{tot / 1e6:.1f} MB', 'massing', f"{os.path.getsize(os.path.join(OUT, 'massing.json')) / 1e6:.1f} MB",
        'world', f"{os.path.getsize(os.path.join(OUT, 'world.json')) / 1e6:.2f} MB")


if __name__ == '__main__':
    main()
