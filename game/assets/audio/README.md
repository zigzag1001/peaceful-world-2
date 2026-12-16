# Backing music

The soundscape — wind, grass rustle, crickets, distant birds (and in the winter
level wind in bare boughs, falling-snow hush, snow crunch and a distant owl) — is
synthesised in `src/audio.js` and needs no files. This folder is only for backing
tracks.

## Adding a track

1. Drop the file into `assets/audio/tracks/`.
2. List it in `tracks.json`:

```json
{
  "tracks": [
    { "name": "field bed", "file": "assets/audio/tracks/output.opus" },
    { "name": "long light", "file": "assets/audio/tracks/long-light.ogg" }
  ]
}
```

`name` is how the track is identified in analytics; `file` is the path that is
loaded. `.mp3`, `.ogg`, `.opus`, `.wav` and `.m4a` all decode.

## What happens then

- `tracks.json` is fetched **once, at startup**, the first time you enter the field.
- The list is **shuffled**, then played through in that order.
- Each track **fades in** over 4 s and **fades out** over its last 8 s, so it
  reaches silence exactly as it ends — no cut, no click. The next one then fades in.
- When the list runs out it is **reshuffled** and played again, so you never hear
  the same order twice.
- A file that fails to load or decode is skipped silently; if every entry fails,
  music stays off and the field is left to the wind.
- Every time a track actually starts playing, the game sends an Umami
  `play-music-track` event carrying its `track` name, `file` and `season`. The
  event repeats for each track in every pass through the playlist; skipped
  files never reach playback, so they don't send one.

Nothing loops a single track by design — one track repeating for an hour gets
tiresome, so the whole list cycles instead.

## Tuning it

In `src/audio.js`, class `Ambience`:

| field | meaning |
|---|---|
| `this.musicVolume = 0.35` | playing level (0-1) |
| `this.FADE_IN = 4` | seconds to reach full level |
| `this.FADE_OUT = 8` | seconds of fade at the end of each track |

The fade-out starts when `duration - FADE_OUT` seconds remain, so keep `FADE_OUT`
comfortably under the length of your shortest track.

## Tweaking the ambience itself

There is no in-game audio panel; these are code values.

`this.params` in the `Ambience` constructor:

```js
this.params = {
  wind: 1.0,          // noise bed level
  rustle: 1.0,        // grass movement underfoot
  cricket: 0.4,       // chirp burst level
  cricketRate: 1.0,   // how often bursts fire (0 = off, 2.5 = busy)
  cricketPitch: 1.0,  // 0.5 = deep wood-cricket, 2 = high tree-cricket
  bird: 1.0,          // distant calls
};
```

For the character of a sound rather than its mix, edit the voice itself:

- `cricket(pan, freq, pulses)` — short sine bursts. `out.gain.value = 0.055 * params.cricket`
  is the body, `pulses` of 1 gives a single tick instead of a trill, and the 3 %
  upward glide per burst is what makes it read as an insect. `o.type = 'sine'`
  → try `'triangle'` for something harsher.
- `bird()` — a 2-4 note triangle sweep at 1800-2700 Hz.
- Wind is filtered noise: `windFilter.frequency` (lowpass, opens with the gusts)
  feeding `windGain`.
- Rustle is the same noise through a 2400 Hz highpass, gain driven by walk speed
  *and* by how much standing crop is underfoot — so it goes quiet on the path.
