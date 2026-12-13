// Peaceful World — an evening in the wheat.
import * as THREE from 'three';
import { Sky } from './sky.js';
import { Atmosphere } from './atmosphere.js';
import { buildWorld } from './worldScene.js';
import { createWheatField, createFlowerField } from './field.js';
import { Fireflies } from './fireflies.js';
import { BirdFlocks } from './birds.js';
import { PainterlyPost } from './post.js';
import { Walker } from './player.js';
import { Ambience } from './audio.js';
import { createVergeFields, createFieldFlowers, createRoadsideWheat } from './verge.js';
import { LANDMARKS, terrainHeight, wheatDensity, pathDistance } from './world.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const loader = $('loader');
const enterBtn = $('enter');
const bar = $('bar').firstElementChild;
const statusEl = $('status');
const noteEl = $('note');
const clockEl = $('clock');
const foundEl = $('found');
const hintEl = $('hint');
const pauseEl = $('pause');
const crosshair = $('crosshair');

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setClearColor(0x2b3a68, 1);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.08, 3200);

const sky = new Sky();
scene.add(sky.mesh);

const atmosphere = new Atmosphere(scene, renderer);
const post = new PainterlyPost(renderer);

const baseScale = () => Math.min(window.devicePixelRatio || 1, 1.6);
let resMode = '0.75';       // 'auto' | '1' | '0.75' | '0.5'
let autoScale = 1;
// must start on the selected mode, not a hardcoded 0.5 — boot called resize()
// before anything touched applyResMode(), so the default was ignored
let renderScale = baseScale() * (resMode === 'auto' ? 1 : parseFloat(resMode));

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const rw = Math.max(1, Math.floor(w * renderScale));
  const rh = Math.max(1, Math.floor(h * renderScale));
  renderer.setSize(rw, rh, false);
  post.setSize(rw, rh);
}

function applyResMode() {
  renderScale = baseScale() * (resMode === 'auto' ? autoScale : parseFloat(resMode));
  resize();
}
window.addEventListener('resize', () => { resize(); });

// ---------------------------------------------------------------- world
const walker = new Walker(camera, renderer.domElement);
const audio = new Ambience();
let wheat, flowers, fireflies, birds, world;
let fieldList = [];
let lastCrop = 1;
let showFps = false;
let showCoords = false;
let lodDebug = false;
let lastTick = performance.now();
let fpsSmooth = 60;
let debugAcc = 0;
let time = 0;

const SPOTS = [
  { key: 'tree', text: 'Someone sat here a long while ago. The boards are still warm.' },
  { key: 'cottage', text: 'The cottage keeps a lamp lit for no one in particular.' },
  { key: 'hall', text: 'Rain has been patient with these stones.' },
  { key: 'lodge', text: 'The house grew here, the way the trees did.' },
  { key: 'windmill', text: 'The wheel turns even when no one is watching.' },
  { key: 'silo', text: 'The paint peels in the shape of one long summer.' },
  { key: 'hollow', text: 'The fireflies gather here at dusk, as if the field were breathing.' },
  { key: 'ridge', text: 'From here you can see the whole valley letting go of the light.' },
];
const found = new Set();
let noteTimer = 0;

function showNote(text, hold = 7.5) {
  noteEl.textContent = text;
  noteEl.classList.add('show');
  noteTimer = hold;
}

function checkSpots() {
  for (const s of SPOTS) {
    if (found.has(s.key)) continue;
    const l = LANDMARKS[s.key];
    if (!l) continue;
    const d = Math.hypot(walker.position.x - l.x, walker.position.z - l.z);
    if (d < (s.key === 'ridge' ? 26 : 15)) {
      found.add(s.key);
      showNote(s.text, 9);
      audio.chime(s.key === 'hollow' ? 784 : 660);
      foundEl.textContent = `${found.size} / ${SPOTS.length} found`;
    }
  }
}

function primeAsync(field, px, pz, onProgress) {
  return new Promise((resolve) => {
    field.scan(px, pz);
    const total = field.queue.length || 1;
    const step = () => {
      field.drainQueue(45, true);   // mature: already grown when we start
      onProgress && onProgress(Math.min(1, 1 - field.queue.length / total));
      if (field.queue.length) setTimeout(step, 0);
      else resolve();
    };
    step();
  });
}

async function boot() {
  resize();
  statusEl.textContent = 'shaping the hills';
  world = await buildWorld(scene, (f) => {
    bar.style.width = `${Math.round(f * 42)}%`;
  });
  walker.colliders = world.colliders;
  walker.place(6, 42);
  walker.yaw = walker.targetYaw = -0.09;
  walker.pitch = walker.targetPitch = 0.02;

  statusEl.textContent = 'sowing the wheat';
  wheat = createWheatField(scene);
  flowers = createFlowerField(scene);
  fieldList = [wheat, flowers, ...createVergeFields(scene), createRoadsideWheat(scene), createFieldFlowers(scene)];
  // build the field at the default wheat amount straight away, before priming
  {
    const wt = wheatTuning(wheatValue);
    wheat.setDetail(wt.spacing, wt.radius, false);
  }
  await primeAsync(wheat, walker.position.x, walker.position.z, (p) => {
    bar.style.width = `${42 + Math.round(p * 44)}%`;
  });
  await primeAsync(flowers, walker.position.x, walker.position.z, (p) => {
    bar.style.width = `${86 + Math.round(p * 10)}%`;
  });

  statusEl.textContent = 'waiting for the fireflies';
  fireflies = new Fireflies(scene);
  statusEl.textContent = 'letting the birds out';
  birds = new BirdFlocks(scene);

  bar.style.width = '100%';
  statusEl.textContent = 'ready when you are';
  enterBtn.classList.add('show');

  // first frame behind the loading screen
  atmosphere.update(0.016, { sky, post, fields: fieldList });
  fireflies.update(0, 0, 0);
  sky.mesh.position.copy(camera.position);
  walker.update(0.016);
  post.render(scene, camera, 0);
}

// ---------------------------------------------------------------- input
let started = false;
let paused = false;
let lastLockChange = 0;

function begin() {
  if (started) return;
  started = true;
  loader.classList.add('hidden');
  setTimeout(() => { loader.style.display = 'none'; }, 1500);
  audio.start();
  audio.resume();
  audio.startMusic();
  setPaused(false);
  crosshair.classList.add('show');
  setTimeout(() => hintEl.classList.add('dim'), 14000);
}

function setPaused(p) {
  paused = p;
  pauseEl.classList.toggle('show', p);
  crosshair.classList.toggle('show', !p && started);
  walker.enabled = started && !p;
  if (p) {
    walker.keys.clear();
    walker.velocity.set(0, 0, 0);
    openPauseUI();
  } else if (appliedWheat !== wheatValue) {
    applyWheat();
    if (document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.();
  } else if (document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
}

// ---------------------------------------------------------------- paint
const PAINT_STEPS = [
  { p: 0.9, r: 1.9, label: 'painterly' },
  { p: 0.5, r: 1.3, label: 'soft' },
  { p: 0.0, r: 0.0, label: 'clear' },
];
let paintStep = 0;

function applyPaint(i) {
  const n = PAINT_STEPS.length;
  paintStep = ((i % n) + n) % n;
  const s = PAINT_STEPS[paintStep];
  post.compMat.uniforms.uPaint.value = s.p;
  post.compMat.uniforms.uRadius.value = s.r;
  markSeg($('setPaint'), s.label);
}
applyPaint(0);   // painterly by default

// ---------------------------------------------------------------- pause UI
const paintSeg = $('setPaint');
const soundSeg = $('setSound');
const viewSeg = $('setView');
const aaSeg = $('setAA');
const resSeg = $('setRes');
const wheatSlider = $('setWheat');
const wheatLabel = $('wheatLabel');
const bloomSeg = $('setBloom');
const lightSlider = $('setLight');
const lookSlider = $('setLook');
const lightLabel = $('lightLabel');
const lookLabel = $('lookLabel');

function markSeg(seg, value) {
  for (const b of seg.querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.v === value);
  }
}

function lightName() {
  const el = atmosphere.elevation;
  if (el > 8) return 'golden hour';
  if (el > 2) return 'late sun';
  if (el > -1) return 'sunset';
  if (el > -6) return 'blue hour';
  return 'dusk';
}

function openPauseUI() {
  markSeg(paintSeg, PAINT_STEPS[paintStep].label);
  markSeg(soundSeg, audio.muted ? 'off' : 'on');
  markSeg(viewSeg, document.fullscreenElement ? 'full' : 'window');
  markSeg(resSeg, resMode);
  markSeg(aaSeg, String(post.samples));
  markSeg(fpsSeg, showFps ? 'on' : 'off');
  markSeg(coordsSeg, showCoords ? 'on' : 'off');
  wheatSlider.value = wheatValue;
  wheatLabel.textContent = wheatText(wheatTuning(wheatValue));
  markSeg(bloomSeg, post.compMat.uniforms.uBloom.value > 0.01 ? 'on' : 'off');
  lightSlider.value = Math.round(THREE.MathUtils.clamp(atmosphere.time, 0, 1) * 1000);
  lightLabel.textContent = lightName();
  lookSlider.value = Math.round((walker.lookSpeed || 1) * 100);
  lookLabel.textContent = `${(walker.lookSpeed || 1).toFixed(1)}x`;
}

paintSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  applyPaint(PAINT_STEPS.findIndex((s) => s.label === b.dataset.v));
});

soundSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  audio.setMuted(b.dataset.v === 'off');
  markSeg(soundSeg, audio.muted ? 'off' : 'on');
});

viewSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.v === 'full') document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
  setTimeout(() => markSeg(viewSeg, document.fullscreenElement ? 'full' : 'window'), 300);
});

lightSlider.addEventListener('input', () => {
  atmosphere.setPhase(lightSlider.value / 1000);
  lightLabel.textContent = lightName();
});

lookSlider.addEventListener('input', () => {
  walker.lookSpeed = lookSlider.value / 100;
  lookLabel.textContent = `${walker.lookSpeed.toFixed(1)}x`;
});

// wheat slider: 50 = the baseline field, 0 = sparse, 100 = ~2.6x the clumps
let wheatValue = 100;
let appliedWheat = 100;

function wheatTuning(v) {
  const t = v / 100;
  const spacing = t <= 0.5
    ? Math.pow(2.2, (0.5 - t) * 2)      // 1.0 -> 2.2 (sparser)
    : Math.pow(0.62, (t - 0.5) * 2);    // 1.0 -> 0.62 (denser)
  const radius = t < 0.5 ? 124 - (0.5 - t) * 76 : 124;
  return { spacing, radius, mult: 1 / (spacing * spacing) };
}

const wheatText = (t) => `x${t.mult.toFixed(1)}`;

function applyWheat() {
  const t = wheatTuning(wheatValue);
  wheat.setDetail(t.spacing, t.radius);
  wheatLabel.textContent = wheatText(t);
  appliedWheat = wheatValue;
}

// live number while dragging; one rebuild when the slider is released
wheatSlider.addEventListener('input', () => {
  wheatValue = parseInt(wheatSlider.value, 10);
  wheatLabel.textContent = wheatText(wheatTuning(wheatValue));
});
wheatSlider.addEventListener('change', applyWheat);

aaSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const want = parseInt(b.dataset.v, 10);
  const max = renderer.capabilities.maxSamples || 4;
  const n = Math.min(want, max);
  post.setSamples(n);
  markSeg(aaSeg, String(n));
});

resSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  resMode = b.dataset.v;
  autoScale = 1;
  applyResMode();
  markSeg(resSeg, resMode);
});

bloomSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const on = b.dataset.v === 'on';
  post.compMat.uniforms.uBloom.value = on ? 0.30 : 0.0;
  markSeg(bloomSeg, on ? 'on' : 'off');
});

// send a flock on demand
$('birdNow').addEventListener('click', () => {
  birds.clear();
  birds.spawn();
});

// ---------------------------------------------------------------- readouts
const fpsSeg = $('setFps');
const coordsSeg = $('setCoords');
const lodSeg = $('setLod');
const debugEl = $('debug');
const fpsOutEl = $('fpsOut');
const coordOutEl = $('coordOut');
const lodOutEl = $('lodOut');

fpsSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  showFps = b.dataset.v === 'on';
  markSeg(fpsSeg, showFps ? 'on' : 'off');
  refreshDebug();
});

coordsSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  showCoords = b.dataset.v === 'on';
  markSeg(coordsSeg, showCoords ? 'on' : 'off');
  refreshDebug();
});

lodSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  lodDebug = b.dataset.v === 'on';
  markSeg(lodSeg, lodDebug ? 'on' : 'off');
  for (const f of fieldList) if (f) f.debugLod = lodDebug;
  refreshDebug();
});

/** one line of ring counts per streaming field, for the debug HUD */
function lodCounts() {
  const parts = [];
  for (const [name, f] of [['wheat', wheat], ['flowers', flowers]]) {
    if (!f) continue;
    const c = [0, 0, 0];
    for (const [, ch] of f.chunks) if (ch.lod >= 0 && ch.lod < 3) c[ch.lod]++;
    parts.push(`${name} ${c.join('/')} q${f.queue.length} d${f.dying.length}`);
  }
  return parts.join('   ');
}

function refreshDebug() {
  debugEl.style.display = (showFps || showCoords || lodDebug) ? 'block' : 'none';
  if (!showFps) fpsOutEl.textContent = '';
  if (!showCoords) coordOutEl.textContent = '';
  if (!lodDebug) lodOutEl.textContent = '';
}
refreshDebug();

for (const tab of document.querySelectorAll('#tabs button')) {
  tab.addEventListener('click', () => {
    for (const t of document.querySelectorAll('#tabs button')) t.classList.toggle('on', t === tab);
    for (const b of document.querySelectorAll('.tabbody')) {
      b.hidden = b.dataset.body !== tab.dataset.tab;
    }
  });
}

$('resume').addEventListener('click', () => setPaused(false));
pauseEl.addEventListener('click', (e) => { if (e.target === pauseEl) setPaused(false); });

enterBtn.addEventListener('click', begin);
renderer.domElement.addEventListener('click', () => {
  if (started && !paused && !document.pointerLockElement) renderer.domElement.requestPointerLock?.();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    // closing is unconditional: the browser exits pointer lock on Escape, which
    // fires pointerlockchange just before this, so the timing guard below only
    // applies to opening (otherwise the menu could never be closed with Esc)
    if (paused) { setPaused(false); return; }
    // the browser also exits pointer lock on Escape; don't fight it
    if (performance.now() - lastLockChange < 350) return;
    if (started) setPaused(true);
    return;
  }
  if (e.code === 'KeyP') {
    applyPaint(paintStep + 1);
    showNote(`paint / ${PAINT_STEPS[paintStep].label}`, 2.4);
  }
  if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    showNote(audio.muted ? 'sound / off' : 'sound / on', 2.0);
  }
  if (e.code === 'KeyR' && started && !paused) randomTeleport();
  if (e.code === 'KeyH') hintEl.classList.toggle('dim');
});

// R: drop the walker somewhere else in the field and rebuild around them
function randomTeleport() {
  let x = 8, z = -4;
  for (let attempt = 0; attempt < 30; attempt++) {
    const a = Math.random() * Math.PI * 2;
    const r = 24 + Math.sqrt(Math.random()) * 118;
    x = Math.cos(a) * r;
    z = Math.sin(a) * r;
    let ok = true;
    for (const c of walker.colliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.r + 5) { ok = false; break; }
    }
    if (ok) break;
  }
  walker.place(x, z);
  walker.velocity.set(0, 0, 0);
  walker.yaw = walker.targetYaw = Math.random() * Math.PI * 2;
  walker.pitch = walker.targetPitch = 0.02;
  wheat.prime(x, z);
  flowers.prime(x, z);
  showNote('somewhere else', 2.2);
}

document.addEventListener('pointerlockchange', () => {
  lastLockChange = performance.now();
  const locked = !!document.pointerLockElement;
  if (started && !locked && !paused) setPaused(true);
});

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let fpsAcc = 0, fpsN = 0, lastAdjust = 0;

function tick(dt) {
  time += dt;

  atmosphere.update(dt, { sky, post, fields: fieldList });
  sky.update(dt, time);

  for (const f of fieldList) f.update(dt, time, walker.position, walker.speed);
  walker.update(dt);

  const dusk = THREE.MathUtils.smoothstep(8 - atmosphere.elevation, 0, 10);
  fireflies.update(dt, time, dusk, { height: renderer.domElement.height, fov: camera.fov });
  birds.update(dt);

  // warm lamps at dusk
  for (const lamp of world.lamps) lamp.material.opacity = Math.max(0, dusk - 0.45) * 0.75 * (0.9 + 0.1 * Math.sin(time * 3.1));

  // windmill always turns
  const wheel = world.windmill.userData.wheel;
  if (wheel) wheel.rotation.z -= dt * (0.35 + atmosphere.wind * 0.5);

  sky.mesh.position.copy(camera.position);

  // footsteps rustle
  walker.onStep = (sp) => { /* the audio layer reads speed every frame */ };

  if (started) {
    checkSpots();
    // how much standing crop is under the boots: 0 on the path, 1 in thick wheat
    const pd = pathDistance(walker.position.x, walker.position.z);
    const crop = Math.min(1, Math.max(0, (pd - 1.15) / 1.6)) * Math.min(1, wheatDensity(walker.position.x, walker.position.z));
    lastCrop = crop;
    audio.update(dt, { wind: atmosphere.wind, speed: walker.speed, dusk, grass: crop });
  }

  // clock label
  const el = atmosphere.elevation;
  const label = el > 8 ? 'golden hour' : el > 2 ? 'late sun' : el > -1 ? 'sunset' : el > -6 ? 'blue hour' : 'dusk';
  clockEl.textContent = label;

  if (noteTimer > 0) {
    noteTimer -= dt;
    if (noteTimer <= 0) noteEl.classList.remove('show');
  }

  post.render(scene, camera, time);

  // ---- fps / coords / lod readout ----
  if (showFps || showCoords || lodDebug) {
    const nowMs = performance.now();
    const rawDt = (nowMs - lastTick) / 1000;
    lastTick = nowMs;
    if (rawDt > 0.0005) fpsSmooth = fpsSmooth * 0.9 + (1 / rawDt) * 0.1;
    debugAcc += dt;
    if (debugAcc > 0.2) {
      debugAcc = 0;
      if (showFps) fpsOutEl.textContent = `${Math.round(fpsSmooth)} fps`;
      if (showCoords) {
        coordOutEl.textContent = `x ${walker.position.x.toFixed(1)}  z ${walker.position.z.toFixed(1)}`;
      }
      if (lodDebug) lodOutEl.textContent = lodCounts();
    }
  }

  // ---- gentle adaptive resolution ----
  fpsAcc += dt; fpsN++;
  if (resMode === 'auto' && time - lastAdjust > 2.5 && fpsN > 30) {
    const avg = fpsAcc / fpsN;
    lastAdjust = time;
    if (avg > 0.026 && autoScale > 0.62) {
      autoScale = Math.max(0.62, autoScale - 0.12);
      applyResMode();
    } else if (avg < 0.0135 && autoScale < 1) {
      autoScale = Math.min(1, autoScale + 0.08);
      applyResMode();
    }
    fpsAcc = 0; fpsN = 0;
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  tick(dt);
}

boot().then(() => {
  clock.start();
  frame();
}).catch((err) => {
  console.error(err);
  window.__bootError = String(err && err.stack || err);
  statusEl.textContent = 'something went wrong - see console';
});

window.__peaceful = {
  scene, camera, renderer, walker, atmosphere, post,
  tick, begin, setPaused, applyPaint, audio,
  // these are created in boot(), so they must be lazy or the handle keeps
  // the undefined snapshot from module-load time
  get wheat() { return wheat; },
  get flowers() { return flowers; },
  get time() { return time; },
  get paused() { return paused; },
  get world() { return world; },
  get birds() { return birds; },
  get fireflies() { return fireflies; },
  get lastCrop() { return lastCrop; },
};
