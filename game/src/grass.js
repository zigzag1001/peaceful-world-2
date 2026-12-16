// Grass + wildflower geometry, materials and shaders.
import * as THREE from 'three';

export const grassVert = /* glsl */`
precision highp float;

attribute vec3 aPos;
attribute float aRot;
attribute float aHeight;
attribute float aWidth;
attribute float aPhase;
attribute vec3 aTint;
attribute float aBorn;

uniform float uTime;
uniform float uHeightScale;
uniform vec2 uPlayer;
uniform float uPlayerSpeed;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform vec3 uSunDir;
uniform float uFadeStart, uFadeEnd;
uniform float uFogDensity;
uniform float uRiseDur;
uniform float uSinkDur;
uniform float uDieAt;
uniform float uOpacitySwap;
uniform vec2 uChunkCentre;

varying vec3 vColor;
varying float vH;
varying float vFog;
varying vec3 vViewDir;
varying vec3 vNormalW;
varying float vEdge;
varying float vOpacity;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  float h = clamp(position.y, 0.0, 1.0);
  vec3 p = position;
  p.y *= aHeight * uHeightScale;
  p.xz *= aWidth;

  float rotA = aRot + position.z * 0.55;
  p.xz = rot(rotA) * p.xz;
  p.z += aHeight * 0.07 * h * h;

  // --- wind -------------------------------------------------------------
  float gust = 0.55 + 0.45 * sin(dot(aPos.xz, vec2(0.085, 0.052)) - uTime * 1.05 + aPhase * 0.9);
  gust *= 0.72 + 0.28 * sin(dot(aPos.xz, vec2(0.021, -0.037)) - uTime * 0.42);
  float flutter = 0.84 + 0.16 * sin(uTime * 3.4 + aPhase * 6.3 + h * 4.0);
  float bend = pow(h, 1.7) * uWindStrength * gust * flutter;

  // --- the walker parts the wheat ---------------------------------------
  vec2 toP = aPos.xz - uPlayer;
  float dP = length(toP);
  float push = exp(-dP * dP * 1.6) * (0.10 + uPlayerSpeed * 0.42);
  vec2 pushDir = toP / max(dP, 0.0001);

  vec3 world = aPos + p;
  world.xz += (uWindDir * bend * 1.45) * aHeight;
  world.xz += pushDir * push * h * aHeight;
  world.y -= bend * 0.09 * aHeight;

  // fade the very edge of the streaming field into the ground. A chunk arriving
  // or leaving a LOD swap is hidden by opacity by default; the optional legacy
  // mode uses the same vertical roll for that handover too.
  float distCam = distance(world, cameraPosition);
  float edge = 1.0 - smoothstep(uFadeStart, uFadeEnd, distCam);
  float rise = smoothstep(0.0, 1.0, clamp((uTime - aBorn) / max(uRiseDur, 0.001), 0.0, 1.0));
  float sink = uDieAt < 0.0 ? 1.0
             : 1.0 - smoothstep(0.0, 1.0, clamp((uTime - uDieAt) / max(uSinkDur, 0.001), 0.0, 1.0));
  float opacity = 1.0;
  float fade = edge;
  if (uOpacitySwap > 0.5) {
    opacity = rise * sink;
  } else {
    fade *= rise * sink;
  }
  world.y = mix(aPos.y - 0.12, world.y, fade);

  vH = h;
  vOpacity = opacity;
  vColor = aTint;
  // how close this blade is to the edge of its own chunk (debug grid)
  vec2 fromCentre = abs(aPos.xz - uChunkCentre);
  vEdge = smoothstep(5.2, 6.9, max(fromCentre.x, fromCentre.y));

  vec3 nrm = normalize(vec3(position.z * 0.35, 0.30, 1.0));
  nrm.xz = rot(rotA) * nrm.xz;
  vNormalW = nrm;

  vec3 toCam = cameraPosition - world;
  float dCam = length(toCam);
  vViewDir = toCam / max(dCam, 0.0001);
  vFog = 1.0 - exp(-pow(dCam * uFogDensity, 2.0));

  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const grassFrag = /* glsl */`
precision highp float;

uniform vec3 uBase, uTip, uSunColor, uSunDir, uFogColor, uSkyColor;
uniform float uBacklight, uSat, uSatMul, uHue, uRampA, uRampB, uLightLevel;
uniform float uDebugLod;
uniform vec3 uLodTint;

varying vec3 vColor;
varying float vH;
varying float vFog;
varying vec3 vViewDir;
varying vec3 vNormalW;
varying float vEdge;
varying float vOpacity;

vec3 hueShift(vec3 color, float angle) {
  const vec3 k = vec3(0.57735);
  float ca = cos(angle), sa = sin(angle);
  return color * ca + cross(k, color) * sa + k * dot(k, color) * (1.0 - ca);
}

void main() {
  vec3 n = normalize(vNormalW);
  if (!gl_FrontFacing) n = -n;

  float h = vH;
  float ramp = smoothstep(uRampA, uRampB, h);
  vec3 col = mix(uBase, uTip, ramp);
  col = mix(col, uTip * 1.12, smoothstep(0.86, 1.0, h) * 0.45);
  col *= vColor;

  // deep shade at the roots, sky light toward the tips
  col *= mix(0.30, 1.0, smoothstep(0.0, 0.58, h));
  col += uSkyColor * 0.16 * smoothstep(0.25, 1.0, h);

  // blades turned away from the sun fall into olive shadow
  float ndl = 0.5 + 0.5 * dot(n, uSunDir);
  col *= 0.70 + 0.42 * ndl;

  // backlit rims when looking into the sun
  float back = pow(max(dot(-vViewDir, uSunDir), 0.0), 3.0);
  col += uSunColor * back * uBacklight * smoothstep(0.50, 1.0, h) * 0.55;
  col += uSunColor * back * uBacklight * 0.10;

  // vegetation colour controls: hue rotation and an extra saturation factor
  col = max(hueShift(col, uHue), 0.0);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, uSat * uSatMul);

  col *= uLightLevel;
  col = mix(col, uFogColor, clamp(vFog, 0.0, 1.0));

  // debug: paint the chunk by its LOD ring, shaded by height, with the chunk
  // borders glowing so individual cells are visible. Applied after the fog so
  // the rings keep their colour at any distance.
  if (uDebugLod > 0.5) {
    col = uLodTint * (0.45 + 0.85 * h);
    col += vec3(0.9, 0.85, 0.75) * vEdge;
  }

  gl_FragColor = vec4(col, vOpacity);
}
`;

// three tapered, slightly twisted blades per clump
export function clumpGeometry(blades = 3, rows = 4) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + b * 0.7;
    const off = 0.075 + b * 0.028;
    const ox = Math.cos(ang) * off, oz = Math.sin(ang) * off;
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const w = 0.5 * (1.0 - 0.88 * Math.pow(t, 1.35)) + 0.02;
      const arc = 0.16 * t * t;
      pos.push(ox - w, t, oz + arc - 0.03 * t);
      pos.push(ox + w, t, oz + arc + 0.03 * t);
      const nx = -Math.sin(ang) * 0.30;
      const nz = Math.cos(ang) * 0.30 + 0.90;
      nrm.push(nx, 0.25, nz);
      nrm.push(nx, 0.25, nz);
      uv.push(0, t); uv.push(1, t);
    }
    for (let r = 0; r < rows; r++) {
      const a = base + r * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// thin stem rising to a small bright head — reads as a flower, not a card
export function flowerGeometry() {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let q = 0; q < 2; q++) {
    const a = (q * Math.PI) / 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const b = pos.length / 3;
    // stem
    pos.push(-0.025 * dx, 0, -0.025 * dz); pos.push(0.025 * dx, 0, 0.025 * dz);
    pos.push(-0.025 * dx, 0.80, -0.025 * dz); pos.push(0.025 * dx, 0.80, 0.025 * dz);
    // head
    pos.push(-0.5 * dx, 0.80, -0.5 * dz); pos.push(0.5 * dx, 0.80, 0.5 * dz);
    pos.push(-0.32 * dx, 0.99, -0.32 * dz); pos.push(0.32 * dx, 0.99, 0.32 * dz);
    for (let i = 0; i < 8; i++) nrm.push(0, 0.45, 1);
    uv.push(0, 0); uv.push(1, 0);
    uv.push(0, 0.8); uv.push(1, 0.8);
    uv.push(0, 0.81); uv.push(1, 0.81);
    uv.push(0, 1); uv.push(1, 1);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    idx.push(b + 4, b + 5, b + 6, b + 5, b + 7, b + 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// tall winter sedge / reed plume: a slender stalk rising into a feathery seed
// head built from crossed tapered cards. Leaves and head share the grass
// shader so they catch the same wind and backlight as the summer crop.
export function sedgeGeometry(blades = 3, rows = 5) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + b * 0.9;
    const off = 0.05 + b * 0.02;
    const ox = Math.cos(ang) * off, oz = Math.sin(ang) * off;
    const lean = (b - 1) * 0.05;

    // stalk ribbon
    let base = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = t * 0.80;
      const w = 0.5 * (1.0 - 0.86 * Math.pow(t, 1.3)) + 0.025;
      const z = oz + 0.18 * t * t + lean * t;
      pos.push(ox - w, y, z);
      pos.push(ox + w, y, z);
      nrm.push(0, 0.25, 1, 0, 0.25, 1);
      uv.push(0, t, 1, t);
    }
    for (let r = 0; r < rows; r++) {
      const a = base + r * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    // feathery plume: two crossed cards, narrow at the base, wide in the
    // middle and pointed at the top
    const topZ = oz + 0.18 + lean;
    const plumeRows = [0.78, 0.89, 1.0];
    const plumeW = [0.04, 0.17 + (b % 2) * 0.04, 0.03];
    for (let q = 0; q < 2; q++) {
      const pbase = pos.length / 3;
      for (let r = 0; r < 3; r++) {
        const y = plumeRows[r], w = plumeW[r];
        const zc = topZ + (y - 0.78) * 0.35;
        if (q === 0) {
          pos.push(ox - w, y, zc);
          pos.push(ox + w, y, zc);
        } else {
          pos.push(ox, y, zc - w);
          pos.push(ox, y, zc + w);
        }
        nrm.push(0, 0.35, 1, 0, 0.35, 1);
        uv.push(0, y, 1, y);
      }
      for (let r = 0; r < 2; r++) {
        const a = pbase + r * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function makeGrassMaterial(colors) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector2() },
      uPlayerSpeed: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
      uWindStrength: { value: 0.42 },
      uSunDir: { value: new THREE.Vector3(0, 0.25, -1).normalize() },
      uBase: { value: new THREE.Color(colors.base) },
      uTip: { value: new THREE.Color(colors.tip) },
      uSunColor: { value: new THREE.Color('#ffd9a6') },
      uSkyColor: { value: new THREE.Color('#93a5c4') },
      uFogColor: { value: new THREE.Color('#e6b48c') },
      uFogDensity: { value: 0.0042 },
      uFadeStart: { value: 96 },
      uFadeEnd: { value: 120 },
      uRiseDur: { value: 0.55 },
      uSinkDur: { value: 0.55 },
      uDieAt: { value: -1 },
      uOpacitySwap: { value: 0 },
      uDebugLod: { value: 0 },
      uLodTint: { value: new THREE.Color(1, 1, 1) },
      uChunkCentre: { value: new THREE.Vector2() },
      uHeightScale: { value: 1.0 },
      uHue: { value: 0.0 },
      uSatMul: { value: 1.0 },
      uBacklight: { value: 1.0 },
      uSat: { value: 1.10 },
      uRampA: { value: 0.0 },
      uRampB: { value: 0.92 },
      uLightLevel: { value: 1.0 },
    },
    vertexShader: grassVert,
    fragmentShader: grassFrag,
    side: THREE.DoubleSide,
    fog: false,
  });
}
