#!/usr/bin/env python3
"""Extract everything the London world needs from an OSM extract, inside the world boundary, into one global frame.

  python3 extract.py greater_london.osm.pbf out/raw.json

Frame: metres, x east, z south (north is -z), origin Charing Cross (51.50735, -0.12776), the same equirectangular
projection as the open-world-web-game skill's build_world.py. Output is JSON with lists per category; geometry is
rounded to 0.1 m. Multipolygons (the Thames, parks, courtyard buildings) come assembled by libosmium, with holes.
"""
import json, math, sys, time
import osmium

LAT0, LON0 = 51.50735, -0.12776
R_EARTH = 6378137.0
K = math.cos(math.radians(LAT0))
# world boundary (the GTA London footprint on real London) + a margin for features that cross the edge
W_LON, E_LON, S_LAT, N_LAT = -0.1950, -0.0100, 51.4500, 51.5560
MARGIN = 0.004


def fwd(lat, lon):
    return (round(math.radians(lon - LON0) * R_EARTH * K, 1), round(-math.radians(lat - LAT0) * R_EARTH, 1))


def inside(lat, lon):
    return (S_LAT - MARGIN) <= lat <= (N_LAT + MARGIN) and (W_LON - MARGIN) <= lon <= (E_LON + MARGIN)


KEEP_TAGS = ('building', 'building:part', 'height', 'min_height', 'building:levels', 'building:min_level', 'roof:levels',
             'roof:shape', 'roof:height', 'roof:colour', 'roof:material', 'building:colour', 'building:material',
             'building:architecture', 'start_date', 'name', 'amenity', 'shop', 'tourism', 'historic', 'heritage',
             'listed_status', 'man_made', 'highway', 'lanes', 'width', 'oneway', 'surface', 'bridge', 'tunnel', 'layer',
             'sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right', 'maxspeed', 'busway', 'bus:lanes',
             'lanes:bus', 'cycleway', 'cycleway:left', 'cycleway:right', 'junction', 'ref', 'railway', 'service',
             'usage', 'natural', 'water', 'waterway', 'landuse', 'leisure', 'area', 'area:highway', 'crossing',
             'crossing_ref', 'barrier', 'shelter', 'route_ref', 'operator', 'brand', 'cuisine', 'denotation',
             'leaf_type', 'species', 'genus', 'place', 'public_transport', 'station', 'level', 'covered', 'indoor',
             'location', 'parking', 'colour', 'material', 'boundary', 'admin_level', 'bridge:structure',
             'bridge:name', 'wikidata', 'religion', 'support', 'lit', 'foot', 'motor_vehicle', 'access')
NODE_KEYS = {'natural': ('tree',), 'highway': ('street_lamp', 'traffic_signals', 'crossing', 'bus_stop', 'stop',
             'give_way', 'mini_roundabout', 'turning_circle', 'motorway_junction'),
             'amenity': ('post_box', 'telephone', 'bench', 'waste_basket', 'bicycle_rental', 'pub', 'bar', 'cafe',
                         'restaurant', 'fast_food', 'bank', 'pharmacy', 'taxi', 'fountain', 'drinking_water',
                         'parking_entrance', 'nightclub', 'theatre', 'cinema', 'atm', 'post_office', 'clock'),
             'barrier': ('bollard', 'block'), 'railway': ('subway_entrance', 'station', 'level_crossing'),
             'public_transport': ('station', 'stop_position', 'platform'), 'shop': None, 'tourism': None,
             'historic': None, 'man_made': ('street_cabinet', 'flagpole', 'mast', 'monitoring_station', 'chimney'),
             'emergency': ('fire_hydrant', 'phone'), 'place': None, 'advertising': None, 'office': None}


def tags_of(o):
    return {t.k: t.v for t in o.tags if t.k in KEEP_TAGS or t.k.startswith('name:en')}


def ring_xy(ring):
    pts = []
    for n in ring:
        try:
            pts.append(fwd(n.lat, n.lon))
        except osmium.InvalidLocationError:
            return None
    return pts


def main():
    src, out = sys.argv[1], sys.argv[2]
    t0 = time.time()
    res = {k: [] for k in ('buildings', 'parts', 'highways', 'hareas', 'railways', 'waterlines', 'water', 'landuse',
                           'barriers', 'nodes', 'places', 'boundaries', 'platforms', 'bridges_area')}
    fp = osmium.FileProcessor(src).with_locations().with_areas()
    n = 0
    for o in fp:
        n += 1
        if n % 2000000 == 0:
            print(f'  {n:,} objects, {time.time() - t0:.0f} s', file=sys.stderr)
        if not len(o.tags):
            continue
        if o.is_node():
            lat, lon = o.location.lat, o.location.lon
            if not inside(lat, lon):
                continue
            hit = None
            for k, vals in NODE_KEYS.items():
                v = o.tags.get(k)
                if v is not None and (vals is None or v in vals):
                    hit = k
                    break
            if hit:
                t = tags_of(o)
                for k in ('shop', 'tourism', 'historic', 'place', 'advertising', 'office', 'emergency'):
                    if k in o.tags and k not in t:
                        t[k] = o.tags[k]
                res['places' if hit == 'place' else 'nodes'].append([fwd(lat, lon), t, o.id])
            continue
        if o.is_way():
            t = o.tags
            kind = None
            if 'highway' in t and t.get('area') != 'yes':
                kind = 'highways'
            elif 'railway' in t and t['railway'] in ('rail', 'light_rail', 'subway', 'narrow_gauge', 'tram', 'disused', 'construction', 'platform'):
                kind = 'railways' if t['railway'] != 'platform' else None
            elif 'waterway' in t and t['waterway'] in ('river', 'canal', 'stream', 'dock'):
                kind = 'waterlines'
            elif 'barrier' in t and t['barrier'] in ('wall', 'fence', 'railing', 'hedge', 'retaining_wall', 'guard_rail', 'kerb', 'city_wall'):
                kind = 'barriers'
            if not kind:
                continue
            try:
                pts = [fwd(nd.lat, nd.lon) for nd in o.nodes]
                if not any(inside(nd.lat, nd.lon) for nd in o.nodes):
                    continue
            except osmium.InvalidLocationError:
                continue
            if len(pts) >= 2:
                res[kind].append([pts, tags_of(o), o.id])
            continue
        if o.is_area():
            t = o.tags
            cat = None
            if 'building' in t and t['building'] != 'no':
                cat = 'buildings'
            elif 'building:part' in t and t['building:part'] != 'no':
                cat = 'parts'
            elif t.get('natural') == 'water' or t.get('waterway') in ('riverbank', 'dock') or t.get('landuse') in ('basin', 'reservoir'):
                cat = 'water'
            elif 'area:highway' in t or (t.get('highway') in ('pedestrian', 'footway', 'service', 'platform') and t.get('area') == 'yes'):
                cat = 'hareas'
            elif t.get('railway') == 'platform' or t.get('public_transport') == 'platform':
                cat = 'platforms'
            elif t.get('man_made') == 'bridge':
                cat = 'bridges_area'
            elif t.get('boundary') == 'administrative' and t.get('admin_level') in ('8',):
                cat = 'boundaries'
            elif any(k in t for k in ('landuse', 'leisure', 'natural', 'amenity', 'tourism')):
                cat = 'landuse'
            if not cat:
                continue
            polys = []
            try:
                for outer in o.outer_rings():
                    ro = [fwd(nd.lat, nd.lon) for nd in outer]
                    holes = [[fwd(nd.lat, nd.lon) for nd in inner] for inner in o.inner_rings(outer)]
                    polys.append([ro, holes])
            except osmium.InvalidLocationError:
                continue
            if not polys:
                continue
            # quick bbox reject (outside the world + margin)
            xs = [p[0] for poly in polys for p in poly[0]]
            zs = [p[1] for poly in polys for p in poly[0]]
            x0, x1 = fwd(LAT0, W_LON - MARGIN)[0], fwd(LAT0, E_LON + MARGIN)[0]
            z0, z1 = fwd(N_LAT + MARGIN, LON0)[1], fwd(S_LAT - MARGIN, LON0)[1]
            if max(xs) < x0 or min(xs) > x1 or max(zs) < z0 or min(zs) > z1:
                continue
            if cat == 'boundaries':
                polys = [[p[0], []] for p in polys]
            res[cat].append([polys, tags_of(o), o.orig_id(), 'w' if o.from_way() else 'r'])
    for k, v in res.items():
        print(f'{k:12s} {len(v):,}', file=sys.stderr)
    json.dump(dict(origin=[LAT0, LON0], bounds=dict(w=W_LON, e=E_LON, s=S_LAT, n=N_LAT),
                   frame=dict(x0=fwd(LAT0, W_LON)[0], x1=fwd(LAT0, E_LON)[0], z0=fwd(N_LAT, LON0)[1], z1=fwd(S_LAT, LON0)[1]),
                   **res), open(out, 'w'), separators=(',', ':'))
    print(f'done in {time.time() - t0:.0f} s -> {out}', file=sys.stderr)


if __name__ == '__main__':
    main()
