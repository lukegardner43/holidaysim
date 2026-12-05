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

## Town façades
See `assets.md`. Night glow comes from lit windows (a hash per window against `OW.night`), added as emissive, so
bloom picks it up.
