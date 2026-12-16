// Streaming chunked instanced fields. Chunks are generated deterministically
// from the world functions, so they can be rebuilt at a different LOD cheaply.
import * as THREE from 'three';
import { clumpGeometry, flowerGeometry, sedgeGeometry, makeGrassMaterial } from './grass.js';
import { terrainHeight, wheatDensity, flowerDensity, winterSedgeDensity, ripeness } from './world.js';
import { makeRng } from './util.js';

const CELL = 14;

// debug view: one colour per LOD ring, with a checkerboard so neighbouring
// cells inside the same ring still read as separate chunks
const LOD_TINTS = [
  new THREE.Color('#37c46e'),
  new THREE.Color('#e8a72e'),
  new THREE.Color('#d8447e'),
];
const TMP_TINT = new THREE.Color();

function chunkSeed(cx, cz) {
  return ((cx * 73856093) ^ (cz * 19349663)) >>> 0;
}

// same curve as GLSL smoothstep(0, 1, x), used to sort opacity layers
function smooth01(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}

export class StreamingField {
  constructor(scene, opts) {
    this.scene = scene;
    this.geometry = opts.geometry;
    this.material = opts.material;
    this.maxRadius = opts.maxRadius;
    this.lods = opts.lods.map((l) => ({ ...l, baseSpacing: l.spacing }));
    this.baseRadius = opts.maxRadius;
    this.scatter = opts.scatter;      // (x, z, rng, out) => boolean
    this.fadeIn = opts.fadeIn ?? 0.76;     // fraction of maxRadius where the edge fade starts
    this.fadeOut = opts.fadeOut ?? 0.96;   // ... and where it is fully sunk
    this.fadeStart = opts.fadeStart ?? this.maxRadius * this.fadeIn;
    this.fadeEnd = opts.fadeEnd ?? this.maxRadius * this.fadeOut;
    this.fadeDur = opts.fadeDur ?? 5.0;    // seconds for a chunk to fade in / out
    this.chunks = new Map();
    this.dying = [];      // chunks fading out after a LOD swap
    this.pending = new Set();   // keys already queued, so one chunk is never queued twice
    this.lodMargin = opts.lodMargin ?? 4;   // metres of hysteresis on LOD boundaries
    this.now = 0;
    this.debugLod = false;    // paint each chunk by LOD ring
    this.queue = [];
    this.lastScan = -1;
    this.opacitySwap = (opts.swap ?? 'opacity') !== 'rise';
    // Opaque chunks stay in the opaque pass. Only chunks mid-swap borrow this
    // transparent variant, which shares the main material's uniforms so wind,
    // colour and time stay in sync across both. Depth writing stays on so the
    // nearest blade wins over the darker blades behind it, as in the opaque pass.
    this.fadeMaterial = this.material.clone();
    this.fadeMaterial.uniforms = this.material.uniforms;
    this.fadeMaterial.transparent = true;
    this.fadeMaterial.depthWrite = true;
    this.material.uniforms.uFadeStart.value = this.fadeStart;
    this.material.uniforms.uFadeEnd.value = this.fadeEnd;
    this.material.uniforms.uRiseDur.value = this.fadeDur;
    this.material.uniforms.uSinkDur.value = this.fadeDur;
    this.material.uniforms.uOpacitySwap.value = this.opacitySwap ? 1 : 0;
  }

  lodFor(dist) {
    for (let i = 0; i < this.lods.length; i++) {
      if (dist <= this.lods[i].maxDist) return i;
    }
    return -1;
  }

  buildChunk(cx, cz, lod, bornAt = this.now) {
    const spacing = this.lods[lod].spacing;
    const rng = makeRng(chunkSeed(cx, cz));
    const n = Math.max(1, Math.floor(CELL / spacing));
    const x0 = cx * CELL, z0 = cz * CELL;
    const step = CELL / n;

    const kind = this.scatter.kind;
    const out = {
      pos: [], rot: [], height: [], width: [], phase: [], tint: [],
    };

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = x0 + (i + 0.5) * step + (rng() - 0.5) * step * 0.95;
        const z = z0 + (j + 0.5) * step + (rng() - 0.5) * step * 0.95;
        this.scatter.fn(x, z, rng, out, kind);
      }
    }

    const count = out.pos.length / 3;
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = this.geometry.index;
    ig.setAttribute('position', this.geometry.attributes.position);
    ig.setAttribute('normal', this.geometry.attributes.normal);
    ig.setAttribute('uv', this.geometry.attributes.uv);
    ig.instanceCount = count;
    if (count > 0) {
      ig.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(out.pos), 3));
      ig.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(out.rot), 1));
      ig.setAttribute('aHeight', new THREE.InstancedBufferAttribute(new Float32Array(out.height), 1));
      ig.setAttribute('aWidth', new THREE.InstancedBufferAttribute(new Float32Array(out.width), 1));
      ig.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(out.phase), 1));
      ig.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(out.tint), 3));
      // every blade in the chunk shares one birth time, so the whole chunk
      // rises out of the ground instead of appearing in one frame
      ig.setAttribute('aBorn', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(bornAt), 1));
    }

    const cxw = x0 + CELL / 2, czw = z0 + CELL / 2;
    const h = terrainHeight(cxw, czw);
    ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(cxw, h + 0.5, czw), CELL * 1.1);

    // The style is fixed on the mesh for its lifetime. Changing the setting only
    // redirects new handovers; anything already rising or fading keeps its shape
    // and finishes smoothly in the style it started with.
    const riseDur = this.fadeDur;
    const fadingIn = this.opacitySwap && this.now - bornAt < riseDur;
    const mesh = new THREE.Mesh(ig, fadingIn ? this.fadeMaterial : this.material);
    mesh.userData.opacitySwap = this.opacitySwap;
    // arrival and departure durations are independent: a later change to the
    // setting retimes future handovers without rescaling one already in flight
    mesh.userData.riseDur = riseDur;
    mesh.userData.dieDur = riseDur;
    mesh.name = `field_${cx}_${cz}`;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    // one shared material, so each chunk writes its own dissolve colour and
    // LOD tint just before it is drawn (the other streams share the shader)
    const tint = LOD_TINTS[Math.min(lod, LOD_TINTS.length - 1)];
    mesh.onBeforeRender = (renderer, scene, camera, geometry, material) => {
      material.uniforms.uDieAt.value = mesh.userData.dieAt ?? -1;
      material.uniforms.uRiseDur.value = mesh.userData.riseDur;
      material.uniforms.uSinkDur.value = mesh.userData.dieDur;
      material.uniforms.uOpacitySwap.value = mesh.userData.opacitySwap ? 1 : 0;
      material.uniforms.uDebugLod.value = this.debugLod ? 1 : 0;
      if (this.debugLod) {
        material.uniforms.uLodTint.value.copy(tint);
        material.uniforms.uChunkCentre.value.set(x0 + CELL / 2, z0 + CELL / 2);
      }
      // the material is shared by every chunk, and three only re-uploads its
      // uniforms when this flag is set — without it all chunks draw with
      // whichever values were uploaded last
      material.uniformsNeedUpdate = true;
    };
    this.scene.add(mesh);

    return { mesh, lod, count, bornAt, riseDur };
  }

  removeChunk(key, dissolve = false) {
    const c = this.chunks.get(key);
    if (!c) return;
    if (dissolve) {
      // keep it on screen and let the shader fade it out
      c.mesh.userData.dieAt = this.now;
      c.mesh.userData.dieDur = this.fadeDur;
      // A settled chunk starts the outgoing half in the current style. A chunk
      // still rising from an earlier handover keeps that handover's style so
      // changing the setting mid-rise doesn't pop it to the other animation.
      if (this.now >= c.bornAt + c.riseDur) {
        c.mesh.userData.opacitySwap = this.opacitySwap;
        c.mesh.material = this.opacitySwap ? this.fadeMaterial : this.material;
        c.mesh.renderOrder = this.opacitySwap ? -1 : 0;
      }
      this.dying.push({ mesh: c.mesh, at: this.now, dur: this.fadeDur });
    } else {
      this.scene.remove(c.mesh);
      c.mesh.geometry.dispose();   // base geometry attributes are shared, kept alive
    }
    this.chunks.delete(key);
    this.instances -= c.count;
  }

  /** 'opacity' crossfades old and new chunks; 'rise' is the original ground roll */
  setSwapMode(mode) {
    this.opacitySwap = mode !== 'rise';
    // Default for the next upload; each mesh still writes its own fixed style
    // from onBeforeRender, so handovers already underway are unaffected.
    this.material.uniforms.uOpacitySwap.value = this.opacitySwap ? 1 : 0;
  }

  /** seconds for future handovers; ones already on screen keep their original duration */
  setFadeDuration(seconds) {
    const dur = Number(seconds);
    if (!Number.isFinite(dur)) return;
    this.fadeDur = Math.max(0.05, dur);
    this.material.uniforms.uRiseDur.value = this.fadeDur;
    this.material.uniforms.uSinkDur.value = this.fadeDur;
  }

  /** the ring a chunk should sit in, with hysteresis so it does not flip at a boundary */
  lodForChunk(dist, currentLod) {
    const lod = this.lodFor(dist);
    if (currentLod < 0 || lod === currentLod) return lod;
    const m = this.lodMargin;
    const hi = this.lods[currentLod].maxDist;
    const lo = currentLod > 0 ? this.lods[currentLod - 1].maxDist : -Infinity;
    // still inside the dead band around its own boundaries: stay where it is
    if (dist <= hi + m && dist > lo - m) return currentLod;
    // the outermost ring also lingers a little past the draw radius
    if (lod < 0 && dist <= this.lods[this.lods.length - 1].maxDist + m) return currentLod;
    return lod;
  }

  scan(px, pz) {
    const R = Math.ceil(this.maxRadius / CELL) + 1;
    const pcx = Math.floor(px / CELL), pcz = Math.floor(pz / CELL);
    const seen = new Set();
    let queued = 0;

    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        const cx = pcx + dx, cz = pcz + dz;
        const key = `${cx},${cz}`;
        const ccx = cx * CELL + CELL / 2, ccz = cz * CELL + CELL / 2;
        const d = Math.hypot(ccx - px, ccz - pz);
        const existing = this.chunks.get(key);
        const lod = this.lodForChunk(d, existing ? existing.lod : -1);
        if (lod < 0) {
          // Don't cut an outgoing chunk off: the radial edge fade is per vertex,
          // so a chunk's near corner can still be above ground when its centre
          // leaves the ring. Let it finish sinking/fading as a dying chunk.
          if (existing) this.removeChunk(key, true);
          continue;
        }
        seen.add(key);
        // one entry per chunk: without this a stale chunk re-queues on every
        // scan while it waits, and each duplicate tears down and rebuilds it
        if (this.pending.has(key)) continue;
        if (!existing) {
          this.pending.add(key);
          this.queue.push({ key, cx, cz, lod });
          queued++;
        } else if (existing.lod !== lod) {
          this.pending.add(key);
          this.queue.push({ key, cx, cz, lod, rebuild: true });
          queued++;
        }
      }
    }
    // drop queued work that is no longer wanted
    this.queue = this.queue.filter((q) => seen.has(q.key));
    this.pending = new Set(this.queue.map((q) => q.key));
    return queued;
  }

  drainQueue(budgetMs = 7, mature = false) {
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const q = this.queue.shift();
      this.pending.delete(q.key);
      if (this.chunks.has(q.key)) this.removeChunk(q.key, true);
      // during the loading screen everything is already grown: nothing should
      // rise in the moment the player enters
      const c = this.buildChunk(q.cx, q.cz, q.lod, mature ? -1e9 : this.now);
      this.chunks.set(q.key, c);
      this.instances = (this.instances || 0) + c.count;
    }
  }

  // build everything around a position, synchronously (loading screen)
  prime(px, pz, onProgress) {
    // A teleport jumps the whole window. Anything left from the old location
    // (including overlap left visible by a previous prime) would otherwise
    // linger underground and re-emerge as a stale, wrong-ring ghost when the
    // walker comes back towards it.
    for (const key of [...this.chunks.keys()]) this.removeChunk(key);
    for (const d of this.dying) {
      this.scene.remove(d.mesh);
      d.mesh.geometry.dispose();
    }
    this.dying.length = 0;
    this.queue.length = 0;
    this.pending.clear();
    this.scan(px, pz);
    const total = this.queue.length;
    let done = 0;
    while (this.queue.length) {
      const q = this.queue.shift();
      this.pending.delete(q.key);
      if (this.chunks.has(q.key)) this.removeChunk(q.key, true);
      // already mature: nothing should rise in on the loading screen
      const c = this.buildChunk(q.cx, q.cz, q.lod, -1e9);
      this.chunks.set(q.key, c);
      this.instances = (this.instances || 0) + c.count;
      done++;
      if (onProgress && done % 12 === 0) onProgress(done / total);
    }
  }

  // change density + radius, then rebuild everything around the player
  setDetail(densityMult, radius, doPrime = true) {
    this.lods.forEach((l) => { l.spacing = l.baseSpacing * densityMult; });
    const px = this.lastX ?? 0, pz = this.lastZ ?? 0;
    for (const key of [...this.chunks.keys()]) this.removeChunk(key);
    for (const d of this.dying) { this.scene.remove(d.mesh); d.mesh.geometry.dispose(); }
    this.dying.length = 0;
    this.queue.length = 0;
    this.pending.clear();
    this.maxRadius = radius || this.baseRadius;
    this.fadeStart = this.maxRadius * this.fadeIn;
    this.fadeEnd = this.maxRadius * this.fadeOut;
    this.material.uniforms.uFadeStart.value = this.fadeStart;
    this.material.uniforms.uFadeEnd.value = this.fadeEnd;
    if (doPrime) this.prime(px, pz);
  }

  update(dt, time, player, speed) {
    this.lastX = player.x;
    this.lastZ = player.z;
    this.now = time;
    // Once a chunk that started as an opacity fade has finished arriving it can
    // return to the opaque pass, even if the setting has since moved to rise/fall.
    for (const c of this.chunks.values()) {
      if (c.mesh.material !== this.fadeMaterial) continue;
      if (time >= c.bornAt + c.riseDur) {
        c.mesh.material = this.material;
        c.mesh.renderOrder = 0;
      } else {
        // Draw the more opaque layer first so its depth carries the solid
        // silhouette. The weaker layer goes on top only where it is in front.
        // Otherwise a nearly transparent dying chunk still writes depth over
        // the incoming one, leaving a dark ghost until the old mesh is removed.
        const strength = smooth01((time - c.bornAt) / Math.max(c.riseDur, 0.001));
        c.mesh.renderOrder = -strength;
      }
    }
    for (const d of this.dying) {
      if (d.mesh.material !== this.fadeMaterial) continue;
      const faded = smooth01((time - d.at) / Math.max(d.dur, 0.001));
      d.mesh.renderOrder = -(1 - faded);
    }
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uPlayer.value.set(player.x, player.z);
    u.uPlayerSpeed.value = speed;

    // retire chunks that finished dissolving
    if (this.dying.length) {
      const keep = [];
      for (const d of this.dying) {
        if (time > d.at + d.dur) {
          this.scene.remove(d.mesh);
          d.mesh.geometry.dispose();
        } else {
          keep.push(d);
        }
      }
      this.dying = keep;
    }

    const now = performance.now();
    if (now - this.lastScan > 140 || this.chunks.size === 0) {
      this.lastScan = now;
      this.scan(player.x, player.z);
    }
    this.drainQueue(6);
  }
}

// ---------------------------------------------------------------- scatters
const WHEAT_TINTS = [
  [1.00, 0.95, 0.80],
  [1.10, 1.02, 0.84],
  [0.86, 0.94, 0.66],
  [0.72, 0.86, 0.56],
  [1.18, 1.06, 0.86],
  [0.94, 0.82, 0.62],
];

export const wheatScatter = {
  kind: 'wheat',
  fn(x, z, rng, out) {
    const d = wheatDensity(x, z);
    if (rng() > d * 0.95) return false;
    const y = terrainHeight(x, z);
    const ripe = ripeness(x, z);
    const tall = 1.02 + rng() * 0.30 + ripe * 0.12;
    // coherent gold / green patches, with a little per-blade noise on top
    const tint = [
      0.66 + ripe * 0.40,
      0.84 + ripe * 0.16,
      0.50 + ripe * 0.32,
    ];
    const v = 0.92 + rng() * 0.16;
    out.pos.push(x, y, z);
    out.rot.push(rng() * Math.PI * 2);
    out.height.push(tall);
    out.width.push(0.055 + rng() * 0.035);
    out.phase.push(rng() * 6.283);
    out.tint.push(tint[0] * v, tint[1] * v, tint[2] * v);
    return true;
  },
};

const FLOWER_TINTS = [
  [1.25, 0.86, 0.96],   // pink
  [1.30, 1.24, 1.12],   // cream
  [1.22, 1.10, 0.62],   // butter yellow
  [0.92, 0.84, 1.20],   // pale violet
  [1.26, 1.02, 0.78],   // apricot
];

export const flowerScatter = {
  kind: 'flower',
  fn(x, z, rng, out) {
    const d = flowerDensity(x, z);
    if (rng() > d * 0.44) return false;
    const y = terrainHeight(x, z);
    const tint = FLOWER_TINTS[(rng() * FLOWER_TINTS.length) | 0];
    const v = 0.9 + rng() * 0.2;
    out.pos.push(x, y, z);
    out.rot.push(rng() * Math.PI * 2);
    out.height.push(0.22 + rng() * 0.20);
    out.width.push(0.06 + rng() * 0.04);
    out.phase.push(rng() * 6.283);
    out.tint.push(tint[0] * v, tint[1] * v, tint[2] * v);
    return true;
  },
};

// ---------------------------------------------------------------- winter
// dry stalks and frosted seed heads poking through the snow: the same
// streaming machinery, far fewer instances, no crop canopy
export const winterGrassScatter = {
  kind: 'winter-grass',
  fn(x, z, rng, out) {
    const d = wheatDensity(x, z);
    if (rng() > d * 0.92) return false;
    const y = terrainHeight(x, z);
    const tall = 0.24 + rng() * 0.52;
    const v = 0.88 + rng() * 0.22;
    out.pos.push(x, y, z);
    out.rot.push(rng() * Math.PI * 2);
    out.height.push(tall);
    out.width.push(0.042 + rng() * 0.03);
    out.phase.push(rng() * 6.283);
    // straw / sedge, some blades holding a dusting of snow
    const frosted = rng() < 0.22 ? 1 : 0;
    out.tint.push(
      (0.94 + 0.12 * rng()) * v + frosted * 0.13,
      (0.84 + 0.10 * rng()) * v + frosted * 0.14,
      (0.64 + 0.14 * rng()) * v + frosted * 0.19,
    );
    return true;
  },
};

export const winterFrostScatter = {
  kind: 'winter-frost',
  fn(x, z, rng, out) {
    const d = flowerDensity(x, z);
    if (rng() > d * 0.44) return false;
    const y = terrainHeight(x, z);
    const tint = [
      0.78 + rng() * 0.18,
      0.86 + rng() * 0.16,
      0.94 + rng() * 0.12,
    ];
    const v = 0.9 + rng() * 0.2;
    out.pos.push(x, y, z);
    out.rot.push(rng() * Math.PI * 2);
    out.height.push(0.26 + rng() * 0.36);
    out.width.push(0.09 + rng() * 0.09);
    out.phase.push(rng() * 6.283);
    out.tint.push(tint[0] * v, tint[1] * v, tint[2] * v);
    return true;
  },
};

export function createWinterGrassField(scene) {
  const mat = makeGrassMaterial({ base: '#3e362b', tip: '#b49a68' });
  mat.uniforms.uWindStrength.value = 0.50;
  mat.uniforms.uSat.value = 0.80;
  return new StreamingField(scene, {
    geometry: clumpGeometry(3, 4),
    material: mat,
    maxRadius: 96,
    lods: [
      { maxDist: 34, spacing: 0.62 },
      { maxDist: 66, spacing: 1.18 },
      { maxDist: 96, spacing: 2.05 },
    ],
    scatter: winterGrassScatter,
  });
}

export function createWinterFrostField(scene) {
  const mat = makeGrassMaterial({ base: '#5a6070', tip: '#e6f0ff' });
  mat.uniforms.uWindStrength.value = 0.44;
  mat.uniforms.uSat.value = 0.78;
  mat.uniforms.uRampA.value = 0.60;
  mat.uniforms.uRampB.value = 0.94;
  return new StreamingField(scene, {
    geometry: flowerGeometry(),
    material: mat,
    maxRadius: 56,
    lods: [
      { maxDist: 28, spacing: 1.15 },
      { maxDist: 42, spacing: 1.90 },
      { maxDist: 56, spacing: 3.10 },
    ],
    scatter: winterFrostScatter,
  });
}

const sedgeScatter = {
  kind: 'sedge',
  fn(x, z, rng, out) {
    const d = winterSedgeDensity(x, z);
    if (rng() > d * 0.96) return false;
    const y = terrainHeight(x, z);
    const tall = 0.62 + rng() * 0.62;
    const v = 0.88 + rng() * 0.20;
    const frosted = rng() < 0.55 ? 1 : 0;
    out.pos.push(x, y, z);
    out.rot.push(rng() * Math.PI * 2);
    out.height.push(tall);
    out.width.push(0.075 + rng() * 0.05);
    out.phase.push(rng() * 6.283);
    out.tint.push(
      (1.00 + 0.12 * rng()) * v + frosted * 0.12,
      (0.94 + 0.10 * rng()) * v + frosted * 0.13,
      (0.82 + 0.14 * rng()) * v + frosted * 0.18,
    );
    return true;
  },
};

// wind-swept sedge and reed plumes around the yards, path edges and open drifts
export function createWinterSedgeField(scene) {
  const mat = makeGrassMaterial({ base: '#484035', tip: '#ddd2ba' });
  mat.uniforms.uWindStrength.value = 0.72;
  mat.uniforms.uSat.value = 0.90;
  mat.uniforms.uRampA.value = 0.05;
  mat.uniforms.uRampB.value = 0.86;
  const f = new StreamingField(scene, {
    geometry: sedgeGeometry(3, 5),
    material: mat,
    maxRadius: 72,
    lods: [
      { maxDist: 28, spacing: 0.62 },
      { maxDist: 50, spacing: 1.12 },
      { maxDist: 72, spacing: 1.90 },
    ],
    scatter: sedgeScatter,
    fadeIn: 0.72,
    fadeOut: 0.96,
  });
  f.windScale = 1.35;   // these tall stalks bow further in the wind than the wheat
  return f;
}

export function createWheatField(scene) {
  const mat = makeGrassMaterial({ base: '#3c4622', tip: '#b0863d' });
  return new StreamingField(scene, {
    geometry: clumpGeometry(3, 4),
    material: mat,
    maxRadius: 124,
    lods: [
      { maxDist: 46, spacing: 0.36 },
      { maxDist: 92, spacing: 0.70 },
      { maxDist: 124, spacing: 1.20 },
    ],
    scatter: wheatScatter,
  });
}

export function createFlowerField(scene) {
  const mat = makeGrassMaterial({ base: '#3f4a26', tip: '#e79ab8' });
  mat.uniforms.uWindStrength.value = 0.5;
  mat.uniforms.uSat.value = 1.3;
  mat.uniforms.uRampA.value = 0.80;
  mat.uniforms.uRampB.value = 0.94;
  const f = new StreamingField(scene, {
    geometry: flowerGeometry(),
    material: mat,
    maxRadius: 68,
    // the nearest boundary used to sit at 22 m, where a flower re-seeding is
    // obvious; pushed out so the swap happens while they are still small
    lods: [
      { maxDist: 34, spacing: 0.85 },
      { maxDist: 52, spacing: 1.5 },
      { maxDist: 68, spacing: 2.7 },
    ],
    scatter: flowerScatter,
  });
  return f;
}
