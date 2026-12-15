// Hand-built farm buildings, merged into a handful of draw calls.
// The earlier image-to-3D GLBs read as fantasy tree stumps / ruins; these are
// painted, storybook farmhouse, red barn and timber lodge forms that fit the
// golden-hour references.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGroundShadow } from './terrain.js';
import { terrainHeight } from './world.js';
import { makeRng, clamp } from './util.js';
import { IS_WINTER } from './level.js';

const C = {
  trim: '#f2e4c8',
  trimShade: '#cdbb9b',
  whiteWall: '#e9dcc3',
  whiteWallShade: '#c9b89b',
  redWall: '#a84436',
  redWallShade: '#7f2f28',
  timber: '#9c7a58',
  timberShade: '#6e523b',
  stone: '#968a7b',
  stoneShade: '#6d6358',
  wood: '#6a4b34',
  woodDark: '#3f2d21',
  woodWarm: '#8c5c39',
  roofRed: '#b5684a',
  roofRedShade: '#824935',
  roofSlate: '#59606d',
  roofSlateShade: '#3c404b',
  roofDark: '#40394a',
  roofDarkShade: '#2b2735',
  brick: '#a05f45',
  brickShade: '#774532',
  glass: '#ffd08a',
  glassDim: '#e0a568',
  shutter: '#4e5d44',
  shutterShade: '#35412f',
};

const buildingMat = new THREE.MeshLambertMaterial({
  vertexColors: true,
  flatShading: true,
  emissive: new THREE.Color('#2a1e16'),
  emissiveIntensity: 0.18,
  side: THREE.DoubleSide,
});

const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true });

const tmpColor = new THREE.Color();

function colorize(geo, color) {
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  const base = color instanceof THREE.Color ? color : new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    tmpColor.copy(base);
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Box with optional shading function and segment counts.
function box(parts, size, pos, color, opts = {}) {
  const [w, h, d] = size;
  const [sw, sh, sd] = opts.seg ?? [1, 1, 1];
  const g = new THREE.BoxGeometry(w, h, d, sw, sh, sd);
  if (typeof color === 'function') {
    const p = g.attributes.position;
    const arr = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      color(p.getX(i), p.getY(i), p.getZ(i), c);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  } else {
    colorize(g, color);
  }
  if (opts.rotX) g.rotateX(opts.rotX);
  if (opts.rotY) g.rotateY(opts.rotY);
  if (opts.rotZ) g.rotateZ(opts.rotZ);
  g.translate(pos[0], pos[1], pos[2]);
  parts.push(g);
  return g;
}

function finish(parts) {
  const norm = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  // Some primitives carry no uv; normalise so they can merge with the boxes.
  for (const g of norm) {
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
  }
  const merged = mergeGeometries(norm, false);
  if (!merged) console.warn('building merge failed');
  return merged;
}

// ---------------------------------------------------------------- shared bits
function addBody(parts, { w, d, h, color, shade, verticalPlanks = false, y = 0 }) {
  const base = new THREE.Color(color);
  const dark = new THREE.Color(shade);
  box(parts, [w, h, d], [0, y + h / 2, 0], (x, yy, z, c) => {
    const t = 1 - (yy + h / 2) / h;                  // darker toward the ground
    const stripe = verticalPlanks
      ? 0.88 + 0.12 * Math.abs(Math.sin((x + w * 0.5) * 1.35 + Math.floor((x + w * 0.5) * 0.9)))
      : 1;
    c.copy(base).lerp(dark, t * (verticalPlanks ? 0.35 : 0.24)).multiplyScalar(stripe);
  }, { seg: [verticalPlanks ? Math.max(4, Math.round(w / 0.9)) : 1, 3, 1] });
}

function addFoundation(parts, { w, d, h = 0.55 }) {
  box(parts, [w + 0.16, h, d + 0.16], [0, h / 2, 0], (x, y, z, c) => {
    const n = 0.88 + 0.14 * Math.abs(Math.sin(x * 2.7 + z * 1.9));
    c.set(C.stone).lerp(new THREE.Color(C.stoneShade), 0.35 + 0.25 * n);
  }, { seg: [Math.max(4, Math.round(w / 1.1)), 1, 1] });
}

function addGableRoof(parts, { w, d, wallH, roofH, overhang = 0.6, color, shade, thick = 0.2, ribs = true }) {
  const half = d / 2;
  const slopeLen = Math.hypot(half, roofH);
  const ang = Math.atan2(roofH, half);
  const L = w + overhang * 2;
  const Ls = slopeLen + overhang;
  const cy = wallH + roofH - Math.sin(ang) * Ls / 2;
  const cz = Math.cos(ang) * Ls / 2;
  const base = new THREE.Color(color);
  const dark = new THREE.Color(shade);

  for (const side of [1, -1]) {
    const g = new THREE.BoxGeometry(L, thick, Ls, Math.max(6, Math.round(L * 1.1)), 1, 3);
    const p = g.attributes.position;
    const arr = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      // broad sun-faded bands + a little tile-to-tile variation
      const x = p.getX(i), z = p.getZ(i);
      const row = Math.floor((z + Ls / 2) / 0.55);
      const band = 0.82 + 0.16 * ((Math.sin(x * 0.9 + row * 0.7) + 1) * 0.5);
      const tile = 0.94 + 0.10 * Math.abs(Math.sin(x * 3.1 + row * 1.9));
      c.copy(base).lerp(dark, 0.25 + 0.18 * ((row & 1) ? 1 : 0)).multiplyScalar(band * tile);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.rotateX(side * ang);
    g.translate(0, cy, side * cz);
    parts.push(g);

    if (IS_WINTER) {
      // a thick drape of snow over the whole slope
      const sg = new THREE.BoxGeometry(L + 0.08, thick * 1.5, Ls + 0.06, Math.max(5, Math.round(L * 0.7)), 1, 3);
      const sp = sg.attributes.position;
      const sarr = new Float32Array(sp.count * 3);
      const snowBase = new THREE.Color('#e8eefc');
      const snowShade = new THREE.Color('#b9c7e6');
      const sc = new THREE.Color();
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
        const n = 0.5 + 0.5 * Math.sin(x * 1.1 + z * 1.9 + side * 2.3);
        const edge = Math.abs(x) / (L * 0.5);
        sc.copy(snowBase).lerp(snowShade, clamp(0.16 + 0.34 * n + edge * 0.22, 0, 1));
        // a little lumpiness so the snow is not a flat plank
        sp.setY(i, y + (n - 0.5) * 0.08);
        sarr[i * 3] = sc.r; sarr[i * 3 + 1] = sc.g; sarr[i * 3 + 2] = sc.b;
      }
      sg.setAttribute('color', new THREE.BufferAttribute(sarr, 3));
      sg.rotateX(side * ang);
      sg.translate(0, cy + Math.cos(ang) * 0.20, side * (cz + Math.sin(ang) * 0.20));
      parts.push(sg);
    }

    if (ribs && !IS_WINTER) {
      for (let r = 1; r <= 4; r++) {
        const t = r / 5;
        const y = wallH + roofH - Math.sin(ang) * (Ls * t);
        const z = side * Math.cos(ang) * (Ls * t);
        box(parts, [L + 0.04, 0.045, 0.075], [0, y + 0.09, z], dark);
      }
    }
  }
  // ridge cap
  box(parts, [L + 0.12, 0.13, 0.34], [0, wallH + roofH + 0.08, 0], dark);
  if (IS_WINTER) {
    box(parts, [L + 0.18, 0.22, 0.46], [0, wallH + roofH + 0.18, 0],
      (px, py, pz, c) => {
        const n = 0.5 + 0.5 * Math.sin(px * 1.7 + pz * 2.3);
        c.set('#e8eefc').lerp(new THREE.Color('#bccae8'), 0.18 + 0.30 * n);
      }, { seg: [Math.max(4, Math.round(L * 0.7)), 1, 1] });
  }
}

function addGableEnds(parts, { w, d, wallH, roofH, color, shade }) {
  const base = new THREE.Color(color);
  const dark = new THREE.Color(shade);
  for (const side of [1, -1]) {
    const x = side * w / 2;
    const pos = side > 0
      ? [x, wallH, -d / 2, x, wallH + roofH, 0, x, wallH, d / 2]
      : [x, wallH, d / 2, x, wallH + roofH, 0, x, wallH, -d / 2];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.5, 1, 1, 0], 2));
    const arr = new Float32Array(9);
    for (let i = 0; i < 3; i++) {
      tmpColor.copy(base).lerp(dark, i === 1 ? 0.05 : 0.18);
      arr[i * 3] = tmpColor.r; arr[i * 3 + 1] = tmpColor.g; arr[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
}

function addChimney(parts, { x, z, wallH, roofH, color, shade }) {
  box(parts, [0.72, roofH * 0.9 + 1.2, 0.72], [x, wallH + roofH * 0.55, z], (px, py, pz, c) => {
    const n = 0.88 + 0.2 * Math.abs(Math.sin(px * 3.1 + py * 2.3 + pz));
    c.set(color).lerp(new THREE.Color(shade), 0.4).multiplyScalar(n);
  }, { seg: [1, 3, 1] });
  box(parts, [0.92, 0.14, 0.92], [x, wallH + roofH * 1.0 + 0.62, z], shade);
  box(parts, [0.18, 0.28, 0.62], [x, wallH + roofH * 1.0 + 0.82, z], shade);
  if (IS_WINTER) {
    box(parts, [1.02, 0.15, 1.02], [x, wallH + roofH * 1.0 + 0.71, z],
      (px, py, pz, c) => c.set('#e8eefc').lerp(new THREE.Color('#bccae8'), 0.22));
  }
}

function pushWindow(parts, glassParts, wx, wy, wz, rotY, opts = {}) {
  const w = opts.w ?? 0.88;
  const h = opts.h ?? 1.16;
  const trim = opts.trim ?? C.trim;
  const local = [];
  const gl = [];
  // frame
  box(local, [w + 0.30, 0.12, 0.13], [0, h / 2 + 0.06, 0.03], trim);
  box(local, [w + 0.30, 0.12, 0.13], [0, -h / 2 - 0.06, 0.03], trim);
  box(local, [0.12, h + 0.24, 0.13], [-w / 2 - 0.06, 0, 0.03], trim);
  box(local, [0.12, h + 0.24, 0.13], [w / 2 + 0.06, 0, 0.03], trim);
  // glass, slightly recessed behind the frame
  box(gl, [w, h, 0.04], [0, 0, 0.07], opts.glass ?? C.glass);
  // mullions
  box(local, [0.055, h, 0.07], [0, 0, 0.11], opts.mullion ?? C.woodDark);
  box(local, [w, 0.055, 0.07], [0, 0, 0.11], opts.mullion ?? C.woodDark);
  // sill
  box(local, [w + 0.42, 0.10, 0.24], [0, -h / 2 - 0.15, 0.10], opts.sill ?? trim);
  if (opts.shutters) {
    const sw = w * 0.38;
    const sc = opts.shutters;
    box(local, [sw, h + 0.08, 0.08], [-w / 2 - 0.22 - sw / 2, 0, 0.05], sc);
    box(local, [sw, h + 0.08, 0.08], [w / 2 + 0.22 + sw / 2, 0, 0.05], sc);
    for (const sx of [-1, 1]) {
      box(local, [sw * 0.7, 0.055, 0.03], [sx * (w / 2 + 0.22 + sw / 2), h * 0.2, 0.095], C.shutterShade);
      box(local, [sw * 0.7, 0.055, 0.03], [sx * (w / 2 + 0.22 + sw / 2), -h * 0.2, 0.095], C.shutterShade);
    }
  }
  for (const g of local) { g.rotateY(rotY); g.translate(wx, wy, wz); parts.push(g); }
  for (const g of gl) { g.rotateY(rotY); g.translate(wx, wy, wz); glassParts.push(g); }
}

function pushDoor(parts, wx, wy, wz, rotY, opts = {}) {
  const w = opts.w ?? 1.02;
  const h = opts.h ?? 2.05;
  const trim = opts.trim ?? C.trim;
  const wood = opts.wood ?? C.wood;
  const local = [];
  box(local, [w + 0.34, 0.14, 0.16], [0, h / 2 + 0.07, 0.04], trim);
  box(local, [0.15, h + 0.14, 0.16], [-w / 2 - 0.09, 0, 0.04], trim);
  box(local, [0.15, h + 0.14, 0.16], [w / 2 + 0.09, 0, 0.04], trim);
  // panel door
  box(local, [w, h, 0.10], [0, 0, 0.05], (x, y, z, c) => {
    const seam = 0.88 + 0.12 * Math.abs(Math.sin((x + w / 2) * 7.2));
    c.set(wood).multiplyScalar(seam * (0.92 + 0.08 * Math.cos(y * 2.1)));
  }, { seg: [Math.max(2, Math.round(w * 3)), 2, 1] });
  // inset panels / boards
  for (const sx of [-1, 1]) {
    box(local, [w * 0.36, h * 0.34, 0.045], [sx * w * 0.24, h * 0.21, 0.105], C.woodDark);
    box(local, [w * 0.36, h * 0.34, 0.045], [sx * w * 0.24, -h * 0.22, 0.105], C.woodDark);
  }
  box(local, [0.07, h + 0.05, 0.035], [0, 0, 0.12], trim);
  // knob
  box(local, [0.10, 0.10, 0.07], [w * 0.34, -0.02, 0.14], '#d8b171');
  for (const g of local) { g.rotateY(rotY); g.translate(wx, wy, wz); parts.push(g); }
}

function addPorch(parts, { frontZ, w, depth = 1.95, floorY = 0.44, height = 2.55, trim = C.trim }) {
  const z0 = frontZ;
  const zc = z0 + depth / 2;
  // deck
  box(parts, [w, 0.16, depth], [0, floorY - 0.08, zc], (x, y, z, c) => {
    c.set(C.wood).lerp(new THREE.Color(C.woodDark), 0.25 + 0.15 * Math.abs(Math.sin(x * 3.0)));
  }, { seg: [Math.max(5, Math.round(w / 0.9)), 1, 1] });
  // fascia board under the deck edge
  box(parts, [w + 0.08, 0.16, 0.12], [0, floorY - 0.25, z0 + depth], trim);
  // roof
  box(parts, [w + 0.35, 0.13, depth + 0.35], [0, height, zc + 0.04], (x, y, z, c) => {
    c.set(C.trim).lerp(new THREE.Color(C.trimShade), 0.25 + 0.12 * Math.abs(Math.sin(x * 1.3)));
  }, { seg: [5, 1, 1] });
  // posts
  const postXs = [-w / 2 + 0.14, -w * 0.22, w * 0.22, w / 2 - 0.14];
  for (const px of postXs) {
    box(parts, [0.15, height - floorY, 0.15], [px, (height + floorY) / 2, z0 + depth - 0.10], trim);
    box(parts, [0.25, 0.10, 0.25], [px, floorY + 0.08, z0 + depth - 0.10], trim);
    box(parts, [0.24, 0.10, 0.24], [px, height - 0.08, z0 + depth - 0.10], trim);
  }
  // railing: left and right of the centre steps
  const railY = floorY + 0.88;
  for (const seg of [
    [-w / 2 + 0.14, -0.95],
    [0.95, w / 2 - 0.14],
  ]) {
    const len = seg[1] - seg[0];
    const cx = (seg[0] + seg[1]) / 2;
    box(parts, [len, 0.08, 0.09], [cx, railY, z0 + depth - 0.10], trim);
    box(parts, [len, 0.06, 0.07], [cx, floorY + 0.26, z0 + depth - 0.10], trim);
    const n = Math.max(2, Math.round(len / 0.42));
    for (let i = 0; i < n; i++) {
      const bx = seg[0] + (i + 0.5) * (len / n);
      box(parts, [0.055, railY - floorY - 0.18, 0.055], [bx, (railY + floorY + 0.14) / 2, z0 + depth - 0.10], trim);
    }
  }
  // wrap-around end railings
  for (const sx of [-1, 1]) {
    const ex = sx * (w / 2 - 0.10);
    box(parts, [0.09, 0.08, depth - 0.3], [ex, railY, z0 + depth / 2], trim);
    box(parts, [0.07, 0.06, depth - 0.3], [ex, floorY + 0.26, z0 + depth / 2], trim);
    for (let i = 0; i < 3; i++) {
      box(parts, [0.055, railY - floorY - 0.18, 0.055], [ex, (railY + floorY + 0.14) / 2, z0 + 0.45 + i * (depth - 0.9) / 2], trim);
    }
  }
  // steps down to the path
  box(parts, [1.85, 0.16, 0.46], [0, 0.26, z0 + depth + 0.23], (x, y, z, c) => c.set(C.stone).lerp(new THREE.Color(C.stoneShade), 0.25));
  box(parts, [1.95, 0.14, 0.46], [0, 0.10, z0 + depth + 0.69], (x, y, z, c) => c.set(C.stone).lerp(new THREE.Color(C.stoneShade), 0.4));
}

// Big double barn doors with white X braces.
function addBarnDoor(parts, wx, wy, wz, rotY, opts = {}) {
  const w = opts.w ?? 3.4;
  const h = opts.h ?? 2.85;
  const trim = opts.trim ?? C.trim;
  const local = [];
  // outer frame
  box(local, [w + 0.34, 0.16, 0.16], [0, h / 2 + 0.08, 0.04], trim);
  box(local, [0.17, h + 0.16, 0.16], [-w / 2 - 0.085, 0, 0.04], trim);
  box(local, [0.17, h + 0.16, 0.16], [w / 2 + 0.085, 0, 0.04], trim);
  // two leaves
  for (const sx of [-1, 1]) {
    const cx = sx * w * 0.25;
    box(local, [w * 0.48, h, 0.10], [cx, 0, 0.05], (x, y, z, c) => {
      const seam = 0.86 + 0.14 * Math.abs(Math.sin((x * 3.4)));
      c.set(C.wood).lerp(new THREE.Color(C.woodWarm), 0.25).multiplyScalar(seam);
    }, { seg: [4, 3, 1] });
    // Z / X braces in cream
    const ang = Math.atan2(h * 0.80, w * 0.40);
    const len = Math.hypot(w * 0.40, h * 0.80);
    box(local, [len, 0.11, 0.07], [cx, 0, 0.12], trim, { rotZ: ang });
    box(local, [len, 0.11, 0.07], [cx, 0, 0.12], trim, { rotZ: -ang });
    box(local, [w * 0.42, 0.11, 0.07], [cx, h * 0.34, 0.12], trim);
    box(local, [w * 0.42, 0.11, 0.07], [cx, -h * 0.34, 0.12], trim);
  }
  // centre seam
  box(local, [0.10, h + 0.04, 0.11], [0, 0, 0.10], C.woodDark);
  for (const g of local) { g.rotateY(rotY); g.translate(wx, wy, wz); parts.push(g); }
}

// Small square cupola with a pyramidal roof.
function addCupola(parts, glassParts, { x, y, z, size = 0.95, color, roofColor }) {
  box(parts, [size, size * 0.9, size], [x, y + size * 0.45, z], color);
  box(parts, [size * 1.12, 0.10, size * 1.12], [x, y + size * 0.93, z], C.woodDark);
  const roof = new THREE.ConeGeometry(size * 0.74, size * 0.62, 4, 1);
  colorize(roof, roofColor);
  roof.rotateY(Math.PI / 4);
  roof.translate(x, y + size * 0.93 + size * 0.31, z);
  parts.push(roof);
  if (IS_WINTER) {
    const snowCone = new THREE.ConeGeometry(size * 0.52, size * 0.32, 4, 1);
    colorize(snowCone, '#e3eaf9');
    snowCone.rotateY(Math.PI / 4);
    snowCone.translate(x, y + size * 0.93 + size * 0.31 + size * 0.14, z);
    parts.push(snowCone);
  }
  // tiny louvered windows on the visible faces
  for (const s of [1, -1]) {
    box(parts, [size * 0.32, size * 0.34, 0.03], [x + s * size * 0.52, y + size * 0.45, z], C.glassDim);
    box(parts, [0.03, size * 0.34, size * 0.32], [x, y + size * 0.45, z + s * size * 0.52], C.glassDim);
    box(parts, [size * 0.40, 0.05, 0.05], [x + s * size * 0.52, y + size * 0.45, z + 0.04], C.woodDark);
    box(parts, [0.05, 0.05, size * 0.40], [x + 0.04, y + size * 0.45, z + s * size * 0.52], C.woodDark);
  }
}

// ---------------------------------------------------------------- buildings
function makeFarmhouse(rng) {
  const parts = [], glassParts = [];
  const W = 10.4, D = 6.8, H = 3.55, RH = 3.2;
  const floorY = 0.44;
  addFoundation(parts, { w: W, d: D });
  addBody(parts, { w: W, d: D, h: H, color: C.whiteWall, shade: C.whiteWallShade });
  addGableEnds(parts, { w: W, d: D, wallH: H, roofH: RH, color: C.whiteWall, shade: C.whiteWallShade });
  addGableRoof(parts, { w: W, d: D, wallH: H, roofH: RH, overhang: 0.66, color: C.roofRed, shade: C.roofRedShade });

  // corner boards
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(parts, [0.18, H, 0.18], [sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02)], C.trim);
  }

  // front windows and door
  const zFront = D / 2;
  pushWindow(parts, glassParts, -2.95, 2.15, zFront, 0, { shutters: C.shutter, glass: C.glass });
  pushWindow(parts, glassParts, 2.95, 2.15, zFront, 0, { shutters: C.shutter, glass: C.glass });
  pushDoor(parts, 0, floorY + 1.03, zFront + 0.02, 0, { wood: C.wood });
  // side and back windows (less detailed)
  for (const sz of [-1, 1]) {
    pushWindow(parts, glassParts, W / 2, 2.05, sz * 1.65, Math.PI / 2, { w: 0.8, h: 1.05, shutters: sz > 0 ? null : C.shutter });
  }
  pushWindow(parts, glassParts, -W / 2, 2.05, 1.55, -Math.PI / 2, { w: 0.8, h: 1.05 });
  pushWindow(parts, glassParts, -W / 2, 2.05, -1.55, -Math.PI / 2, { w: 0.8, h: 1.05 });
  pushWindow(parts, glassParts, -2.6, 2.1, -D / 2, Math.PI, { w: 0.8, h: 1.05 });
  pushWindow(parts, glassParts, 2.6, 2.1, -D / 2, Math.PI, { w: 0.8, h: 1.05 });

  addPorch(parts, { frontZ: zFront, w: 7.4, depth: 1.95, floorY, height: 2.58 });
  addChimney(parts, { x: W * 0.29, z: -0.9, wallH: H, roofH: RH, color: C.brick, shade: C.brickShade });

  return {
    group: new THREE.Group(), parts, glassParts, width: W + 1.6, depth: D + 4.5,
    lampLocal: [1.7, 2.45, zFront + 1.55],
    smokeLocal: [W * 0.29, H + RH + 1.08, -0.9],
  };
}

function makeRedBarn(rng) {
  const parts = [], glassParts = [];
  const W = 11.6, D = 8.2, H = 4.1, RH = 3.35;
  const floorY = 0.32;
  addFoundation(parts, { w: W, d: D, h: 0.62 });
  addBody(parts, { w: W, d: D, h: H, color: C.redWall, shade: C.redWallShade, verticalPlanks: true });
  addGableEnds(parts, { w: W, d: D, wallH: H, roofH: RH, color: C.redWall, shade: C.redWallShade });
  addGableRoof(parts, { w: W, d: D, wallH: H, roofH: RH, overhang: 0.72, color: C.roofSlate, shade: C.roofSlateShade, thick: 0.22 });

  // white corner boards and eave trim
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(parts, [0.20, H, 0.20], [sx * (W / 2 - 0.01), H / 2, sz * (D / 2 - 0.01)], C.trim);
  }
  const zFront = D / 2;
  // big double doors on the long side facing the field
  addBarnDoor(parts, 0, 0.36 + 1.45, zFront + 0.015, 0, { w: 3.6, h: 2.9, trim: C.trim });
  // hayloft window above the doors
  pushWindow(parts, glassParts, 0, 3.5, zFront, 0, { w: 1.05, h: 0.75, trim: C.trim, glass: C.glassDim });
  // side windows + a small loft window on each gable end
  pushWindow(parts, glassParts, W / 2, 2.15, -1.9, Math.PI / 2, { w: 0.75, h: 1.0, trim: C.trim, glass: C.glassDim });
  pushWindow(parts, glassParts, W / 2, 2.15, 1.9, Math.PI / 2, { w: 0.75, h: 1.0, trim: C.trim, glass: C.glassDim });
  pushWindow(parts, glassParts, -W / 2, 2.15, 0, -Math.PI / 2, { w: 0.75, h: 1.0, trim: C.trim, glass: C.glassDim });
  pushWindow(parts, glassParts, -W / 2, H + RH * 0.38, 0, -Math.PI / 2, { w: 0.75, h: 0.95, trim: C.trim, glass: C.glassDim });
  pushWindow(parts, glassParts, W / 2, H + RH * 0.38, 0, Math.PI / 2, { w: 0.75, h: 0.95, trim: C.trim, glass: C.glassDim });
  // small side annex, lower and shallow, gives a stepped silhouette
  const AW = 3.6, AD = 3.2, AH = 2.5;
  const ax = W / 2 + AW / 2 - 0.15, az = D * 0.22;
  box(parts, [AW, AH, AD], [ax, AH / 2, az], C.redWallShade, { seg: [4, 2, 1] });
  box(parts, [AW + 0.5, 0.16, AD + 0.5], [ax, AH + 0.18, az], C.roofSlate, { rotZ: -0.14, seg: [4, 1, 1] });
  if (IS_WINTER) {
    box(parts, [AW + 0.58, 0.17, AD + 0.58], [ax, AH + 0.32, az],
      (px, py, pz, c) => {
        c.set('#e8eefc').lerp(new THREE.Color('#b9c7e6'), 0.22 + 0.16 * Math.abs(Math.sin(px * 1.3 + pz)));
      }, { rotZ: -0.14, seg: [4, 1, 1] });
  }
  addCupola(parts, glassParts, { x: 0, y: H + RH - 0.04, z: 0, size: 0.9, color: C.trim, roofColor: C.roofSlateShade });

  return {
    group: new THREE.Group(), parts, glassParts, width: W + 2.4, depth: D + 1.5,
    lampLocal: [-1.9, 2.6, zFront + 0.35],
  };
}

function makeTimberLodge(rng) {
  const parts = [], glassParts = [];
  const W = 9.6, D = 6.9, H = 3.35, RH = 3.85;
  const floorY = 0.42;
  addFoundation(parts, { w: W, d: D, h: 0.6 });
  addBody(parts, { w: W, d: D, h: H, color: C.timber, shade: C.timberShade, verticalPlanks: true });
  addGableEnds(parts, { w: W, d: D, wallH: H, roofH: RH, color: C.timber, shade: C.timberShade });
  addGableRoof(parts, { w: W, d: D, wallH: H, roofH: RH, overhang: 0.72, color: C.roofDark, shade: C.roofDarkShade, thick: 0.22 });

  // heavy timber corner posts and a sill beam
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(parts, [0.24, H, 0.24], [sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02)], C.woodDark);
  }
  box(parts, [W + 0.06, 0.18, D + 0.06], [0, 0.72, 0], C.woodDark);
  box(parts, [W + 0.06, 0.20, D + 0.06], [0, H - 0.08, 0], C.woodDark);

  const zFront = D / 2;
  pushWindow(parts, glassParts, -2.55, 2.05, zFront, 0, { shutters: C.shutter, trim: C.trim });
  pushWindow(parts, glassParts, 2.55, 2.05, zFront, 0, { shutters: C.shutter, trim: C.trim });
  pushDoor(parts, 0, floorY + 1.02, zFront + 0.02, 0, { wood: C.woodWarm });
  // a small porch canopy over the door
  addPorch(parts, { frontZ: zFront, w: 4.4, depth: 1.5, floorY, height: 2.5, trim: C.woodWarm });
  for (const sz of [-1, 1]) {
    pushWindow(parts, glassParts, W / 2, 2.0, sz * 1.55, Math.PI / 2, { w: 0.78, h: 1.05, trim: C.trim });
    pushWindow(parts, glassParts, -W / 2, 2.0, sz * 1.55, -Math.PI / 2, { w: 0.78, h: 1.05, trim: C.trim });
  }
  pushWindow(parts, glassParts, -2.4, 2.05, -D / 2, Math.PI, { w: 0.78, h: 1.05, trim: C.trim });
  pushWindow(parts, glassParts, 2.4, 2.05, -D / 2, Math.PI, { w: 0.78, h: 1.05, trim: C.trim });
  addChimney(parts, { x: -W * 0.29, z: -0.75, wallH: H, roofH: RH, color: C.stone, shade: C.stoneShade });
  addCupola(parts, glassParts, { x: 0, y: H + RH - 0.03, z: 0, size: 0.82, color: C.timber, roofColor: C.roofDarkShade });

  return {
    group: new THREE.Group(), parts, glassParts, width: W + 1.6, depth: D + 3.8,
    lampLocal: [1.4, 2.35, zFront + 1.1],
    smokeLocal: [-W * 0.29, H + RH + 1.08, -0.75],
  };
}

// ---------------------------------------------------------------- winter extras
function makeLogCabin(rng) {
  const parts = [], glassParts = [];
  const W = 6.8, D = 5.2, H = 2.9, RH = 2.45;
  const floorY = 0.38;
  addFoundation(parts, { w: W, d: D, h: 0.55 });
  addBody(parts, { w: W, d: D, h: H, color: C.timber, shade: C.timberShade, verticalPlanks: true });
  addGableEnds(parts, { w: W, d: D, wallH: H, roofH: RH, color: C.timber, shade: C.timberShade });
  addGableRoof(parts, { w: W, d: D, wallH: H, roofH: RH, overhang: 0.74, color: C.roofSlate, shade: C.roofSlateShade, thick: 0.22 });

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(parts, [0.22, H, 0.22], [sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02)], C.woodDark);
  }
  box(parts, [W + 0.06, 0.16, D + 0.06], [0, 0.66, 0], C.woodDark);

  const zFront = D / 2;
  pushWindow(parts, glassParts, -2.05, 2.02, zFront, 0, { shutters: C.shutter, trim: C.trim, glass: C.glass });
  pushWindow(parts, glassParts, 2.05, 2.02, zFront, 0, { shutters: C.shutter, trim: C.trim, glass: C.glass });
  pushDoor(parts, 0, floorY + 1.02, zFront + 0.02, 0, { wood: C.woodWarm });
  addPorch(parts, { frontZ: zFront, w: 3.5, depth: 1.4, floorY, height: 2.38, trim: C.trim });
  for (const sz of [-1, 1]) {
    pushWindow(parts, glassParts, W / 2, 1.95, sz * 1.35, Math.PI / 2, { w: 0.78, h: 1.0, trim: C.trim, glass: C.glass });
    pushWindow(parts, glassParts, -W / 2, 1.95, sz * 1.35, -Math.PI / 2, { w: 0.78, h: 1.0, trim: C.trim, glass: C.glass });
  }
  pushWindow(parts, glassParts, 0, 2.0, -D / 2, Math.PI, { w: 0.85, h: 1.0, trim: C.trim, glass: C.glass });
  addChimney(parts, { x: -W * 0.28, z: -0.7, wallH: H, roofH: RH, color: C.stone, shade: C.stoneShade });

  return {
    group: new THREE.Group(), parts, glassParts, width: W + 1.7, depth: D + 3.3,
    lampLocal: [1.35, 2.38, zFront + 1.0],
    smokeLocal: [-W * 0.28, H + RH + 1.08, -0.7],
  };
}

function makeWoodshed(rng) {
  const parts = [], glassParts = [];
  const W = 4.8, D = 3.6, H = 2.25, RH = 1.7;
  addFoundation(parts, { w: W, d: D, h: 0.42 });
  addBody(parts, { w: W, d: D, h: H, color: C.timber, shade: C.timberShade, verticalPlanks: true });
  addGableEnds(parts, { w: W, d: D, wallH: H, roofH: RH, color: C.timber, shade: C.timberShade });
  addGableRoof(parts, { w: W, d: D, wallH: H, roofH: RH, overhang: 0.6, color: C.roofSlate, shade: C.roofSlateShade, thick: 0.2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(parts, [0.20, H, 0.20], [sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02)], C.woodDark);
  }
  box(parts, [W + 0.06, 0.15, D + 0.06], [0, 0.58, 0], C.woodDark);
  const zFront = D / 2;
  addBarnDoor(parts, 0, 0.42 + 0.875, zFront + 0.015, 0, { w: 2.0, h: 1.75, trim: C.trim });
  pushWindow(parts, glassParts, W / 2, 1.55, 0, Math.PI / 2, { w: 0.62, h: 0.7, trim: C.trim, glass: C.glassDim });
  pushWindow(parts, glassParts, 0, 1.5, -D / 2, Math.PI, { w: 0.65, h: 0.7, trim: C.trim, glass: C.glassDim });
  // little stove pipe through the roof
  const pipe = new THREE.CylinderGeometry(0.11, 0.13, RH + 0.7, 6, 1);
  pipe.translate(W * 0.27, H + RH * 0.46 + 0.2, -0.55);
  colorize(pipe, C.metal);
  parts.push(pipe);
  return {
    group: new THREE.Group(), parts, glassParts, width: W + 1.4, depth: D + 1.6,
    lampLocal: [0, 2.0, zFront + 0.35],
    smokeLocal: [W * 0.27, H + RH * 0.46 + 0.2 + (RH + 0.7) / 2 + 0.06, -0.55],
  };
}

function makeStoneWell() {
  const parts = [], glassParts = [];
  const ring = new THREE.CylinderGeometry(1.0, 1.08, 0.82, 12, 1, true);
  ring.translate(0, 0.41, 0);
  colorize(ring, (x, y, z, c) => {
    const n = 0.82 + 0.22 * Math.abs(Math.sin(x * 3.7 + z * 2.9 + y * 4.1));
    c.set(C.stone).lerp(new THREE.Color(C.stoneShade), 0.35 + 0.3 * n).multiplyScalar(0.95);
  });
  parts.push(ring);
  const rim = new THREE.TorusGeometry(1.03, 0.13, 5, 12);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.86, 0);
  colorize(rim, C.stone);
  parts.push(rim);
  const water = new THREE.CircleGeometry(0.92, 12);
  water.rotateX(-Math.PI / 2);
  water.translate(0, 0.56, 0);
  colorize(water, IS_WINTER ? '#8fa8cc' : '#46586a');
  parts.push(water);
  for (const sx of [-1, 1]) {
    box(parts, [0.14, 2.05, 0.14], [sx * 1.02, 1.02, 0], C.woodDark);
  }
  box(parts, [2.35, 0.12, 0.12], [0, 2.03, 0], C.woodDark);
  box(parts, [0.035, 0.72, 0.035], [0, 1.64, 0], '#8a7a5e');
  const bucket = new THREE.CylinderGeometry(0.16, 0.13, 0.26, 8, 1, true);
  bucket.translate(0, 1.18, 0);
  colorize(bucket, C.woodWarm);
  parts.push(bucket);
  for (const side of [-1, 1]) {
    const roof = new THREE.BoxGeometry(2.7, 0.10, 1.02, 4, 1, 1);
    colorize(roof, side > 0 ? C.roofSlate : C.roofSlateShade);
    roof.rotateX(side * 0.62);
    roof.translate(0, 2.27, side * 0.39);
    parts.push(roof);
    if (IS_WINTER) {
      const snow = new THREE.BoxGeometry(2.72, 0.13, 1.04, 4, 1, 1);
      colorize(snow, '#e6ecfa');
      snow.rotateX(side * 0.62);
      snow.translate(0, 2.36, side * 0.42);
      parts.push(snow);
    }
  }
  box(parts, [2.76, 0.16, 0.24], [0, 2.62, 0], IS_WINTER ? '#dfe8fa' : C.roofSlate);
  return {
    group: new THREE.Group(), parts, glassParts, width: 2.9, depth: 2.9,
    lampLocal: [0, 1.5, 0],
  };
}

function makeGazebo() {
  const parts = [], glassParts = [];
  const R = 2.35, floorY = 0.28, postH = 2.45, sides = 8;
  const deck = new THREE.CylinderGeometry(R + 0.18, R + 0.28, 0.22, sides, 1);
  deck.rotateY(Math.PI / 8);
  deck.translate(0, floorY - 0.11, 0);
  colorize(deck, (x, y, z, c) => c.set(C.wood).lerp(new THREE.Color(C.woodDark), 0.25 + 0.15 * Math.abs(Math.sin(x * 3 + z * 2))));
  parts.push(deck);
  box(parts, [1.5, 0.14, 0.55], [0, 0.14, R + 0.42], C.stone);
  const postR = R * 0.87;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const px = Math.cos(a) * postR, pz = Math.sin(a) * postR;
    box(parts, [0.15, postH - floorY, 0.15], [px, floorY + (postH - floorY) / 2, pz],
      (x, y, z, c) => c.set(C.woodWarm).lerp(new THREE.Color(C.woodDark), 0.25));
  }
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const a1 = ((i + 1) / sides) * Math.PI * 2 + Math.PI / sides;
    const x0 = Math.cos(a0) * postR, z0 = Math.sin(a0) * postR;
    const x1 = Math.cos(a1) * postR, z1 = Math.sin(a1) * postR;
    const midx = (x0 + x1) / 2, midz = (z0 + z1) / 2;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const rotY = -Math.atan2(z1 - z0, x1 - x0);
    const beam = new THREE.BoxGeometry(len, 0.12, 0.12);
    colorize(beam, C.woodDark);
    beam.rotateY(rotY);
    beam.translate(midx, postH, midz);
    parts.push(beam);
    // leave the front (+Z) side open as the entrance
    if (midz < postR * 0.55) {
      const rail = new THREE.BoxGeometry(len, 0.075, 0.075);
      colorize(rail, C.trim);
      rail.rotateY(rotY);
      rail.translate(midx, floorY + 0.62, midz);
      parts.push(rail);
      const low = new THREE.BoxGeometry(len, 0.06, 0.06);
      colorize(low, C.trim);
      low.rotateY(rotY);
      low.translate(midx, floorY + 0.25, midz);
      parts.push(low);
      for (let k = 1; k <= 3; k++) {
        const t = k / 4;
        box(parts, [0.05, 0.52, 0.05], [x0 + (x1 - x0) * t, floorY + 0.38, z0 + (z1 - z0) * t], C.trim);
      }
    }
  }
  // bench along the back
  box(parts, [1.7, 0.09, 0.40], [0, floorY + 0.46, -1.15], C.wood);
  for (const sx of [-0.65, 0.65]) {
    box(parts, [0.10, 0.46, 0.32], [sx, floorY + 0.23, -1.15], C.woodDark);
  }
  const roof = new THREE.ConeGeometry(R + 0.62, 1.55, sides, 1, false);
  roof.rotateY(Math.PI / 8);
  roof.translate(0, postH + 0.78, 0);
  colorize(roof, (x, y, z, c) => c.set(C.roofSlate).lerp(new THREE.Color(C.roofSlateShade), 0.25 + 0.18 * Math.abs(Math.sin(x * 2.1 + z * 1.7))));
  parts.push(roof);
  if (IS_WINTER) {
    const snow = new THREE.ConeGeometry(R + 0.68, 1.57, sides, 1, false);
    snow.rotateY(Math.PI / 8);
    snow.translate(0, postH + 0.80, 0);
    colorize(snow, (x, y, z, c) => c.set('#edf2fc').lerp(new THREE.Color('#c2cfec'), 0.18 + 0.22 * Math.abs(Math.sin(x * 1.7 + z * 1.3))));
    parts.push(snow);
    const finial = new THREE.ConeGeometry(0.16, 0.36, 5, 1);
    colorize(finial, '#e8eefc');
    finial.translate(0, postH + 1.585 + 0.18, 0);
    parts.push(finial);
  }
  // hanging lantern
  box(parts, [0.03, 0.45, 0.03], [0, postH - 0.22, 0], C.woodDark);
  box(parts, [0.26, 0.06, 0.26], [0, postH - 0.47, 0], C.woodDark);
  box(glassParts, [0.20, 0.26, 0.20], [0, postH - 0.63, 0], C.glass);
  box(parts, [0.24, 0.05, 0.24], [0, postH - 0.79, 0], C.woodDark);
  return {
    group: new THREE.Group(), parts, glassParts, width: R * 2 + 1.2, depth: R * 2 + 1.2,
    lampLocal: [0, postH - 0.63, 0],
  };
}

const BUILDERS = {
  cottage: makeFarmhouse,
  hall: makeRedBarn,
  lodge: makeTimberLodge,
  cabin: makeLogCabin,
  shed: makeWoodshed,
  well: makeStoneWell,
  gazebo: makeGazebo,
};

// ---------------------------------------------------------------- glow/lamp
export function makeGlow(size, color = '#ffbd76') {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.25, 'rgba(255,196,128,0.55)');
  g.addColorStop(0.6, 'rgba(255,176,104,0.16)');
  g.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 1,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

// ---------------------------------------------------------------- loading
// Kept as an async function so the world builder can keep reporting progress.
const DEFS = [
  { kind: 'cottage', key: 'cottage', rot: 0.62, lamp: true, seed: 101 },
  { kind: 'hall', key: 'hall', rot: -0.52, lamp: false, seed: 202 },
  { kind: 'lodge', key: 'lodge', rot: 1.16, lamp: true, seed: 303 },
];

export async function loadHouses(scene, landmarks, onProgress) {
  const entries = [];
  const lamps = [];
  const colliders = [];
  const smoke = [];

  for (let i = 0; i < DEFS.length; i++) {
    const def = DEFS[i];
    const built = BUILDERS[def.kind](makeRng(def.seed));
    const group = built.group;
    const body = new THREE.Mesh(finish(built.parts), buildingMat);
    body.name = `building_${def.kind}`;
    group.add(body);
    if (built.glassParts.length) {
      const glass = new THREE.Mesh(finish(built.glassParts), glassMat);
      glass.name = `windows_${def.kind}`;
      group.add(glass);
    }
    const lm = landmarks[def.key];
    const baseY = terrainHeight(lm.x, lm.z) - 0.06;
    group.position.set(lm.x, baseY, lm.z);
    group.rotation.y = def.rot;
    scene.add(group);

    const shadow = createGroundShadow(
      Math.max(built.width, built.depth) * 0.62,
      0.40,
      IS_WINTER ? [46, 60, 108] : undefined,
    );
    shadow.position.set(lm.x, baseY + 0.12, lm.z);
    scene.add(shadow);

    colliders.push({ x: lm.x, z: lm.z, r: Math.max(built.width, built.depth) * 0.66 });

    if (def.lamp) {
      const lamp = makeGlow(2.4, '#ffc27d');
      const [lx, ly, lz] = built.lampLocal;
      lamp.position.set(
        lm.x + lx * Math.cos(def.rot) + lz * Math.sin(def.rot),
        baseY + ly,
        lm.z - lx * Math.sin(def.rot) + lz * Math.cos(def.rot),
      );
      lamp.material.opacity = 0;
      scene.add(lamp);
      lamps.push(lamp);
    }
    if (built.smokeLocal) {
      const [sx, sy, sz] = built.smokeLocal;
      smoke.push({
        x: lm.x + sx * Math.cos(def.rot) + sz * Math.sin(def.rot),
        y: baseY + sy,
        z: lm.z - sx * Math.sin(def.rot) + sz * Math.cos(def.rot),
      });
    }

    entries.push({ house: group, def, lm });
    if (onProgress) onProgress((i + 1) / DEFS.length);
  }

  return { entries, lamps, colliders, smoke };
}

// extra winter structures at explicit world coordinates (see WINTER_STRUCTURES
// in world.js); spare buildings, a shelter and a well that give the forest
// clearing a lived-in, inhabited feel
export async function loadExtraStructures(scene, spots, onProgress) {
  const entries = [];
  const lamps = [];
  const colliders = [];
  const smoke = [];
  for (let i = 0; i < spots.length; i++) {
    const def = spots[i];
    const builder = BUILDERS[def.kind];
    if (!builder) continue;
    const built = builder(makeRng(def.seed ?? 700 + i));
    const group = built.group;
    const body = new THREE.Mesh(finish(built.parts), buildingMat);
    body.name = `building_${def.kind}_${def.key}`;
    group.add(body);
    if (built.glassParts.length) {
      const glass = new THREE.Mesh(finish(built.glassParts), glassMat);
      glass.name = `windows_${def.kind}_${def.key}`;
      group.add(glass);
    }
    const rot = def.rot ?? 0;
    const baseY = terrainHeight(def.x, def.z) - 0.06;
    group.position.set(def.x, baseY, def.z);
    group.rotation.y = rot;
    scene.add(group);

    const shadow = createGroundShadow(
      Math.max(built.width, built.depth) * 0.62,
      0.40,
      IS_WINTER ? [46, 60, 108] : undefined,
    );
    shadow.position.set(def.x, baseY + 0.12, def.z);
    scene.add(shadow);

    colliders.push({
      x: def.x, z: def.z,
      r: def.colliderR ?? Math.max(built.width, built.depth) * 0.65,
    });
    if (def.lamp) {
      const lamp = makeGlow(2.4, '#ffc27d');
      const [lx, ly, lz] = built.lampLocal;
      lamp.position.set(
        def.x + lx * Math.cos(rot) + lz * Math.sin(rot),
        baseY + ly,
        def.z - lx * Math.sin(rot) + lz * Math.cos(rot),
      );
      lamp.material.opacity = 0;
      scene.add(lamp);
      lamps.push(lamp);
    }
    if (built.smokeLocal) {
      const [sx, sy, sz] = built.smokeLocal;
      smoke.push({
        x: def.x + sx * Math.cos(rot) + sz * Math.sin(rot),
        y: baseY + sy,
        z: def.z - sx * Math.sin(rot) + sz * Math.cos(rot),
      });
    }
    entries.push({ house: group, def, lm: { x: def.x, z: def.z } });
    if (onProgress) onProgress((i + 1) / spots.length);
  }
  return { entries, lamps, colliders, smoke };
}
