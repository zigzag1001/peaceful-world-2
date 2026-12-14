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
| World | Slow LOD fade | Chunks grow out of the ground and cross-dissolve when their detail level changes, so wheat never pops in. |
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

## Corrections made along the way

Fixes that keep the above behaving, recorded because each one changed how the
frame looked:

- a duplicated boot sequence built the wheat field twice, which read as a sudden brightness jump;
- the async loading-screen priming marked chunks as newborn, so with a long fade the field grew in after you entered instead of already being there;
- the resolution setting was ignored at startup until the control was touched;
- the internal debug handle could not reach the field, the flowers or the fireflies;
- the streaming queue accepted the same chunk over and over, so a chunk near a detail boundary was torn down and rebuilt dozens of times as you walked toward it;
- the nearest flower detail boundary sat close enough that flowers visibly re-seeded as you approached.
