# Peaceful World

A quiet first-person browser game about walking through a wheat field at sunset, with a snowy winter level to explore. It is built with three.js and has no build step.

<img width="1000" height="563" alt="image" src="https://github.com/user-attachments/assets/3e3c1e26-690b-40e3-af40-40dc422b7fce" />


## Run it

Serve the game folder with any static web server, then open the address in a modern browser:

```bash
cd game
python -m http.server 8088
```

Open <http://127.0.0.1:8088/> for summer, or <http://127.0.0.1:8088/?level=winter> for winter.

Opening `game/index.html` directly will not work because the browser needs HTTP to load the JavaScript modules and assets.

## Controls

| Input | Action |
|---|---|
| `W A S D` or arrows | Walk |
| Mouse | Look around |
| `Shift` | Run |
| `C` | Walk slowly |
| `P` | Change the paint filter |
| `M` | Toggle sound |
| `R` | Wander somewhere else |
| `H` | Hide or show the hints |
| `Esc` | Open or close the pause menu |

## More

The pause menu contains settings for vegetation, lighting, sound, graphics, LOD transitions and the season.

For a full feature tour and implementation notes, see [game/README.md](game/README.md). Recent changes are recorded in [change_history.md](change_history.md).
