# Peaceful World — golden hour

A slow, quiet first-person walk through a neck-high wheat field at dusk.
Everything is drawn with **three.js** in the browser: a procedural sky, an
infinite-feeling wheat sea, wind, fireflies, procedural audio, and a small
painterly post-process that softens the whole frame into brush strokes.

There are two levels: the summer wheat field (the default) and a **winter
level** in a snowy forest clearing. Open `?level=winter` or use the
**winter in the snow** link on the loading screen; once inside, the pause
menu's **the field / the snow** tab has a **season** switch.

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
| `Esc` | pause menu — opens and closes it (controls, vegetation, field/snow, graphics) |

FPS and world coordinates are off by default; turn them on under **graphics →
fps / coords**. Backing music is picked up automatically from
`assets/audio/tracks.json` — see `assets/audio/README.md`.


Touch: drag to look, two fingers held down to walk.

The pause menu is the settings surface, in four tabs.

**controls** — the key list.
**vegetation** — the crop/grass density slider, grass **height** (50–150 %),
**hue** and **saturation** colour controls, **blooms** density (wildflowers in
summer, frosted seed heads in winter), and a reset button. Height and colour are
live shader uniforms (`uHeightScale`, `uHue`, `uSatMul` in `grass.js`); density
and blooms rebuild their streaming fields while the menu is open. Winter starts
with grass density at **×0.5** (slider 28) and vegetation **saturation 0 %**
(summer defaults to 100 %).
**the field / the snow** — paint filter (painterly / soft / clear), sound, a
**light** slider that drags the whole sky from golden hour to dusk/starlight,
look sensitivity, the season switch, and — in winter — **falling snow**
controls: amount, flake size, fall speed, sparkle brightness, and the snow-hush
sound level. Each snow slider runs up to **500 %** (5× its 100 % default):
amount scales up to 6,500 flakes, size up to a 5× point-size scale, speed up
to 5× fall speed, sparkle brightness up to 5×, and the hush volume up to 5×.
Winter defaults are **amount 500 %, size 500 %, speed 70 %**, sparkles 100 %
and sound 100 %. The low blowing-snow spindrift is tuned at a fixed amount of
**29 %** and speed of **40 %** (size 100 %); it has no settings UI.
**graphics** — anti-aliasing, render resolution, bloom, fullscreen, a **lod
swap** choice between **opacity** (the default) and **rise / fall** (the original
growth/sink handover), a **lod time** slider from 0.1 to 10 s (default 5.0 s)
for how long a handover takes, toggles for the fps / coordinate readouts, and a
**lod** toggle that paints each streaming chunk by its LOD ring (green / amber /
pink) with a glowing 14 m grid and a HUD line of ring counts, queue length and
chunks mid-handover.

In the winter level, the density slider is relabelled **grass** and controls the
sparse dry stalks poking through the snow (default ×0.5, slider 28); the season row in
**the snow** tab reloads into the other level.

The panel footer links to the source on GitHub
(https://github.com/zigzag1001/peaceful-world-2).

Summer opens **inside the field at sunset** (sun low on the horizon, about 2°
above it), with the wheat at its highest density. Winter opens in **starlight**
(the last keyframe, under the aurora and stars), with snow falling and the dry
grass at its winter default. Both render at 75 % resolution — the paint filter
hides the softness, and it is what makes a 250k-clump field comfortable.

The light does **not** drift on its own: the sky stays exactly where you leave
the slider. Movement stops while the menu is open; the wind and the grass do not.

There is no fail state and no clock to beat. Eight places in the field reward
you with a line of text if you wander into them.

---

## Analytics

The game reports to Umami. Pageviews for both seasons are collected
automatically by the snippet in `index.html`; in-game actions are sent as
named custom events through `src/analytics.js`.

### Tracking where a shared link was clicked from

Add an argument to the shared link, for example
`https://your-game-host/?ref=newsletter` (or `?utm_source=newsletter`). The
value is read when the page loads and added as a `ref` property to every custom
event, so the Umami events table can be filtered or split by source. If both
arguments are present `ref` wins; surrounding whitespace is trimmed and the
value is capped at 80 characters.

The argument survives the loading-screen and pause-menu season switches
(`?ref=newsletter&level=winter`), and Umami's automatic pageview already records
the full landing URL, including any query arguments, so no extra event is
needed for the initial arrival. Values are arbitrary labels chosen by whoever
builds the link — for example `discord`, `newsletter`, `github` or
`partner-name` — and are not validated against a fixed list.

| Event | Fired when | Properties |
|---|---|---|
| `enter-game` | The player enters a world | `season` (`summer` / `winter`), `via` (`enter-button` / `autostart` / `menu-link` / `direct`) |
| `switch-season` | The loading-screen link or pause-menu season switch reloads into the other level | `from`, `to` (`summer` / `winter`), `source` (`loading-screen` / `pause-menu`) |
| `discover-landmark` | A landmark is found for the first time on this visit | `landmark` (`tree`, `cottage`, `hall`, `lodge`, `windmill`, `silo`, `hollow`, `ridge`), `season`, `count`, `total` |
| `complete-landmarks` | The eighth and final landmark is found | `season` |
| `play-music-track` | A backing track starts playing — the first of the visit and every later track, including repeats of the playlist | `track` (its `name` from `tracks.json`, or the file path if unnamed), `file` (its `file` path), `season` |
| `wander` | `R` teleports the walker somewhere else | `season` |
| `change-paint-filter` | `P` cycles the filter, or a different style is chosen in the menu | `style` (`painterly` / `soft` / `clear`), `source` (`keyboard` / `menu`) |
| `toggle-sound` | `M` or the menu actually changes the sound state | `enabled` (`true` / `false`), `source` (`keyboard` / `menu`) |
| `reset-vegetation` | **reset vegetation** is clicked | `season` |
| `send-bird-flock` | **send a flock now** is clicked | `season` |

Every custom event also carries `ref` when the `?ref` or `?utm_source` argument
is present on the page URL.

`play-music-track` is sent from `Ambience.playBuffer()` at the moment a decoded
track actually starts, so skipped or failed files don't produce it. The event
fires again each time the playlist comes round and a track begins anew.

`enter-game` also fires with `via: autostart` for `?start`, `via: menu-link`
for `?menu=...`, and `via: direct` when the debug handle calls `begin()`, so
automated or deep-linked sessions can be separated from real button clicks.
Clicking a control that is already selected does not send an event, and slider
drags, camera motion and pause/resume are left untracked.

The tracker script is deferred and may be blocked by the browser. Tracking is
best-effort: events raised before it loads wait in a small bounded queue, and a
missing or failed tracker never throws into the game. Season switches wait
briefly for the event request, then navigate even if analytics is slow.

---

## What is in here

```
game/
  index.html          loading screen, HUD, import map
  src/
    main.js           boot, loop, HUD, discovery triggers, adaptive resolution
    level.js          ?level=winter selection and cross-level links
    analytics.js      Umami custom event helper (queueing, safe failures)
    world.js          terrain height field, footpath, wheat/flower/ripeness masks
    terrain.js        heightfield mesh, painterly vertex colours, procedural ground texture
    pathMesh.js       the footpath ribbon: wheel ruts, gravel, feathered verge
    verge.js          verge tufts/blooms + wildflower drifts scattered through the wheat
    sky.js            custom sky shader: gradient, sun, cirrus, cumulus, mountains, stars
    atmosphere.js     time-of-day keyframes, sun/lights/fog/wind on a slow loop
    grass.js          blade, flower and sedge-plume geometry, wind/backlight shaders
    field.js          chunked streaming instanced fields (wheat, flowers, winter grass, frost blooms, sedge)
    props.js          procedural trees, fences, windmill, silo, bench, hay bales
    worldScene.js     assembles the static world, places landmarks
    houses.js         builds the farmhouse, barn, timber lodge + winter cabin, shed, gazebo, well
    winterScene.js    winter world assembly: frozen pond, forest, lanterns, banks, yard dressing, thickets
    winterProps.js    snow-laden trees, reindeer, lanterns, ice, berry bushes, woodpiles, barrels, crates
    winterFx.js       falling snow, sparkles, low blowing-snow spindrift, chimney smoke
    fireflies.js      additive point sprites (fireflies + drifting motes)
    post.js           Kuwahara brush pass + bloom + grade + grain
    player.js         the walker: look, move, terrain follow, head bob
    audio.js          procedural wind, grass rustle, crickets, birds, chimes + music bed
    util.js           noise, fbm, path sampling, seeded RNG
  assets/houses/      archived TRELLIS.2 source models (not loaded by the game)
  assets/ui/          loading.jpg / loading-winter.jpg — blurred spawn views behind the loader
  assets/fonts/       alagard.ttf — the pixel blackletter used by all UI text
  vendor/             three.js r169 module + GLTFLoader + BufferGeometryUtils
```

`assets/ui/loading.jpg` and `assets/ui/loading-winter.jpg` are stills of the two
spawn views, blurred in CSS. They do not update themselves — if the look changes
a lot (light, wheat/snow, trees), re-shoot them: open the game with
`?level=winter&start=1&nogui=1` (or `?start=1&nogui=1` for summer) at a
1600×900 window, save the frame and overwrite the file.

## Type

All UI text is **Alagard**, a 13 KB pixel blackletter on an 8 px grid (`assets/fonts/alagard.ttf`).
Two things it forced:

- **No wide letter-spacing.** Blackletter falls apart with the arcade spacing the
  UI used to carry, so every label sits around 0.10–0.14em and the title is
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

Nothing switches on in one frame. By default a LOD handover is an opacity blend:
each new chunk carries an `aBorn` time and fades in over the configured **lod
time** (5 s by default, `fadeDur` on the field), while a rebuilt chunk's old mesh
is kept on screen and fades out over that configured time. Only chunks in that
handover use the transparent variant of the grass material; settled chunks
return to the opaque pass. Fading chunks keep depth writing so each layer shows
its nearest blades rather than dark interior ones; the more opaque layer is
drawn first and the weaker layer second, so a nearly transparent outgoing chunk
cannot leave a depth shadow over the incoming one. Outgoing chunks, including
ones leaving the outer radius, finish as a fade rather than being cut off. The
radial edge fade around the streamed field is still a sink into the ground.
Choosing **rise / fall** in the graphics settings swaps the alpha blend for the
original behaviour: new chunks rise out of the ground and the old ones sink back
into it over the same configured time. Style and duration are fixed per handover
phase, so changing either setting redirects new arrivals and departures
immediately while anything already rising or fading finishes under its original
style and duration. Static beds built once (verge tufts, roadside drifts) are
stamped `aBorn = -1e9` so they are simply grown, and chunks primed on the
loading screen are stamped the same way — otherwise the whole field would start
invisible and take the transition time to appear.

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

## The winter level

Adding `?level=winter` swaps the same valley into a snowbound evening:

* **Snow world** — the rolling hills, footpath and landmarks are shared, but the
  terrain is painted in lavender-white and blue snow with a tileable wind-ripple
  normal map, plus soft powder billows in the heightfield and mottled snow
  albedo. Lighter rounded snow banks, clustered small drifts and snow pillows
  settled on fence rails and posts make the ground read as fresh powder.
  The path becomes a packed-snow track with sled ruts and footprints.
  The hollow landmark moves to a gentler basin (`58, 92`) for the frozen pond;
  the ice is an irregular, cracked, specular mesh ringed with low snow banks.
* **Forest** — the fields are no longer wheat. A merged ring of frosted spruce
  and white birches wraps the outer hills, and a much denser scatter (hundreds of
  merged snow-laden spruces, birches still holding copper leaves, and bare
  winter trees) fills the near and middle distance so the clearing reads as a
  forest. The hero tree is an old snow-heavy spruce with its bench. Dry
  sedge stalks and pale frosted seed heads stream in through the same chunked
  LOD field system as the summer crop, at a much lower density; the default
  grass density is ×0.5 and the vegetation saturation defaults to 0 %, so the
  winter stalks sit muted/grey against the snow until you raise saturation in
  the vegetation tab.
  Tall wind-swept **sedge and reed plumes** follow the same density slider and
  cluster around the cleared yards, the trail edge and a few open drifts. They
  use the grass wind shader with a stronger bow, so the snowfields ripple with
  motion the way the summer wheat does.
  Each spruce is built from irregular, slightly leaning tiers: a closed dark
  green bough cone under a scalloped snow cap, ringed with low-poly snow
  clusters and protruding bough-tip clumps. Tier widths, drifts, snow coverage
  and bough shapes vary per tier, so the trees read as soft, asymmetric and
  snow-laden rather than as symmetrical stacked cones.
* **Structures and life** — besides the snow-capped farmhouse, barn, lodge,
  windmill and silo there are four extra winter buildings: a log cabin on the
  frozen pond's shore, a woodshed in the snowfield, a roofed viewing gazebo by
  the ridge and a stone well in the cottage yard. The log cabin and the ridge
  gazebo are also part of the **summer** level (without snow, with the same
  warm lamps). Snow-banked foundations, warm
  lantern posts along the trail and by the pond, warm windows, and three low-poly
  reindeer standing in the snow complete the village feel. Falling snow wraps
  around the walker and sparkles rest on the drift; both are in `winterFx.js`.
  Yard dressing fills the snow around the cottages: woodpiles, barrels and crates
  by the cottage, lodge, cabin and shed, plus low frosted berry shrubs and small
  snow-laden fir saplings around the clearings.
* **Blowing snow and smoke** — a low translucent spindrift sheet follows the
  terrain and streams powder wisps downwind across the snow; soft chimney smoke
  rises from the lit houses (farmhouse, lodge, cabin and shed). Both respond to
  the current wind.
* **Winter sky** — its own five-key palette runs from late light through
  rose/apricot sunset to deep indigo starlight (the default). As it darkens,
  stars thicken, a faint milky-way haze and soft green/violet aurora ribbons
  come out. Stars are drawn from a 3D direction hash and the aurora terms are
  periodic in azimuth, so there is no meridian seam; `uAurora`, `uGalaxy`,
  `uStarDensity`, `uSunDisc` and `uSunBoost` are winter-tuned in `atmosphere.js`.
* **Winter sound** — `audio.js` branches on the level: wind through bare boughs,
  a continuous soft hush of falling snow, snow shuffle while walking, a
  noise-burst footstep (`snowStep`) on each step, a distant owl at dusk and a
  rare quiet bird. There are no crickets in winter.
* **Discovery notes** are rewritten for the season (the hollow is now the
  frozen pond), and the loader, pause-menu and HUD copy switch between field
  and snow.

Review helpers: `?start=1` enters straight away (used for screenshots),
`?nogui=1` hides the HUD, `?menu=vegetation` opens the pause menu on a tab, and
`x`, `z`, `yaw`, `pitch`, `phase` query params place the camera and set the
light keyframe.

Ideas that were discussed but left for later (tracks, boulders and stone walls,
a frozen creek, gusting snow dust, perched birds, low mist) are listed in
`../FUTURE_IDEAS.md`.

## Tuning it

* `atmosphere.js` — the `KEYS` array is the whole palette; edit a keyframe to
  change the mood (summer `SUMMER_KEYS` / winter `WINTER_KEYS`). The light is
  static — the pause-menu slider calls `setPhase()` to move through the keyframes.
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
| density slider (vegetation tab, 0–100) | summer 19k / 96k / 252k clump instances — 4.9M tris at the top; winter's dry grass is far lighter | **summer default 100 (2.6×, ~250k), winter default ×0.5 (slider 28)**; slide down if the open field drops frames |
| bloom on / off | 5 small blits | off for a flatter, more graphic look |

## Known rough edges

* The farm buildings are stylised low-poly geometry with vertex colours, not
  scanned or hand-painted textures.
* Winter trees, reindeer and the ice pond are the same stylised low-poly
  geometry; at very close range the forest is clearly made of merged cones and
  cylinders rather than individual boughs.
* Distant wheat is fake: past ~124 m you see terrain painted with the wheat
  colour and fog, not blades.
* Grass is regenerated on the main thread; teleporting far rebuilds ~400 chunks
  over a few frames (walking never notices).
