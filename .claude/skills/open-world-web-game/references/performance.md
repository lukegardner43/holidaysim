# Holding the phone budgets

| Budget | High | Low |
|---|---|---|
| Draw calls (camera + shadows) | ≤ 250 | ≤ 150 |
| Triangles | ≈ 1.5 M all passes | ≈ 600 k on screen |
| Textures | ≤ 300 MB | ≤ 150 MB |
| First download | ≤ 20 MB | ≤ 20 MB |

"High" is an iPhone 12 or newer at 30 fps. `OW.Q` holds the tier knobs:

| Knob | Controls |
|---|---|
| `dpr` | Device pixel ratio cap |
| `shadow` | Shadow map size |
| `lod` | LOD distance factor |
| `post` | Post-processing on or off |
| `msaa` | MSAA samples |
| `cascade` | Two cascades or one map |
| `treeNear` | Hero-tree radius |
| `imp` | Impostor cell size |

## Measure first
```bash
node scripts/test/profile.js game/index.html high '[…views…]'   # peak and average calls, triangles, and the same without shadows
node scripts/test/census.js  game/index.html '{…view…}'          # what the camera draws, biggest first
node scripts/test/memory.js  game/index.html low                # download and texture estimate
```
The difference between the "camera only" column and the total is the shadow cost. It is often the bigger half.

## Fixes in order of payoff (with what they bought in Villa Escape)
1. **Find double drawing.**
   - Multi-material LOD levels are Groups. A check of `o.parent.isLOD` misses them, so the Plaza drew LOD0 and LOD1
     of every kit piece at once. Fixing `lodLevelOf` took the Plaza from 1,064 k to 584 k triangles.
   - Also look for hidden-but-visible fallbacks and duplicate proxies.
2. **Shadow proxies:** fold static casters into shadow-only meshes, plus one instanced proxy per instanced model.
   Villa: 477 → 279 calls. Plaza: 279 → 191.
3. **Per-vertex roughness and metalness:** plain materials differing only in finish merge into one draw call. About
   60 merged buckets became 4.
4. **Instance repeated props** per model (`instanceModel`) instead of cloning. On the title view, loungers, parasols,
   planters and chairs went from 3–9 calls a copy to 1 per material.
5. **One instanced set per texture, not per variant.** Put the variant (storeys) in an instance attribute and scale
   the UVs in the shader: 9 sets became 3. House bodies cast through one box proxy.
6. **Far geometry:**
   - Distant sets use the cheapest shape that reads: 20-triangle crowns, open cones, top-face-only ground patches.
   - Better still, use impostors: the whole forest became 1 call at 2 triangles a tree, and looked better.
   - Coarse terrain rings far out cut triangles by half.
7. **People:** BodyMid (about 12 k) plus light hair cards at game distance; full detail only within about 7 m. Auntie's
   long hair is 40 k triangles at full detail; HairLOD is 6.8 k.
8. **Low-tier rules:**
   - alpha-cut instead of transparent foliage, so it can merge;
   - near casters only, with the shadow map refreshed every other frame;
   - far small details (lawns, pools) off;
   - textures capped: people 512², aerial 1024²;
   - the hero-tree radius cut to 60 m.
9. **Bundles:** jacuzzi bubbles were 22 meshes with their own materials. One instanced set fades them by scale
   instead of opacity.
10. **Small parts per person:** a pair of sunglasses was 7 draw calls (rims, lenses, temples, bridge), each cast in
    every shadow pass too. Merging each hat and pair of glasses into one mesh took the title view from 258 to 228
    calls on High and 194 to 173 on Low.
11. **Crowds:** GPU-skinned instancing (see `characters.md`) put 56 walking tourists in the Plaza for about 15 calls.

## Watch-outs
- An InstancedMesh with `count` 0 still costs a call in some paths: set `visible=false`.
- `fitInstBounds` every instanced set after filling it. One sphere for thousands of instances spread over a
  kilometre can't be culled, so split far sets into spatial tiles if they are big.
- `renderer.info.autoReset=false`, reset once per frame (in `OW.draw`), so the counts include the shadow passes.
- Measure on the phone viewport with the real tier. A desktop viewport sees more.
