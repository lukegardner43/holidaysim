# A real place as world data

```bash
python3 scripts/world/build_world.py --lat 47.5622 --lon 13.6493 --radius 1200 --name "Hallstatt" --out mygame/src/world_data.js \
        [--cell 8] [--zoom 14] [--far 4] [--cache ~/.cache/open-world-web-game]
```
The script is pure Python 3, with its own PNG decoder and polygon rasteriser. Every response is cached, so re-runs are
instant. For Hallstatt it took about 30 s: a 301² height grid at 8 m, 757 buildings, 347 roads, the lake, and a 161²
horizon ring out to 4.8 km. The output was 417 KB.

## Choosing the area
- **Centre on a public point:** a square, a church or a harbour. A game is a public website, so never anchor on a
  private home or reproduce one; for a family home, use the village centre and keep any house generic.
- **Radius:** 600–1500 m. Size grows with the square of the radius: heights at 8 m cells, and OSM features (a dense
  city centre has 10× the buildings of a village). Past about 1.5 km, raise `--cell` to 10–12 and tile the town
  (`OW.town(..., {tile:300})`).
- **`--far 4`:** adds coarse heights out to 4× the radius, so the skyline has real mountains and coast and the world
  doesn't end at the map edge. No features are drawn out there; colour comes from altitude and slope.

## Sources
- **Heights:** AWS Terrain Tiles in Terrarium encoding (`s3.amazonaws.com/elevation-tiles-prod/terrarium/z/x/y.png`;
  h = R·256 + G + B/256 − 32768). They're free with no key, about 5–10 m per pixel at zoom 14. Bathymetry is negative,
  so anything below 0.5 m becomes sea. Lakes are flat at their surface level.
- **Map features:** OpenStreetMap.
  1. The script first tries Overpass on three public mirrors, one quick attempt each.
  2. Mirrors often reset, time out or answer with an HTML error ("runtime error … osm3s_osm_base"). When they all
     fail, it uses the main OSM API's `map` call in 0.008° tiles, merging ways that cross tiles.
  3. The API is fine for a town; for a city, wait for Overpass.
  4. A mirror can also answer with valid but incomplete data (Hallstatt once came back without its lake). Compare
     the summary line with an earlier run, and if something is missing, delete the newest cache file and pass
     `--osm api` to use the API tiles only.

  Only responses that parse are cached.
- **Polygons are never truncated.** Water is clipped to the map square, and lakes and footprints are simplified
  until they fit (`fit()`). Cutting a ring short once closed Hallstätter See with a chord through the town, so the
  lake flooded the streets.
- **Credit on screen:** "Map data © OpenStreetMap contributors (ODbL); terrain: Mapzen / AWS Terrain Tiles"
  (`WORLD.credit`).

## Format (`const WORLD={…}`)
| Key | Meaning |
|---|---|
| `name, lat, lon, R, cell, n, h0` | Area: half-size R (m), grid of n×n at `cell` m, heights relative to `h0` (m above sea level). |
| `heights` | Base64 uint16, decimetres above `h0`, row-major (z rows, x columns, from −R). |
| `cover` | Run-length land-cover letters per cell: `w` water, `f` forest, `s` scrub, `g` grass or park, `p` pitch, `a` farmland, `r` built-up, `k` rock, `i` ice, `b` sand or beach, `.` unknown (meadow). |
| `lakes` | `[level_m, [x0,z0,x1,z1,…]]` water polygons (level is the median ground height inside). |
| `buildings` | `[height_m, roof (0 flat, 1 pitched), wallHex or −1, roofHex or −1, church?, [x0,z0,…], levels, kind, shape, wallMat, roofMat]`. Footprints are simplified to 0.35 m and ≤40 points, clockwise from above. `levels` is `building:levels` (0 if untagged). `kind`: 0 house or flats, 1 civic or commercial, 2 church, 3 shed, garage or barn, 4 industrial. `shape` (`roof:shape`): 0 auto, 1 gabled, 2 hipped, 3 flat, 4 pyramidal. `wallMat`: 0 auto, 1 plaster, 2 wood, 3 stone, 4 brick. `roofMat`: 0 auto, 1 tiles, 2 slate or shingles, 3 metal. The last five are optional (older data has six fields). |
| `roads` | `[width_m, bridge?, [x0,z0,…], kind]`; tunnels are skipped. `kind` comes from `surface`, then `highway`: 0 asphalt, 1 setts or paving, 2 gravel or compacted track, 3 dirt or grass path, 4 steps (older data has no kind; the engine falls back by width). |
| `trees` | `[x,z]` single OSM trees. |
| `far` | `{R, n, cell, h0, heights}` horizon ring (same encoding). |

Heights come from OSM `height` or `building:levels`×3+1, else a default by building type. Roofs come from `roof:shape`,
else pitched for small houses. Colours come from `building:colour` and `roof:colour`; style palettes fill the rest.

## Making it read as the real place
- **Check orientation and scale** first, with a top-down shot: `{"cam":[0,900,1400,0,0,0]}`.
- **Landmarks** need more than footprints: model them from photos (see `assets.md`) and place them on their real spot.
  To find photos:
  1. Wikimedia Commons via the Wikipedia API (`prop=images`, then `prop=imageinfo&iiurlwidth=1280`).
  2. Use `upload.wikimedia.org` for the files.
  3. Sleep about 4 s between downloads; the API rate-limits hard (HTTP 429).

  Keep the photos out of the repo.
- **Building style:** pick a style per region and add one if needed (`OW.STYLES`). A style sets the wall, roof and
  shutter palettes, storey height and bay width, window size and sill, frame and surround colours, how often houses
  get shutters, timber upper storeys, quoins and storey bands, the roof texture (`clay` or `slate`), pitch, eave and
  verge overhangs, fascia and soffit, the share of hipped roofs, balconies, flower boxes and roof moss.
- **Too much data:** if the town is too dense for the budget, raise the simplification tolerance or drop buildings
  under 20 m² (sheds and garages) in the builder.
