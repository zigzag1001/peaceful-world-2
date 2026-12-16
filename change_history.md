# Change history

A running record of what this project contains, described by capability rather
than by setting. Newest work sits under **Since the first commit**; the features
the project was built with are under **Initial build**.

## Initial build

Everything below predates version control: the game was written first, then
committed as the baseline.

| Area | Feature | What it does |
|---|---|---|
| World | Streaming wheat sea | Instanced wheat clumps stream in around the player in chunks, with coarser detail further out. |
| World | Footpath | A worn, rutted track that wanders from the spawn point past the cottage and out to the windmill. |
| World | Verge life | Shorter wheat, grass tufts and flower drifts crowding the edges of the path. |
| World | Rolling hills | Procedural terrain with baked, tiling ground detail under the field. |
| World | Procedural trees | Trees grown from tapered, leaning trunks with layered, rim-lit canopies. |
| World | Houses | Farm buildings modelled from reference photos with TRELLIS.2 image-to-3D. |
| World | Farm props | A windmill, a silo, fences, a bench and hay bales. |
| World | Fireflies | Warm drifting lights that come out after dusk, with paler motes across the field. |
| World | Birds | Distant flocks of wing-only birds that cross the sky at long, irregular intervals. |
| World | Places to find | Landmarks that leave a short written note in the HUD when you walk into them. |
| Look | Painterly post-process | A brush-stroke filter that softens the frame, with two gentler settings. |
| Look | Sunset light | A keyframed dusk palette held still — the sky does not drift on its own. |
| Look | Sky | Gradient, drifting clouds and cirrus, mountain silhouettes, sun glow, and stars that appear as it darkens. |
| Player | Walking | First-person look and movement with head bob, terrain following, run/slow-walk and collision with props. |
| Player | Wandering | A random teleport to somewhere else out in the field. |
| Sound | Procedural ambience | Wind, rustling wheat, crickets, distant birds and chimes synthesised live, reacting to weather, your speed and the hour. |
| Sound | Music bed | A shuffled backing soundtrack read from a manifest file, faded in and out between tracks. |
| Interface | Pause menu | Three tabs covering controls, how the field feels, and graphics. |
| Interface | HUD | Movement hints and the time of day, with optional frame-rate and coordinate readouts. |

## Since the first commit

| Area | Feature | What it does |
|---|---|---|
| Look | Loading screen | The spawn view itself, blurred behind the title and progress bar. |
| Look | Pixel type | A blackletter pixel face carrying every piece of UI text. |
| World | Slow LOD fade | Chunks cross-fade by opacity when their detail level changes, so wheat never pops in. |
| World | Fireflies, retuned | More of them, larger and brighter, so the hollow reads as a drift of lights rather than a few stray sparks. |
| World | Windmill placed | The windmill stands beside the footpath instead of on top of it. |
| Look | Round stars | The night sky draws points instead of stretched dashes, and stays round when you look straight up. |
| Look | Sharper default image | The game opens at a higher render resolution. |
| Interface | Short-window fix | The discovery note no longer covers the movement hints on small windows. |
| Debug | LOD visualisation | A settings toggle paints each streaming chunk by its level of detail, draws the chunk grid, and reports ring counts in the HUD. |
| World | Painted farm buildings | Replaced the fantasy tree-stump GLB houses with procedural cream farmhouse, red barn and timber lodge buildings, with porches, barn doors, cupolas, lit windows and cleared farmyards. |
| Look | Layered horizon and sunset | Added rolling outer hills, two layered mountain ranges in the sky shader, stronger warm cloud rims / light shafts, and moved the default light to a low visible sunset (2° sun). |
| World | Fuller trees and meadows | Trees now use many smaller, smoothly shaded canopy lobes; wildflower drifts are roughly half again as numerous and larger, with guaranteed colour drifts near the spawn path. |
| Look | Loading image refreshed | Re-shot `assets/ui/loading.jpg` from the updated spawn view. |
| Level | Winter level | A second level, opened with `?level=winter` (loader link or pause-menu season switch), sets the same valley in winter: snow terrain and snow-packed trail, frosted forest, frozen pond, snow-capped buildings and lanterns. |
| World | Snowy winter world | Frosted spruces, white birches and bare winter trees (merged into a forest and a distant tree-line ring), snow banks, dry sedge and pale frost blooms streaming in the LOD fields, three reindeer, a frozen pond in the winter hollow, and a snow-covered loading-screen still. |
| Look | Winter twilight sky and air | Winter palette from late light to indigo dusk with heavier stars, milky-way haze, soft aurora ribbons, a larger winter sun disc, falling snow around the walker and sun-caught snow sparkles. |
| Sound | Winter ambience | Wind through bare boughs, soft falling-snow hush, snow shuffle and per-step snow crunch, a distant owl and rare quiet bird — no crickets. |
| Interface | Season controls | Loader link and pause-menu season switch between summer and winter; winter copy for the loader, HUD, discoveries and settings (the wheat slider becomes grass). |
| Look | Starlight default and seamless sky | Winter now opens in starlight (aurora and stars) instead of sunset; stars come from a 3D direction hash and aurora terms are periodic in azimuth, removing the visible meridian seam in the skybox. |
| World | Forest clearing filled in | The winter scatter is denser and biased toward the near and middle distance, the distant tree ring is thicker, and four extra structures — a log cabin on the pond shore, a woodshed, a ridge gazebo and a stone well — join the farm buildings, each with snow banks and cleared ground. |
| Interface | Vegetation and snow options | New **vegetation** tab with density, height, hue, saturation, blooms and reset; the **the snow** tab gains falling-snow amount, size, speed, sparkles and sound-hush controls, each scalable up to 500 % (5× the 100 % default). |
| Interface | Winter option defaults | Winter now opens with falling snow at amount 500 %, size 500 % and speed 70 %; winter grass density defaults to ×0.5 and vegetation saturation to 0 % (summer keeps its 100 % saturation). |
| World | Summer log cabin and gazebo | The log cabin and the roofed viewing gazebo are now part of the summer level too, with cleared yards, colliders, warm lamps and tree/meadow clearance. |
| Look | Fluffier winter snow | Winter snow gets soft powder billows in the terrain heightfield, a puffier snow albedo/normal texture, brighter rounded snow banks made from clustered puffs, many more scattered drifts, and snow settled in low uneven ridges on fence rails and small lumpy caps on fence posts. |
| Look | Fluffier, asymmetric winter spruces | Spruces are rebuilt from irregular leaning tiers: closed dark-green bough cones under scalloped snow caps, plus low-poly snow clusters along the rims, over the caps and on protruding bough tips for a fuller, softer, less symmetrical silhouette with dark branch fringes between snow layers. |
| World | Wind-swept sedge drifts | A new streaming field of tall reed/sedge plumes grows around the cleared yards, trail edges and open drifts, bows further in the wind than the wheat, and follows the grass density slider. |
| World | Dressed winter yards | Woodpiles, barrels and crates now sit beside the cottage, lodge, pond cabin and woodshed; frosted berry shrubs and small snow-laden fir saplings fill the edges of the clearings and open snow. |
| Look | Spindrift and chimney smoke | A terrain-hugging translucent sheet streams low snow wisps downwind across the fields, and soft smoke drifts from the lit house chimneys, both driven by the current wind. |
| Docs | Future feature ideas | Remaining winter ideas (tracks, boulders and stone walls, frozen creek, gusting dust, perched birds, low mist) are saved in `FUTURE_IDEAS.md`. |
| Look | Blowing-snow tuning | The low spindrift sheet runs at a fixed 29 % amount and 40 % speed (size 100 %); its settings UI is not shown. |
| Analytics | Umami event tracking | Umami pageviews cover both seasons, and custom events record entering the game, switching seasons, discovering landmarks and completing the set, wandering, changing the paint filter or sound, resetting vegetation and calling a bird flock. Each backing-music track that starts playing sends its own `play-music-track` event. An optional `?ref=` or `?utm_source=` argument on the shared link is carried across season switches and attached to every event as `ref` for link-source attribution. Tracking is best-effort and never blocks or breaks play. |
| World | Opacity LOD blend | Streaming vegetation now hands over between detail levels with an opacity blend (five seconds by default), while the old rise-and-sink animation remains available as **rise / fall** under the graphics settings. Already-running handovers keep their original style when the setting changes. |
| Interface | LOD transition time | A **lod time** slider under the graphics settings sets how long LOD handovers take, from 0.1 to 10 seconds (5.0 seconds by default). Each arrival and departure keeps the duration it began with when the slider moves. |

## Corrections made along the way

Fixes that keep the above behaving, recorded because each one changed how the
frame looked:

- a duplicated boot sequence built the wheat field twice, which read as a sudden brightness jump;
- the async loading-screen priming marked chunks as newborn, so with a long fade the field grew in after you entered instead of already being there;
- the resolution setting was ignored at startup until the control was touched;
- the internal debug handle could not reach the field, the flowers or the fireflies;
- the streaming queue accepted the same chunk over and over, so a chunk near a detail boundary was torn down and rebuilt dozens of times as you walked toward it;
- the nearest flower detail boundary sat close enough that flowers visibly re-seeded as you approached.
- the skybox seam came from non-periodic azimuth terms in the aurora and the old star grid's `atan` branch cut; stars now use a 3D direction hash and aurora terms are periodic;
- the frozen pond's triangle fan was wound downward, so the ice was back-face culled until its winding was reversed.
- outgoing streaming chunks were cut off when their centre left the outer ring even though a near corner could still be visible; they now finish as dying chunks, fading or sinking out like a rebuilt chunk;
- changing the LOD handover style used to reshape transitions already in flight, and teleport priming left old-location chunks in the scene as stale ghosts; handover style now travels with each mesh, and teleporting clears the old field completely.
- an opacity-fading chunk kept writing depth all the way to zero and was drawn before the incoming chunk, leaving a dark shadow over the new LOD until the old mesh was removed; fading layers are now drawn strongest first so the clearer surface leads and the weaker one only overlays where it is nearer.
