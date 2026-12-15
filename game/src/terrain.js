// Terrain: heightfield mesh, painterly vertex colours, procedural ground texture.
import * as THREE from 'three';
import { terrainHeight, pathDistance, ripeness, slope, wheatDensity, snowRelief, LANDMARKS, WORLD_SIZE } from './world.js';
import { IS_WINTER } from './level.js';
import { fbm, smoothstep, clamp, lerp, makeRng } from './util.js';

const C = {
  gold: new THREE.Color('#d8b268'),
  amber: new THREE.Color('#c8954a'),
  olive: new THREE.Color('#8b964f'),
  sage: new THREE.Color('#a6b071'),
  pale: new THREE.Color('#e9d3a1'),
  dirt: new THREE.Color('#c39a6a'),
  dirtDark: new THREE.Color('#a07a4f'),
  shadow: new THREE.Color('#6d7c46'),
  wheat: new THREE.Color('#c9a35c'),
};

// winter palette: snow picks up the sky - bright lavender-white on the drifts,
// blue in the creases, a little warm at the wind-scoured tops
const W = {
  snow: new THREE.Color('#f8faff'),
  snowBlue: new THREE.Color('#dbe4f6'),
  snowWarm: new THREE.Color('#f9eef1'),
  shadow: new THREE.Color('#a0b0d6'),
  path: new THREE.Color('#c8d3ea'),
  pond: new THREE.Color('#8195be'),
};

// ---------------------------------------------------------------- ground texture
// The mesh is ~1.8 m per vertex, so the eye sees flat paint between vertices.
// A tileable procedural albedo + normal map supplies the clods, grit and stones.
const TILE_METERS = 7;

function tileHash(x, y, period) {
  x = ((x % period) + period) % period;
  y = ((y % period) + period) % period;
  let h = x * 374761393 + y * 668265263 + period * 144269504;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 1000003) / 1000003;
}

function tileNoise(x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = tileHash(xi, yi, period), b = tileHash(xi + 1, yi, period);
  const c = tileHash(xi, yi + 1, period), d = tileHash(xi + 1, yi + 1, period);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function tileFbm(x, y, period, octaves) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileNoise(x * f, y * f, period * f);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

export function makeGroundTextures(size = 512, seed = 7) {
  const N = size;
  const height = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x / N) * 6, v = (y / N) * 6;
      const clod = tileFbm(u, v, 6, 4);
      const grit = tileFbm(u * 5, v * 5, 30, 3);
      height[y * N + x] = clod * 0.74 + grit * 0.26;
    }
  }

  // scattered pebbles raise the height a little and darken the albedo
  const rng = makeRng(seed);
  const pebbleShade = new Float32Array(N * N).fill(1);
  for (let i = 0; i < 900; i++) {
    const cx = rng() * N, cy = rng() * N;
    const r = 1.1 + rng() * 2.6;
    const dark = 0.55 + rng() * 0.25;
    const ri = Math.ceil(r);
    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > r) continue;
        const px = ((Math.round(cx) + dx) % N + N) % N;
        const py = ((Math.round(cy) + dy) % N + N) % N;
        const k = (py * N + px);
        const falloff = 1 - d / r;
        height[k] += 0.055 * falloff;
        pebbleShade[k] = Math.min(pebbleShade[k], 1 - (1 - dark) * falloff);
      }
    }
  }

  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = N;
  const actx = albedo.getContext('2d');
  const aimg = actx.createImageData(N, N);
  let sum = 0;
  for (let i = 0; i < N * N; i++) {
    const h = clamp(height[i], 0, 1);
    let v = (150 + 105 * h) * pebbleShade[i];
    v = clamp(v, 90, 255);
    const p = i * 4;
    aimg.data[p] = v;
    aimg.data[p + 1] = v * 0.994;
    aimg.data[p + 2] = v * 0.972;
    aimg.data[p + 3] = 255;
    sum += v / 255;
  }
  actx.putImageData(aimg, 0, 0);

  const normal = document.createElement('canvas');
  normal.width = normal.height = N;
  const nctx = normal.getContext('2d');
  const nimg = nctx.createImageData(N, N);
  const SLOPE = 3.8;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xl = ((x - 1) + N) % N, xr = (x + 1) % N;
      const yu = ((y - 1) + N) % N, yd = (y + 1) % N;
      const hl = height[y * N + xl], hr = height[y * N + xr];
      const hu = height[yu * N + x], hd = height[yd * N + x];
      const nx = (hl - hr) * SLOPE;
      const ny = (hu - hd) * SLOPE;
      const len = Math.hypot(nx, ny, 1) || 1;
      const p = (y * N + x) * 4;
      nimg.data[p] = (nx / len * 0.5 + 0.5) * 255;
      nimg.data[p + 1] = (ny / len * 0.5 + 0.5) * 255;
      nimg.data[p + 2] = (1 / len * 0.5 + 0.5) * 255;
      nimg.data[p + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  const rep = WORLD_SIZE / TILE_METERS;
  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rep, rep);
  map.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normal);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(rep, rep);
  normalMap.anisotropy = 8;

  return { map, normalMap, mean: sum / (N * N) };
}

// ---------------------------------------------------------------- snow texture
// A soft, tileable snow surface: wind-carved ripples in the normal map and an
// almost-white albedo with faint blue grain and sparse glints.
const SNOW_TILE_METERS = 5.5;

export function makeSnowTextures(size = 512, seed = 19) {
  const N = size;
  const height = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x / N) * 4, v = (y / N) * 4;
      const broad = tileFbm(u, v, 4, 4);
      const puffs = tileFbm(u * 2, v * 2, 8, 4);
      const fine = tileFbm(u * 4, v * 4, 16, 3);
      const phase = (x / N) * Math.PI * 2 * 5 + (y / N) * Math.PI * 2 * 2 + broad * 5.0;
      const ripple = 0.5 + 0.5 * Math.sin(phase + fine * 2.0);
      height[y * N + x] = clamp(broad * 0.40 + puffs * 0.34 + ripple * 0.10 + fine * 0.16, 0, 1);
    }
  }

  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = N;
  const actx = albedo.getContext('2d');
  const aimg = actx.createImageData(N, N);
  let sum = 0;
  for (let i = 0; i < N * N; i++) {
    const h = clamp(height[i], 0, 1);
    const v = 182 + 76 * h;
    const p = i * 4;
    aimg.data[p] = v * 0.976;
    aimg.data[p + 1] = v * 0.988;
    aimg.data[p + 2] = Math.min(255, v * 1.02);
    aimg.data[p + 3] = 255;
    sum += v / 255;
  }
  // a sparse polish of glints so the low sun finds the snow
  const rng = makeRng(seed);
  for (let i = 0; i < 1400; i++) {
    const x = (rng() * N) | 0, y = (rng() * N) | 0;
    const p = (y * N + x) * 4;
    const add = 22 + rng() * 30;
    aimg.data[p] = Math.min(255, aimg.data[p] + add);
    aimg.data[p + 1] = Math.min(255, aimg.data[p + 1] + add);
    aimg.data[p + 2] = Math.min(255, aimg.data[p + 2] + add);
  }
  actx.putImageData(aimg, 0, 0);

  const normal = document.createElement('canvas');
  normal.width = normal.height = N;
  const nctx = normal.getContext('2d');
  const nimg = nctx.createImageData(N, N);
  const SLOPE = 3.8;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const xl = ((x - 1) + N) % N, xr = ((x + 1) % N);
      const yu = ((y - 1) + N) % N, yd = ((y + 1) % N);
      const hl = height[y * N + xl], hr = height[y * N + xr];
      const hu = height[yu * N + x], hd = height[yd * N + x];
      const nx = (hl - hr) * SLOPE;
      const ny = (hu - hd) * SLOPE;
      const len = Math.hypot(nx, ny, 1) || 1;
      const p = (y * N + x) * 4;
      nimg.data[p] = (nx / len * 0.5 + 0.5) * 255;
      nimg.data[p + 1] = (ny / len * 0.5 + 0.5) * 255;
      nimg.data[p + 2] = (1 / len * 0.5 + 0.5) * 255;
      nimg.data[p + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  const rep = WORLD_SIZE / SNOW_TILE_METERS;
  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rep, rep);
  map.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normal);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(rep, rep);
  normalMap.anisotropy = 8;

  return { map, normalMap, mean: sum / (N * N) };
}

function createWinterTerrain(segments = 260) {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);

    const sl = slope(x, z);
    const n1 = fbm(x * 0.033, z * 0.033, 3);
    const n2 = fbm(x * 0.105 + 5, z * 0.105 - 9, 2);
    const relief = snowRelief(x, z);
    const puff = smoothstep(-0.42, 0.52, relief);
    const mottle = fbm(x * 0.30 + 11.7, z * 0.30 - 6.1, 2);

    tmp.copy(W.snowBlue).lerp(W.snow, smoothstep(0.32, 0.70, n1));
    tmp.lerp(W.snowWarm, smoothstep(0.55, 0.90, n2) * 0.45);
    // raised powder pillows read brighter; the hollows dip into blue shade
    tmp.lerp(W.snow, puff * 0.46);
    tmp.lerp(W.shadow, (1 - puff) * 0.28);
    tmp.lerp(W.snowBlue, smoothstep(0.52, 0.86, mottle) * 0.16);
    // shade steep faces; crests catch a touch more light
    tmp.lerp(W.shadow, clamp(sl * 1.35, 0, 0.48));
    tmp.lerp(W.snow, smoothstep(0.02, 0.12, sl) * 0.16);

    // packed snow under the trail ribbon
    const pd = pathDistance(x, z);
    const pathW = 1.05 + n2 * 0.55;
    const pMask = 1 - smoothstep(pathW, pathW + 1.25, pd);
    if (pMask > 0.001) tmp.lerp(W.path, pMask * 0.55);

    // the hollow's basin shows a little dark ice through the snow
    const dh = Math.hypot(x - LANDMARKS.hollow.x, z - LANDMARKS.hollow.z);
    if (dh < 20) tmp.lerp(W.pond, (1 - smoothstep(10, 20, dh)) * 0.50);

    const r = Math.hypot(x, z);
    tmp.lerp(W.shadow, smoothstep(200, 250, r) * 0.32);

    const d = 0.95 + 0.10 * fbm(x * 0.6, z * 0.6, 1);
    colors[i * 3 + 0] = tmp.r * d;
    colors[i * 3 + 1] = tmp.g * d;
    colors[i * 3 + 2] = tmp.b * d;
  }

  const ground = makeSnowTextures(512, 19);
  const comp = 1 / Math.max(0.5, ground.mean);
  for (let i = 0; i < colors.length; i++) colors[i] = Math.min(1, colors[i] * comp);

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: ground.map,
    normalMap: ground.normalMap,
  });
  mat.normalScale.set(1.5, 1.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.name = 'terrain';
  return mesh;
}

export function createTerrain(segments = 260) {
  if (IS_WINTER) return createWinterTerrain(segments);
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  const half = WORLD_SIZE / 2;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);

    // ---- colour ----
    const ripe = ripeness(x, z);
    const sl = slope(x, z);
    const n1 = fbm(x * 0.035, z * 0.035, 3);
    const n2 = fbm(x * 0.11 + 5, z * 0.11 - 9, 2);

    tmp.copy(C.olive).lerp(C.sage, smoothstep(0.35, 0.7, n1));
    tmp.lerp(C.gold, smoothstep(0.25, 0.85, ripe));
    tmp.lerp(C.amber, smoothstep(0.55, 0.95, n2) * 0.55);

    // hilltops dry out to straw, hollows stay green
    const dry = smoothstep(2.0, 14.0, h) * 0.55 + smoothstep(0.05, 0.35, sl) * 0.25;
    tmp.lerp(C.pale, clamp(dry, 0, 0.8));

    // shade steep faces
    tmp.lerp(C.shadow, clamp(sl * 1.2, 0, 0.42));

    // ---- standing wheat colour: gaps read as field, not soil ----
    const wd = wheatDensity(x, z);
    if (wd > 0.02) tmp.lerp(C.wheat, clamp(wd * 0.60, 0, 0.70));

    // ---- footpath ----
    const pd = pathDistance(x, z);
    const pathW = 0.95 + n2 * 0.55;
    const pMask = 1 - smoothstep(pathW, pathW + 1.1, pd);
    if (pMask > 0.001) {
      const dirtCol = C.dirt.clone().lerp(C.dirtDark, smoothstep(0.35, 0.75, n2));
      tmp.lerp(dirtCol, pMask * 0.92);
    }

    // edge of the world: darken so the rim reads as distant land
    const r = Math.hypot(x, z);
    tmp.lerp(C.shadow, smoothstep(200, 250, r) * 0.35);

    // painterly dither
    const d = 0.94 + 0.12 * fbm(x * 0.6, z * 0.6, 1);
    colors[i * 3 + 0] = tmp.r * d;
    colors[i * 3 + 1] = tmp.g * d;
    colors[i * 3 + 2] = tmp.b * d;
  }

  const ground = makeGroundTextures(512, 7);
  const comp = 1 / Math.max(0.5, ground.mean);
  for (let i = 0; i < colors.length; i++) colors[i] = Math.min(1, colors[i] * comp);

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: ground.map,
    normalMap: ground.normalMap,
  });
  mat.normalScale.set(0.85, 0.85);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.name = 'terrain';
  return mesh;
}

// soft dark decal under props, drawn as a flat disc slightly above ground
export function createGroundShadow(radius = 3, opacity = 0.35, tint = [22, 26, 20]) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const [tr, tg, tb] = tint;
  g.addColorStop(0, `rgba(${tr},${tg},${tb},${opacity})`);
  g.addColorStop(0.55, `rgba(${tr},${tg},${tb},${opacity * 0.55})`);
  g.addColorStop(1, `rgba(${tr},${tg},${tb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, fog: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}
