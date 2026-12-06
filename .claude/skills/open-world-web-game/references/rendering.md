# Rendering systems

## Colour and tone
- **Authoring:** colours are sRGB hex converted to linear once (`OW.lin`). The renderer outputs sRGB.
- **With post** (High and Medium): the scene renders into a half-float MSAA target with tone mapping off. The final
  pass applies exposure, ACES, saturation, vignette, sRGB encode and dither (the dither stops sky banding).
- **Without post** (Low): the renderer's ACES tone mapping and `toneMappingExposure` are used.
- **Custom ShaderMaterials** must end with `#include <tonemapping_fragment>` and `#include <encodings_fragment>`, or
  they come out dark on Low.

## Sky and time of day
- **Palette:** `OW.PAL` holds keyframes by hour for sky top, mid and horizon, the sun's colour and intensity, the
  hemisphere fill, fog colour and density, exposure, and sun glow. `OW.setTime(h)` blends them.
- **Sun path:** rises at `rise`, sets at `set`, crosses the south. Its peak elevation comes from the latitude.
- **Moon:** takes over the light between dusk and dawn.
- **Night factor:** `OW.night` (0 by day, 1 at night) is what window glow and lamps should read.
- **Dome:** a gradient with the sun disc and glow, drawn at the far plane (`gl_Position = p.xyww`). Below the horizon
  it uses the fog colour, so distant terrain fades into it seamlessly.

## Shadows
- **Two cascades** (High):
  - The **near** map (45 m half-size, layer 2) holds people, props and hero trees.
  - The **far** map (420 m, layer 1) holds everything that casts, refreshed every other frame or when its target moves.
  - The shader takes `min(near, far)` inside the near map and fades to the far map at its edge. Big instanced sets
    only exist in the far map, so they still darken the near zone.
- **Stable:** both frusta are snapped to whole texels, so shadows don't crawl.
- **Medium:** one map with both layers. **Low:** one 1024² map with layer 2 only, refreshed every other frame.
- **Shadow proxies:** static casters fold into one shadow-only mesh per face side (layers 1–2, never the camera).
  - Instanced kits get one instanced proxy built from LOD1.
  - Alpha-cut materials keep casting themselves, because they need their texture.
  - In Villa Escape, proxies cut the villa's shadow passes from 300 draw calls to about 90.

## Post (`30_post.js`)
- **Bloom:** a bright pass with a soft knee and Karis average (no fireflies), 5 mips down, then additive up.
- **ppSafe:** every read of the scene clamps to 0–64 and zeroes NaN. A sharp sun glint on glass or water overflows
  the half-float target to Inf on phones (SwiftShader doesn't overflow, so headless tests miss it). The Karis
  average turns Inf into NaN, and the blur spreads it into black blocks that flash across the screen.
- **Grade:** ACES, then a +6% saturation lift, a 20% vignette and dither.
- **Depth:** a 24-bit depth texture on the target; 16-bit z-fights at kilometre range.
- **Extending it:** Villa Escape's chain also had half-res SSAO (Alchemy style, depth-aware blur), quarter-res sun
  shafts, aerial haze toward the sun and a depth-of-field mix for cut-scenes. Port them from its `initPost` when a
  game needs them. They cost about 3–6 ms on an iPhone 12, so keep them High-only.

## Terrain
- **Chunks:** 50×50-cell chunks swap between full and half-resolution index buffers by distance. Skirts (6 m drops on
  every border vertex) hide the T-junction cracks between LODs.
- **Colour:** land cover, then rock on slopes over about 0.25, then snow above `snow` metres on gentle slopes, times a
  large-scale noise. A tiling detail texture (`detail` metres) adds grain up close.
- **Horizon ring:** coarse heights to 4× the map, coloured by altitude (forest under `treeline`, meadow, rock,
  snow). Inside the map it tucks 4 m under the detailed ground.

## Water
`MeshStandardMaterial` with low roughness and a generated ripple normal map, patched to:
- sample the ripples twice in world space, scrolling in different directions;
- add a Fresnel term of the sky's horizon colour (no environment map needed).

The water bodies:
- **Lakes** are flat polygons at their surface level, and the ground under them drops 2.5 m.
- **The biggest lake** also gets a plane to the horizon, so it continues past the map.
- **The sea** is a plane at 0 m wherever the heights dip below it.

For a coast, add a foam band where the terrain meets water: Villa Escape uses a shore strip with an animated alpha
and a wet-sand darkening band.

## Foliage and trees (`60_trees.js`)
- **Leaf cards:** alpha-tested quads with **outward shading normals** (from the crown centre) and no back-face flip,
  so a crown lights as one volume. Under MSAA, alpha-to-coverage with a sharpened alpha
  (`(a−0.5)/fwidth(a)+0.5`) gives soft, stable edges.
- **Hero trees:** generated per species at height 1 (`heroTree`). Bark is tubes; leaves are cards in clumps (stone
  pine: flat umbrella sheets on forked limbs; spruce: whorls of drooping branches; broadleaf: a shell of cards;
  cypress: a spindle). Each instance gets a little sway (time uniform × height).
- **Impostors:** each hero, in 2 variants, is rendered at start-up from 8 directions into albedo and normal atlases
  (render targets, mipmapped). A far tree is one quad that faces the camera, picks the nearest view by angle minus
  its own yaw, and lights itself from the baked normal (re-based into world space), so sunsets and night work.
  Alpha is lifted by mip level before the cut, so distant crowns don't thin out.
- **Near and far:** the impostor set holds every tree and collapses those inside the hero radius in the vertex
  shader. Hero instances are re-picked from a 32 m grid when the camera moves 8 m. The whole forest is about 6 draw
  calls.
- **Adding a species:** add a leaf-atlas cell (canvas strokes or ellipses), a branch in `heroTree`, and its name in
  `TREE_KINDS`. Then check a close-up and a far view.

## Town and roads (`55_town.js`, `56_roads.js`)
**Textures** are drawn on canvases once (`OW.townTextures()`): plaster, ashlar, weathered boards, clay pan tiles,
slate or shingles, asphalt, granite setts, gravel and dirt, plus normal maps from their brightness (`OW.normalOf`).
Nothing downloads.

**Walls** use one façade shader in wall-local metres (`uv.x` along the wall, `uv.y` above the building's base;
attributes carry the seed, floor level, wall top, wall length, door bay, style flags, wall kind and storeys):
- plaster with grain and vertical weathering streaks, tinted by the wall colour; timber on upper storeys or whole
  barns; a stone base course where the ground falls away; contact shading at the foot and under the eaves;
- windows by storey and bay, **recessed by parallax**: the view ray is stepped to a glass plane 20 cm behind the
  wall, so reveals, the lintel's underside and the sill show at an angle. The glass has frames, a mullion and transom,
  curtains, and the sky reflected with Fresnel (with a dark band of hills at the horizon); lit at night by hash;
- louvred shutters, painted surrounds and sills with a shadow line and a streak beneath, a recessed panelled door on
  the main wall, storey bands and quoins by style.

**Roofs** are real slabs: slopes, fascia, soffits (boards on alpine houses), verge boards and a ridge cap. Gabled on
near-rectangular footprints (the gable wall runs up to the ridge), hipped on the oriented box or to the centroid,
flat with a parapet and coping on big or flat-tagged buildings. Tiles, slate or standing-seam metal by texture, with
dirt at the eaves, large-scale variation and moss by style. Chimneys sit near the ridge.

**Alpine extras** (High and Medium): a wooden balcony on the downhill wall at storey 1 (sometimes 2), with flower boxes
on its rail, and flower boxes under upper windows.

**Roads** are ribbons resampled every 2 m with a frayed shoulder, in one draw call:
- **World-space textures,** so overlapping ways and the patches over same-surface junctions join without seams.
- **Surfaces by kind:** asphalt has tyre wear and dusty edges, a setts gutter where buildings are close, and a dashed
  centre line (6 m+) and edge lines (7 m+) that stop short of junctions. Tracks grow grass down the middle and paths at
  their edges. Steps get nosings every 32 cm.
- **Layering:** surfaces sit at slightly different heights (asphalt highest) with a polygon offset, so a path meeting
  a road tucks under it.
- **Bridges** lift the deck between the ends' heights over a slight arch: stone parapets on road bridges, timber rails
  on footbridges.

**Two shader traps found building this:**
- **sRGB:** in r128, textures you sample through your own uniforms are not decoded from sRGB (only the built-in maps
  are). Raw values made the roads near-white. Decode them (`s2l()` in the shaders) and tune albedo after.
- **Hashes:** a hash of a per-building attribute flickers if the attribute isn't exactly constant across the
  triangle (interpolation leaves 522.99997). Round per-building attributes (`floor(x+0.5)`) before hashing or
  decoding flags.
