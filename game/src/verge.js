// The verge: wild tufts and flower clusters crowding both sides of the path.
// Built once along the path samples (not streamed — the whole path is ~260 m),
// reusing the grass shader so they sway with the same wind as the field.
import * as THREE from 'three';
import { pathSamples, terrainHeight, pathDistance, LANDMARKS, EXTRA_STRUCTURES } from './world.js';
import { clumpGeometry, flowerGeometry, makeGrassMaterial } from './grass.js';
import { makeRng } from './util.js';
import { IS_WINTER } from './level.js';

const TUFTS = [
  [0.88, 0.96, 0.62],
  [0.74, 0.90, 0.55],
  [0.98, 1.00, 0.72],
  [0.66, 0.84, 0.50],
  [0.84, 0.78, 0.48],   // dry straw
];

const BLOOMS = [
  [1.00, 0.52, 0.68],   // pink
  [1.00, 0.94, 0.82],   // cream
  [1.00, 0.82, 0.30],   // butter yellow
  [0.62, 0.52, 0.98],   // violet
  [1.00, 0.66, 0.34],   // marigold
  [0.86, 0.28, 0.38],   // deep rose
  [0.98, 0.96, 0.96],   // white
];

// winter verge: dry sedge, snow-dusted straw, pale frosted seed heads
const WINTER_TUFTS = [
  [0.80, 0.72, 0.56],
  [0.68, 0.62, 0.48],
  [0.92, 0.88, 0.76],
  [0.60, 0.55, 0.45],
  [0.84, 0.82, 0.74],
];

const WINTER_BLOOMS = [
  [0.82, 0.90, 1.00],
  [0.92, 0.94, 1.00],
  [0.78, 0.86, 1.00],
  [0.94, 0.92, 0.98],
];

function instanceMesh(geometry, material, lists) {
  const count = lists.pos.length / 3;
  const ig = new THREE.InstancedBufferGeometry();
  ig.index = geometry.index;
  ig.setAttribute('position', geometry.attributes.position);
  ig.setAttribute('normal', geometry.attributes.normal);
  ig.setAttribute('uv', geometry.attributes.uv);
  ig.instanceCount = count;
  ig.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(lists.pos), 3));
  ig.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(lists.rot), 1));
  ig.setAttribute('aHeight', new THREE.InstancedBufferAttribute(new Float32Array(lists.height), 1));
  ig.setAttribute('aWidth', new THREE.InstancedBufferAttribute(new Float32Array(lists.width), 1));
  ig.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(lists.phase), 1));
  ig.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(lists.tint), 3));
  // these are built once and never streamed, so mark them already grown
  ig.setAttribute('aBorn', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(-1e9), 1));
  const mesh = new THREE.Mesh(ig, material);
  mesh.frustumCulled = false;
  return { mesh, count };
}

function leafField(material) {
  return {
    material,
    update(dt, time, player, speed) {
      material.uniforms.uTime.value = time;
      material.uniforms.uPlayer.value.set(player.x, player.z);
      material.uniforms.uPlayerSpeed.value = speed;
    },
  };
}

export function createVergeFields(scene) {
  const rng = makeRng(5150);
  const pts = pathSamples();
  const tuftPalette = IS_WINTER ? WINTER_TUFTS : TUFTS;
  const bloomPalette = IS_WINTER ? WINTER_BLOOMS : BLOOMS;

  const tuft = { pos: [], rot: [], height: [], width: [], phase: [], tint: [] };
  const bloom = { pos: [], rot: [], height: [], width: [], phase: [], tint: [] };

  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], z = pts[i][1];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next[0] - prev[0], tz = next[1] - prev[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;

    for (const side of [-1, 1]) {
      // grass tufts leaning over the rutted edge
      const nT = rng() < (IS_WINTER ? 0.60 : 0.8) ? 1 + ((rng() * 3) | 0) : 0;
      for (let k = 0; k < nT; k++) {
        const off = side * (1.18 + rng() * 2.3);
        const jx = x + nx * off + (rng() - 0.5) * 0.7;
        const jz = z + nz * off + (rng() - 0.5) * 0.7;
        const t = tuftPalette[(rng() * tuftPalette.length) | 0];
        const v = 0.9 + rng() * 0.2;
        tuft.pos.push(jx, terrainHeight(jx, jz) - 0.03, jz);
        tuft.rot.push(rng() * Math.PI * 2);
        tuft.height.push(IS_WINTER ? 0.20 + rng() * 0.42 : 0.32 + rng() * 0.62);
        tuft.width.push((IS_WINTER ? 0.04 : 0.05) + rng() * 0.055);
        tuft.phase.push(rng() * 6.283);
        tuft.tint.push(t[0] * v, t[1] * v, t[2] * v);
      }

      // flower clumps (pale frosted heads in winter), mostly just off the edge
      if (rng() < (IS_WINTER ? 0.34 : 0.86)) {
        const base = 1.15 + rng() * 2.1;
        const cx = x + nx * side * base;
        const cz = z + nz * side * base;
        const n = IS_WINTER ? 2 + ((rng() * 3) | 0) : 4 + ((rng() * 4) | 0);
        const c = bloomPalette[(rng() * bloomPalette.length) | 0];
        for (let k = 0; k < n; k++) {
          const jx = cx + (rng() - 0.5) * 1.0;
          const jz = cz + (rng() - 0.5) * 1.0;
          const shift = 0.85 + rng() * 0.3;
          bloom.pos.push(jx, terrainHeight(jx, jz) - 0.02, jz);
          bloom.rot.push(rng() * Math.PI * 2);
          bloom.height.push(IS_WINTER ? 0.30 + rng() * 0.38 : 0.44 + rng() * 0.52);
          bloom.width.push(IS_WINTER ? 0.10 + rng() * 0.08 : 0.14 + rng() * 0.11);
          bloom.phase.push(rng() * 6.283);
          bloom.tint.push(c[0] * shift, c[1] * shift, c[2] * shift);
        }
      }
    }
  }

  const tuftMat = makeGrassMaterial(IS_WINTER
    ? { base: '#4a4334', tip: '#b9ad92' }
    : { base: '#3f4a26', tip: '#95a156' });
  tuftMat.uniforms.uFadeStart.value = 900;
  tuftMat.uniforms.uFadeEnd.value = 1000;
  tuftMat.uniforms.uSat.value = IS_WINTER ? 0.82 : 1.12;
  tuftMat.uniforms.uWindStrength.value = IS_WINTER ? 0.28 : 0.34;

  const bloomMat = makeGrassMaterial(IS_WINTER
    ? { base: '#585d6b', tip: '#e4eeff' }
    : { base: '#425228', tip: '#ffffff' });
  bloomMat.uniforms.uFadeStart.value = 900;
  bloomMat.uniforms.uFadeEnd.value = 1000;
  bloomMat.uniforms.uRampA.value = 0.62;
  bloomMat.uniforms.uRampB.value = 0.90;
  bloomMat.uniforms.uSat.value = IS_WINTER ? 0.75 : 1.18;
  bloomMat.uniforms.uWindStrength.value = IS_WINTER ? 0.34 : 0.42;

  const tufts = instanceMesh(clumpGeometry(3, 4), tuftMat, tuft);
  const blooms = instanceMesh(flowerGeometry(), bloomMat, bloom);
  scene.add(tufts.mesh);
  scene.add(blooms.mesh);

  return [leafField(tuftMat), leafField(bloomMat)];
}

// drifts of one species scattered through the wheat — tall enough to stand
// above the crop, which is what makes a patch read from a distance
export function createFieldFlowers(scene) {
  const rng = makeRng(4242);
  const list = { pos: [], rot: [], height: [], width: [], phase: [], tint: [] };
  const avoid = [LANDMARKS.cottage, LANDMARKS.hall, LANDMARKS.lodge,
    LANDMARKS.windmill, LANDMARKS.silo, LANDMARKS.tree, ...EXTRA_STRUCTURES];

  const FIELD_BLOOMS = [BLOOMS[0], BLOOMS[2], BLOOMS[3], BLOOMS[4], BLOOMS[5]];
  const addDrift = (cx, cz, c, spreadFrac = 1) => {
    const spread = (2.2 + rng() * 2.9) * spreadFrac;
    const n = 24 + ((rng() * 34) | 0);
    for (let k = 0; k < n; k++) {
      const rr = Math.sqrt(rng()) * spread;
      const aa = rng() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr * 1.3;
      const z = cz + Math.sin(aa) * rr;
      if (pathDistance(x, z) < 3.2) continue;
      const shift = 0.86 + rng() * 0.28;
      list.pos.push(x, terrainHeight(x, z) - 0.05, z);
      list.rot.push(rng() * Math.PI * 2);
      list.height.push(1.32 + rng() * 0.62);
      list.width.push(0.22 + rng() * 0.14);
      list.phase.push(rng() * 6.283);
      list.tint.push(c[0] * shift, c[1] * shift, c[2] * shift);
    }
  };

  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 96; tries++) {
    const a = rng() * Math.PI * 2;
    const r = 16 + Math.sqrt(rng()) * 152;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    if (pathDistance(cx, cz) < 7) continue;
    let ok = true;
    for (const l of avoid) if (Math.hypot(cx - l.x, cz - l.z) < l.r + 5) ok = false;
    if (!ok) continue;
    addDrift(cx, cz, FIELD_BLOOMS[(rng() * FIELD_BLOOMS.length) | 0]);
    placed++;
  }

  // a few guaranteed drifts flanking the spawn path so colour reads from the
  // opening view instead of relying on the scatter landing nearby
  const spawnDrifts = [
    [15, 16, 2], [-13, 15, 3], [20, 3, 4], [-18, -8, 0],
    [26, 27, 2], [-11, 28, 1], [9, -5, 3], [-8, -27, 4],
  ];
  for (const [x, z, ci] of spawnDrifts) {
    if (pathDistance(x, z) < 6) continue;
    addDrift(x, z, FIELD_BLOOMS[ci % FIELD_BLOOMS.length], 0.8);
  }

  const mat = makeGrassMaterial({ base: '#42522a', tip: '#ffffff' });
  mat.uniforms.uFadeStart.value = 900;
  mat.uniforms.uFadeEnd.value = 1000;
  mat.uniforms.uRampA.value = 0.58;
  mat.uniforms.uRampB.value = 0.90;
  mat.uniforms.uSat.value = 1.55;
  mat.uniforms.uWindStrength.value = 0.4;

  const m = instanceMesh(flowerGeometry(), mat, list);
  m.mesh.name = 'field-flowers';
  scene.add(m.mesh);
  return leafField(mat);
}

// shorter wheat crowding the road's edge — the crop thins and gets grazed down
// right where the track meets the field, which hides the bare soil under the
// tall stalks behind it
export function createRoadsideWheat(scene) {
  const rng = makeRng(9091);
  const pts = pathSamples();
  const list = { pos: [], rot: [], height: [], width: [], phase: [], tint: [] };

  const TINTS = [
    [0.96, 1.00, 0.80],
    [1.04, 0.99, 0.78],
    [0.86, 0.94, 0.66],
    [1.08, 1.00, 0.82],
  ];

  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], z = pts[i][1];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next[0] - prev[0], tz = next[1] - prev[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;

    for (const side of [-1, 1]) {
      const n = 3 + (rng() < 0.5 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const t = Math.pow(rng(), 1.7);          // packed near the verge
        const off = side * (1.12 + t * 4.2);
        const jx = x + nx * off + (rng() - 0.5) * 0.45;
        const jz = z + nz * off + (rng() - 0.5) * 0.45;
        const c = TINTS[(rng() * TINTS.length) | 0];
        const v = 0.9 + rng() * 0.2;
        // shortest at the road, reaching full crop height further out
        const grow = (0.30 + t * 0.62) * (0.85 + rng() * 0.3);
        list.pos.push(jx, terrainHeight(jx, jz) - 0.02, jz);
        list.rot.push(rng() * Math.PI * 2);
        list.height.push(grow);
        list.width.push(0.045 + rng() * 0.032);
        list.phase.push(rng() * 6.283);
        list.tint.push(c[0] * v, c[1] * v, c[2] * v);
      }
    }
  }

  const mat = makeGrassMaterial({ base: '#3f4a24', tip: '#b58c44' });
  mat.uniforms.uFadeStart.value = 900;
  mat.uniforms.uFadeEnd.value = 1000;
  mat.uniforms.uWindStrength.value = 0.85;
  mat.uniforms.uSat.value = 1.05;

  const m = instanceMesh(clumpGeometry(3, 4), mat, list);
  m.mesh.name = 'roadside-wheat';
  scene.add(m.mesh);
  return leafField(mat);
}
