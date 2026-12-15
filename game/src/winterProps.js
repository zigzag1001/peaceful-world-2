// Procedural winter scenery: snow-laden spruces, white birches, bare winter
// trees, snow banks, lantern posts, reindeer and the frozen pond.
// Everything is merged, vertex-coloured geometry on shared materials.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight } from './world.js';
import { propMaterial } from './props.js';
import { clamp, smoothstep, valueNoise } from './util.js';

// shared cool-lit material for everything snowy; double-sided keeps the
// drooping spruce skirts solid when seen from underneath
export const snowPropMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  flatShading: false,
  emissive: new THREE.Color('#3a4c77'),
  emissiveIntensity: 0.32,
  side: THREE.DoubleSide,
});

const SNOW = new THREE.Color('#f5f8ff');
const SNOW_SHADE = new THREE.Color('#d2ddf4');
const SNOW_DEEP = new THREE.Color('#a6b8df');
const SNOW_WARM = new THREE.Color('#fff6f4');

const tmpColor = new THREE.Color();
const tmpColorB = new THREE.Color();

function colorize(geo, fn) {
  const p = geo.attributes.position;
  const arr = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), c, i);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// merge helper: normalise indexed / non-indexed geometries and make sure they
// all carry the same attributes (some primitives have no uv, some no normals)
export function mergeParts(parts) {
  const norm = parts.map((g) => {
    const h = g.index ? g.toNonIndexed() : g;
    if (!h.attributes.uv) {
      h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
    }
    if (!h.attributes.normal) h.computeVertexNormals();
    return h;
  });
  const merged = mergeGeometries(norm, false);
  if (!merged) console.warn('winter merge failed');
  return merged;
}

function cylBetween(a, b, r0, r1, seg = 5) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

// ---------------------------------------------------------------- spruce
function spruceLobe(ang, phase, phase2, phase3, lobeAmp) {
  return 1 - lobeAmp
    + 0.44 * lobeAmp * (1 + Math.sin(ang * 5 + phase))
    + 0.26 * lobeAmp * Math.sin(ang * 9 + phase2)
    + 0.16 * lobeAmp * Math.sin(ang * 15 + phase3);
}

function spruceDroop(ang, phase, phase2, halfH, droopBase, droopAmp) {
  return halfH * (droopBase
    + droopAmp * (0.35 + 0.65 * Math.max(0, Math.sin(ang * 5 + phase + 0.9)))
    + droopAmp * 0.22 * Math.sin(ang * 8 + phase2));
}

function deformSpruceCone(g, halfH, phase, phase2, phase3, lobeAmp, droopBase, droopAmp, lumpAmp) {
  const p = g.attributes.position;
  for (let vi = 0; vi < p.count; vi++) {
    const vx = p.getX(vi), vy = p.getY(vi), vz = p.getZ(vi);
    const r = Math.hypot(vx, vz);
    if (r <= 0.01) continue;
    const ang = Math.atan2(vz, vx);
    if (vy < -halfH * 0.45) {
      const lobe = spruceLobe(ang, phase, phase2, phase3, lobeAmp);
      const droop = spruceDroop(ang, phase, phase2, halfH, droopBase, droopAmp);
      p.setXYZ(vi, vx * lobe, vy - droop, vz * lobe);
    } else {
      // gentle lumps across the cone body so it does not read as a perfect cone
      const k = 1
        + lumpAmp * Math.sin(ang * 4 + phase2 + vy * 0.9)
        + 0.55 * lumpAmp * Math.sin(ang * 7 + phase3 - vy * 1.4);
      const yoff = halfH * lumpAmp * 0.55 * Math.sin(ang * 5 + phase + vy * 2.1);
      p.setXYZ(vi, vx * k, vy + yoff, vz * k);
    }
  }
  g.computeVertexNormals();
}

function addSnowTuft(parts, rng, x, y, z, r) {
  // low-poly rounded snow lump: a lumpy octahedron with radially smoothed
  // normals, so it reads as a soft puff without costing much geometry
  const g = new THREE.OctahedronGeometry(r, 0);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const seed = rng() * 20;
  const sx = 0.88 + rng() * 0.34;
  const sy = 0.58 + rng() * 0.22;
  const sz = 0.88 + rng() * 0.34;
  for (let vi = 0; vi < p.count; vi++) {
    const vx = p.getX(vi), vy = p.getY(vi), vz = p.getZ(vi);
    const lump = 0.80 + 0.38 * valueNoise(vx / r * 1.4 + seed, vz / r * 1.4 - seed);
    const nx = vx * lump * sx, ny = vy * lump * sy, nz = vz * lump * sz;
    p.setXYZ(vi, nx, ny, nz);
    const l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(vi, nx / l, ny / l, nz / l);
  }
  colorize(g, (vx, vy, vz, c) => {
    const up = clamp(vy / (r * sy * 0.8) * 0.5 + 0.5, 0, 1);
    c.copy(SNOW_SHADE).lerp(SNOW, clamp(up * 1.2, 0, 1));
    c.lerp(SNOW_WARM, clamp((up - 0.58) / 0.42, 0, 1) * 0.35);
    c.lerp(SNOW_DEEP, (1 - up) * 0.14);
  });
  g.rotateY(rng() * Math.PI * 2);
  g.translate(x, y, z);
  parts.push(g);
}

export function makeSpruce(rng, opts = {}) {
  const scale = opts.scale ?? 1;
  const detail = opts.detail ?? 1;
  const parts = [];
  const height = (6.4 + rng() * 2.4) * scale;
  const baseR = (1.55 + rng() * 0.65) * scale;
  const trunkH = height * 0.92;
  const trunkR = 0.14 * scale;
  const leanX = (rng() - 0.5) * 0.07 * height;
  const leanZ = (rng() - 0.5) * 0.07 * height;
  const treePhase = rng() * Math.PI * 2;

  const trunk = new THREE.CylinderGeometry(trunkR * 0.35, trunkR, trunkH, 6, 2);
  trunk.translate(0, trunkH / 2, 0);
  tmpColorB.set('#3b302c');
  colorize(trunk, (x, y, z, c) => c.copy(tmpColorB).lerp(tmpColor.set('#5a4638'), clamp(y / trunkH, 0, 1) * 0.6));
  parts.push(trunk);

  const greenDark = new THREE.Color('#1c3438');
  const greenMid = new THREE.Color('#36554b');
  const greenDeep = new THREE.Color('#14282e');

  // dark inner foliage core: fills the tree centre so there are no see-through
  // gaps between the bough tiers, and adds depth in the shadowed interior
  const coreH = height * 0.72;
  const core = new THREE.CylinderGeometry(
    baseR * 0.05, baseR * 0.22, coreH,
    detail ? 8 : 6, detail ? 5 : 3, false,
  );
  const cp = core.attributes.position;
  const corePhase = rng() * 10;
  for (let vi = 0; vi < cp.count; vi++) {
    const vx = cp.getX(vi), vy = cp.getY(vi), vz = cp.getZ(vi);
    const ang = Math.atan2(vz, vx);
    const k = 0.88 + 0.14 * (0.5 + 0.5 * Math.sin(ang * 4 + corePhase + vy * 0.7));
    const frac = clamp(vy / coreH + 0.5, 0, 1);
    cp.setXYZ(
      vi,
      vx * k + leanX * Math.pow(frac, 1.4),
      vy,
      vz * k + leanZ * Math.pow(frac, 1.4),
    );
  }
  core.computeVertexNormals();
  colorize(core, (x, y, z, c) => {
    const frac = clamp(y / coreH + 0.5, 0, 1);
    const n = valueNoise(x * 1.2 + corePhase, z * 1.2 - corePhase);
    c.copy(greenDeep).lerp(greenDark, 0.35 + 0.45 * frac).lerp(greenMid, n * 0.18);
    c.lerp(SNOW_SHADE, (0.10 + 0.22 * frac) * n);
  });
  core.translate(0, height * 0.52, 0);
  parts.push(core);

  const tiers = detail ? 12 + ((rng() * 2) | 0) : 6;
  const segs = detail ? 14 : 8;
  const hSegs = 2;

  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const yBase = height * (0.14 + 0.80 * t + (rng() - 0.5) * 0.016);
    const tierH = height * (0.225 - 0.095 * t) * (0.90 + rng() * 0.20);
    const rad = baseR * Math.pow(1 - t, 0.85) * (0.86 + rng() * 0.22) + 0.11 * scale;
    const yCenter = yBase + tierH * 0.38;
    const hfrac = clamp(yCenter / height, 0, 1.1);
    const lx = leanX * Math.pow(hfrac, 1.35);
    const lz = leanZ * Math.pow(hfrac, 1.35);
    // uneven wind-swept drift so tiers do not sit on a perfect axis
    const ox = lx + Math.sin(i * 1.9 + treePhase) * 0.06 * rad + (rng() - 0.5) * 0.035 * rad;
    const oz = lz + Math.cos(i * 1.6 + treePhase * 1.3) * 0.05 * rad + (rng() - 0.5) * 0.035 * rad;
    const sx = 0.90 + rng() * 0.20;
    const sz = 0.90 + rng() * 0.20;
    const phase = rng() * Math.PI * 2;
    const phase2 = rng() * Math.PI * 2;
    const phase3 = rng() * Math.PI * 2;

    // green bough cone: a closed solid cone (base capped) so gaps between the
    // snow tiers always reveal dark foliage instead of background; the snow
    // cap sits over its upper part while the lower rim peeks out as a fringe
    const bough = new THREE.ConeGeometry(rad, tierH, segs, hSegs, false);
    deformSpruceCone(bough, tierH * 0.5, phase, phase2, phase3, 0.14, 0.09, 0.26, 0.015);
    bough.scale(sx, 1, sz);
    colorize(bough, (vx, vy, vz, c) => {
      const up = clamp((vy + tierH * 0.5) / tierH, 0, 1);
      const ang = Math.atan2(vz, vx);
      const n = valueNoise(vx * 0.9 / scale + i * 7.3, vz * 0.9 / scale - i * 3.1);
      const rimN = 0.5 + 0.5 * Math.sin(ang * 7 + phase2);
      c.copy(greenDeep).lerp(greenDark, clamp(0.20 + 0.58 * up + rimN * 0.16, 0, 1));
      c.lerp(greenMid, clamp(up * 0.38 + n * 0.34 - 0.12, 0, 1));
      c.lerp(SNOW_SHADE, smoothstep(0.60, 0.96, up + (n - 0.5) * 0.25) * 0.35);
    });
    bough.translate(ox, yCenter, oz);
    parts.push(bough);

    // snow cap parameters
    const snowH = tierH * (0.80 + rng() * 0.06);
    const snowHalf = snowH * 0.5;
    const snowRad = rad * (1.01 + rng() * 0.05);
    const snowY = yCenter + tierH * 0.13;
    const snowPhase = phase, snowPhase2 = phase2, snowPhase3 = phase3 + 1.3;
    const snowLobeAmp = 0.13, snowDroopBase = 0.05, snowDroopAmp = 0.16;

    // snow cap sitting over the upper boughs, with its own soft scalloped edge
    const snow = new THREE.ConeGeometry(snowRad, snowH, segs, hSegs, true);
    deformSpruceCone(
      snow, snowHalf,
      snowPhase, snowPhase2, snowPhase3,
      snowLobeAmp, snowDroopBase, snowDroopAmp, 0.025,
    );
    snow.scale(sx, 1, sz);
    colorize(snow, (vx, vy, vz, c) => {
      const up = clamp((vy + snowHalf) / snowH, 0, 1);
      const n = valueNoise(vx * 1.1 / scale + i * 5.7 + phase, vz * 1.1 / scale - i * 4.1 + phase2);
      const n2 = valueNoise(vx * 2.6 / scale + i * 3.1, vz * 2.6 / scale + i * 1.7);
      const soft = smoothstep(0.06, 0.55, up + (n - 0.5) * 0.26);
      c.copy(SNOW_SHADE).lerp(SNOW, soft);
      c.lerp(SNOW_WARM, clamp((up - 0.30) * 0.65 + (n2 - 0.5) * 0.25, 0, 1) * 0.40);
      c.lerp(SNOW_DEEP, (1 - soft) * 0.14);
    });
    snow.translate(ox, snowY, oz);
    parts.push(snow);

    // fluffy snow clusters along the rim, over the cap and on protruding bough
    // tips: these soften the cone edges and break up the silhouette
    if (detail) {
      const rimBaseY = snowY - snowHalf;
      const nRim = 4 + ((rng() * 3) | 0);
      for (let k = 0; k < nRim; k++) {
        const a = rng() * Math.PI * 2;
        const lobe = spruceLobe(a, snowPhase, snowPhase2, snowPhase3, snowLobeAmp);
        const droop = spruceDroop(a, snowPhase, snowPhase2, snowHalf, snowDroopBase, snowDroopAmp);
        const rr = snowRad * lobe * (0.86 + rng() * 0.14);
        addSnowTuft(
          parts, rng,
          ox + Math.cos(a) * rr * sx,
          rimBaseY - droop + (rng() - 0.25) * tierH * 0.07,
          oz + Math.sin(a) * rr * sz,
          tierH * (0.068 + rng() * 0.062),
        );
      }
      const nTop = 1 + ((rng() * 2) | 0);
      for (let k = 0; k < nTop; k++) {
        const a = rng() * Math.PI * 2;
        const s = 0.34 + rng() * 0.38;
        const lobe = spruceLobe(a, snowPhase, snowPhase2, snowPhase3, snowLobeAmp);
        const rr = snowRad * (1 - s) * lobe * (0.80 + rng() * 0.15);
        addSnowTuft(
          parts, rng,
          ox + Math.cos(a) * rr * sx,
          rimBaseY + s * snowH + tierH * 0.01,
          oz + Math.sin(a) * rr * sz,
          tierH * (0.060 + rng() * 0.055),
        );
      }
      if (rng() < 0.62) {
        const a = rng() * Math.PI * 2;
        const lobe = spruceLobe(a, snowPhase, snowPhase2, snowPhase3, snowLobeAmp);
        const droop = spruceDroop(a, snowPhase, snowPhase2, snowHalf, snowDroopBase, snowDroopAmp);
        const baseY = rimBaseY - droop;
        const nTip = 1 + ((rng() * 2) | 0);
        for (let k = 0; k < nTip; k++) {
          const aa = a + (rng() - 0.5) * 0.30;
          const lobe2 = spruceLobe(aa, snowPhase, snowPhase2, snowPhase3, snowLobeAmp);
          const rr = snowRad * lobe2 * (1.00 + rng() * 0.13);
          addSnowTuft(
            parts, rng,
            ox + Math.cos(aa) * rr * sx,
            baseY + (rng() - 0.2) * tierH * 0.08,
            oz + Math.sin(aa) * rr * sz,
            tierH * (0.070 + rng() * 0.055),
          );
        }
      }
    }
  }

  // frosted spire at the crown
  const top = new THREE.ConeGeometry(baseR * 0.15, height * 0.14, detail ? 7 : 5, 2, true);
  deformSpruceCone(top, height * 0.07, rng() * 6.28, rng() * 6.28, rng() * 6.28, 0.14, 0.04, 0.14, 0.05);
  colorize(top, (x, y, z, c) => {
    const up = clamp((y + height * 0.07) / (height * 0.14), 0, 1);
    c.copy(greenDark).lerp(SNOW, smoothstep(0.05, 0.55, up)).lerp(SNOW_WARM, up * 0.2);
  });
  top.rotateZ((rng() - 0.5) * 0.16);
  top.rotateX((rng() - 0.5) * 0.16);
  top.translate(leanX + (rng() - 0.5) * 0.06 * baseR, height * 1.015, leanZ + (rng() - 0.5) * 0.06 * baseR);
  parts.push(top);

  const mesh = new THREE.Mesh(mergeParts(parts), snowPropMaterial);
  mesh.name = 'spruce';
  return mesh;
}

// ---------------------------------------------------------------- birch / bare
function addLeafCluster(parts, pos, rng, scale) {
  const palette = ['#c89a4d', '#d8b46a', '#b47a3c', '#d0a05a'];
  const n = 1 + ((rng() * 3) | 0);
  for (let k = 0; k < n; k++) {
    const r = (0.16 + rng() * 0.16) * scale;
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1.0, 0.75 + rng() * 0.4, 1.0);
    const col = new THREE.Color(palette[(rng() * palette.length) | 0]);
    colorize(g, (x, y, z, c) => {
      const up = clamp(y / (r * 1.2), -1, 1);
      c.copy(col).multiplyScalar(0.82 + 0.30 * (up * 0.5 + 0.5));
    });
    g.translate(
      pos.x + (rng() - 0.5) * 0.7 * scale,
      pos.y + (rng() - 0.5) * 0.5 * scale,
      pos.z + (rng() - 0.5) * 0.7 * scale,
    );
    parts.push(g);
  }
}

function makeStickTree(rng, opts = {}) {
  const scale = opts.scale ?? 1;
  const birch = opts.birch !== false;
  const detail = opts.detail ?? 1;
  const parts = [];
  const height = (birch ? 4.6 + rng() * 2.4 : 4.2 + rng() * 2.2) * scale;
  const trunkR = (0.075 + rng() * 0.055) * scale;
  const leanX = (rng() - 0.5) * 0.8 * scale;
  const leanZ = (rng() - 0.5) * 0.8 * scale;

  const barkLight = new THREE.Color(birch ? '#e1e5e7' : '#4d443e');
  const barkDark = new THREE.Color(birch ? '#353338' : '#2d2622');

  const segs = 4;
  let prevR = trunkR * 1.15;
  for (let i = 0; i < segs; i++) {
    const h = height / segs;
    const r1 = trunkR * (1.10 - ((i + 1) / segs) * 0.72);
    const ox = leanX * Math.pow(i / segs, 1.3);
    const oz = leanZ * Math.pow(i / segs, 1.3);
    const g = new THREE.CylinderGeometry(r1, prevR, h, 6, 1);
    g.translate(ox, h * i + h / 2, oz);
    colorize(g, (x, y, z, c) => {
      const ang = Math.atan2(z - oz, x - ox);
      if (birch) {
        const patch = valueNoise(y * 2.6 + i * 5.1, ang * 1.1 + 3.7) * 0.65
                    + valueNoise(y * 6.3, ang * 2.0 + 7.0) * 0.35;
        const darkAmt = smoothstep(0.58, 0.72, patch);
        const band = smoothstep(0.86, 0.97, 0.5 + 0.5 * Math.sin(y * 11.0 + valueNoise(y * 1.1, ang) * 4.0));
        c.copy(barkLight).lerp(barkDark, Math.min(1, darkAmt + band * 0.7));
        c.multiplyScalar(0.90 + 0.12 * valueNoise(y * 4.0, ang * 3.0));
      } else {
        const n = valueNoise(y * 3.1, ang * 1.7 + i);
        c.copy(barkLight).lerp(barkDark, 0.35 + 0.4 * n);
      }
    });
    parts.push(g);
    prevR = r1;
  }

  // root flare
  const flare = new THREE.CylinderGeometry(trunkR * 1.15, trunkR * 1.95, height * 0.07, 6, 1);
  flare.translate(0, height * 0.035, 0);
  colorize(flare, (x, y, z, c) => c.copy(barkLight).lerp(barkDark, birch ? 0.25 : 0.45));
  parts.push(flare);

  const branchCol = new THREE.Color(birch ? '#5d5962' : '#3a3330');
  const branchHi = new THREE.Color(birch ? '#cfd2d6' : '#544a43');
  const branchCount = (birch ? 6 + ((rng() * 4) | 0) : 7 + ((rng() * 5) | 0)) * (detail ? 1 : 0.6);
  const nBranches = Math.max(3, Math.round(branchCount));

  for (let i = 0; i < nBranches; i++) {
    const t = 0.38 + rng() * 0.58;
    const y = height * t;
    const ox = leanX * Math.pow(t, 1.3);
    const oz = leanZ * Math.pow(t, 1.3);
    const ang = rng() * Math.PI * 2;
    const tilt = 0.45 + rng() * 0.55;
    const len = (0.75 + rng() * 1.25) * scale * (1.15 - t * 0.5) * (birch ? 0.95 : 1.15);
    const a = new THREE.Vector3(ox, y, oz);
    const b = new THREE.Vector3(
      ox + Math.cos(ang) * Math.sin(tilt) * len,
      y + Math.cos(tilt) * len,
      oz + Math.sin(ang) * Math.sin(tilt) * len,
    );
    const br = cylBetween(a, b, 0.045 * scale * (1 - t * 0.4) + 0.01, 0.012 * scale, 4);
    colorize(br, (x, yy, z, c) => c.copy(branchCol).lerp(branchHi, clamp((yy - a.y) / len, 0, 1) * 0.55));
    parts.push(br);

    const twigN = detail ? 1 + ((rng() * 2) | 0) : 1;
    for (let k = 0; k < twigN; k++) {
      const f = 0.42 + rng() * 0.48;
      const pstart = a.clone().lerp(b, f);
      const ta = ang + (rng() - 0.5) * 1.6;
      const tt = 0.30 + rng() * 0.65;
      const tl = len * (0.35 + rng() * 0.35);
      const pb = new THREE.Vector3(
        pstart.x + Math.cos(ta) * Math.sin(tt) * tl,
        pstart.y + Math.cos(tt) * tl,
        pstart.z + Math.sin(ta) * Math.sin(tt) * tl,
      );
      const tw = cylBetween(pstart, pb, 0.016 * scale, 0.005 * scale, 3);
      colorize(tw, (x, yy, z, c) => c.copy(branchCol).lerp(branchHi, 0.35));
      parts.push(tw);

      // a few birches still hold a handful of copper leaves into the cold
      if (birch && rng() < 0.34) addLeafCluster(parts, pb, rng, scale);
    }
  }

  // leader twig continuing the crown
  const tipA = new THREE.Vector3(leanX, height * 0.98, leanZ);
  const tipB = new THREE.Vector3(leanX + (rng() - 0.5) * 0.3 * scale, height * 1.10, leanZ + (rng() - 0.5) * 0.3 * scale);
  const tip = cylBetween(tipA, tipB, 0.014 * scale, 0.004 * scale, 3);
  colorize(tip, (x, yy, z, c) => c.copy(branchCol));
  parts.push(tip);

  const mesh = new THREE.Mesh(mergeParts(parts), snowPropMaterial);
  mesh.name = birch ? 'birch' : 'bare-tree';
  return mesh;
}

export function makeBirch(rng, opts = {}) {
  return makeStickTree(rng, { ...opts, birch: true });
}

export function makeBareTree(rng, opts = {}) {
  return makeStickTree(rng, { ...opts, birch: false });
}

// ---------------------------------------------------------------- forest scatter
export function scatterWinterTrees(rng, count, opts = {}) {
  const group = new THREE.Group();
  const colliders = [];
  const avoid = opts.avoid ?? [];
  const placed = [];
  const geoParts = [];
  const maxRadius = opts.maxRadius ?? 185;
  const pathClear = opts.pathClear ?? 0;
  const pathDistance = opts.pathDistance;
  const minGap = opts.minGap ?? 5.8;

  let tries = 0, made = 0;
  while (made < count && tries < count * 50) {
    tries++;
    const a = rng() * Math.PI * 2;
    // bias the scatter inward so the near/mid forest fills in instead of
    // pooling out at the horizon
    const rad = 16 + Math.pow(rng(), 0.62) * maxRadius;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.hypot(x, z) > 212) continue;
    if (pathDistance && pathDistance(x, z) < pathClear) continue;

    let ok = true;
    for (const p of placed) {
      if (Math.hypot(x - p[0], z - p[1]) < minGap) { ok = false; break; }
    }
    if (!ok) continue;
    for (const c of avoid) {
      if (Math.hypot(x - c.x, z - c.z) < c.r) { ok = false; break; }
    }
    if (!ok) continue;

    const roll = rng();
    const scale = (opts.minScale ?? 0.82) + rng() * (opts.scaleRange ?? 1.05);
    let tree;
    if (roll < 0.56) tree = makeSpruce(rng, { scale: scale * 1.02, detail: 1 });
    else if (roll < 0.86) tree = makeBirch(rng, { scale, detail: 1 });
    else tree = makeBareTree(rng, { scale, detail: 1 });

    tree.position.set(x, terrainHeight(x, z) - 0.16, z);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.updateMatrix();
    const g = tree.geometry.clone();
    g.applyMatrix4(tree.matrix);
    geoParts.push(g);
    placed.push([x, z]);
    colliders.push({ x, z, r: 0.62 * scale + 0.35 });
    made++;
  }
  if (geoParts.length) {
    const merged = new THREE.Mesh(mergeParts(geoParts), snowPropMaterial);
    merged.name = 'winter-forest';
    merged.frustumCulled = false;
    group.add(merged);
  }
  return { group, colliders };
}

// ---------------------------------------------------------------- snow banks
export function snowPileGeometry(rng, scale = 1) {
  const g = new THREE.SphereGeometry(1, 12, 8);
  const sx = scale * (0.8 + rng() * 0.8);
  const sy = scale * (0.34 + rng() * 0.24);
  const sz = scale * (0.75 + rng() * 0.65);
  const seed = rng() * 100;
  const p = g.attributes.position;
  for (let vi = 0; vi < p.count; vi++) {
    const x = p.getX(vi), y = p.getY(vi), z = p.getZ(vi);
    const lobe = 0.86 + 0.24 * valueNoise(x * 1.5 + seed, z * 1.5 - seed);
    const puff = 0.92 + 0.14 * valueNoise(x * 3.6 - seed * 0.7, z * 3.6 + seed * 0.7);
    const n = lobe * puff;
    p.setXYZ(vi, x * sx * n, y * sy * n, z * sz * n);
  }
  g.computeVertexNormals();
  colorize(g, (x, y, z, c) => {
    const up = clamp(y / (sy * 1.2), 0, 1);
    c.copy(SNOW_DEEP).lerp(SNOW_SHADE, smoothstep(0.0, 0.4, up)).lerp(SNOW, smoothstep(0.3, 0.92, up));
    c.lerp(SNOW_WARM, smoothstep(0.72, 1.0, up) * 0.40);
    const n = valueNoise(x * 1.4 + seed, z * 1.4 + seed);
    c.multiplyScalar(0.95 + 0.09 * n);
  });
  return g;
}

// ---------------------------------------------------------------- lantern
const lanternGlassMat = new THREE.MeshBasicMaterial({ color: '#ffd18c' });

export function makeLanternPost(rng) {
  const group = new THREE.Group();
  const parts = [];
  const H = 2.55 + rng() * 0.25;
  const wood = new THREE.Color('#544133');
  const woodDark = new THREE.Color('#383026');

  const post = new THREE.BoxGeometry(0.15, H, 0.15);
  post.translate(0, H / 2, 0);
  colorize(post, (x, y, z, c) => c.copy(woodDark).lerp(wood, clamp(y / H, 0, 1) * 0.7));
  parts.push(post);

  const base = new THREE.BoxGeometry(0.34, 0.24, 0.34);
  base.translate(0, 0.12, 0);
  colorize(base, (x, y, z, c) => c.copy(woodDark).multiplyScalar(0.86));
  parts.push(base);

  // arm pointing toward local +Z
  const arm = new THREE.BoxGeometry(0.09, 0.09, 0.66);
  arm.translate(0, H + 0.02, 0.27);
  colorize(arm, (x, y, z, c) => c.copy(wood));
  parts.push(arm);

  const brace = cylBetween(
    new THREE.Vector3(0, H - 0.42, 0.06),
    new THREE.Vector3(0, H - 0.05, 0.48),
    0.035, 0.03, 4,
  );
  colorize(brace, (x, y, z, c) => c.copy(woodDark));
  parts.push(brace);

  // snow settled on the arm and post cap
  const snowCap = new THREE.IcosahedronGeometry(0.13, 1);
  snowCap.scale(1.0, 0.55, 2.3);
  colorize(snowCap, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp(y / 0.12 * 0.5 + 0.5, 0, 1)));
  snowCap.translate(0, H + 0.12, 0.26);
  parts.push(snowCap);
  const postCap = new THREE.IcosahedronGeometry(0.11, 1);
  postCap.scale(1.0, 0.5, 1.0);
  colorize(postCap, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp(y / 0.1 * 0.5 + 0.5, 0, 1)));
  postCap.translate(0, H + 0.08, 0);
  parts.push(postCap);

  const lampY = H - 0.52;
  const lampZ = 0.52;
  const hook = cylBetween(
    new THREE.Vector3(0, H - 0.02, lampZ),
    new THREE.Vector3(0, lampY + 0.19, lampZ),
    0.018, 0.018, 4,
  );
  colorize(hook, (x, y, z, c) => c.copy(woodDark));
  parts.push(hook);

  // lantern frame
  const cap = new THREE.ConeGeometry(0.21, 0.16, 4, 1);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, lampY + 0.22, lampZ);
  colorize(cap, (x, y, z, c) => c.copy(woodDark));
  parts.push(cap);
  const bottom = new THREE.BoxGeometry(0.24, 0.05, 0.24);
  bottom.translate(0, lampY - 0.17, lampZ);
  colorize(bottom, (x, y, z, c) => c.copy(woodDark));
  parts.push(bottom);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bar = new THREE.BoxGeometry(0.032, 0.34, 0.032);
    bar.translate(sx * 0.105, lampY, lampZ + sz * 0.105);
    colorize(bar, (x, y, z, c) => c.copy(woodDark));
    parts.push(bar);
  }

  group.add(new THREE.Mesh(mergeParts(parts), propMaterial));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.29, 0.185), lanternGlassMat);
  glass.position.set(0, lampY, lampZ);
  group.add(glass);

  group.userData.lampLocal = new THREE.Vector3(0, lampY, lampZ);
  return group;
}

// ---------------------------------------------------------------- reindeer
export function makeReindeer(rng, opts = {}) {
  const scale = opts.scale ?? 1;
  const parts = [];
  const coat = new THREE.Color('#8f7660');
  const coatDark = new THREE.Color('#635042');
  const belly = new THREE.Color('#cbb9a1');
  const snowDust = new THREE.Color('#e4e8f0');
  const legCol = new THREE.Color('#5e4c40');
  const antlerCol = new THREE.Color('#6e5b4b');
  const hoofCol = new THREE.Color('#2f2824');

  const ellipsoid = (rx, ry, rz, pos, colorFn) => {
    const g = new THREE.SphereGeometry(1, 10, 7);
    const p = g.attributes.position;
    const arr = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
      colorFn(nx, ny, nz, c);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.scale(rx, ry, rz);
    g.translate(pos.x, pos.y, pos.z);
    parts.push(g);
  };

  const coatMix = (nx, ny, nz, c) => {
    const n = 0.5 + 0.5 * Math.sin(nx * 5.1 + nz * 3.7 + ny * 2.3);
    c.copy(coat).lerp(coatDark, n * 0.45);
    if (ny > 0.30) c.lerp(snowDust, smoothstep(0.30, 0.80, ny) * 0.45);
    if (ny < -0.25) c.lerp(belly, smoothstep(-0.25, -0.75, ny) * 0.55);
  };

  // body along local Z, head toward +Z
  ellipsoid(0.44, 0.48, 0.86, new THREE.Vector3(0, 1.10, 0), coatMix);
  ellipsoid(0.39, 0.43, 0.44, new THREE.Vector3(0, 1.14, 0.50), coatMix);
  ellipsoid(0.38, 0.42, 0.42, new THREE.Vector3(0, 1.12, -0.52), coatMix);

  // neck and head
  const neck = cylBetween(
    new THREE.Vector3(0, 1.26, 0.68),
    new THREE.Vector3(0, 1.86, 1.00),
    0.21, 0.13, 7,
  );
  colorize(neck, (x, y, z, c) => c.copy(coat).lerp(belly, clamp((y - 1.26) / 0.6, 0, 1) * 0.35));
  parts.push(neck);

  ellipsoid(0.19, 0.19, 0.30, new THREE.Vector3(0, 1.94, 1.13), (nx, ny, nz, c) => {
    c.copy(coat).lerp(coatDark, 0.25);
    if (ny > 0.3) c.lerp(snowDust, 0.25);
  });
  ellipsoid(0.135, 0.13, 0.18, new THREE.Vector3(0, 1.86, 1.37), (nx, ny, nz, c) => {
    c.copy(coatDark).lerp(belly, 0.35);
  });
  // nose
  ellipsoid(0.07, 0.065, 0.06, new THREE.Vector3(0, 1.85, 1.52), (nx, ny, nz, c) => c.set('#3a2d28'));

  for (const s of [-1, 1]) {
    // ears
    const ear = new THREE.ConeGeometry(0.075, 0.24, 5, 1);
    ear.rotateZ(s * 0.85);
    ear.translate(s * 0.17, 2.10, 1.01);
    colorize(ear, (x, y, z, c) => c.copy(coat).lerp(coatDark, 0.3));
    parts.push(ear);
    // eyes
    ellipsoid(0.035, 0.035, 0.03, new THREE.Vector3(s * 0.15, 2.00, 1.27), (nx, ny, nz, c) => c.set('#1c1714'));

    // antlers: main beam sweeping up and back, with tines
    const base = new THREE.Vector3(s * 0.11, 2.10, 1.02);
    const midA = new THREE.Vector3(s * 0.24, 2.42, 0.92);
    const tipA = new THREE.Vector3(s * 0.36, 2.72, 0.70);
    const beam1 = cylBetween(base, midA, 0.038, 0.028, 5);
    const beam2 = cylBetween(midA, tipA, 0.028, 0.016, 5);
    colorize(beam1, (x, y, z, c) => c.copy(antlerCol));
    colorize(beam2, (x, y, z, c) => c.copy(antlerCol));
    parts.push(beam1, beam2);
    const tineSpecs = [
      [new THREE.Vector3(s * 0.22, 2.40, 0.94), new THREE.Vector3(s * 0.52, 2.58, 1.05)],
      [new THREE.Vector3(s * 0.30, 2.58, 0.84), new THREE.Vector3(s * 0.52, 2.84, 0.92)],
      [new THREE.Vector3(s * 0.15, 2.28, 0.98), new THREE.Vector3(s * 0.10, 2.62, 1.12)],
    ];
    for (const [a, b] of tineSpecs) {
      const tine = cylBetween(a, b, 0.020, 0.008, 4);
      colorize(tine, (x, y, z, c) => c.copy(antlerCol));
      parts.push(tine);
    }
  }

  // legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const z = sz * 0.52 + (sx > 0 ? 0.02 : -0.02);
      const leg = cylBetween(
        new THREE.Vector3(sx * 0.24, 0.98, z),
        new THREE.Vector3(sx * 0.26, 0.10, z + sz * 0.02),
        0.075, 0.045, 5,
      );
      colorize(leg, (x, y, zz, c) => c.copy(legCol).lerp(coatDark, clamp(y / 1.0, 0, 1) * 0.4));
      parts.push(leg);
      const hoof = new THREE.CylinderGeometry(0.055, 0.07, 0.12, 5);
      hoof.translate(sx * 0.26, 0.06, z + sz * 0.02);
      colorize(hoof, (x, y, zz, c) => c.copy(hoofCol));
      parts.push(hoof);
    }
  }

  // tail
  ellipsoid(0.10, 0.13, 0.10, new THREE.Vector3(0, 1.26, -0.86), (nx, ny, nz, c) => {
    c.copy(belly).lerp(snowDust, 0.30);
  });

  const mesh = new THREE.Mesh(mergeParts(parts), snowPropMaterial);
  mesh.scale.setScalar(scale);
  mesh.name = 'reindeer';
  return mesh;
}

// ---------------------------------------------------------------- winter thickets
// bare frosted shrubs with a few red berries and snow resting on branch tips
export function makeWinterBushGeometry(rng) {
  const parts = [];
  const H = 0.62 + rng() * 0.55;
  const twigLow = new THREE.Color('#594943');
  const twigHigh = new THREE.Color('#8a7367');
  const berryCols = [new THREE.Color('#b74a56'), new THREE.Color('#d06d6f')];
  const branchCount = 7 + ((rng() * 5) | 0);
  for (let i = 0; i < branchCount; i++) {
    const ang = rng() * Math.PI * 2;
    const reach = (0.32 + rng() * 0.62) * (H / 0.9);
    const h = H * (0.55 + rng() * 0.5);
    const bx = (rng() - 0.5) * 0.16, bz = (rng() - 0.5) * 0.16;
    const base = new THREE.Vector3(bx, 0, bz);
    const mid = new THREE.Vector3(
      bx + Math.cos(ang) * reach * 0.45, h * 0.55, bz + Math.sin(ang) * reach * 0.45,
    );
    const tip = new THREE.Vector3(bx + Math.cos(ang) * reach, h, bz + Math.sin(ang) * reach);
    const seg1 = cylBetween(base, mid, 0.018 + rng() * 0.012, 0.010 + rng() * 0.006, 4);
    colorize(seg1, (x, y, z, c) => c.copy(twigLow).lerp(twigHigh, clamp(y / H, 0, 1) * 0.45));
    parts.push(seg1);
    const seg2 = cylBetween(mid, tip, 0.010 + rng() * 0.006, 0.003, 3);
    colorize(seg2, (x, y, z, c) => c.copy(twigLow).lerp(twigHigh, clamp(y / H, 0, 1) * 0.55));
    parts.push(seg2);

    if (rng() < 0.65) {
      const ta = ang + (rng() - 0.5) * 1.6;
      const tl = reach * (0.35 + rng() * 0.35);
      const tt = 0.35 + rng() * 0.55;
      const pstart = mid.clone().lerp(tip, 0.25 + rng() * 0.4);
      const pb = new THREE.Vector3(
        pstart.x + Math.cos(ta) * Math.sin(tt) * tl,
        pstart.y + Math.cos(tt) * tl,
        pstart.z + Math.sin(ta) * Math.sin(tt) * tl,
      );
      const twig = cylBetween(pstart, pb, 0.006, 0.002, 3);
      colorize(twig, (x, y, z, c) => c.copy(twigLow).lerp(twigHigh, 0.4));
      parts.push(twig);
    }

    if (rng() < 0.55) {
      const r = 0.045 + rng() * 0.035;
      const snow = new THREE.IcosahedronGeometry(r, 1);
      snow.scale(1.0, 0.55, 1.0);
      snow.translate(tip.x, tip.y + r * 0.18, tip.z);
      const y0 = tip.y - r * 0.2;
      colorize(snow, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp((y - y0) / (r * 0.9), 0, 1)));
      parts.push(snow);
    }

    if (rng() < 0.42) {
      const n = 2 + ((rng() * 4) | 0);
      const bc = berryCols[rng() < 0.5 ? 0 : 1];
      const shade = 0.88 + rng() * 0.22;
      for (let k = 0; k < n; k++) {
        const br = 0.022 + rng() * 0.018;
        const berry = new THREE.IcosahedronGeometry(br, 0);
        const p = base.clone().lerp(tip, 0.35 + rng() * 0.55);
        berry.translate(
          p.x + (rng() - 0.5) * 0.09,
          p.y + (rng() - 0.5) * 0.07,
          p.z + (rng() - 0.5) * 0.09,
        );
        colorize(berry, (x, y, z, c) => c.copy(bc).multiplyScalar(shade));
        parts.push(berry);
      }
    }
  }
  return mergeParts(parts);
}

// ---------------------------------------------------------------- yard dressing
export function makeWoodpile(rng) {
  const parts = [];
  const woodA = new THREE.Color('#6f5844');
  const woodB = new THREE.Color('#4a3a2f');
  const rows = 3;
  for (let row = 0; row < rows; row++) {
    const count = row === 2 ? 4 : 5;
    for (let i = 0; i < count; i++) {
      const r = 0.085 + rng() * 0.016;
      const len = 1.05 + rng() * 0.25;
      const g = new THREE.CylinderGeometry(r, r * 1.04, len, 6, 1);
      g.rotateX(Math.PI / 2);
      const x = (i - (count - 1) / 2) * (r * 2.08) + (row % 2 ? 0.025 : 0);
      const y = r + row * (r * 1.62);
      g.translate(x, y, (rng() - 0.5) * 0.10);
      const shade = 0.18 + rng() * 0.55;
      colorize(g, (px, py, pz, c) => c.copy(woodA).lerp(woodB, shade));
      parts.push(g);
    }
  }
  for (let k = 0; k < 3; k++) {
    const cap = new THREE.IcosahedronGeometry(0.17 + rng() * 0.04, 1);
    cap.scale(0.8, 0.35, 2.2);
    const cy = 0.50 + rng() * 0.03;
    cap.translate((k - 1) * 0.25, cy, (rng() - 0.5) * 0.1);
    colorize(cap, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp((y - 0.43) / 0.14, 0, 1)));
    parts.push(cap);
  }
  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

export function makeBarrel(rng) {
  const parts = [];
  const body = new THREE.CylinderGeometry(0.30, 0.34, 0.78, 10, 2);
  body.translate(0, 0.39, 0);
  colorize(body, (x, y, z, c) => {
    const stripe = Math.abs(Math.sin(x * 16 + z * 8));
    c.set('#6d5039').lerp(new THREE.Color('#4c382a'), 0.22 + 0.32 * stripe);
  });
  parts.push(body);
  for (const hy of [0.18, 0.60]) {
    const rad = 0.345 - hy * 0.05;
    const hoop = new THREE.CylinderGeometry(rad, rad, 0.045, 10, 1, true);
    hoop.translate(0, hy, 0);
    colorize(hoop, (x, y, z, c) => c.set('#3c3734'));
    parts.push(hoop);
  }
  const cap = new THREE.IcosahedronGeometry(0.29, 1);
  cap.scale(1.0, 0.30, 1.0);
  cap.translate(0, 0.79, 0);
  colorize(cap, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp((y - 0.72) / 0.16, 0, 1)));
  parts.push(cap);
  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

export function makeCrate(rng) {
  const parts = [];
  const W = 0.58 + rng() * 0.10, H = 0.48 + rng() * 0.10, D = 0.54 + rng() * 0.08;
  const body = new THREE.BoxGeometry(W, H, D, 3, 2, 3);
  body.translate(0, H / 2, 0);
  colorize(body, (x, y, z, c) => {
    const plank = 0.50 + 0.28 * Math.abs(Math.sin(x * 22 + y * 3.1));
    c.set('#806449').lerp(new THREE.Color('#5a4533'), plank);
  });
  parts.push(body);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.BoxGeometry(0.07, H + 0.02, 0.07);
    post.translate(sx * (W / 2 - 0.025), H / 2, sz * (D / 2 - 0.025));
    colorize(post, (x, y, z, c) => c.set('#4a382a'));
    parts.push(post);
  }
  const snow = new THREE.IcosahedronGeometry(0.32, 1);
  snow.scale(W * 1.15, 0.26, D * 1.15);
  snow.translate(0, H + 0.03, 0);
  colorize(snow, (x, y, z, c) => c.copy(SNOW_SHADE).lerp(SNOW, clamp((y - H - 0.0) / 0.1, 0, 1)));
  parts.push(snow);
  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

// ---------------------------------------------------------------- frozen pond
function makeIceTexture(w = 512, h = 512) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  let seed = 4217;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const g = ctx.createRadialGradient(w * 0.48, h * 0.46, w * 0.05, w * 0.5, h * 0.5, w * 0.58);
  g.addColorStop(0, '#6f8fbe');
  g.addColorStop(0.45, '#8aa7d0');
  g.addColorStop(0.82, '#b9cfe8');
  g.addColorStop(1, '#dbe7f6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // wind-swept frost clouds on the surface
  for (let i = 0; i < 46; i++) {
    const x = rnd() * w, y = rnd() * h;
    const rx = 18 + rnd() * 60, ry = 8 + rnd() * 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd() * Math.PI);
    ctx.fillStyle = `rgba(${226 + rnd() * 24 | 0}, ${234 + rnd() * 18 | 0}, 250, ${0.10 + rnd() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // cracks radiating and crossing
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = w * 0.5 + (rnd() - 0.5) * w * 0.45;
    let y = h * 0.5 + (rnd() - 0.5) * h * 0.45;
    let ang = rnd() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 4 + (rnd() * 5 | 0);
    for (let s = 0; s < steps; s++) {
      ang += (rnd() - 0.5) * 0.9;
      const len = 10 + rnd() * 42;
      x += Math.cos(ang) * len;
      y += Math.sin(ang) * len;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(232, 242, 255, ${0.20 + rnd() * 0.30})`;
    ctx.lineWidth = 0.8 + rnd() * 1.2;
    ctx.stroke();
  }

  // sparse glints
  for (let i = 0; i < 500; i++) {
    const x = rnd() * w, y = rnd() * h;
    ctx.fillStyle = `rgba(240, 246, 255, ${0.15 + rnd() * 0.35})`;
    ctx.fillRect(x, y, 1.2, 1.2);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeIcePond(cx, cz, rx = 10, rz = 7.6) {
  const NSEG = 56;
  const positions = [];
  const uvs = [];
  const indices = [];
  const rim = [];

  positions.push(cx, terrainHeight(cx, cz) + 0.06, cz);
  uvs.push(0.5, 0.5);
  for (let s = 0; s < NSEG; s++) {
    const a = (s / NSEG) * Math.PI * 2;
    const jitter = 1 + 0.10 * Math.sin(a * 3 + 1.7) + 0.05 * Math.sin(a * 7 + 0.4);
    const x = cx + Math.cos(a) * rx * jitter;
    const z = cz + Math.sin(a) * rz * jitter;
    rim.push([x, z]);
    positions.push(x, terrainHeight(x, z) + 0.075, z);
    uvs.push(0.5 + Math.cos(a) * jitter * 0.5, 0.5 + Math.sin(a) * jitter * 0.5);
  }
  for (let s = 0; s < NSEG; s++) {
    const a = 1 + s;
    const b = 1 + ((s + 1) % NSEG);
    // CCW seen from above, so the ice face is visible from the walker
    indices.push(0, b, a);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({
    map: makeIceTexture(),
    color: 0xffffff,
    specular: new THREE.Color('#dfeaff'),
    shininess: 90,
    emissive: new THREE.Color('#1b2948'),
    emissiveIntensity: 0.38,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ice-pond';
  mesh.renderOrder = 1;
  return { mesh, rim };
}
