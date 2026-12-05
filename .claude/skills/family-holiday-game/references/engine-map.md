# Engine map (Villa Escape `src/game.js`)

`game.js` is one IIFE (`"use strict"`, `const T = THREE`) of about 3,300 lines. The big data blobs (`GEO_V`,
`GEO_S`, `GEO_F`, `GEO_X`) are single long lines. Find things by name: line numbers drift as the game
changes. Section banners look like `// ===================== NAME =====================`.

## Contents
1. Boot and scenes
2. Coordinates and scale
3. The main location (`buildVillaWorld`) and its contracts
4. Materials, textures and geometry helpers
5. Characters (`FAMILY`, `makePerson`, poses, props)
6. Family AI (haunts, schedules, chat, the little one)
7. Interaction (`nearest`, `doAction`) and progression
8. Time of day, lighting and the itinerary
9. Other scenes: day trip, airport, intro
10. HUD, title card and countdown (`head.html`)
11. Rendering helpers (`linearizeScene`, `mergeStatic`, `warmUp`)
12. Debug API (`?debug`, `VillaDebug`)
13. Model assets (Forma → glTF) and quality tiers

## 1. Boot and scenes

`init()` creates the renderer and sky (a shader dome, clouds, sun, moon and stars), then calls, in order:
- `buildVillaWorld()`, `buildPlaza()`, `buildTerminal()`, `buildCabin()`, `buildWingview()`, `buildLanding()`
- `buildFamily()`, `buildNav()`
- then the HUD, `buildPicker()`, `linearizeScene()`, `applyTime()`/`refreshEnv(true)` and `warmUp()`

The boot line at the end is `try{init();requestAnimationFrame(animate);}`. `animate()` runs `update(dt)` once the game has started
(otherwise `updateTitle`), then `SND.update(...)`, then renders.

- **Scenes:** the global `scn` is one of:
  - `villa`, the main location
  - `bed`, the little one's bedroom, `kidsRoom`
  - `plaza`, the Seville day trip
  - `terminal`, the airport
  - `cabin`, `wingview` and `landing`, the intro shots
- **Switching:** `setScene(to)` shows the right group, places the player, calls `familyToScene()` and sets
  the time for some transitions. `transition(to)` fades out, switches and fades back in.
- **Intro:** `playIntro()` (run by the Start button) plays cabin → wingview → landing → terminal, with
  captions and a skip button. The player then walks to the car, which drives them to the villa.

## 2. Coordinates and scale

- **Scale:** 1.31 game units = 1 metre everywhere (people, buildings, plane, plaza). Adults are about 2.1–2.45
  units tall. Keep new props to real sizes (a paella pan is about 0.95 m across, so 0.62 units in radius).
- **Villa layout:** the villa world faces the sea. The sea is at −z, the beach at z≈−40, the promenade at z≈−15,
  the pool centre (0, 5) at 16×6.5, the house front around z≈15–27, and inland is +z. `DOOR={x:0.5,z:15.1}`.
- **Bounds:** the walkable area per scene is set in `update()` (`minZ`/`maxZ`/`lim`), with `pushOut()` for
  scene-specific obstacles.
- **Ground:** `terrainY(x,z)` (from `buildGeoVilla`) gives ground height beyond the plot, which is flat (y=0).

## 3. The main location: `buildVillaWorld()` and its contracts

It builds everything in the `world` group:
- the ground and lawn with a hole for the sunken pool
- the promenade, beach and sea
- the house, pool, jacuzzi, loungers, sofas and dining set
- the activity props (`buildSangria`, `buildBBQ`, `buildPaella`, `buildChiringuito(para)`, `buildSauna`,
  `buildSandcastle`)
- planting, lamps, collectibles, the car
- the bedroom scene (`kidsRoom`, its own group, shown in `scn==='bed'`)
- `buildGeoVilla()`, the real neighbourhood, terrain and mountains

It ends with a `mergeStatic(world, skip)` call. A re-themed location must provide the same contracts:

| Contract | What uses it |
|---|---|
| `world` group added to `scene` | `setScene` shows and hides it |
| `solids.push({x,z,rx,rz})`: keep-out boxes (half-sizes) | player collision, `buildNav()` pathfinding for the family, script walks |
| `spots.push({x,z,r,id,label})` (optional `shore:true` for strips) | `nearest()` → the DO IT prompt → `doAction` |
| `DOOR` | naps/bedtime walk to it; the family go "inside" at night |
| `CAM_BLOCKERS` `[[x0,y0,z0,x1,y1,z1],…]` (in `update()`) | follow camera pulls in instead of clipping into buildings |
| `collectibles[]` `{mesh,type,x,z}` | pickups (oranges and shells); remove or re-theme (baubles, snowballs) |
| `world.userData.*` hooks | scripts and `update()`: `lampPosts`, `lampLights`, `lampLens`, `entrLights`, `car` (with `userData.home`), `castle`, `bbqFx`, `paellaFx`, `paellaAt`, `saunaDoor`, `saunaChim`, `doorArrow`, `sea`, `birds`, `sailboats`, `lighthouse`, `pineCount` |
| `mergeStatic` skip set at the end | anything animated, toggled or hidden later must be listed (the car, castle, fx groups, doors, birds, boats, collectibles, lamps…) |
| `kidsRoom` + `kidsRoom.userData.bed`, `.exit`, `.mobile` | bedtime and wake-up scripts, `enterBedroom()`/`exitBedroom()` |

`update()` also has villa-specific pieces worth knowing when the location changes:
- the built-in animations `playerAnim.type` `swim`, `jacuzzi` and `lounge` (hard-coded pool and jacuzzi
  coordinates)
- sunburn warnings (`sunscreenApplied`)
- bedtime and wake-up warnings
- sea and wave animation, the lighthouse beam, birds, boats and the collectibles loop

Replace or delete these with the features they belong to.

## 4. Materials, textures and geometry helpers

- **Materials:** `mat(hex,opts)` makes a `MeshStandardMaterial` in sRGB hex, converted later by `linearizeScene`.
  `box(w,h,d,hex,opts)` and `cyl(rt,rb,h,hex,seg)` make shadowed meshes.
- **Cached materials:** `mc(key,fn)` caches a material. `stdM(hex,rough,extra)` is a cached material that is already linear. Use
  these for anything created after start-up (props in hands, runtime effects). `lin(hex)` converts sRGB to a
  linear `Color`.
- **Textures:**
  - `mkTex(draw,rx,ry)` draws a 256² tiling canvas texture.
  - `cvTex(w,h,draw,wrap)` draws a canvas of any size.
  - `rep(tex,x,y)` returns a clone with its own repeat.
  - `radialTex(w,h,blobs,rgb)` generates soft alpha textures in JS (safe on iPhone).
  - `flameTex(hot)` makes a flame sprite.
  - Ready-made textures: `slatT`, `boardT`, `shingleT`, `sandCT`, `waffleT`, `paellaT`, `menuT`, `signT`, `freezerT`, `brickT`, `azuT`,
    `balT`, `balTerrT`, `paveT`, `roofTileT`, `scaleT`, `deckT`, `tileT`, `sandT`, `stripeT(a,b)`, `rippleN`.
- **Geometry:**
  - `worldUV(mesh,tileW,tileH)` re-maps UVs in world units, so bricks and boards keep their real size on any box.
    Call it after sizing and scaling.
  - `rod(a,b,r,mat)` makes a cylinder between two points.
  - `LatheGeometry` is good for pans, jugs, bottles, domes and bowls.
  - `TubeGeometry` with a curve makes hoses and swan-neck arms.
  - `ExtrudeGeometry` makes gables and pediments.
- **Examples:** the activity-prop builders are the best examples of realistic, real-size props. Copy their
  style (small group at the prop's position, `B()`/`M()` local helpers, `worldUV` on textured boxes, an fx group
  for anything animated, `solids` and `spots` at the end).

## 5. Characters

- **`FAMILY`** (in the FAMILY CHARACTERS section) holds one entry per member in `FAMILY_ORDER`
  `['mum','dad','nana','papa','auntie','toddler']`. `ADULTS` excludes the toddler. Fields:
  - `name`, `emoji`, `tag` (picker blurb), `h` (height in units)
  - looks: `skin`, `hair`, `hairStyle` (`ponytail|short|curly|bald|…`), `beard`, `moustache`
  - clothes: `top:{type:'dress'|'tee'|'polo'|'tank',col,pat:'dots'|'floral'|'hibiscus',pat2,sleeves}`,
    `bottom:{type:'shorts',…}`, `shoes:{type:'sandal'|'slider'|'flat',col}`, `socks`
  - accessories: `hat:'sunhat'|'panama'`, `hatCol`, `glasses:'round'`, `glassCol`, `sunnies:'head'`
  - body: `build:{sh,waist,hip}`, `belly`, `stoop`, `cheeks`, `prop:'book'|'paper'`
  - behaviour: `loves:[activity ids]`, `sched` (a `SCHED` key), `speed`
  - Winter outfits need new `top` and `hat` types in `makePerson`. Add them there: long sleeves, coat,
    jumper, bobble hat, scarf.
- **Building people:** `makePerson(def)` builds a jointed person (`p.root`, joints `p.j.*`, `p.H`).
  `placePerson(p,x,z,yaw,y)` positions them. `animPerson(p,dt)` animates `p.pose`.
- **Poses:** `auto` (idle or walk by speed), `walk`, `sit`, `recline`, `lie`, `sleep`, `swim`, `soak`, `read`,
  `drink`, `dance`, `wave`, `cheer`, `bbq`, `stir`, `flip`, `pour`, `lick`, `rub`, `wade`, `dig`, `crouch`,
  `reach`, `sitground`, `stargaze`, `stretch`, `fan`, `tuck`, `talk`, `laugh`, `give`. Add new poses as a `case` in
  `animPerson` (e.g. `decorate`, `throw`, `sledge`, `unwrap`, `carve`). Copy a close pose and change its
  shoulder, elbow, hip and knee angles (`lsh/rsh/lel/rel/lhp/rhp/lkn/rkn`, spine `sp`, head `hd`, body offsets
  `by/bz`, root pitch `brx`). `legY(th,kn)` helps kneeling poses touch the ground.
- **Skinned family (`skinPerson`, `bindSkin`; art/people/):** the family and the vendor are MakeHuman (CC0) bodies
  built by `art/people/build.sh` → `assets/people/<id>.glb`: one skinned mesh per person (skin, clothes, hair, eyes and
  teeth on one 1024² texture baked from 3D masks; `blink` and `smile` morph targets), an optional `Skirt`, and the rest
  joints in metres in the `Rig` node's `villa` extra (with eyes, eye radius, ear lobes, skull centre, head top).
  Hair is a second skinned mesh, `Hair`: strand-textured cards (art/people/hair.py) grown over the head per style:
  short hair flows out from the crown whorl and stops at the hairline, ponytail hair runs over the top to the tie
  (plus a bundle of cards on the `pony` joint), long hair parts and falls over a hanging sheet, curls spiral, Papa's
  fringe combs down. `hairMat()` gives it sharpened alpha-to-coverage under post (alpha test without) and keeps the
  outward normal on back faces.
  `makePerson()` still builds the hand-built figure; `skinPerson(p,id)` loads the glb and `bindSkin()` moves the joint
  groups to the body's joints, binds the mesh to the groups themselves (bones = `p.j.*`, `p.skirt`, a child of `p.pony`
  that cancels its 0.35 rest tilt), updates `legL/thighL/shinL/torsoL`, hides `p.oldMeshes`, and rebuilds hats, glasses
  and earrings with `p.accessorize(group, r, sk, {hat,spec,sun,ear})` on an eye-level anchor. Blink and smile run
  in `animPerson` (`p.morph`; `p.smileBase` follows mood). Load failure, `file://` or `?oldfolk` keep the hand-built
  figures. Bind the compressed file with its own rest mapping (`bones[0].matrixWorld × boneInverses[0] × bindMatrix`):
  meshopt quantises positions and hides the scale in the inverse bind matrices.
  - **Outfits and looks** live in `art/people/people_spec.py` (mirroring `FAMILY`): gender, age in years, muscle,
    weight, height, colours, hair style (`short|ponytail|long|curly|bald|tuft`), `top/bottom/shoes`, socks,
    moustache, cheeks, dress hem. Change it there and re-run `art/people/build.sh <id>`; keep `FAMILY` in step.
  - **Distance detail:** each glb also carries `BodyLOD` (the body collapse-decimated to ~22%, no morphs). `animPerson`
    shows `Body`+`Hair` within ~16–19 units of the camera (with hysteresis) and only `BodyLOD` beyond; the painted scalp
    carries the hair at that range (37k → 6k triangles a person).
  - The hand-built figure is still what any new person gets until it has a glb.
  - **Hats and glasses** merge per group after `accessorize()` (`mergeStatic`): one draw call each, lenses apart.
- **Background people (`NPCS` in people_spec.py → `assets/people/npc_*.glb`):** `npc:True` builds ship only
  `BodyMid`, `HairLOD` and `BodyLOD` at 512² (300–480 KB each). `npcPerson(gl)` binds one to a throwaway rig.
  - **Plane passengers (`loadPassengers`):** free seats are posed once (`sit`), CPU-skinned into static meshes
    (`skinBake`, `bakeNpc`) and instanced per variant: about 3 draw calls a variant for a full cabin.
  - **Plaza tourists (`buildTourists`, `updateTourists`):** an instanced crowd skinned on the GPU. `crowdBake` poses
    each variant through 17 frames (10 walk, 4 idle look-arounds, a photo pose, 2 seated) and writes the joint matrices
    in root space into a float texture (4 texels a joint, a row a frame). `crowdMat` patches the vertex shader to skin
    from that texture with a per-instance `aAnim = (first frame, frame count, phase, rate)`, blending two frames.
    One InstancedMesh per variant and part; near tourists get BodyMid + hair cards, the rest BodyLOD. They wander the
    stone ellipse and the brick ring (avoiding `plazaSolids` and the fountain), stop to look about or take photos,
    sit on the province benches and step aside from the player. Shadows are sun-stretched footprint quads (one call),
    so the crowd stays out of the shadow passes. 56 tourists on High, 36 Medium, 12 Low; about 15 draw calls.
- **Props in hands:** `PROP_BUILD` holds builders (`cone`, `paddle`, `spatula`, `jug`, `bottle`, `spade`).
  `setProp(p,name,left)` attaches and shows one, and `setProp(p,null)` hides it. Add new ones (bauble, snowball,
  present, mug, carving knife) as small groups hanging along −y from the hand.

## 6. Family AI

- **Haunts:** `HAUNTS` are named places with `{x,z,yaw,pose,seatH,ap}`, where `ap` is the approach point. A
  `wander` list means a strolling route. `inside` is special: the person goes into the house and hides.
- **Schedules:** `SCHED[type]` holds hour bands `[from,to,[haunt ids]]`, which can run past 24. Each NPC picks a
  free haunt in the current band (`hauntTaken`) and walks there with `navPath()`, a visibility graph over
  `solids`.
- **Per-frame behaviour:** `npcVilla(n,dt)` drives the family at the main location. `npcFollow(n,i,dt,list)` makes
  them trail the player in other scenes. `n.hold={t,pose}` pauses an NPC to face the player (used by chats).
- **Chat:** `FAMILY_TALK[id]` holds lines `{l:label,t:toast,v:vibes,time?,pp?,np?}`, where `pp`/`np` are the player
  and NPC poses. `talkTo(n)` plays a line with a babble voice, hearts and the `scriptTalk` animation.
- **Loves:** `LOVE_TXT` and `familyReact(act)`: when the player does an activity someone `loves`, they cheer
  and their mood rises. `cheer(a)` bumps everyone. Moods show as faces in the HUD.
- **The little one:** `kid` (the toddler entry) follows its `minder`, and `H` or 👶 hands them over (`doHand`).
  `kid.hold={x,z,yaw,pose,prop,y}` or `{hidden:true}` lets scripts direct the toddler. Use
  `kidHold(h)`/`kidOk()`. Bedtime state lives in `todsAsleep`, `tucked`, `bedtimeWarned` and `wakeupWarned`.

## 7. Interaction and progression

- **`nearest()`** returns the action for the DO IT prompt:
  - in `bed`, `plaza` and `terminal` it uses fixed checks
  - elsewhere it finds the closest `spots` entry, then applies time rules (stargazing only when stars are out,
    sunset 17–19h, sandcastle only in daytime with the little one, bed and nap special cases)
  - otherwise it offers a chat (`famNear`)
- **`doAction(s)`:** a `switch(s.id)` that sets `doneX` flags, adds vibes (`addV(n)`, which plays a chime), bumps
  moods (`cheer`), toasts, may advance `timeOfDay`, and starts the animation (`scriptX()`). `familyReact(s.id)`
  runs after.
- **Vibes and winning:** vibes run 0–100 (the HUD meter), and `won` flags a win. Keeping the whole family happy
  gives a daily bonus (`famBonusDay`).
- **While an animation runs** (`playerAnim` set), the prompt is hidden and actions are ignored.

## 8. Time of day, lighting and the itinerary

- **Clock:** `timeOfDay` holds float hours (it starts at 18.0 after arrival) and `day` counts days. Time advances in
  `update()` and activities add chunks of it.
- **Palette:** `PAL` holds keyframes of sky colours (`top`, `mid`, `hor`, `gnd`), fog, sun and hemisphere colours
  and intensities, and cloud colour and opacity. `applyTime()` blends them, sets the sun direction and shadows,
  shows the stars and moon at night, and fades the lamps in (`nb` night factor). `refreshEnv()` re-renders the
  PMREM environment map when the sky changes.
- **For winter:** lower the sun path, shorten the day (dark by 16:30), use cooler, greyer keyframes, and
  add snow.
- **Itinerary:** `updateItinerary()` builds the "Today's plan" list per period (morning, afternoon, evening,
  night) from `doneX` flags. Rewrite its items for the new activities.

## 9. Other scenes

- **`buildPlaza()`:** the Seville day trip (Plaza de España at true scale, the canal, bridges, tiled alcoves, the
  fountain and rowing boats), with `buildGeoSev()` for the real city around it.
  - Exit hooks: `plaza.userData.car` (drive back with `back`), `.photo` (the `snap` group photo),
    `.start`, `.bounds` and `.canal`.
  - Collisions are in `plazaSolids`.
  - The Plaza de España builders are good examples of modelling a landmark from photos.
  - **Forma kit (art/plaza/, `loadPlazaModels()`):** `ArcadeBay` (one 8.27 m bay of the curved wing), `PlazaTower`,
    `CentralPavilion`, `SidePavilion`, `PlazaFountain`, `CanalBridge`, `CanalRail` (1.83 m section), `ProvinceBench`,
    `PlazaLamp`, plus `Giralda` and `CathedralHall` for the city. Each hand-built piece sits in a swappable group
    (`plaza.userData.bayGrp`, `.kit.{bridge,rail,bench,lamp,tower,cpav,spav,fountain}`, `.giralda`, `.cathedral`)
    with its placement matrices; when a model loads, `instanceModel()` adds it at every placement and the group is
    hidden. Models load when the day trip starts (and 8 s after the villa's). The cathedral hall sits on the real
    footprint's oriented box (the Giralda at its north-east corner, the Patio de los Naranjos the leftover strip) over
    a lower extrusion of the full footprint; landmarks use their local map scale (`G.lm[i][4]` units per metre).
  - **Surfaces:** `brickPlazaT` (tan-orange brick, 1 m tile), `azuPlazaT` (15 cm azulejo), `sceneT` (painted alcove
    scene), `domeT` (fish-scale tiles), `giraldaBrickT`/`sebkaT`; ground is red-brick herringbone (`herringT`) between
    façade and canal and pale banded stone (`plazaStoneT`) inside it. Compare against the Commons photos from the
    same angles; matching colour (not saturation) matters most.
  - **City (`buildGeoSev`):** walls carry raw (along-wall, height) UVs and `sevFacadeMat()` picks bays from a 2×2 atlas
    (`sevAtlas`: shutters + iron balcony, glazed cierro + geraniums, panelled door, window behind a reja) on vertex-tinted
    whites and ochres; roofs carry uv (−1,−1); windows light at night with `houseNight`.
- **The intro's kit:** `loadCabinModels()` (at start-up, so it is ready before the intro) instances `CabinShell` (one 0.76 m
  row section: sidewalls with window reveals and blinds, bins, service strip, LED coves, carpet, floor-path lights) down
  the cabin and `CabinSeats` (a triple unit) at every row; the hand-built cabin stays as the fallback. The airliner's
  wings and tailplane are `airfoilLoft()` sections (cambered, 13%→10% thick) and its engines have fan blades.
  `introFocus` gives each intro shot its depth of field (cabin: the family's row, strong; wing view and landing: the
  aircraft, gentle).
- **`buildTerminal()`:** Jerez arrivals hall and kerb. `terminal.userData.car` leads to `getincar`.
- **The intro:** `buildCabin()` (a 3D cabin with the family), `airliner()` (an easyJet A320neo), `buildWingview()`
  (a flyover of the real coast from `GEO_F`) and `buildLanding()` (runway 02 at Jerez from `GEO_X`).
- **Car scripts:** `scriptCar(car,to)` walks to the door, hides the player and the little one, drives off, then
  calls `transition(to)`.

## 10. HUD, title card and countdown (`head.html`)

- **Title card** (`#title`): `.kick` line, `<h1>` title, `.sleeps` countdown badge, blurb, `#picker`
  (built from `FAMILY`), `#startBtn` and hints.
- **HUD:** `#topL` holds the vibes meter, faces and itinerary. `#topR` holds the clock, shell and orange counts
  and `#sndBtn`. The page also has `#prompt`, the `#act` DO IT button, `#pad`, `#hand`, `#toasts`, and intro
  captions (`#cabcap`, `#cabvig`, `#skip-intro`).
- **Countdown:** `updateSleeps()` (just before the boot line in `game.js`) computes whole local calendar days to
  the date and switches text for 1 sleep, the day itself and afterwards.
- **Body classes:** `ontitle` and `introplaying` hide HUD parts, and the CSS targets them.

## 11. Rendering helpers

- **`linearizeScene()`:** converts every material colour and emissive, vertex colour and instance colour from
  sRGB to linear, once, at start-up (materials from `mc`/`stdM` are skipped because they're already linear).
- **`mergeStatic(root, skipSet)`:** bakes static opaque meshes that share a material into one mesh per
  material, preserving world transforms. Plain single-colour standard materials (no maps, no glow) merge across colours: the colour goes into
  vertex colours (stored so `linearizeScene()` lands on the exact linear colour) and roughness/metalness snap to 0.05. Transparent and shader materials, instanced meshes and anything under
  a skipped ancestor are left alone. It's used for the world, plaza, terminal, cabin, individual lamps and
  sandcastle parts. Build each part in its own `Group` and merge that group if it needs to animate as a unit.
- **`warmUp()`:** compiles shaders and uploads textures up front so the first scene switch doesn't stall.
- **Post-processing (`initPost`, `drawFrame`):** on High and Medium with WebGL2 the scene renders into a 4× multisampled
  HDR target (half float, 24-bit depth texture), then a 5-level bloom chain, then one final pass: the same ACES curve as
  before (exposure from `renderer.toneMappingExposure`), saturation, warm highlights, vignette and dither. Materials don't
  tone-map in this mode (`renderer.toneMapping=NoToneMapping`). The sky dome writes alpha 0 so the final pass leaves
  it untonemapped. Depth-based passes read the resolved depth texture: half-res ambient occlusion with a depth-aware
  blur (High only, `Q.ao`), sun-tinted haze toward the sun, quarter-res sun shafts when the sun is on screen and low,
  and depth of field whenever a script camera is active (focus on its look-at point, strength `camBlend`).
  Fallback: direct rendering with canvas MSAA (Low, no WebGL2, `?nopost`, or an incomplete framebuffer).
  `adaptRes()` lowers the resolution in 10% steps when frames run slower than ~27 fps (off under `?debug`/webdriver).
- **Linear-light side effects of HDR post:** blending now happens in linear light. Thin dark alpha detail washes out
  (palm fronds use sharpened alpha-to-coverage instead), glass reads milkier (`postGlassFix()` thins static glass), and
  additive halos are much stronger (lamp halos ×0.2). New transparent materials should be checked with and without
  `?nopost`.
- **Sun shadow cascades (High, `installCascades`/`updateShadowFit`):** the sun's own map covers ±16 units around
  the player (or the close-up's look-at point), and `sunFar`, a zero-intensity directional light, supplies a ±72 map
  further out. A replaced `lights_fragment_begin`/`shadowmask_pars_fragment` line picks the near map inside its
  square and blends to the far one at the edge, so no material needs patching. Both maps are texel-snapped and the
  direction updates in 0.17° steps, so edges don't crawl. `?nocascade` turns it off for comparisons. Any new
  shadow-casting directional light must not be added before `sun`/`sunFar` (index 0 and 1 are assumed).
- **Water (`upgradeWater`, after `buildVillaWorld`):** `onBeforeCompile` patches with a shared time uniform
  `waterT`. Sea: reflections folded above the horizon, three normal-map scales, shallow-to-deep colour from distance
  past the shoreline (z −47). Shore foam and wave crests: lacy alpha from the JS noise texture `foamT`. Pool:
  Fresnel alpha, two ripple layers, caustics that multiply the direct light on the floor (none in shade), and a
  refraction wobble on the mosaic. Use `inChunk()` to edit a line inside an included chunk.
- **Far shadow casters:** the far cascade only draws layer-1 meshes (`farCasters()` enables layer 1 on every caster except
  people, at the end of `init()` and for each model) and refreshes every other frame. People's shadows come from the near map.
- **Shadows and draw calls:** one directional sun shadow, 2048² at ±58 units, following the player. Draw calls
  matter on phones, so prefer merged meshes and instancing for repeats.

## 12. Debug API

Open `index.html?debug` to get `window.VillaDebug`:
- **Starting and moving:** `start()` skips the title and goes to the villa. `setScene(s)`, `setTime(h)`,
  `tp(x,z,yaw)` teleports the player, and `view(yaw,pitch)` sets the follow camera.
- **Actions and time:** `doAction({id})` triggers an action. `sim(secs)` advances the game fast without
  rendering (use this instead of waiting).
- **Camera:** `cam([px,py,pz,lx,ly,lz]|null)` sets a fixed camera.
- **Inspecting:** `state()` returns scene, time, vibes, the little one's minder and NPC states. `stats()`
  counts meshes per group. `info()` gives renderer stats. `fam` holds the family entries.
- **Other:** `enterBedroom()`, `exitBedroom()`, `startPhoto()`, `playIntro()`, `handT()`, `doHand()`.
- **Post:** `post()` returns `{on,hdr,samples,w,h,scale}`; `postSet({bloom,uSat,uWarm,uVig,ao,haze,shaft,dof,uView})` overrides values (`uView` 1 shows the AO buffer, 2 the shafts; `null` restores). Add `&nopost` to the URL for before/after shots.
- **Poses:** set `fam[id].p.forcePose='sit'` (any pose) to hold a pose whatever the AI or title wants; `null` releases it.
- **Models:** `models()` returns `{load:{n,done}, loaded:[paths], lampGlass}`. Wait on `load.done>=load.n` before screenshots.
- **Sound:** `SND` is the sound module, with `tap()`, `dbg.music`/`dbg.amb` multipliers and `state()`.

## 13. Model assets (Forma → glTF) and quality tiers

Hand-built meshes stay as the fallback; detailed models are modelled in Forma and swapped in after load.

- **Sources:** `art/<scene>/<Asset>.forma` (metres, Z-up, pivot where the object stands). An optional
  `# package: --lods 0.5,0.25 --collision none` line sets the packager options.
- **Build:** `art/build.sh [files]` runs Forma, then `art/tools/forma_to_blend.py` (Blender's Python module:
  joined mesh, `X_LOD0..n`, naming), then glTF-Transform meshopt compression, and writes
  `assets/<scene>/<Asset>.glb`. Previews and `.blend` files go to `art/.build/` (git-ignored). Needs
  `~/bpy/bin/python` (`python3.13 -m venv ~/bpy && ~/bpy/bin/pip install bpy`, about 1 GB).
- **Loader:** `vendor/three-addons.html` (r128 `GLTFLoader` + `MeshoptDecoder`) is added by `scripts/build.sh`
  when present. `loadModel(path)` returns a cached promise of a prepared model; `withModel(path, fn)` calls
  `fn(model)` and logs (never throws) when it can't load. Models load over http(s) only, so a page opened
  from `file://` keeps the hand-built versions.
- **`prepModel()`:** drops `*_Collision_*` meshes, turns `X_LOD0..n` into a `THREE.LOD` (switching at
  28 and 70 units × the tier's `lod` factor), sets shadows, tags emissive materials `userData.glow`, and
  wraps the result in a group scaled by `UNIT` (1.31). Clone it per placement (`m.clone()` shares geometry
  and materials, so one material change updates every copy).
- **Placing:** `loadVillaModels()` at the end of `init()`. Pattern: hide the hand-built children of the
  placement group, add the clone, rotate (Forma +x becomes game +x; `rotation.y=-π/2` turns it to +z).
  Placement groups must be in the `mergeStatic` skip set. Anything that animates (lamp glass at night)
  goes in `world.userData` for the update loop.
- **Many copies (`instanceModel(m, placements, parent, scale?)`):** one InstancedMesh per textured material; every
  untextured, non-glowing material folds into one vertex-coloured mesh per finish (gloss/matte × metal), so a model
  costs a handful of draw calls however many times it appears. Placements are position + turn; the model's metres
  are scaled by `UNIT` (or the given scale). `DRESS` entries with a 5th flag `1` are coloured textures (the material
  is set white so the texture carries the colour).
- **Swapping furniture:** a builder puts each replaceable piece in its own group, calls `mergeStatic(group)` and
  `swapReg(kind, group)`. `swapIn(kind, path)` hides the group's hand-built children and adds a clone of the model when
  it loads. `SWAP` groups are kept out of the world merge automatically. Villa Escape swaps `lounger`, `poolParasol`,
  `sofa`, `coffee`, `dtable`, `dchair` and `car` (every `carMesh()`, each keeping its colour as clear-coated paint); `VillaFront.glb` is added on top of the villa massing (glazing, door,
  lights, ledgestone) without hiding anything.
- **Dressing models (`dressModel`):** materials named `teak|wood`, `cushion|canvas|weave|fabric` or
  `ledgestone|granite|sill|stone` get a near-white detail texture (`woodGrainT`, `fabricT`, `speckT`) as map and bump,
  with box-projected UVs in metres (quantized glTF attributes are de-normalised first).
- **Night glow (`NIGHT_GLOW`, `regGlow`):** every emissive model material is registered and `applyTime()` sets its
  strength from the night blend: `window` materials 0→0.2, `lamp_glass` 0.12→2.72, other lights 0.03→3.0.
- **Neighbour villas (`buildGeoVilla`):** instanced bodies use a façade atlas per style (`bayAtlas`: upper window, ground
  window, front door, plain wall) and a shader (`bayMat`) that picks the number of window bays from each house's own width
  (instance scale; one bay ≈ 4.4 units) and puts one door in the middle of the ground floor. A second, glass-only atlas
  lights a stable random half of the windows at night (`houseNight`, set in `applyTime`). Near-pass roofs become the
  Forma `HipRoof`/`ParapetRoof` units (`bakeModelGeo` turns a model into one float geometry for an InstancedMesh; hip
  roofs get the ridge along the longer side and tile UVs from the instance scale). Far-pass roofs stay simple.
  Hash per-pixel randomness only from whole numbers: an interpolated varying differs by tiny amounts across a triangle.
- **Foliage cards (`FolBatch`, `foliageMat`, `foliageT`):** a JS-rasterised 512² atlas (no canvas alpha, so no iPhone
  speckle) with four tiles, `FOL.leaf|bougain|grass|geranium`. `FolBatch.card()`, `.bush()` (cards filling an ellipsoid)
  and `.tuft()` add cards whose normals point out from the cluster (soft, rounded lighting) and whose `aSway` weight
  drives the wind; `.mesh()` makes one draw call. Villa Escape's bougainvillea, geraniums, orange-tree canopies and
  palm-base grasses are all one batch. Under post the cards use sharpened alpha-to-coverage like the palm fronds.
- **Hero houses (`loadHeroHouses`, art/villa/gen_heroes.py):** the box houses within 150 m of the villa (80 m on Low)
  record a site (`world.userData.hero`). Each gets the matching Forma villa (`HeroHip1/2`, `HeroFlat1/2` by storeys
  and roof) stretched to its width, depth and height, merged into a few calls with one shadow proxy; the instanced
  bodies, roofs and proxies of those houses collapse to zero scale.
- **Hero city round the Plaza (`buildGeoSev`):** real footprints within 640 m (460 m on Low) get Sevillian detail in
  the same merged buckets: albero, almagra and lime colours, a plinth, quoins, a white cornice, a parapet with coping
  or a tiled hip roof on the oriented box (one extra roof mesh), stair houses and corner miradores.
- **Surf (`upgradeWater`):** a 35 m surf strip with shader waves (sets that vary along the shore, steepening crests,
  a breaking zone, a foaming bore and a swash run-up line with lacy foam), replacing the old crest and foam meshes.
- **Trees (`heroTree`, `treeImpostors`, `treeImpostorMesh`, `buildTrees`):** each species (stone pine, orange tree,
  cypress, jacaranda, plane) is generated once at height 1: bark tubes plus alpha leaf cards with outward normals and a
  little sway. Near trees instance the heroes; far trees are one InstancedMesh of camera-facing quads showing the nearest
  of 8 views baked at start-up into albedo + normal atlases (lit by the sun and the hour). `buildGeoVilla` collects
  `TREES[near, far]` records ({k,x,y,z,h,w,yaw}); the Plaza park does the same round the Plaza. The open-world skill's
  `engine/60_trees.js` is the general version (with spruce and a camera-following near radius).
- **Draw-call tools (Stage 7):** `instanceModel` switches each placement between LOD0 and LOD1 (`updateInstLod`), and
  `lodLevelOf` finds the level even when it's a Group of per-material meshes; `buildShadowProxy`/`sceneShadowProxy` fold
  static casters into shadow-only meshes (layers 1-2); `swapIn` instances every copy of a prop; `mergeStatic` folds plain
  materials into one draw call with roughness/metalness per vertex (`rmMat`) and merges textures by image identity
  (`texSig`); neighbour house bodies are one instanced set per façade texture with the storey count per instance (`aSt`).
  Why and how much each bought: the open-world skill's `references/performance.md`.
- **Ground (`lawnPatch`, `beachPatch`, `GLSL_NOISE`):** world-space value noise gives the lawn patchy colour and an
  irregular fade into the scrub at its far edges; the beach darkens and warms towards the sea and a wavy, glossier swash
  line runs up and back with time (the old flat wet-sand plane is hidden). Dune grass: pale `FolBatch.tuft()` clumps.
- **Generated models:** `art/tools/gen_villafront.py` writes `VillaFront.forma` from the villa layout numbers
  (game units ÷ 1.31; game −z = Forma +y). Re-run it if the villa massing moves.
- **Pill:** `#assetPill` shows "Loading 3D details d/n" while models stream in; hidden on the title and intro.
- **Quality tiers:** `QUALITY` is `high`/`medium`/`low` (override with `localStorage.villaQuality`). Desktop
  and phones of 2,500+ device pixels (iPhone 12 and later) get High. `Q` holds `dpr`, `shadow` map size
  and the `lod` distance factor.
- **A new game in its own folder** needs its own `assets/` beside its `index.html` (or set `ASSET_BASE`
  to `'../assets/'` to share Villa Escape's models).
