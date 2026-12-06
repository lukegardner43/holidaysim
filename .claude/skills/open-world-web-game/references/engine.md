# Engine modules and contracts

`scripts/build.sh` concatenates, in order:
1. the page head;
2. Three.js r128 and the add-ons (glTF loader, meshopt decoder);
3. `engine/[0-9]*.js`;
4. `src/*_data.js`;
5. `src/game.js`;
6. the tail.

Everything is a classic script sharing one scope. Engine globals hang off `OW`, plus a few helpers the modules share
(`mergeStatic`, `instanceModel`, `fitInstBounds`, `buildShadowProxy`, `lodLevelOf`, `capTexture`). A game that
ships keeps its own copy (`GAME/engine/`; the build prefers it) so later engine changes can't break it.

Units are metres: y is up, x is east, z is south (north is −z). The world is centred on the baked point, and y=0 is the
lowest ground in the map (`WORLD.h0` metres above sea level).

## Contracts (break these and something fails quietly)
- **Colour:** author hex in sRGB and convert once: `OW.lin(hex)`, `OW.linArr(hex)`, `OW.std(hex)`. Vertex colours
  are linear. Canvas textures set `encoding=sRGBEncoding`. The renderer outputs sRGB; post does its own ACES and sRGB.
- **Layers:** the camera sees layer 0. Shadow cameras: near map = layer 2, far map = layer 1 (single map: both;
  Low: 2). `OW.casters(root)` puts casters on 1 (and 2 unless they are huge instanced sets). Shadow proxies sit on
  1–2 only, so the camera never draws them.
- **Merging:** `mergeStatic(root, skipSet)` bakes static meshes. Anything you animate, toggle, recolour or remove later
  must be in `skipSet` (or added after merging), or it freezes inside the merge.
- **Instancing:** allocate `instanceColor` at full capacity before raising `count` (iPhone Safari drops the whole set
  otherwise). Call `fitInstBounds(im)` after filling matrices if the set should be culled.
- **Models** load over http(s) only (`file://` fails). Keep a fallback where the game needs one. `OW.ASSETS` is the
  base path.
- **Frame loop:** `OW.onUpdate(fn)` for game logic, `OW.onLate(fn)` for LOD and shadow bookkeeping after the camera
  moves. `OW.step(dt)` runs both. `OW.draw()` renders.

## Modules
| File | API | Notes |
|---|---|---|
| `00_core.js` | `OW.init(canvas)`, `OW.start()`, `OW.QUALITY`, `OW.Q` (tier table), `OW.lin/linArr/std/rng`, `OW.uTime` | Tier: High on desktops and big phones; Medium/Low by screen pixels. Override with `localStorage.owQuality`. |
| `10_sky.js` | `OW.sky({lat,rise,set})`, `OW.setTime(h)`, `OW.hour`, `OW.night` (0–1), `OW.lightDir`, `OW.PAL` | Palette keyframes blend sky, sun, hemisphere, fog and exposure. Below the horizon the sky is the fog colour. Stars and moon fade in. |
| `20_shadows.js` | `OW.shadows({near,far})`, `OW.casters(root)`, `OW.focus` | Texel-snapped square frusta round `OW.focus` (the player). Far map every other frame. |
| `30_post.js` | `OW.postFX({bloom,sat,vignette})`, `OW.post.on` | MSAA half-float target, bloom mip chain, ACES grade. Off on Low and without float targets. |
| `40_batch.js` | `mergeStatic`, `sceneShadowProxy`, `buildShadowProxy`, `fitInstBounds`, `instanceModel`, `updateInstLod`, `capTexture`, `lodLevelOf` | See `performance.md`. |
| `45_models.js` | `OW.loadModel(path)`, `OW.loadGLTF(path)`, `OW.prepModel(root)`, `OW.loading()` | Packager LOD chains become `THREE.LOD`. Collision meshes are dropped. One shadow proxy per model. |
| `50_terrain.js` | `OW.terrain(WORLD,{chunk,snow,treeline,detail,farLod,water})` → `{heightAt,normalAt,coverAt,isWater,lakes,sea}`, `OW.COVER` | Chunks with full and half index sets plus skirts. Cover, slope and altitude colours. Lakes, a far lake plane, sea, horizon ring. |
| `55_town.js` | `OW.town(WORLD,ter,style,{tile})` → `{collide(pos,r),occupied(x,z,r),style}`, `OW.STYLES`, `OW.townTextures()`, `OW.tex()`, `OW.normalOf()` | Façade shader (plaster, timber or stone; parallax-recessed windows, shutters, sills, doors, lit at night), thick gable, hip and flat roofs with eaves, chimneys, alpine balconies and flower boxes, church spires, footprint collision. |
| `56_roads.js` | `OW.roads(WORLD,ter,{town})` → `{mesh,onRoad(x,z)}` | Asphalt, setts, gravel, dirt and steps by OSM surface in world space; markings, junction patches, frayed edges, bridges. |
| `60_trees.js` | `OW.forest(WORLD,ter,{spacing,kindAt,town,roads})` → records, `OW.trees(records,{near})`, `heroTree(kind,seed)`, `treeImpostors()` | Species: `spruce`, `pine` (stone pine), `broad`, `round` (olive or holm oak), `cypress`. |
| `70_people.js` | `OW.loadCharacter(path)` → `{root,j,update(dt,speed),height}`, `OW.hairMat(m)`, `OW.JOINT_PARENT` | The joints are Groups, so pose `C.j.lSh.rotation.x` etc. directly. Three LODs by distance. Blinks. |
| `80_player.js` | `OW.player(char,ter,{town,start,walk,run})` → `{pos,yaw,camYaw,camPitch,dist,setCharacter,override}` | WASD and Shift, touch stick, drag to orbit, pinch or wheel to zoom. Blocked by water, cliffs and walls. |
| `90_debug.js` | `OW.debugAPI()` → `window.OWDebug` | `setTime`, `tp`, `cam`, `view`, `sim`, `walk`, `info`, `ready`, `state`, `quality`. Used by every test script. |

## Adding a module
Number it between existing ones (`65_npcs.js`), keep it to one concern, give it a header comment that says what it
needs and returns, and register per-frame work with `OW.onUpdate` or `OW.onLate`.
