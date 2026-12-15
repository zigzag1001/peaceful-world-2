// Procedural scenery: trees, fences, windmill, silo, bench, hay bales.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight } from './world.js';
import { makeRng, clamp, valueNoise } from './util.js';
import { IS_WINTER } from './level.js';

export const propMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  flatShading: false,
  emissive: new THREE.Color('#3b3a2c'),
  emissiveIntensity: 0.22,
});

const COL = {
  trunk: new THREE.Color('#4a3a2e'),
  trunkDark: new THREE.Color('#332821'),
  leafDark: new THREE.Color('#41512b'),
  leafMid: new THREE.Color('#6a8040'),
  leafLit: new THREE.Color('#a5b85d'),
  leafGold: new THREE.Color('#b98a3d'),
  wood: new THREE.Color('#6b5238'),
  woodDark: new THREE.Color('#503c2a'),
  metal: new THREE.Color('#6a6a68'),
  rust: new THREE.Color('#a4482f'),
  rustDark: new THREE.Color('#7d3524'),
  stone: new THREE.Color('#8b8377'),
};

const SNOW_CAP = new THREE.Color('#f2f6ff');
const SNOW_CAP_SHADE = new THREE.Color('#c6d3ee');
const SNOW_CAP_WARM = new THREE.Color('#fff6f4');

// small lumpy snow pillow for a fence post top
function makePostSnowCapGeometry(rng) {
  const g = new THREE.SphereGeometry(1, 10, 6);
  const p = g.attributes.position;
  const seed = rng() * 50;
  const sx = 0.075 + rng() * 0.026;
  const sy = 0.032 + rng() * 0.016;
  const sz = sx * (0.86 + rng() * 0.28);
  for (let vi = 0; vi < p.count; vi++) {
    const nx = p.getX(vi), ny = p.getY(vi), nz = p.getZ(vi);
    const lobe = 0.84 + 0.24 * valueNoise(nx * 1.7 + seed, nz * 1.7 - seed)
                      + 0.10 * valueNoise(nx * 4.2 - seed, nz * 4.2 + seed);
    p.setXYZ(vi, nx * sx * lobe, ny * sy * lobe, nz * sz * lobe);
  }
  g.computeVertexNormals();
  colorize(g, (x, y, z, c) => {
    const up = clamp(y / (sy * 1.15), 0, 1);
    c.copy(SNOW_CAP_SHADE).lerp(SNOW_CAP, clamp(up * 1.12, 0, 1));
    c.lerp(SNOW_CAP_WARM, clamp((up - 0.55) / 0.45, 0, 1) * 0.35);
    c.multiplyScalar(0.94 + 0.08 * valueNoise(x * 5.5 + seed, z * 5.5 - seed));
  });
  return { geometry: g, sx, sy, sz };
}

// low, uneven ridge of snow lying along the top of a fence rail
function makeRailSnowGeometry(len, rng) {
  const start = -0.06 + rng() * 0.02;
  const end = len - 0.20 - rng() * 0.02;
  const total = end - start;
  if (total < 0.35) return null;
  const segs = Math.max(3, Math.round(total / (0.24 + rng() * 0.10)));
  const across = 5;
  const xs = [-1, -0.62, 0, 0.62, 1];
  const ys = [0, 0.64, 1, 0.64, 0];
  const baseY = 0.056;
  const pos = [], col = [], uv = [], idx = [];
  const phase = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;
  const c = new THREE.Color();
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const z = start + total * t;
    const endFade = Math.min(1, Math.min(t, 1 - t) * segs / 0.9);
    const w = Math.max(0.02, (
      0.042 + 0.010 * Math.sin(t * 15 + phase)
      + 0.006 * Math.sin(t * 37 + phase2)
      + 0.004 * (rng() - 0.5)
    ) * (0.55 + 0.45 * endFade));
    const h = Math.max(0.008, (
      0.030 + 0.013 * Math.sin(t * 9 + phase * 1.3)
      + 0.007 * Math.sin(t * 23 + phase2 * 1.1)
      + 0.007 * rng()
    ) * (0.08 + 0.92 * endFade));
    const sway = Math.sin(t * 6 + phase) * 0.006 + (rng() - 0.5) * 0.004;
    for (let ci = 0; ci < across; ci++) {
      const x = sway + xs[ci] * w;
      const y = baseY + ys[ci] * h;
      pos.push(x, y, z);
      const up = ys[ci];
      c.copy(SNOW_CAP_SHADE).lerp(SNOW_CAP, up);
      c.lerp(SNOW_CAP_WARM, up * 0.30);
      c.multiplyScalar(0.93 + 0.11 * valueNoise(x * 8 + phase, z * 3 - phase2));
      col.push(c.r, c.g, c.b);
      uv.push((xs[ci] + 1) / 2, t);
    }
  }
  for (let s = 0; s < segs; s++) {
    for (let ci = 0; ci < across - 1; ci++) {
      const a = s * across + ci, b = (s + 1) * across + ci;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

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

function randColor(a, b, rng, out) {
  return out.copy(a).lerp(b, rng());
}

// merge helper: normalises indexed / non-indexed geometries so merging works
function mergeParts(parts) {
  const norm = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(norm, false);
  if (!merged) {
    console.warn('merge failed; attributes:', norm.map((g) => Object.keys(g.attributes).join(',')));
  }
  return merged;
}

// ---------------------------------------------------------------- tree
export function makeTree(rng, opts = {}) {
  const scale = opts.scale ?? 1;
  const autumn = opts.autumn ?? rng() < 0.16;
  const parts = [];

  const trunkH = (2.6 + rng() * 1.6) * scale;
  const trunkR = (0.10 + rng() * 0.11) * scale;
  const lean = (rng() - 0.5) * 0.55 * scale;      // the trunk drifts as it rises

  // --- trunk: three tapered sections, eight sides, jittered bark
  const SEG = 3;
  let r = trunkR * 1.08;
  for (let i = 0; i < SEG; i++) {
    const h = trunkH / SEG;
    const rNext = trunkR * (1.08 - ((i + 1) / SEG) * 0.66);
    const g = new THREE.CylinderGeometry(rNext, r, h, 8, 1);
    const p = g.attributes.position;
    for (let vi = 0; vi < p.count; vi++) {
      const j = 1 + (rng() - 0.5) * 0.16;
      p.setXYZ(vi, p.getX(vi) * j, p.getY(vi), p.getZ(vi) * j);
    }
    g.translate(lean * (i / SEG), h * i + h / 2, 0);
    const yBase = h * i;
    colorize(g, (x, y, z, c) => c
      .copy(COL.trunkDark)
      .lerp(COL.trunk, clamp((y - yBase) / h, 0, 1) * 0.85));
    parts.push(g);
    r = rNext;
  }

  // --- root flare, so the trunk meets the ground instead of floating
  const flare = new THREE.CylinderGeometry(r * 1.15, trunkR * 1.9, trunkH * 0.14, 8, 1);
  flare.translate(0, trunkH * 0.07, 0);
  colorize(flare, (x, y, z, c) => c.copy(COL.trunkDark).multiplyScalar(0.9));
  parts.push(flare);

  const rootCount = 3 + (rng() * 2 | 0);
  for (let i = 0; i < rootCount; i++) {
    const a = (i / rootCount) * Math.PI * 2 + rng() * 0.7;
    const len = trunkR * (2.8 + rng() * 2.0);
    const g = new THREE.CylinderGeometry(trunkR * 0.16, trunkR * 0.5, len, 5, 1);
    g.translate(0, len / 2, 0);
    g.rotateZ(Math.PI * 0.44);
    g.rotateY(a);
    g.translate(0, trunkR * 0.5, 0);
    colorize(g, (x, y, z, c) => c.copy(COL.trunkDark).multiplyScalar(0.88));
    parts.push(g);
  }

  // --- branches: main limbs, some forking into a thinner twig
  const branchCount = 4 + (rng() * 3 | 0);
  for (let i = 0; i < branchCount; i++) {
    const ang = rng() * Math.PI * 2;
    const ay = trunkH * (0.42 + rng() * 0.46);
    const len = (0.8 + rng() * 1.2) * scale * (1.2 - (ay / trunkH) * 0.5);
    const tilt = 0.5 + rng() * 0.6;
    const br = new THREE.CylinderGeometry(trunkR * 0.10, trunkR * 0.30, len, 5, 1);
    br.translate(0, len / 2, 0);
    br.rotateZ(tilt);
    br.rotateY(ang);
    br.translate(0, ay, 0);
    colorize(br, (x, y, z, c) => c.copy(COL.trunkDark));
    parts.push(br);

    if (rng() < 0.6) {
      const tl = len * (0.42 + rng() * 0.3);
      const tw = new THREE.CylinderGeometry(trunkR * 0.04, trunkR * 0.10, tl, 4, 1);
      tw.translate(0, tl / 2, 0);
      tw.rotateZ(tilt * 0.35 + rng() * 0.4);
      tw.rotateY(ang + (rng() - 0.5) * 0.9);
      tw.translate(0, ay + len * 0.62, 0);
      colorize(tw, (x, y, z, c) => c.copy(COL.trunkDark));
      parts.push(tw);
    }
  }

  // --- canopy: nested clumps — coarse core, leafy shell, ragged tufts
  const canopyR = (1.75 + rng() * 0.8) * scale;
  const canopyY = trunkH + canopyR * 0.30;
  const lit = autumn ? COL.leafGold : COL.leafLit;
  const mid = autumn ? COL.leafGold.clone().multiplyScalar(0.8) : COL.leafMid;

  const clump = (px, py, pz, radius, detail, squash) => {
    const g = new THREE.IcosahedronGeometry(radius, detail);
    const p = g.attributes.position;
    for (let vi = 0; vi < p.count; vi++) {
      const s = 0.88 + rng() * 0.24;
      p.setXYZ(vi, p.getX(vi) * s, p.getY(vi) * s * squash, p.getZ(vi) * s);
    }
    g.translate(px, py, pz);
    const tint = 0.82 + rng() * 0.30;          // per-clump shade variation
    colorize(g, (x, y, z, c) => {
      const up = clamp((y - canopyY) / (canopyR * 1.15), -1, 1);
      c.copy(COL.leafDark)
        .lerp(mid, clamp(up * 0.8 + 0.6, 0, 1))
        .lerp(lit, clamp(up * 0.75, 0, 1));
      c.multiplyScalar(tint);
      // faint brightening toward each lobe's rim: without it the crown reads
      // as one flat mass when it is backlit by the setting sun
      const rad = Math.hypot(x - px, y - py, z - pz) / radius;
      c.multiplyScalar(1 + 0.22 * clamp(rad - 0.55, 0, 1));
    });
    parts.push(g);
  };

  // core mass — subdivided, this is what the eye lands on
  const coreCount = 4 + (rng() * 3 | 0);
  for (let i = 0; i < coreCount; i++) {
    const u = rng() * Math.PI * 2;
    const rad = canopyR * rng() * 0.42;
    clump(
      Math.cos(u) * rad + lean * 0.6,
      canopyY + (rng() - 0.5) * canopyR * 0.55,
      Math.sin(u) * rad,
      canopyR * (0.20 + rng() * 0.10),
      2,
      0.88,
    );
  }

  // outer shell — many smaller leafy lobes, so the crown reads as a rounded
  // tree rather than a few giant faceted chunks with gaps between them
  const shellCount = 22 + (rng() * 7 | 0);
  for (let i = 0; i < shellCount; i++) {
    const u = (i / shellCount) * Math.PI * 2 + rng() * 0.4;
    const v = 0.10 + rng() * 0.84;
    const ring = Math.sin(v * Math.PI) * (0.90 + rng() * 0.20);
    clump(
      Math.cos(u) * canopyR * ring + lean * 0.6,
      canopyY + (v - 0.45) * canopyR * 1.08,
      Math.sin(u) * canopyR * ring,
      canopyR * (0.19 + rng() * 0.10),
      1,
      0.84 + rng() * 0.16,
    );
  }

  // skirt: lower lobes that droop past the crown, so the canopy meets the
  // branches instead of floating above them
  const skirtCount = 8 + (rng() * 4 | 0);
  for (let i = 0; i < skirtCount; i++) {
    const u = (i / skirtCount) * Math.PI * 2 + rng() * 0.5;
    const ring = 0.93 + rng() * 0.22;
    clump(
      Math.cos(u) * canopyR * ring + lean * 0.6,
      canopyY - canopyR * (0.34 + rng() * 0.26),
      Math.sin(u) * canopyR * ring,
      canopyR * (0.15 + rng() * 0.10),
      1,
      0.9,
    );
  }

  // ragged tufts, so the silhouette is broken rather than a clean dome
  const tuftCount = 14 + (rng() * 7 | 0);
  for (let i = 0; i < tuftCount; i++) {
    const u = rng() * Math.PI * 2;
    const v = rng();
    const ring = Math.sin(v * Math.PI) * (1.02 + rng() * 0.20);
    clump(
      Math.cos(u) * canopyR * ring + lean * 0.6,
      canopyY + (v - 0.42) * canopyR * 1.18,
      Math.sin(u) * canopyR * ring,
      canopyR * (0.10 + rng() * 0.08),
      1,
      1.0,
    );
  }

  const mesh = new THREE.Mesh(mergeParts(parts), propMaterial);
  mesh.castShadow = false;
  return mesh;
}

// ---------------------------------------------------------------- fence
export function makeFence(points, rng, opts = {}) {
  const parts = [];
  const gap = opts.gap ?? 2.6;

  // sample along the polyline at fixed spacing
  const posts = [];
  let carry = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    let t = carry;
    while (t < len) {
      const x = ax + (bx - ax) * (t / len);
      const z = az + (bz - az) * (t / len);
      posts.push([x, z, Math.atan2(bx - ax, bz - az)]);
      t += gap;
    }
    carry = t - len;
  }

  for (let i = 0; i < posts.length; i++) {
    const [x, z, ang] = posts[i];
    const y = terrainHeight(x, z);
    const h = 1.02 + rng() * 0.22;
    const g = new THREE.BoxGeometry(0.13, h, 0.13);
    g.translate(0, h / 2, 0);
    g.rotateY(ang + (rng() - 0.5) * 0.15);
    g.translate(x, y - 0.08, z);
    colorize(g, (px, py, pz, c) => c.copy(COL.woodDark).lerp(COL.wood, rng()));
    parts.push(g);
    if (IS_WINTER) {
      // a small lumpy pillow of snow settled on the post top
      const yTop = y - 0.08 + h;
      const cap = makePostSnowCapGeometry(rng);
      cap.geometry.translate(x, yTop + cap.sy * 0.30, z);
      parts.push(cap.geometry);
      // an occasional little drift clump on the corner
      if (rng() < 0.5) {
        const lump = new THREE.SphereGeometry(1, 8, 5);
        const r = 0.032 + rng() * 0.020;
        const a = rng() * Math.PI * 2;
        lump.scale(r, r * 0.55, r * 0.8);
        lump.translate(
          x + Math.cos(a) * cap.sx * 0.72,
          yTop + cap.sy * 0.18,
          z + Math.sin(a) * cap.sz * 0.72,
        );
        colorize(lump, (px, py, pz, c) => c.copy(SNOW_CAP_SHADE).lerp(SNOW_CAP, 0.65));
        parts.push(lump);
      }
    }

    // rails: span post to post in 3D so they follow the slope instead of
    // stepping down it, and run a little past each post so there is no gap
    if (i < posts.length - 1) {
      const [x2, z2] = posts[i + 1];
      const y2 = terrainHeight(x2, z2);
      const dx = x2 - x, dz = z2 - z;
      const flat = Math.hypot(dx, dz);
      if (flat < gap * 1.6) {
        for (const rh of [0.48, 0.86]) {
          const from = new THREE.Vector3(x, y + rh, z);
          const to = new THREE.Vector3(x2, y2 + rh, z2);
          const dir = new THREE.Vector3().subVectors(to, from);
          const len = dir.length() + 0.26;
          const rail = new THREE.BoxGeometry(0.075, 0.11, len);
          rail.translate(0, 0, len / 2 - 0.13);
          const q = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 0, 1), dir.normalize(),
          );
          rail.applyQuaternion(q);
          rail.translate(from.x, from.y, from.z);
          colorize(rail, (px, py, pz, c) => c.copy(COL.wood).lerp(COL.woodDark, rng() * 0.6));
          parts.push(rail);
          if (IS_WINTER) {
            // a low, uneven ridge of snow along the top of the rail
            const snow = makeRailSnowGeometry(len, rng);
            if (snow) {
              snow.applyQuaternion(q);
              snow.translate(from.x, from.y, from.z);
              parts.push(snow);
            }
          }
        }
      }
    }
  }

  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

// ---------------------------------------------------------------- windmill
function strut(ax, ay, az, bx, by, bz, radius, colorFn) {
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(radius, radius, len, 4, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  colorize(g, colorFn);
  return g;
}

export function makeWindmill() {
  const group = new THREE.Group();
  const parts = [];
  const H = 8.2;
  const baseR = 1.35, topR = 0.52;

  const corner = (r, s) => [Math.cos(s * Math.PI / 2 + Math.PI / 4) * r * 1.414,
    Math.sin(s * Math.PI / 2 + Math.PI / 4) * r * 1.414];
  for (let s = 0; s < 4; s++) {
    const [bx, bz] = corner(baseR, s);
    const [tx, tz] = corner(topR, s);
    parts.push(strut(bx, 0, bz, tx, H, tz, 0.085,
      (x, y, z, c) => c.copy(COL.woodDark).lerp(COL.wood, clamp(y / H, 0, 1) * 0.85)));
  }
  // horizontal rings
  for (const lvl of [0.16, 0.42, 0.68, 0.93]) {
    const y = H * lvl;
    const r = baseR + (topR - baseR) * lvl;
    const pts = [];
    for (let s = 0; s < 4; s++) {
      const [x, z] = corner(r, s);
      pts.push([x, y, z]);
    }
    for (let s = 0; s < 4; s++) {
      const p = pts[s], q2 = pts[(s + 1) % 4];
      parts.push(strut(p[0], p[1], p[2], q2[0], q2[1], q2[2], 0.045,
        (x, y2, z, c) => c.copy(COL.wood)));
    }
  }
  // diagonal cross-braces on each face
  for (let s = 0; s < 4; s++) {
    const lvl0 = 0.16, lvl1 = 0.42;
    const r0 = baseR + (topR - baseR) * lvl0, r1 = baseR + (topR - baseR) * lvl1;
    const [ax, az] = corner(r0, s);
    const [bx2, bz2] = corner(r1, (s + 1) % 4);
    parts.push(strut(ax, H * lvl0, az, bx2, H * lvl1, bz2, 0.035,
      (x, y, z, c) => c.copy(COL.woodDark)));
  }

  // platform + head
  const plat = new THREE.BoxGeometry(1.5, 0.12, 1.5);
  plat.translate(0, H + 0.06, 0);
  colorize(plat, (x, y, z, c) => c.copy(COL.woodDark));
  parts.push(plat);

  const head = new THREE.BoxGeometry(0.5, 0.55, 0.8);
  head.translate(0, H + 0.4, 0);
  colorize(head, (x, y, z, c) => c.copy(COL.metal));
  parts.push(head);

  const body = new THREE.Mesh(mergeParts(parts), propMaterial);
  group.add(body);

  // rotating wheel
  const wheel = new THREE.Group();
  const wp = [];
  const hub = new THREE.CylinderGeometry(0.17, 0.17, 0.34, 8);
  hub.rotateX(Math.PI / 2);
  colorize(hub, (x, y, z, c) => c.copy(COL.rust));
  wp.push(hub);
  const blades = 14;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.30, 1.5, 0.03);
    g.translate(0, 0.95, 0);
    g.rotateY(0.35);
    g.rotateZ(a);
    colorize(g, (x, y, z, c) => c.copy(COL.metal).lerp(COL.rust, (i % 3) * 0.22));
    wp.push(g);
  }
  // outer rim hoop
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2;
    const R = 1.72;
    wp.push(strut(Math.cos(a0) * R, Math.sin(a0) * R, 0, Math.cos(a1) * R, Math.sin(a1) * R, 0, 0.025,
      (x, y, z, c) => c.copy(COL.metal)));
  }
  const wheelMesh = new THREE.Mesh(mergeParts(wp), propMaterial);
  wheel.add(wheelMesh);
  wheel.position.set(0, H + 0.42, 0.42);
  group.add(wheel);

  // tail vane
  const vp = [];
  const vane = new THREE.BoxGeometry(1.15, 0.8, 0.05);
  vane.translate(0, H + 0.55, -1.25);
  colorize(vane, (x, y, z, c) => c.copy(COL.metal));
  vp.push(vane);
  vp.push(strut(0, H + 0.42, -0.4, 0, H + 0.55, -1.3, 0.05, (x, y, z, c) => c.copy(COL.woodDark)));
  group.add(new THREE.Mesh(mergeParts(vp), propMaterial));

  group.userData.wheel = wheel;
  return group;
}

// ---------------------------------------------------------------- silo
export function makeSilo(rng) {
  const parts = [];
  const r = 3.0, h = 6.4, seg = 18;

  const body = new THREE.CylinderGeometry(r, r * 1.02, h, seg, 3, true);
  body.translate(0, h / 2, 0);
  colorize(body, (x, y, z, c) => {
    const rust = clamp(y / h, 0, 1);
    c.copy(COL.rustDark).lerp(COL.rust, 0.35 + rust * 0.5);
    c.multiplyScalar(0.88 + rng() * 0.22);
  });
  parts.push(body);

  const dome = new THREE.SphereGeometry(r, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.55, 1);
  dome.translate(0, h, 0);
  colorize(dome, (x, y, z, c) => c.copy(COL.rustDark).multiplyScalar(0.9));
  parts.push(dome);

  // hoops
  for (let i = 0; i < 5; i++) {
    const y = 0.6 + (i / 4) * (h - 1.2);
    const hoop = new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.09, seg, 1, true);
    hoop.translate(0, y, 0);
    colorize(hoop, (x, yy, z, c) => c.copy(COL.rustDark).multiplyScalar(0.75));
    parts.push(hoop);
  }

  const door = new THREE.BoxGeometry(0.9, 1.5, 0.15);
  door.translate(0, 0.75, r * 0.98);
  colorize(door, (x, y, z, c) => c.copy(COL.woodDark));
  parts.push(door);

  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

// ---------------------------------------------------------------- bench
export function makeBench() {
  const parts = [];
  const seat = new THREE.BoxGeometry(1.9, 0.10, 0.46);
  seat.translate(0, 0.46, 0);
  parts.push(seat);
  const back = new THREE.BoxGeometry(1.9, 0.42, 0.08);
  back.translate(0, 0.74, -0.20);
  back.rotateX(0.12);
  parts.push(back);
  for (const sx of [-0.8, 0.8]) {
    const leg = new THREE.BoxGeometry(0.10, 0.46, 0.40);
    leg.translate(sx, 0.23, 0);
    parts.push(leg);
  }
  for (let i = 0; i < parts.length; i++) {
    colorize(parts[i], (x, y, z, c) => c.copy(COL.wood).lerp(COL.woodDark, (i % 2) * 0.5));
  }
  return new THREE.Mesh(mergeParts(parts), propMaterial);
}

// ---------------------------------------------------------------- hay bale
export function makeHayBale(rng) {
  const g = new THREE.CylinderGeometry(0.62, 0.62, 1.15, 10, 1);
  g.rotateZ(Math.PI / 2);
  g.translate(0, 0.62, 0);
  colorize(g, (x, y, z, c) => c.copy(COL.leafGold).lerp(COL.wood, 0.35 + rng() * 0.3));
  return new THREE.Mesh(g, propMaterial);
}

// ---------------------------------------------------------------- scatter
export function scatterTrees(rng, count, opts = {}) {
  const group = new THREE.Group();
  const colliders = [];
  const avoid = opts.avoid ?? [];
  const placed = [];

  let tries = 0;
  let made = 0;
  while (made < count && tries < count * 40) {
    tries++;
    const a = rng() * Math.PI * 2;
    const rad = 22 + Math.sqrt(rng()) * (opts.maxRadius ?? 170);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.hypot(x, z) > 215) continue;

    let ok = true;
    for (const p of placed) {
      if (Math.hypot(x - p[0], z - p[1]) < 9) { ok = false; break; }
    }
    if (!ok) continue;
    for (const c of avoid) {
      if (Math.hypot(x - c.x, z - c.z) < c.r) { ok = false; break; }
    }
    if (!ok) continue;

    const scale = (opts.minScale ?? 0.85) + rng() * (opts.scaleRange ?? 1.1);
    const tree = makeTree(rng, { scale, autumn: rng() < (opts.autumnChance ?? 0.18) });
    tree.position.set(x, terrainHeight(x, z) - 0.15, z);
    tree.rotation.y = rng() * Math.PI * 2;
    group.add(tree);
    placed.push([x, z]);
    colliders.push({ x, z, r: 0.55 * scale + 0.4 });
    made++;
  }
  return { group, colliders };
}
