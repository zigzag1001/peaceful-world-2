// World definition: terrain height, the footpath, field masks and landmarks.
// Everything (terrain mesh, grass scatter, props, player) samples these.
import { fbm, ridged, smoothstep, clamp, lerp, samplePath, distanceToPath } from './util.js';

export const WORLD_SIZE = 460;

// ---------------------------------------------------------------- landmarks
export const LANDMARKS = {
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

// 0 = bare / path, 1 = thick wheat
export function wheatDensity(x, z) {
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

// where wildflowers grow (0..1)
export function flowerDensity(x, z) {
  const pd = pathDistance(x, z);
  const pathBoost = 1 - smoothstep(1.4, 9.0, pd); // flowers hug the path
  const patch = smoothstep(0.52, 0.78, fbm(x * 0.021 - 4.4, z * 0.021 + 7.7, 3));
  return clamp(pathBoost * 0.75 + patch * 0.8, 0, 1);
}

// colour variation axis for the field (0 = green young, 1 = ripe gold)
export function ripeness(x, z) {
  return clamp(fbm(x * 0.006 + 40.2, z * 0.006 + 11.9, 3) * 1.2 - 0.1, 0, 1);
}

export function slope(x, z) {
  return 1 - terrainNormal(x, z)[1];
}
