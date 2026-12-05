# Characters: MakeHuman bodies, hair cards, a procedural rig

```bash
bash scripts/characters/build.sh characters.json mygame/assets/people [name …]   # ≈35 s a person
```
**Needs:**
- Blender's Python module (`~/bpy/bin/python`).
- MakeHuman's CC0 data as a sparse clone. The commands are in the `build.sh` header; it's about 30 MB, not the
  whole repository.

**Output:** one compressed glb per person, about 0.6–1.1 MB.

## The spec (`characters.example.json`)
| Field | Meaning |
|---|---|
| `gender` (0 female … 1 male), `years`, `muscle`, `weight` (0–1) | MakeHuman macro targets. |
| `height_m` | Sole to crown in metres (older specs use `h` = metres × 1.31). |
| `skin, hair, brows, lips, iris` | Colours, as `"#rrggbb"` strings. |
| `style` | Hair: `short`, `tuft`, `bald` (a fringe ring), `curly`, `ponytail`, `long`. |
| `top` | `{type: tee, polo, tank, dress; col; pat: dots, stripes, floral, hibiscus; pat2; sleeves; hem}`. |
| `bottom` | `{type: shorts or trousers; col; pat; pat2}`. |
| `shoes` | `{type: trainer, sandal, slider, flat, bare; col}`. |
| `moustache, cheeks, socks` | Optional extras. |

## What the build does (and the bugs each step fixed)
1. **Shape:** morphs the base mesh, then scales it to the height.
2. **Weights:**
   - Re-poses into the rest pose: arms straight down and slightly out, legs straight.
   - Skins to 16 game joints, plus `skirt` and `pony` where needed. Weights are accumulated with `np.add.at` and
     **normalised per vertex**: un-normalised MakeHuman weights summed above 1 and tore slivers off the face.
3. **Texture:** paints one texture per person at 2× supersampling.
   - Clothes come from per-texel joint masks.
   - The face gets brows, lash lines, lips with a cupid's bow, a mouth interior and cheeks.
   - Cavity darkening, then 6-texel dilation.
   - **Eyes** are custom spheres with their own UV disc; MakeHuman's eye UV islands are too small.
   - Clip any `(1−x²)^0.5` before the root: one negative value made the whole head texture NaN (black).
4. **Hair cards** (`hair.py`):
   - Strand-textured ribbons grown from scalp roots inside a hairline, following an envelope round the head
     (ponytail: up over the crown to a tie, then a tail bundle; long: a hanging sheet).
   - The scalp underneath is painted and displaced so gaps read as hair.
   - Cards are **wound to face outward**, and the material **keeps outward normals on back faces**. Three's
     double-sided normal flip made patchy dark cards (`OW.hairMat` strips it).
5. **LODs:**
   - `BodyMid` (collapse-decimated to 44%, about 12 k triangles) plus `HairLOD` (every third card, widened, half the
     points) for the usual game distance.
   - `BodyLOD` (22%, about 6 k, painted hair only) far away.
   - Only `Body` keeps the blink and smile morphs.
6. **Export:** the texture is saved as a real JPEG first. Blender's `AUTO` export otherwise wrote a 350 KB PNG.
   The rest-pose joints, eye positions and head top go into scene extras (`"villa"` JSON), then the file is
   meshopt-compressed.

## In the engine (`70_people.js`)
- **Bones are plain Groups,** built from the file's joint positions, so game code poses them directly:
  `C.j.rEl.rotation.x=-1.2`.
- **Binding** goes through the file's own rest mapping: `Qm = bones[0].matrixWorld × boneInverses[0] × bindMatrix`.
  Meshopt quantises positions, and without `Qm` the body binds at the wrong scale.
- **Walk cycle:** `C.update(dt, speedMetresPerSecond)` drives a procedural walk and run (hip and knee swing, arm swing
  opposite, a spine counter-twist, a hip bob), idle breathing, blinking, and the LOD choice. The LOD switches at
  7 m / 19 m with hysteresis, scaled by the tier.
- **Facing** is +z. Rotate `C.root` for heading.
- **More people:** load the same glb again; geometry and textures are shared and the rig is per instance.
- **Crowds:** skin them on the GPU instead. Pose each variant once per animation frame (a walk cycle of ~10 frames,
  a few idles), write each joint's matrix in root space (`inv(root) × mesh.matrixWorld × bindMatrixInverse ×
  boneMatrix × bindMatrix`) into a float texture (4 texels a joint, a row a frame), and draw one InstancedMesh per
  variant and LOD whose vertex shader blends two frames picked by a per-instance clip, phase and rate. Dozens of
  walkers cost a draw call per variant. Villa Escape's `crowdBake`/`crowdMat`/`updateTourists` is the reference;
  give crowd members sun-stretched footprint quads rather than shadow-map casting.
- **Static extras** (seated passengers, spectators): pose once, skin on the CPU into plain geometry and instance it.

## Accessories
Hats, glasses and earrings anchor on the head Group, using `info.top` and `info.hairTop` (crown), `info.hairW` (hair
width, for hat scaling), `info.eyes` and `info.ears`. Villa Escape's `accessorize()` shows the offsets; scale hats by
hair width so curls don't poke through.
