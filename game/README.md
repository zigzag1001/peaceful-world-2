# Peaceful World — golden hour

A slow, quiet first-person walk through a neck-high wheat field at dusk.
Everything is drawn with **three.js** in the browser: a procedural sky, an
infinite-feeling wheat sea, wind, fireflies, procedural audio, and a small
painterly post-process that softens the whole frame into brush strokes.

No build step, no bundler. Serve the folder and open it.

```bash
cd game
python -m http.server 8088
# then open http://127.0.0.1:8088/
```

(Any static server works. `file://` will not: ES modules and the .glb files
need HTTP.)

---

## Controls

| key | action |
|---|---|
| `W A S D` / arrows | walk (slowly — that is the point) |
| mouse | look (click once to capture the pointer) |
| `shift` | run |
| `C` | walk slowly |
| `P` | cycle the paint filter: painterly → soft → clear |
| `M` | sound on / off |
| `R` | wander somewhere else — random teleport out in the field |
| `H` | hide / show the control hint |
| `Esc` | pause menu — opens and closes it (controls, field, graphics) |

FPS and world coordinates are off by default; turn them on under **graphics →
fps / coords**. Backing music is picked up automatically from
`assets/audio/tracks.json` — see `assets/audio/README.md`.


Touch: drag to look, two fingers held down to walk.

The pause menu is the settings surface, in three tabs.

**controls** — the key list.
**the field** — paint filter (painterly / soft / clear), sound, a **light** slider
that drags the whole sky from golden hour to dusk, and look sensitivity.
**graphics** — anti-aliasing, render resolution, wheat detail, bloom, fullscreen,
toggles for the fps / coordinate readouts, and a **lod** toggle that paints each
streaming chunk by its LOD ring (green / amber / pink) with a glowing 14 m grid
and a HUD line of ring counts, queue length and chunks mid-dissolve.

The panel footer links to the source on GitHub
(https://github.com/zigzag1001/peaceful-world-2).

The game opens **inside the field at sunset** (sun low on the horizon, about 2°
above it), with the wheat at its highest density and the renderer at 75 % resolution — the paint
filter hides the softness, and it is what makes a 250k-clump field comfortable.

The light does **not** drift on its own: the sky stays exactly where you leave
the slider. Movement stops while the menu is open; the wind and the grass do not.

There is no fail state and no clock to beat. Eight places in the field reward
you with a line of text if you wander into them.

---

## What is in here

```
game/
  index.html          loading screen, HUD, import map
  src/
    main.js           boot, loop, HUD, discovery triggers, adaptive resolution
    world.js          terrain height field, footpath, wheat/flower/ripeness masks
    terrain.js        heightfield mesh, painterly vertex colours, procedural ground texture
    pathMesh.js       the footpath ribbon: wheel ruts, gravel, feathered verge
    verge.js          verge tufts/blooms + wildflower drifts scattered through the wheat
    sky.js            custom sky shader: gradient, sun, cirrus, cumulus, mountains, stars
    atmosphere.js     time-of-day keyframes, sun/lights/fog/wind on a slow loop
    grass.js          blade + flower geometry, wind/backlight vertex + fragment shaders
    field.js          chunked streaming instanced fields (wheat, wildflowers)
    props.js          procedural trees, fences, windmill, silo, bench, hay bales
    worldScene.js     assembles the static world, places landmarks
    houses.js         builds the painted farmhouse, red barn and timber lodge
    fireflies.js      additive point sprites (fireflies + drifting motes)
    post.js           Kuwahara brush pass + bloom + grade + grain
    player.js         the walker: look, move, terrain follow, head bob
    audio.js          procedural wind, grass rustle, crickets, birds, chimes + music bed
    util.js           noise, fbm, path sampling, seeded RNG
  assets/houses/      archived TRELLIS.2 source models (not loaded by the game)
  assets/ui/          loading.jpg — the blurred spawn view behind the loader
  assets/fonts/       alagard.ttf — the pixel blackletter used by all UI text
  vendor/             three.js r169 module + GLTFLoader + BufferGeometryUtils
```

`assets/ui/loading.jpg` is a still of the spawn view, blurred in CSS. It does not
update itself — if the look changes a lot (light, wheat, trees), re-shoot it:
open the game, hide the HUD, aim at the spawn framing (`yaw -0.09`, `pitch 0.02`),
save a 1600×900 frame and overwrite the file.

## Type

All UI text is **Alagard**, a 13 KB pixel blackletter on an 8 px grid (`assets/fonts/alagard.ttf`).
Two things it forced:

- **No tracking.** Blackletter falls apart with the arcade letter-spacing the UI
  used to carry, so every tracked label sits around 0.10–0.14em and the title is
  0.015em with lowercase (uppercase blackletter is near-illegible at 12 px).
- **No punctuation beyond ASCII.** The face has no `·`, `—`, `’`, `…`, so UI copy
  uses `/` — "paint / soft", "mouse: look / shift: run".

Licence: free for personal use, not OFL. Swap the file for an OFL pixel face
(Pixelify Sans, Silkscreen) before any commercial release.

## How it is put together

**The field is streaming.** The wheat is a grid of 14-unit chunks; each chunk is
one `InstancedMesh` of 3-blade clumps whose count, spacing and LOD come from the
distance to the player. Chunks are generated deterministically from the world
functions, so walking back rebuilds exactly the same field. Current budget:
~120k clumps inside 124 m, three LOD rings (0.36 m / 0.70 m / 1.20 m spacing).

Nothing switches on in one frame: every chunk carries an `aBorn` time and rises
out of the ground over 5 s (`fadeDur` on the field), and when a chunk is rebuilt
for a LOD change the old one is kept on screen and sinks back into it over the
same 5 s, so the two cross-dissolve. Static beds built once (verge tufts,
roadside drifts) are stamped `aBorn = -1e9` so they are simply grown, and chunks
primed on the loading screen are stamped the same way — otherwise the whole field
would start invisible and take 5 s to appear.

**Wind is a vertex shader.** Two travelling sine gusts plus per-blade flutter
bend each blade by `height^1.7`. The walker pushes the wheat aside with a
falloff around the player position, so the field opens in front of you. When you
look toward the sun the tips light up (backlight term), which is what sells the
evening.

**The painterly look is one post pass.** A 4-quadrant Kuwahara filter (4×4 taps
per quadrant) averages each pixel into the flattest neighbouring window, which
turns noise into brush strokes while keeping hard silhouettes. On top: bloom,
ACES tonemap, warm-highlight / violet-shadow grade, vignette, and a static canvas
tooth (a per-pixel hash on `gl_FragCoord`, so it never crawls or bands). `P`
cycles painterly → soft → clear, because some people like the raw render.

**The light is a still frame.** `atmosphere.js` holds five keyframes from 16° sun
to −8° and a palette for each (sky bands, cloud lit/shadow, fog, light colour and
intensity). Nothing advances them on a timer — the phase only changes when the
player drags the **light** slider, and the whole scene (sun, fog, sky, grass tint)
re-derives from it every frame. There is no day/night cycle to wait out.

**Graphics are real knobs, not a placebo.** Anti-aliasing is multisampling on the
*scene render target* (`samples` on the `WebGLRenderTarget` — the canvas
`antialias` flag does nothing once you post-process). Resolution can be pinned at
100/75/50 % or left on auto (the adaptive stepper). Wheat amount is a 0–100 slider with the default field in the middle: it remaps
blade spacing (2.2× → 0.62×) and the streaming radius (86 → 124 m), a 13× swing
in clump count (19k → 252k). It rebuilds on release, ~0.3 s at the default and
~0.9 s at the top, while the menu is open.

**Audio is synthesised, not sampled.** `audio.js` builds pink-ish noise for the
wind (low-passed, LFO'd) and for the grass rustle (high-passed, gain follows your
walking speed), spawns cricket chirps with panned sine bursts, and adds the
occasional distant bird. Discoveries play a soft three-partial chime.

The rustle also **settles**: after five seconds of continuous walking through
standing crop it eases down to half volume over about two seconds, the way your
ear stops noticing a constant sound. Standing still lets it recover, so the next
walk starts at full volume again.

**The ground is textured, not painted flat.** The heightfield is ~1.8 m per
vertex, so everything between vertices used to be one flat colour — very obvious
on the footpath. `terrain.js` now generates a tileable 512² albedo + normal map at
boot (value-noise clods, grit, 900 wrapped pebbles, normals derived from the same
height field) and tiles it every 7 m with `map` + `normalMap`, so the earth has
clods and stones and catches the low sun at grazing angles. The albedo is a
multiplier map, so the vertex colours are pre-scaled by `1/mean` to keep the
field's overall value.

**The path is a ribbon, not a painted stripe.** A world-tiled ground texture
cannot follow a curving road, so `pathMesh.js` lays its own strip of geometry
along the path samples (4 columns, a slight crown, 1.28–1.6 m half-width) with
UVs across and along it. Its texture is drawn procedurally: two packed wheel
ruts with a lighter lip, a worn centre, 5,200 grit speckles, 110 stones and 90
damp patches, then the alpha is feathered along a noise-varying edge so the verge
melts into the grass. It repeats every 5 m and uses polygon offset to sit on the
heightfield without z-fighting.

**The verge is planted, not painted.** `verge.js` walks the path samples and
scatters into instanced meshes on both sides: 3-blade tufts 1.2–3.5 m from the
centre (1,000 of them, 0.32–0.94 m tall) and flower clumps at 1.15–3.2 m, each
clump 2–5 blooms in one of seven colours. They use the same grass shader as the
field, so they sway on the same wind and pick up the same fog and backlight; only
the tint differs, so a cream bloom, a violet one and a marigold one all sit in
the same light.

**Wildflower drifts.** `createFieldFlowers()` plants 64 single-species drifts
(1,800 blooms) across a 170 m radius, each 2–5 m wide with 16–40 blooms, keeping
7 m off the path and 5 m off the buildings. They use the strong half of the
palette only — cream and white disappear against ripe wheat — are 1.3–1.85 m tall
so they clear the crop, and get saturation 1.5. Nearest-drift legibility is good;
past ~15 m they thin into pale slivers.

**No shadow maps.** Sunset shadows would need a huge shadow atlas for this view
distance, so props use painted contact-shadow decals and vertex-shaded grass
instead. That is also what keeps 3M triangles + post affordable.

## The farm buildings

The houses are built procedurally in `houses.js` as merged, vertex-coloured
meshes: a cream farmhouse with a terracotta gable roof, porch, shutters and
chimney; a red barn with white-trimmed double doors, a small side annex and a
cupola; and a timber lodge with a deep gable roof, cupola and warm windows.
Each building gets a cleared yard ring in `world.js` so wheat does not swallow
its porch and doors, and lit windows plus a soft lamp glow carry it into dusk.

The earlier TRELLIS.2 image-to-3D GLBs remain in `assets/houses/` as archive
only — they read as fantasy tree stumps and ruins, which did not match the
painterly farmhouse references, so the game no longer loads them.

## Tuning it

* `atmosphere.js` — the `KEYS` array is the whole palette; edit a keyframe to
  change the mood. The light is static — the pause-menu slider calls
  `setPhase()` to move through the keyframes.
* `world.js` — `terrainHeight` (hills), `wheatDensity`, `ripeness` (gold/green
  patches), `flowerDensity`.
* `world.js` — `LANDMARKS` (spawn, cottage, hall, lodge, windmill, silo, tree,
  hollow, ridge): everything else places itself around them.
* `post.js` uniforms — `uPaint`, `uRadius`, `uExposure`, `uBloom`, `uSat`.

## Graphics cheat sheet

| setting | what it costs | when to touch it |
|---|---|---|
| edges off / 2× / 4× | 4× MSAA = 4× scene-target bandwidth | off on a weak laptop, 4× on anything modern |
| pixels auto / 100 / 75 / 50 | fill rate, quadratically | **default 50 %** — the paint filter hides it, and it is what keeps the 2.6× field smooth |
| wheat slider (0–100) | 19k / 96k / 252k clump instances — 4.9M tris at the top | **default 100 (2.6×, ~250k)**; slide down if the open field drops frames |
| bloom on / off | 5 small blits | off for a flatter, more graphic look |

## Known rough edges

* The farm buildings are stylised low-poly geometry with vertex colours, not
  scanned or hand-painted textures.
* Distant wheat is fake: past ~124 m you see terrain painted with the wheat
  colour and fog, not blades.
* Grass is regenerated on the main thread; teleporting far rebuilds ~400 chunks
  over a few frames (walking never notices).
