// The footpath as its own ribbon mesh: wheel ruts, gravel and a ragged verge.
// A world-tiled ground texture cannot follow a curving path, so the path gets
// its own strip: geometry laid along the samples, UV'd across (u) and along (v),
// with a procedurally drawn rut/gravel texture whose alpha feathers out.
import * as THREE from 'three';
import { pathSamples, terrainHeight } from './world.js';
import { IS_WINTER } from './level.js';

const TILE_ALONG = 5.0;   // metres per texture repeat along the path

function makePathTexture(w = 512, h = 512) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let seed0 = 99;
  const rnd0 = () => ((seed0 = (seed0 * 16807) % 2147483647) / 2147483647);

  if (IS_WINTER) {
    // packed snow track: blue-grey trodden centre, two sled ruts, footprints
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#a6b4d2');
    g.addColorStop(0.5, '#d2dcf0');
    g.addColorStop(1, '#a6b4d2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // soft blue drift patches
    for (let i = 0; i < 70; i++) {
      const x = rnd0() * w, y = rnd0() * h;
      const rx = 12 + rnd0() * 34, ry = 16 + rnd0() * 50;
      ctx.fillStyle = `rgba(${118 + rnd0() * 26 | 0}, ${138 + rnd0() * 24 | 0}, ${176 + rnd0() * 22 | 0}, 0.14)`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // two sled ruts pressed into the snow
    for (const cx of [0.315, 0.685]) {
      const grd = ctx.createLinearGradient((cx - 0.10) * w, 0, (cx + 0.10) * w, 0);
      grd.addColorStop(0, 'rgba(94, 112, 150, 0)');
      grd.addColorStop(0.45, 'rgba(91, 110, 148, 0.82)');
      grd.addColorStop(0.62, 'rgba(118, 136, 172, 0.48)');
      grd.addColorStop(1, 'rgba(148, 164, 194, 0)');
      ctx.fillStyle = grd;
      ctx.fillRect((cx - 0.11) * w, 0, 0.22 * w, h);
      // light lip thrown up beside the rut
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = '#f0f4ff';
      ctx.fillRect((cx + 0.062) * w, 0, 0.022 * w, h);
      ctx.globalAlpha = 1;
    }

    // the centre is trodden a little darker
    ctx.globalAlpha = 0.20;
    ctx.fillStyle = '#93a5c7';
    ctx.fillRect(0.43 * w, 0, 0.14 * w, h);
    ctx.globalAlpha = 1;

    // footprints wandering along the track
    for (let i = 0; i < 64; i++) {
      const y = rnd() * h;
      const side = rnd() < 0.5 ? -1 : 1;
      const x = w * (0.5 + side * 0.075 + (rnd() - 0.5) * 0.11);
      const rx = 5 + rnd() * 3.5, ry = 10 + rnd() * 5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rnd() - 0.5) * 0.55);
      ctx.fillStyle = `rgba(${84 + rnd() * 18 | 0}, ${103 + rnd() * 16 | 0}, ${142 + rnd() * 16 | 0}, ${0.34 + rnd() * 0.18})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(238, 243, 255, 0.30)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // snow grain and little ice crystals
    for (let i = 0; i < 3600; i++) {
      const x = rnd() * w, y = rnd() * h;
      const r = 0.6 + rnd() * 2.0;
      const light = rnd() < 0.55;
      ctx.fillStyle = light
        ? `rgba(${228 + rnd() * 24 | 0}, ${234 + rnd() * 20 | 0}, ${250 | 0}, ${0.24 + rnd() * 0.34})`
        : `rgba(${104 + rnd() * 28 | 0}, ${122 + rnd() * 24 | 0}, ${160 + rnd() * 24 | 0}, ${0.16 + rnd() * 0.26})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // base earth
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#9c7449');
    g.addColorStop(0.5, '#c39a6c');
    g.addColorStop(1, '#9c7449');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // two wheel ruts, darker and slightly bluish where the earth is packed
    for (const cx of [0.315, 0.685]) {
      const grd = ctx.createLinearGradient((cx - 0.10) * w, 0, (cx + 0.10) * w, 0);
      grd.addColorStop(0, 'rgba(70, 50, 33, 0)');
      grd.addColorStop(0.45, 'rgba(66, 46, 30, 0.92)');
      grd.addColorStop(0.62, 'rgba(84, 60, 40, 0.55)');
      grd.addColorStop(1, 'rgba(90, 66, 44, 0)');
      ctx.fillStyle = grd;
      ctx.fillRect((cx - 0.11) * w, 0, 0.22 * w, h);
      // a lighter lip on the outside of each rut
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = '#e8cda3';
      ctx.fillRect((cx + 0.062) * w, 0, 0.020 * w, h);
      ctx.globalAlpha = 1;
    }

    // the middle is worn lighter — feet and hooves
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#d8b78c';
    ctx.fillRect(0.44 * w, 0, 0.12 * w, h);
    ctx.globalAlpha = 1;

    // damp patches and scuffed earth
    for (let i = 0; i < 90; i++) {
      const x = rnd0() * w, y = rnd0() * h;
      const rx = 8 + rnd0() * 26, ry = 10 + rnd0() * 40;
      ctx.fillStyle = `rgba(${58 + rnd0() * 26 | 0}, ${44 + rnd0() * 20 | 0}, ${30 + rnd0() * 16 | 0}, 0.16)`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // grit and small stones
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * w, y = rnd() * h;
      const r = 0.6 + rnd() * 2.3;
      const dark = rnd() < 0.62;
      ctx.fillStyle = dark
        ? `rgba(${70 + rnd() * 40 | 0}, ${52 + rnd() * 30 | 0}, ${36 + rnd() * 24 | 0}, ${0.25 + rnd() * 0.4})`
        : `rgba(${205 + rnd() * 40 | 0}, ${180 + rnd() * 35 | 0}, ${142 + rnd() * 30 | 0}, ${0.2 + rnd() * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.7 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // a handful of bigger stones with a highlighted crown
    for (let i = 0; i < 110; i++) {
      const x = rnd() * w, y = rnd() * h;
      const rx = 2.5 + rnd() * 5, ry = rx * (0.6 + rnd() * 0.4);
      ctx.fillStyle = 'rgba(58, 46, 34, 0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y + ry * 0.25, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(${168 + rnd() * 40 | 0}, ${152 + rnd() * 30 | 0}, ${126 + rnd() * 26 | 0}, 0.8)`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ragged, feathered verges so the strip melts into the grass
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const n = 0.5 + 0.5 * Math.sin(y * 0.11) * Math.sin(y * 0.037 + 2.1);
    const edge = 0.09 + 0.05 * n;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const a = Math.min(1, Math.max(0, (u - 0) / edge)) * Math.min(1, Math.max(0, (1 - u) / edge));
      const p = (y * w + x) * 4 + 3;
      d[p] = d[p] * Math.min(1, a * 1.15);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function createPathMesh() {
  const pts = pathSamples();
  const cols = 4;                 // crown: edge, inner, inner, edge
  const positions = [];
  const uvs = [];
  const indices = [];

  const across = [-1, -0.42, 0.42, 1];
  const lift = [0.035, 0.055, 0.055, 0.035];

  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next[0] - prev[0], tz = next[1] - prev[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;

    // width wobbles a little so the path never looks extruded
    const halfW = 1.28 + 0.30 * Math.sin(i * 0.09) + 0.18 * Math.sin(i * 0.031 + 1.3);

    if (i > 0) dist += Math.hypot(x - prev[0], z - prev[1]);

    for (let c = 0; c < cols; c++) {
      const off = across[c] * halfW;
      const px = x + nx * off;
      const pz = z + nz * off;
      positions.push(px, terrainHeight(px, pz) + lift[c], pz);
      uvs.push((across[c] + 1) / 2, dist / TILE_ALONG);
    }
  }

  for (let i = 0; i < pts.length - 1; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      const b = a + cols;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshLambertMaterial({
    map: makePathTexture(),
    transparent: true,
    alphaTest: 0.28,
    depthWrite: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'path';
  mesh.renderOrder = 1;
  return mesh;
}
