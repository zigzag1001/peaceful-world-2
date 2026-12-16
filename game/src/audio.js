// Procedural evening ambience: wind, rustling grass, crickets, distant birds.
// Everything is synthesised in the browser — no audio files.
import { LEVEL, IS_WINTER } from './level.js';
import { track } from './analytics.js';

// Seconds of continuous rustling before the ear settles, and the fraction the
// rustle drops to once it has.
const RUSTLE_ADAPT_AFTER = 5;
const RUSTLE_ADAPT_TO = 0.5;

export class Ambience {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.windLevel = 0.4;
    this.speed = 0;
    this.dusk = 0;
    this.nextCricket = 0;
    this.nextBird = 0;
    this.nextOwl = 0;

    // everything here is live-editable from the audio tab in the pause menu
    this.params = {
      wind: 1.0,
      rustle: 1.0,
      cricket: 0.4,
      cricketRate: 1.0,
      cricketPitch: 1.0,
      bird: 1.0,
      snow: 1.0,
      owl: 0.9,
    };
    this.musicVolume = 0.35;
    this.FADE_IN = 4;
    this.FADE_OUT = 8;
    this.playlist = null;
    this.queue = 0;
    // walking through standing crop: the ear settles after a while, so the
    // rustle drops to RUSTLE_ADAPT_TO rather than staying at full volume
    this.rustleTime = 0;    // seconds of continuous rustling
    this.rustleAdapt = 1;   // current gain multiplier, 1 -> RUSTLE_ADAPT_TO
    this.misses = 0;
    this.musicEndsAt = 0;
    this.musicFading = false;
    this.musicStarted = false;
    this.musicSource = null;
    this.musicGain = null;
    this.musicBuffer = null;
    this.musicName = '';
  }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(ctx.destination);

    // backing music sits on its own gain so it can fade independently
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 1;
    this.musicBus.connect(this.master);

    // shared noise buffer
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        d[i] = last * 3.2 + white * 0.12;
      }
    }
    this.noiseBuffer = buf;

    // ---- wind: low body ----
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.6;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    // ---- rustle: high air over grass ----
    this.rustleFilter = ctx.createBiquadFilter();
    this.rustleFilter.type = 'highpass';
    this.rustleFilter.frequency.value = 2400;

    this.rustleGain = ctx.createGain();
    this.rustleGain.gain.value = 0.0;

    const rustleSrc = ctx.createBufferSource();
    rustleSrc.buffer = buf;
    rustleSrc.loop = true;
    rustleSrc.playbackRate.value = IS_WINTER ? 1.25 : 1.7;
    if (IS_WINTER) {
      // snow underfoot is a soft crunch, not a grassy hiss
      this.rustleFilter.type = 'bandpass';
      this.rustleFilter.frequency.value = 1500;
      this.rustleFilter.Q.value = 0.55;
    }
    rustleSrc.connect(this.rustleFilter).connect(this.rustleGain).connect(this.master);
    rustleSrc.start();

    // ---- falling snow: a barely-there airy hush, high above the wind ----
    if (IS_WINTER) {
      this.snowFilter = ctx.createBiquadFilter();
      this.snowFilter.type = 'highpass';
      this.snowFilter.frequency.value = 2600;
      this.snowFilter.Q.value = 0.35;
      this.snowLow = ctx.createBiquadFilter();
      this.snowLow.type = 'lowpass';
      this.snowLow.frequency.value = 7600;
      this.snowGain = ctx.createGain();
      this.snowGain.gain.value = 0.0;
      const snowSrc = ctx.createBufferSource();
      snowSrc.buffer = buf;
      snowSrc.loop = true;
      snowSrc.playbackRate.value = 1.3;
      snowSrc.connect(this.snowFilter).connect(this.snowLow).connect(this.snowGain).connect(this.master);
      snowSrc.start();
    }

    // fade in
    const now = ctx.currentTime;
    this.master.gain.setValueAtTime(0.0001, now);
    this.master.gain.exponentialRampToValueAtTime(0.75, now + 6);

    this.started = true;
    this.nextCricket = now + 0.6;
    this.nextBird = now + (IS_WINTER ? 16 : 8);
    this.nextOwl = now + 12;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(m ? 0.0001 : 0.75, now, 0.6);
  }

  // ------------------------------------------------------------ music bed
  // tracks.json is read once at startup, shuffled, then played through.
  // Each track fades in over FADE_IN and out over FADE_OUT before the next
  // one begins. No UI — add files to assets/audio/tracks/ and list them.
  async startMusic() {
    if (!this.ctx || this.musicStarted) return;
    this.musicStarted = true;
    try {
      const res = await fetch('assets/audio/tracks.json');
      const data = res.ok ? await res.json() : null;
      const list = (data && Array.isArray(data.tracks) ? data.tracks : [])
        .filter((t) => t && t.file);
      if (!list.length) return;
      this.playlist = this.shuffle(list.slice());
      this.queue = 0;
      await this.playNext();
    } catch (err) {
      console.warn('playlist load failed', err);
    }
  }

  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  async playNext() {
    if (!this.ctx || !this.playlist || !this.playlist.length) return;
    if (this.queue >= this.playlist.length) {
      this.playlist = this.shuffle(this.playlist);   // new order each pass
      this.queue = 0;
    }
    const entry = this.playlist[this.queue++];
    const buf = await this.decodeUrl(entry.file);
    if (!buf) {
      this.misses = (this.misses || 0) + 1;
      if (this.misses >= this.playlist.length) return;   // all missing
      return this.playNext();
    }
    this.misses = 0;
    this.playBuffer(buf, entry.name, entry.file);
  }

  _decode(data) {
    if (!this.ctx) return Promise.resolve(null);
    return new Promise((resolve) => {
      const fail = (err) => {
        console.warn('could not decode audio', err);
        resolve(null);
      };
      try {
        const p = this.ctx.decodeAudioData(data, resolve, fail);
        if (p && typeof p.then === 'function') p.then(resolve, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  async decodeUrl(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await this._decode(await res.arrayBuffer());
    } catch (err) {
      console.warn('music fetch failed', url, err);
      return null;
    }
  }

  playBuffer(buf, name, file = '') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = false;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, this.musicVolume), t + this.FADE_IN);
    src.connect(g).connect(this.musicBus);
    src.start(t);
    this.musicSource = src;
    this.musicGain = g;
    this.musicBuffer = buf;
    this.musicName = name || file || '';
    this.musicEndsAt = t + buf.duration;
    this.musicFading = false;
    this.playing = true;
    track('play-music-track', { track: this.musicName, file, season: LEVEL });
  }

  stopMusic(fade = this.FADE_OUT) {
    const src = this.musicSource, g = this.musicGain;
    this.musicSource = null;
    this.musicGain = null;
    this.playing = false;
    if (!src || !this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      if (g) {
        // hold whatever the gain is at now, then fade that to silence
        if (g.gain.cancelAndHoldAtTime) {
          g.gain.cancelAndHoldAtTime(t);
        } else {
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
        }
        g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      }
      src.stop(t + fade + 0.05);
    } catch { /* already stopped */ }
  }

  setMusicVolume(v) {
    this.musicVolume = v;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(Math.max(0.0001, v), this.ctx.currentTime, 0.15);
    }
  }

  // soft two-tone bell for discoveries
  chime(root = 660, gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [1, 1.5, 2.25].forEach((mul, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = root * mul;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gain / (i + 1.4), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6 + i * 0.4);
      o.connect(g).connect(this.master);
      o.start(now);
      o.stop(now + 3.2);
    });
  }

  cricket(pan, freq, pulses) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 0.055 * this.params.cricket;
    if (p) { p.pan.value = pan; out.connect(p).connect(this.master); }
    else out.connect(this.master);

    for (let i = 0; i < pulses; i++) {
      const t = now + i * (0.055 + Math.random() * 0.02);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * this.params.cricketPitch, t);
      o.frequency.linearRampToValueAtTime(freq * this.params.cricketPitch * 1.03, t + 0.03);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1.0, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.06);
    }
    setTimeout(() => out.disconnect(), 900);
  }

  bird(gainScale = 1) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 0.03 * this.params.bird * gainScale;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan).connect(this.master); }
    else out.connect(this.master);
    const notes = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < notes; i++) {
      const t = now + i * 0.16;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      const f = 1800 + Math.random() * 900;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.05);
      o.frequency.exponentialRampToValueAtTime(f * 0.9, t + 0.13);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.22);
    }
    setTimeout(() => out.disconnect(), 1600);
  }

  // a distant owl at twilight: two soft falling notes
  owl() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 0.035 * (this.params.owl ?? 0.9);
    if (pan) {
      pan.pan.value = Math.random() * 1.2 - 0.6;
      out.connect(pan).connect(this.master);
    } else out.connect(this.master);
    const base = 285 + Math.random() * 55;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.44;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (i ? 0.94 : 1.0), t);
      o.frequency.linearRampToValueAtTime(base * (i ? 0.87 : 0.92), t + 0.28);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(i ? 0.58 : 1.0, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.5);
    }
    setTimeout(() => out.disconnect(), 2200);
  }

  // a single footstep pressing into snow; called by the walker on each step
  snowStep(speed = 1) {
    if (!this.ctx || !this.started) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const level = 0.030 * Math.min(1.6, 0.65 + speed * 0.35) * this.params.rustle;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.35 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150 + Math.random() * 500;
    bp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(level, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(bp).connect(lp).connect(g);
    if (pan) {
      pan.pan.value = (Math.random() - 0.5) * 0.34;
      g.connect(pan).connect(this.master);
    } else g.connect(this.master);
    src.start(now, Math.random() * 3);
    src.stop(now + 0.24);
  }

  update(dt, { wind, speed, dusk, grass = 1 }) {
    if (!this.started) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const w = Math.max(0, wind);
    // only rustle where there is actually standing crop underfoot
    const steps = Math.min(speed, 2) * 0.045 * grass;

    // the ear settles after a few seconds of continuous rustling: keep the
    // first RUSTLE_ADAPT_AFTER seconds at full volume, then ease to
    // RUSTLE_ADAPT_TO. Standing still lets it recover, so the next walk starts
    // at full volume again.
    const rustling = speed > 0.5 && grass > 0.12;
    this.rustleTime = rustling ? this.rustleTime + dt : Math.max(0, this.rustleTime - dt * 2);
    const target = this.rustleTime > RUSTLE_ADAPT_AFTER ? RUSTLE_ADAPT_TO : 1;
    this.rustleAdapt += (target - this.rustleAdapt) * Math.min(1, dt * 1.8);

    if (IS_WINTER) {
      // softer, rounder wind through bare boughs
      this.windFilter.frequency.setTargetAtTime(320 + w * 780, now, 0.35);
      this.windGain.gain.setTargetAtTime((0.050 + w * 0.065) * this.params.wind, now, 0.6);
      // snow underfoot: shuffle while walking plus a step burst from snowStep()
      this.rustleGain.gain.setTargetAtTime(
        (0.003 + w * 0.016 + steps * 0.9) * this.params.rustle * this.rustleAdapt, now, 0.25);

      // the hush of falling snow: slow breathing high air, always present
      if (this.snowGain) {
        const hush = (0.0045 + w * 0.0085) * this.params.snow;
        this.snowGain.gain.setTargetAtTime(Math.max(0, hush), now, 0.9);
      }

      // no crickets in winter — an owl at dusk, and a rare, distant bird
      if (now > this.nextOwl && dusk > 0.12) {
        this.owl();
        this.nextOwl = now + 24 + Math.random() * 36;
      } else if (now > this.nextOwl) {
        this.nextOwl = now + 6;
      }
      if (now > this.nextBird) {
        this.bird(0.55);
        this.nextBird = now + 28 + Math.random() * 40;
      }
    } else {
      this.windFilter.frequency.setTargetAtTime(280 + w * 900, now, 0.35);
      this.windGain.gain.setTargetAtTime((0.055 + w * 0.075) * this.params.wind, now, 0.6);
      this.rustleGain.gain.setTargetAtTime(
        (0.004 + w * 0.020 + steps) * this.params.rustle * this.rustleAdapt, now, 0.25);

      if (now > this.nextCricket) {
        const burst = 1 + (Math.random() * 3 | 0);
        for (let i = 0; i < burst; i++) {
          this.cricket(
            Math.random() * 1.7 - 0.85,
            4100 + Math.random() * 1400,
            2 + (Math.random() * 3 | 0),
          );
        }
        this.nextCricket = now + (0.45 + Math.random() * 1.6) / Math.max(0.05, this.params.cricketRate);
      }
      if (now > this.nextBird) {
        this.bird();
        this.nextBird = now + 14 + Math.random() * 26;
      }
    }

    // music bed: fade the tail of each track out, then move to the next one
    if (this.musicEndsAt) {
      const rem = this.musicEndsAt - now;
      if (rem <= this.FADE_OUT && !this.musicFading) {
        this.musicFading = true;
        this.stopMusic(this.FADE_OUT);
      } else if (rem <= 0.05) {
        this.musicEndsAt = 0;
        this.musicFading = false;
        this.playNext();
      }
    }
  }
}
