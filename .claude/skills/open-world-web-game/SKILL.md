---
name: open-world-web-game
description: >
  Build a 3D open-world game that runs in a phone browser: a real place from OpenStreetMap and real elevation
  (terrain, lakes or sea, a town of real building footprints, roads, forests), a skinned human character you walk
  around with touch or keyboard, day turning to night, all in one HTML page with streamed glTF models, built on
  Three.js with a proven engine (cascaded shadows, HDR bloom, instanced kits with LODs, shadow proxies, hero trees
  with baked impostors, MakeHuman characters with hair cards) that keeps a big scene inside phone budgets. Use it
  for any open-world, exploration, walking-sim, sandbox or "3D map of my town" game in the browser, a game set in a
  real place, Three.js open-world performance work, MakeHuman or Forma assets for a web game, or adding a town,
  terrain, trees, characters, quality tiers or a headless test harness to an existing Three.js game, even when the
  user just says "make a game where you can walk around X".
---

# Open-world browser game

This skill builds a playable open world from a single point on the map. `scripts/world/build_world.py` bakes the
place, the `engine/` modules turn it into a scene, and `template/` is a working game to start from. The pieces
were proven in Villa Escape (`lukegardner43/holidaysim`, a family holiday game on iPhones). `openworld/` in that
repo is the reference build of this template: Hallstatt, made from scratch with these steps.

## What you get

| Part | Where | What it does |
|---|---|---|
| World data | `scripts/world/build_world.py` | Real heights (Terrarium tiles), land cover, lakes or sea, buildings, roads, single trees, and a coarse horizon ring. Output is one `const WORLD={…}` file (≈0.4 MB for 2.4 km). |
| Engine | `engine/*.js` (+ `vendor/` Three.js r128, glTF loader, meshopt) | Core and tiers, sky and time of day, shadows, post, batching, models, terrain, town, trees, people, player, debug API. |
| Characters | `scripts/characters/` | MakeHuman (CC0) body morphed from a JSON spec. Painted clothes and face, hair cards, blink and smile, LODs, then skinned and compressed to a glb (~0.8 MB). |
| Models | `scripts/assets/build_model.sh` | Forma script → Blender packager (LODs, pivots, naming) → meshopt glb, ready for `OW.loadModel` / `instanceModel`. |
| Game | `template/src/` | Page and HUD, then `game.js`: assemble the world, start the player, run the clock. |
| Tests | `scripts/test/` | Headless Chromium over HTTP: screenshots, budgets profile, census of what's drawn, memory and download. |

## Workflow

### 1. Brief (one message, with defaults)
- **The place:** a public point (town square, landmark, park) and a radius, 600–1500 m. Never centre on a private
  home or publish an address; anchor on the village centre instead.
- **Style:** `alpine`, `med` or `city` (or your own, see `OW.STYLES`). This sets wall, roof and shutter palettes,
  storey height, windows, roof texture and pitch, eaves, timber, balconies and flower boxes.
- **Character(s):** look and outfit (spec fields in `scripts/characters/characters.example.json`).
- **What the player does:** explore only, or a goal (collectibles, quests, a route). Start with exploring, then add.

### 2. Scaffold and bake (about 5 minutes)
```bash
S=<this skill>; G=mygame
mkdir -p $G/src $G/assets/people && cp $S/template/src/* $G/src/
python3 $S/scripts/world/build_world.py --lat 47.5622 --lon 13.6493 --radius 1200 --name "Hallstatt" --out $G/src/world_data.js
bash $S/scripts/characters/build.sh my_characters.json $G/assets/people hiker     # MakeHuman + Blender bpy, see its header
bash $S/scripts/build.sh $G                                                         # → $G/index.html (engine + data + game)
node $S/scripts/test/check.js $G/index.html shots/a '[{"name":"start","t":11},{"name":"night","t":22}]' --phone
```
Read every screenshot before showing anything. `references/world-from-map.md` covers the data, its sources and what
to do when Overpass is down (the builder falls back to the OSM API). `references/characters.md` covers people.

### 3. Make it a game
`template/src/game.js` is the game: edit it, not the engine. Typical next steps:
- **Landmarks and props:** model them in Forma from real photos (`references/assets.md`). Load them with
  `OW.loadModel`. Many copies go through `instanceModel(model, placements, OW.scene)`, which gives one draw call per
  material, per-placement LOD and a shadow proxy.
- **Gameplay:** spots with prompts, collectibles, NPCs (`OW.loadCharacter` again, driven by `C.update(dt, speed)`),
  scripted cameras (`player.override=[px,py,pz,lx,ly,lz]`), sound. Hook per-frame logic with `OW.onUpdate(dt=>…)`.
- **Look:** palette keyframes (`OW.PAL`), building styles, tree species per biome (`OW.forest({kindAt})`), water
  colour, bloom. `references/rendering.md` explains each system and its knobs.

Keep the contracts in `references/engine.md`. The main ones: colours are linear in materials, anything animated or
toggled stays out of `mergeStatic`, shadow-only meshes live on layers 1–2, and models load over http(s) only.

### 4. Hold the budgets (phones first)
| Budget | High (iPhone 12+, desktop) | Low (older phones) |
|---|---|---|
| Frame rate | 30 fps | 30 fps |
| Draw calls (camera + shadows) | ≤ 250 | ≤ 150 |
| Triangles (all passes) | ≈ 1.5 M | ≈ 600 k on screen |
| Texture memory | ≤ 300 MB | ≤ 150 MB |
| First download | ≤ 20 MB | ≤ 20 MB |
| A person | 10–15 k tris at game distance | 5 k far version |

Profile after every big addition, not at the end:
```bash
node $S/scripts/test/profile.js $G/index.html high '[{"name":"town","tp":[0,0],"view":[2.6,0.25,7]},{"name":"wide","cam":[0,600,900,0,0,0]}]'
node $S/scripts/test/census.js  $G/index.html '{"tp":[0,0],"view":[2.6,0.25,7]}'     # what the camera draws, biggest first
node $S/scripts/test/memory.js  $G/index.html low
```
`references/performance.md` lists the fixes in order of payoff, with the numbers they bought in Villa Escape.

### 5. Test like a player on a phone, then publish
Portrait phone first (`--phone`), then desktop. Cover the start, a long walk (`"walk":3`), the widest view, dusk and
night, and Low (`--tier low`). Zero console errors. The headless browser draws 1–2 frames a second, so advance time
with `sim`/`walk` rather than waiting, and keep batches small. Publish the folder (GitHub Pages serves `index.html`
and `assets/`). Credit "Map data © OpenStreetMap contributors (ODbL)" and the terrain source on screen; the template
already does.

## Engine at a glance
```js
OW.init(canvas); OW.sky({lat}).shadows().postFX();          // renderer + tiers, sun/sky/stars, cascades, HDR bloom
const ter=OW.terrain(WORLD,{snow:2300});                    // heightAt / normalAt / coverAt / isWater
const town=OW.town(WORLD,ter,'alpine'), roads=OW.roads(WORLD,ter,{town});
OW.trees(OW.forest(WORLD,ter,{town,roads}));                // hero trees near, one impostor set for every tree
const player=OW.player(null,ter,{town,start:[x,z]});
OW.loadCharacter('people/hiker.glb').then(c=>player.setCharacter(c));
OW.setTime(10); OW.debugAPI(); OW.ready=true; OW.start();
```

## Pitfalls that cost real time
- **A LOD level can be a Group** (one mesh per material), so check ancestors, not just `parent.isLOD`. Missing this
  drew LOD0 and LOD1 together for every kit piece: twice the triangles, invisibly.
- **Instanced sets need bounds over all instances** (`fitInstBounds`), or they are culled wrongly or never culled.
  On iPhone Safari an `instanceColor` buffer smaller than the capacity makes the whole set vanish.
- **Shadows can cost more than the camera.** Every caster draws again per cascade. Fold static casters into shadow
  proxies, keep huge instanced sets out of the near map, and refresh the far map every other frame.
- **Alpha-cut foliage thins out with distance** (alpha averages down the mips). Lift alpha by mip level before the
  cut, and use alpha-to-coverage under MSAA.
- **Skinned glb after meshopt** binds at the wrong size unless the rest mapping comes from the file's own bone
  inverses (`70_people.js` does this).
- **Map servers fail.** Overpass mirrors reset or have empty databases, so the builder tries them, then the OSM
  API, and caches only valid responses.
- **Concatenated JS:** a `//` comment pasted mid-line swallows the rest of that line. `scripts/build.sh` runs
  `node --check` on the bundle; read its line number.

## Reference files
- `references/engine.md`: every module, its API and contracts (layers, colours, merging, debug API).
- `references/world-from-map.md`: the data builder, sources, format, privacy, horizon ring, when servers fail.
- `references/assets.md`: Forma → Blender → glTF; kits instanced along paths; façade atlases; LODs; Forma gotchas.
- `references/characters.md`: the MakeHuman pipeline, spec fields, hair cards, LODs, binding and animation.
- `references/rendering.md`: post chain, cascades, shadow proxies, water, foliage and impostors, sky and time.
- `references/performance.md`: budgets, profiling and the fixes in order of payoff.
- `references/testing.md`: the headless harness, what to look for in screenshots, phone checks.
