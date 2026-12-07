# Project London: Strand pilot

A walkable, real-scale London open world, built from OpenStreetMap on the open-world-web-game engine. This build is
the **Strand pilot**: the 58 buildings along the Strand from Charing Cross to Aldwych are modelled to measurements
taken from street photos, instead of the generic London styles used everywhere else.

Play it at https://lukegardner43.github.io/holidaysim/londonsim/ (once this folder is on `main`), or serve this
folder over HTTP and open `index.html` (the world streams from `assets/`, so it won't run from a double-clicked file).

## Controls

- **WASD** or the arrow keys to walk. Hold **Shift** to run.
- Drag to look around, and use the mouse wheel to zoom.
- **R** turns rain on and off, and **T** moves the clock. The slider at the top sets the time of day.
- On a phone: use the stick in the bottom left to walk (push it further to run), and drag anywhere else to look.

You start on the Strand by the Adelphi Theatre. The rest of central London, about 11 × 9 km at true size, streams in
around you as you walk.

## What the pilot models

Each building is rebuilt from the photos as real geometry, not a painted texture:

- number of floors and floor heights, and window columns (bays)
- window type (sash 2/2, 6/6, casement, plate glass), arched heads, pediments and surrounds
- iron and stone balconies, projecting bay windows, pilasters, corner stones, string courses, cornices and balustrades
- mansard roofs with dormer windows
- wall material and colour (stucco, Portland stone, London stock and red brick, faience, concrete, glass)
- shopfronts, with each fascia carrying the name seen in the photo (Greggs, Nationwide, Stanley Gibbons, the Savoy's
  shops, The Coal Hole and so on), plus theatre signs, posters and canopies

| | Buildings |
| --- | --- |
| Measured from photos | 51 of 58 |
| Still on placeholder layouts | 7: Grand Buildings, Maison Caledon and the Benjamin Franklin end at Trafalgar Square, One Aldwych and ME London, and two at the Aldwych end of the south side. Trees and traffic hid them in every usable photo. |

The measurements are by eye, so the models are faithful to the layout, materials and shops, but simplified in their
detail (carved stonework, columns and exact window spacing).

## Materials and light

Walls, roads and pavements use photo-scanned materials instead of flat colours:

- **Photo-scanned surfaces.** Nine CC0 scans from Poly Haven: London stock brick, red brick, Portland stone ashlar,
  stucco, concrete, slate, asphalt, concrete paving flags and granite kerbs. Each is tinted by the colour measured from
  the street photos, so a building keeps its own shade but gains real bricks, mortar, joints and stone grain, with
  normal and roughness maps. The rest of London (the generic buildings) uses the same set.
- **Weathering.** Soot streaks, grime at the foot of walls, large-scale staining, darker window reveals and soffits, and
  rusticated channels on the ground floors.
- **Windows with rooms behind them.** Each pane traces a view into a room: walls, floor and ceiling, a piece of furniture,
  and blinds or curtains on some windows. Offices have ceiling lights. Shops are lit and stocked. The glass reflects
  the sky and the street.
- **Light.** Ambient occlusion darkens the corners and creases. The shade is a neutral grey instead of navy blue, because
  bounce light from the sunlit buildings opposite is now counted. At night, street lamps and shop light warm the
  pavements and the lower floors, and the moonlight is fainter.

| Quality tier | Texture set | Download | GPU memory |
| --- | --- | --- | --- |
| High | 1k albedo, 512 normals | 3.2 MB | about 75 MB |
| Medium and Low | 512 throughout | 1.3 MB | about 25 MB |

`tools/tex_prep.py` builds `assets/tex/` from the Poly Haven downloads, using the layer list at the top of the script.

## How it was made

1. `pilot/frontages.py` lists every building fronting the Strand and the walls that face the street.
2. `pilot/photos.py`, `sideviews.py` and `nearviews.py` pull Mapillary 360° and ordinary photos (CC BY-SA 4.0) and cut
   square-on and oblique views of each side of the street. Mapillary's stored camera positions and headings proved
   unreliable here, so views are labelled by chainage along the street and identified by their shopfronts.
3. Each building's measurements are written to `pilot/measure/<OSM id>.json`, one segment per real building front.
4. `pilot/make_specs.py` turns them into `src/strand_data.js`, and `engine/59_ldn_facade.js` builds the geometry.
5. `index.html` is rebuilt with the skill's `scripts/build.sh` (head + Three.js + `engine/` + `src/*_data.js` + game).

`tools/` holds the city pipeline (OpenStreetMap extract, bake, the GTA-style map layouts and the continuous v3 map
warp). The raw OpenStreetMap extract and the street photos are not in the repo. Rerun the tools to fetch them; the
photo scripts need your own Mapillary token in `MAPILLARY_TOKEN`.

## Credits

- Map data © OpenStreetMap contributors (ODbL).
- Terrain: Mapzen / AWS Terrain Tiles.
- Façade measurements from Mapillary street-level photos (CC BY-SA 4.0), mainly the 2025 360° sequence by NatchaponJ.
- Materials: CC0 scans from Poly Haven (polyhaven.com): yellow_brick, red_brick, sandstone_blocks_08, white_stucco,
  concrete_wall_001, roof_slates_03, asphalt_07, concrete_tiles_02 and granite_tile_04.
- Engine: Three.js r128 and the open-world-web-game skill.
