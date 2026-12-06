# Models: Forma → Blender → glTF, kits and façades

```bash
bash scripts/assets/build_model.sh mygame/assets/town art/town/Fountain.forma art/town/Lamp.forma
```
For each model, the build runs four steps:
1. Forma evaluates the script into a GLB and a 4-view preview (`OUT/.build/<Model>.png`). Look at the preview.
2. The Blender packager joins the parts, makes LODs (by default `--lods 0.5,0.25`, or whatever the model's
   `# package:` line says), names them `<Model>_LOD0…`, sets the pivot and reports sizes and triangle counts.
3. `gltf-transform meshopt` compresses the result, typically to 20–40% of its size.
4. The model lands in `OUT/<Model>.glb`, ready for `OW.loadModel('town/Fountain.glb')`.

The tools:
- **Forma** comes through `npx forma-3d@0.4.5`. Read its live spec with `npx -y forma-3d spec`.
- **Blender** runs as the bpy module: `python3.13 -m venv ~/bpy && ~/bpy/bin/pip install bpy` (about 1 GB, once).

## Modelling rules that paid off
- **Real scale:** work in metres, Z-up in Forma, with the origin where the model should stand (the base centre, or
  the first post of a fence so sections chain). Check the packager's `size_m` against the brief.
- **Materials as macros:** one per material, defined once (`def brick(x) = x | mat("brick_plaza", color=…)`). Name
  them for what they are; the engine can dress them by name (below). Aim for 1–4 per model, because each textured
  material is a draw call per instanced set.
- **No booleans for games:** overlapping parts are fine. Use `cut()` only for real openings (arches, windows).
- **Low poly by construction:** set `segs=` on everything round (8–16 for columns, 24 for hero silhouettes). End
  each part with `| unwrap()`.
- **Forma gotchas:**
  - Put materials on prototypes; `mat(inst(...))` fails.
  - List comprehensions only support `for i in range(n)`.
  - `pipe` needs `segs ≥ 6`.
  - `z0=` plus `at=` inside `add()` counts the height twice (use a prototype with `inst`).
  - `shell` is a reserved name.
  - Part names starting with `col` are treated as collision by the packager.
  - Overlapping `add()`s can come out non-manifold; split them into separate parts instead.
  - Comments use `#`. Always export with `--scene`.
- **Generated geometry:** for anything shaped by a formula (a bridge's parabola, a cathedral's pointed arches),
  write a short Python generator that emits the `.forma` file rather than hand-typing coordinates.

## Kits along paths (the Plaza de España recipe)
A building facade, a balustrade or a lamp run is one Forma model of one bay or section, placed many times:
```js
const pl=[];for(const t of along(path,spacing))pl.push(new THREE.Matrix4().compose(pos(t),yawQuat(t),new THREE.Vector3(1,1,1)));
OW.loadModel('kit/ArcadeBay.glb').then(m=>instanceModel(m,pl,OW.scene));   // per material: one InstancedMesh, LOD0/LOD1 per placement
```
`instanceModel` handles the rest:
- **Draw calls:** each textured material becomes one InstancedMesh. Untextured materials fold into one
  vertex-coloured mesh per finish.
- **LOD switching:** each placement uses LOD0 or LOD1 by camera distance (`max(28 m, 1.6 × model radius)` × tier
  factor). Only changed sets are rewritten.
- **Shadows:** the model's shadow proxy becomes one shadow-only InstancedMesh.

In Villa Escape, the Plaza's 36 façade bays, 278 balustrade sections, lamps, benches, towers and bridges came to
about 25 draw calls. A hand-built fallback can stay in the scene until the model arrives (hide it in the
`withModel` callback).

## Dressing models with real textures
Forma colours are flat. Give named materials texture at load time:
```js
const DRESS=[[/^brick/,brickTex,1.0],[/^azulejo/,tileTex,0.5],[/^stone/,stoneTex,2.0]];   // regex, texture, tile size m
// in a prepModel hook: for each mesh whose material name matches, set map (world-scale UVs from the unwrap),
// keep the authored colour as a tint, and add a bump map from the same canvas
```
Brick and tile at true scale (a brick is 0.24 m) do more for realism than extra geometry. Generate textures in a
canvas (seeded, so they're stable); for see-through soft textures, compute pixels in JS, because iPhone Safari adds
noise to canvas pixels.

## Whole towns from footprints
Thousands of houses can't each be a model, and real footprints run from 5 m sheds to 90 m blocks, so stretched models
distort. `55_town.js` builds every building from its footprint instead; see `rendering.md` (Town and roads) for what
the shaders draw. Geometry carries what needs depth or a silhouette: walls, thick roofs with eaves, soffits, verges
and ridge caps, gable walls, chimneys, parapets, balconies and flower boxes. The shader carries what only needs to look
deep: recessed windows by parallax, frames, sills, shutters, doors, bands and quoins.

For a landmark (a church, a town hall, a fountain), model it in Forma and place it on its footprint instead.

## Budgets per asset
| Asset | Triangles |
|---|---|
| Small prop | 100–500 |
| Furniture | 500–2,000 |
| Façade bay | 3–6 k (LOD1 at half) |
| Landmark | 5–15 k |

A family member is 10–15 k at game distance. Keep textures ≤ 1024² unless the object fills the screen, and cap
them on Low (`capTexture(t,512)`).
