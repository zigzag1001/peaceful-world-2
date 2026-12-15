// World definition: terrain height, the footpath, field masks and landmarks.
// Everything (terrain mesh, grass scatter, props, player) samples these.
import { fbm, ridged, smoothstep, clamp, lerp, samplePath, distanceToPath } from './util.js';
import { IS_WINTER } from './level.js';

export const WORLD_SIZE = 460;

// ---------------------------------------------------------------- landmarks
const SUMMER_LANDMARKS = {
  spawn:      { x: 0,    z: 30,  r: 26 },
  cottage:    { x: -46,  z: -66, r: 11 },
  hall:       { x: 54,   z: -88, r: 12 },
  lodge:      { x: -92,  z: -4,  r: 10 },
  tree:       { x: 30,   z: 18,  r: 7 },
  windmill:   { x: -53,  z: -109, r: 9 },
  silo:       { x: 78,   z: -30, r: 8 },
  hollow:     { x: 74,   z: 62,  r: 22 },   // firefly hollow
  ridge:      { x: -20,  z: 118, r: 34 },   // high meadow with the best view
};
// the winter hollow is a gentler basin out toward the ridge, so the frozen
// pond sits in a natural dip instead of on a flattened terrace
const WINTER_LANDMARKS = {
  ...SUMMER_LANDMARKS,
  hollow:     { x: 58,   z: 92,  r: 22 },   // frozen pond
};
export const LANDMARKS = IS_WINTER ? WINTER_LANDMARKS : SUMMER_LANDMARKS;

// extra buildings and shelters: a log cabin on the pond shore, a woodshed in
// the snowfield (winter only), a viewing gazebo by the ridge and a stone well
// by the cottage (winter only)
const WINTER_EXTRA = [
  { key: 'pondcabin', kind: 'cabin',  x: 74,  z: 104, rot: -2.28, r: 7.5, lamp: true,  seed: 411 },
  { key: 'woodshed',  kind: 'shed',   x: 18,  z: -4,  rot: -1.10, r: 5.2, lamp: false, seed: 422 },
  { key: 'gazebo',    kind: 'gazebo', x: -14, z: 108, rot: 2.85,  r: 4.6, lamp: true,  seed: 433, colliderR: 2.9 },
  { key: 'well',      kind: 'well',   x: -35, z: -57, rot: 0.3,   r: 3.4, lamp: false, seed: 444, colliderR: 1.6 },
];
// summer shares the log cabin and the ridge gazebo
const SUMMER_EXTRA = [
  { key: 'logcabin', kind: 'cabin',  x: 74,  z: 104, rot: -2.28, r: 7.5, lamp: true, seed: 411 },
  { key: 'gazebo',   kind: 'gazebo', x: -14, z: 108, rot: 2.85,  r: 4.6, lamp: true, seed: 433, colliderR: 2.9 },
];
export const EXTRA_STRUCTURES = IS_WINTER ? WINTER_EXTRA : SUMMER_EXTRA;

// the footpath: wanders from behind spawn, past the cottage, to the windmill
const PATH = samplePath([
  [12, 78], [8, 52], [1, 28], [-2, 8], [-9, -12], [-3, -34], [-16, -56],
  [-34, -72], [-52, -86], [-64, -98], [-78, -112], [-104, -126],
], 1.0);

// spatial hash of path samples so distance queries stay cheap
const PATH_BUCKETS = new Map();
(function buildBuckets() {
  for (const [x, z] of PATH) {
    const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    let b = PATH_BUCKETS.get(k);
    if (!b) { b = []; PATH_BUCKETS.set(k, b); }
    b.push(x, z);
  }
})();

export function pathDistance(x, z) {
  const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
  let best = 1e9;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const b = PATH_BUCKETS.get(`${cx + dx},${cz + dz}`);
      if (!b) continue;
      for (let i = 0; i < b.length; i += 2) {
        const ddx = b[i] - x, ddz = b[i + 1] - z;
        const d = ddx * ddx + ddz * ddz;
        if (d < best) best = d;
      }
    }
  }
  return Math.min(Math.sqrt(best), 999);
}
export function pathSamples() { return PATH; }

// ---------------------------------------------------------------- height
function baseHeight(x, z) {
  let h = 0;
  h += (fbm(x * 0.0030 + 3.2, z * 0.0030 - 1.7, 4) - 0.5) * 62;
  h += (ridged(x * 0.0058 - 5.0, z * 0.0058 + 9.0, 3) - 0.42) * 22;
  h += (fbm(x * 0.0125 - 5.0, z * 0.0125 + 9.0, 2) - 0.5) * 6.5;
  h += (fbm(x * 0.055, z * 0.055, 2) - 0.5) * 0.9;
  return h;
}

// flattened discs under the buildings
const FLATS = Object.entries(LANDMARKS)
  .filter(([k]) => ['cottage', 'hall', 'lodge', 'windmill', 'silo', 'tree'].includes(k))
  .map(([, l]) => ({ x: l.x, z: l.z, r: l.r, h: baseHeight(l.x, l.z) }));

const SPAWN_H = baseHeight(LANDMARKS.spawn.x, LANDMARKS.spawn.z);

// soft powder pillows on the winter ground: a low billow plus a finer puffy
// octave, so the snow catches the low light like fresh fallen snow
export function snowRelief(x, z) {
  const billow = fbm(x * 0.075 + 17.3, z * 0.075 - 8.7, 3) - 0.5;
  const puff = fbm(x * 0.20 - 3.1, z * 0.20 + 5.4, 2) - 0.5;
  return billow * 1.75 + puff * 0.48;
}

export function terrainHeight(x, z) {
  let h = baseHeight(x, z);

  // soft bowl rim: hills rise as you near the edge of the world
  const r = Math.hypot(x, z);
  h += smoothstep(125, 235, r) * 28;
  h += smoothstep(150, 245, r) * fbm(x * 0.01, z * 0.01, 2) * 14;

  // rolling outer hills: lift the distant horizon into layered slopes
  // (the spawn bowl itself stays flat and open)
  const outer = smoothstep(68, 205, r);
  h += outer * (6.5 + 12.5 * fbm(x * 0.0105 + 12.3, z * 0.0105 - 5.7, 3));
  if (IS_WINTER) h += snowRelief(x, z);

  // flatten under buildings
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    const w = 1 - smoothstep(f.r * 0.45, f.r, d);
    if (w > 0) h = lerp(h, f.h, w * 0.94);
  }

  // a gentle rise toward the viewpoint ridge
  const dRidge = Math.hypot(x - LANDMARKS.ridge.x, z - LANDMARKS.ridge.z);
  h += (1 - smoothstep(0, 60, dRidge)) * 5.5;

  // spawn meadow stays calm and open
  const dSpawn = Math.hypot(x - LANDMARKS.spawn.x, z - LANDMARKS.spawn.z);
  const wSpawn = 1 - smoothstep(0, 34, dSpawn);
  h = lerp(SPAWN_H + (h - SPAWN_H) * 0.22, h, wSpawn);

  return h;
}

// the winter pond sits in the hollow: flatten its basin to the natural height
// at its centre so the ice lies level in a shallow dip, not a raised terrace
if (IS_WINTER) {
  const l = LANDMARKS.hollow;
  const h = (function natural() {
    // terrainHeight without the hollow flat (not yet pushed) gives the
    // surrounding ground height at the pond centre
    return terrainHeight(l.x, l.z);
  })();
  FLATS.push({ x: l.x, z: l.z, r: 19, h });
}
for (const s of EXTRA_STRUCTURES) {
  const sh = terrainHeight(s.x, s.z);
  FLATS.push({ x: s.x, z: s.z, r: s.r, h: sh });
}

export function terrainNormal(x, z, eps = 0.6) {
  const hL = terrainHeight(x - eps, z), hR = terrainHeight(x + eps, z);
  const hD = terrainHeight(x, z - eps), hU = terrainHeight(x, z + eps);
  const nx = hL - hR, nz = hD - hU, ny = 2 * eps;
  const len = Math.hypot(nx, ny, nz);
  return [nx / len, ny / len, nz / len];
}

// ---------------------------------------------------------------- fields
// small trodden yards around the farm buildings and the bench tree, so the
// crop does not swallow the doors, porches and paths that make them read
const YARDS = [
  { x: LANDMARKS.cottage.x, z: LANDMARKS.cottage.z, r: 10.5 },
  { x: LANDMARKS.hall.x, z: LANDMARKS.hall.z, r: 13.2 },
  { x: LANDMARKS.lodge.x, z: LANDMARKS.lodge.z, r: 9.8 },
  { x: LANDMARKS.tree.x, z: LANDMARKS.tree.z, r: 4.6 },
];
for (const s of EXTRA_STRUCTURES) YARDS.push({ x: s.x, z: s.z, r: s.r });

// 0 = bare / path, 1 = thick wheat
export function wheatDensity(x, z) {
  if (IS_WINTER) return winterGrassDensity(x, z);
  const pd = pathDistance(x, z);
  const pathCut = smoothstep(1.1, 2.8, pd);

  let yard = 1;
  for (const y of YARDS) {
    const d = Math.hypot(x - y.x, z - y.z);
    if (d < y.r + 3.6) yard *= smoothstep(y.r, y.r + 3.6, d);
  }

  // large painted field blocks
  const field = fbm(x * 0.0075 + 21.3, z * 0.0075 - 8.1, 3);
  const fieldMask = smoothstep(0.40, 0.62, field + 0.12);

  const detail = 0.78 + 0.42 * fbm(x * 0.09, z * 0.09, 2);
  return clamp(pathCut * yard * (0.58 + 0.62 * fieldMask) * detail, 0, 1.6);
}

// dry winter stalks poking through the snow - sparse, patchy, shorter than
// the summer crop so the snow reads as the ground, not as a gap
function winterGrassDensity(x, z) {
  const pd = pathDistance(x, z);
  const pathCut = smoothstep(1.1, 2.6, pd);
  const pondCut = pondClear(x, z);

  let yard = 1;
  for (const y of YARDS) {
    const d = Math.hypot(x - y.x, z - y.z);
    if (d < y.r + 3.6) yard *= smoothstep(y.r, y.r + 3.6, d);
  }

  const patch = fbm(x * 0.013 + 31.7, z * 0.013 - 4.3, 3);
  const patchMask = smoothstep(0.48, 0.70, patch + 0.10);
  const detail = 0.70 + 0.45 * fbm(x * 0.11, z * 0.11, 2);
  return clamp(pathCut * yard * (0.07 + 0.36 * patchMask) * detail * pondCut, 0, 1.0);
}

// keep stalks and frost blooms off the ice and its immediate rim
function pondClear(x, z) {
  const l = LANDMARKS.hollow;
  const hp = Math.hypot((x - l.x) / 13.2, (z - l.z) / 10.2);
  return smoothstep(0.94, 1.20, hp);
}

// wind-swept sedge/reed drifts: thickest as a fringe around the cleared
// yards, along the trail edge and in a few open drifts out in the snow
export function winterSedgeDensity(x, z) {
  if (!IS_WINTER) return 0;
  const pd = pathDistance(x, z);
  const pathCut = smoothstep(1.25, 2.7, pd);

  let ring = 0;
  for (const y of YARDS) {
    const d = Math.hypot(x - y.x, z - y.z);
    ring = Math.max(ring, smoothstep(y.r, y.r + 1.4, d) * (1 - smoothstep(y.r + 5.5, y.r + 11.5, d)));
  }
  const drift = fbm(x * 0.032 - 8.4, z * 0.032 + 12.6, 3);
  const driftMask = smoothstep(0.46, 0.70, drift + 0.08);
  const pathBand = (1 - smoothstep(6.5, 13.0, pd))
    * (0.45 + 0.55 * smoothstep(0.42, 0.65, fbm(x * 0.06 + 1.7, z * 0.06 - 3.2, 2)));
  const open = smoothstep(0.55, 0.78, fbm(x * 0.019 + 4.7, z * 0.019 - 9.2, 3))
    * (0.35 + 0.65 * driftMask);
  const mask = Math.max(ring * (0.55 + 0.45 * driftMask), pathBand, open);
  return clamp(pathCut * mask * pondClear(x, z), 0, 1);
}

// where wildflowers grow (0..1)
export function flowerDensity(x, z) {
  if (IS_WINTER) return winterFrostDensity(x, z);
  const pd = pathDistance(x, z);
  const pathBoost = 1 - smoothstep(1.4, 9.0, pd); // flowers hug the path
  const patch = smoothstep(0.52, 0.78, fbm(x * 0.021 - 4.4, z * 0.021 + 7.7, 3));
  return clamp(pathBoost * 0.75 + patch * 0.8, 0, 1);
}

// frosted seed heads / ice blossoms, hugging the snowy path and gathering in
// a few pale drifts
function winterFrostDensity(x, z) {
  const pd = pathDistance(x, z);
  const pathBoost = 1 - smoothstep(1.3, 8.0, pd);
  const patch = smoothstep(0.58, 0.80, fbm(x * 0.024 - 7.3, z * 0.024 + 2.1, 3));
  return clamp((pathBoost * 0.55 + patch * 0.55) * pondClear(x, z), 0, 1);
}

// colour variation axis for the field (0 = green young, 1 = ripe gold)
export function ripeness(x, z) {
  return clamp(fbm(x * 0.006 + 40.2, z * 0.006 + 11.9, 3) * 1.2 - 0.1, 0, 1);
}

export function slope(x, z) {
  return 1 - terrainNormal(x, z)[1];
}
