# Testing headless, like a player on a phone

The scripts in `scripts/test/` start Chromium with software WebGL (SwiftShader). They serve the game's folder over
HTTP, because models can't load from `file://`, and drive the game through `?debug` → `window.OWDebug`.

| Script | Use |
|---|---|
| `check.js FILE PREFIX VIEWS [--phone] [--tier low]` | Screenshots per view, with player state, calls and triangles; exits non-zero on console errors. |
| `profile.js FILE TIER VIEWS` | Peak and average draw calls and triangles, with and without shadows (phone viewport). |
| `census.js FILE VIEW [TIER]` | The objects in view, biggest first, with instance counts and draw calls. |
| `memory.js FILE [TIER]` | Bytes downloaded until ready, and a texture-memory estimate. |

View fields:

| Field | Meaning |
|---|---|
| `name` | Screenshot name |
| `t` | Hour |
| `tp:[x,z]` | Teleport the player |
| `view:[camYaw,camPitch,dist]` | Orbit camera |
| `cam:[px,py,pz,lx,ly,lz]` | Fixed camera |
| `walk:secs` (+`run:true`) | Push the stick forward |
| `sim:secs` | Advance time |
| `wait:ms` | Extra wait before the shot |

## Habits
- **Advance time:** the headless renderer draws 1–2 frames a second, so use `sim` and `walk` (fixed 50 ms steps)
  rather than waiting.
- **Small batches:** a run of 3–5 views takes 1–2 minutes. Long batches try everyone's patience; split them.
- **Look at every screenshot** before showing anyone. A contact sheet helps: `montage a_*.png -tile 3x -geometry
  300x600+2+2 sheet.jpg`.
- **Phone first:** `--phone` is 390×780 at 1.5×. Desktop-only checks have let phone bugs through before.

## What to look for
- **Spawn:** the player starts in the open (not in a tree, a house or the lake) and the camera is never inside geometry.
- **Scale:** a person is about 1.7 m, doors about 2.1 m, storeys about 3 m. Roads and paths are sized right.
- **Edges:** no hard edge at the end of the map (use the horizon ring); no sky showing through terrain cracks.
- **Day and night:** dawn, noon, golden hour, dusk and night all read. Windows light up, stars and moon appear, and
  nothing glows by day.
- **Shadows:** present near and far, no acne, no shimmer when walking (texel snapping), and props seen in the shadow
  map but hidden from the camera actually cast.
- **Town:** windows look recessed when seen at an angle, with no speckle in the glass. Roofs show eaves and
  thickness, and nothing pokes through walls.
- **Roads:** asphalt is dark grey, not near-white. Markings stop short of junctions, paths fray into the grass with no
  blobs where they meet roads, and bridges stand clear of the water.
- **Trees:** dense crowns up close and no visible pop at the hero radius. Distant ones don't thin to dots or turn
  dark at sunset.
- **Low tier** (`--tier low`): still looks intentional, with shadows near, a horizon and lit windows.
- **Console:** zero errors. `check.js` exits 1 if there are any.

## On a real phone
Publish (e.g. GitHub Pages), then open the URL on the phone, portrait. Check touch: the stick, drag to look and pinch
zoom. Rotate the phone, leave the tab and come back, and check that audio (if any) starts only after a tap. iPhones
mute Web Audio when the silent switch is on unless the page plays as media.
