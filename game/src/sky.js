// Painterly sunset sky: gradient dome, sun disc + halo, two cloud layers.
import * as THREE from 'three';

const vert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const frag = /* glsl */`
precision highp float;
varying vec3 vDir;

uniform vec3 uZenith, uHigh, uMid, uLow, uHorizon;
uniform vec3 uSunColor, uSunCore;
uniform vec3 uCloudLit, uCloudShadow, uMountain;
uniform float uMountainAmt;
uniform vec3 uSunDir;
uniform float uTime, uCoverage, uCirrus, uStarAmt;
uniform float uAurora, uGalaxy, uStarDensity, uSunDisc, uSunBoost;
uniform vec2 uCloudDrift;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * vnoise(p);
    n += a;
    p = p * 2.03 + 17.3;
    a *= 0.5;
  }
  return s / n;
}

void main() {
  vec3 dir = normalize(vDir);
  float t = clamp(dir.y, -0.2, 1.0);

  // ---- base gradient -----------------------------------------------------
  vec3 col = mix(uHorizon, uLow, smoothstep(-0.02, 0.085, t));
  col = mix(col, uMid, smoothstep(0.06, 0.34, t));
  col = mix(col, uHigh, smoothstep(0.30, 0.66, t));
  col = mix(col, uZenith, smoothstep(0.62, 1.0, t));

  float sunDot = dot(dir, uSunDir);

  // ---- stars (only high up, only when the sky darkens) -------------------
  if (uStarAmt > 0.001 && t > 0.02) {
    // A 3D grid sampled by the view direction: unlike the old azimuth /
    // elevation grid this has no atan branch cut and no pole stretching, so
    // the star field wraps the dome without a meridian seam.
    vec3 sp = dir * 38.0;
    vec3 cell = floor(sp);
    vec3 jit = (vec3(hash31(cell + 1.3), hash31(cell + 4.7), hash31(cell + 9.1)) - 0.5) * 0.62;
    float d = length(fract(sp) - 0.5 - jit);
    float core = 1.0 - smoothstep(0.10, 0.30, d);
    float r = hash31(cell + 2.1);
    float star = step(uStarDensity, r) * pow(hash31(cell + 7.0), 2.0) * core * 1.6;
    float twinkle = 0.65 + 0.35 * sin(uTime * 1.7 + r * 40.0);
    col += vec3(0.75, 0.85, 1.0) * star * twinkle * uStarAmt * smoothstep(0.02, 0.38, t);
  }

  // ---- milky way haze (winter nights) ------------------------------------
  if (uGalaxy > 0.001 && uStarAmt > 0.1 && t > 0.10) {
    vec3 gAxis = normalize(vec3(0.35, 0.50, -0.79));
    float gd = dot(dir, gAxis) / 0.21;
    float band = exp(-gd * gd);
    float cloud = fbm(dir.xz * 4.2 + vec2(dir.y * 2.0 + 9.3, 4.1), 4);
    float dust = smoothstep(0.34, 0.76, cloud);
    vec3 gcol = mix(vec3(0.52, 0.50, 0.88), vec3(0.94, 0.74, 0.86), 0.5 + 0.5 * dir.y);
    col += gcol * dust * band * uGalaxy * uStarAmt * smoothstep(0.12, 0.38, t) * 0.16;
  }

  // ---- aurora ribbons (winter twilight) -----------------------------------
  if (uAurora > 0.001 && t > 0.02) {
    float az = atan(dir.z, dir.x);
    // Every term is periodic in azimuth (integer multiples of az), so the
    // atan branch cut disappears instead of leaving a meridian seam.
    float warp = sin(az * 3.0 + uTime * 0.045) * 0.6
               + sin(az * 5.0 - uTime * 0.03) * 0.25;
    float bandCenter = 0.27 + 0.06 * sin(az * 2.0 + warp * 1.7);
    float bd = (t - bandCenter) / 0.09;
    float band = exp(-bd * bd);
    float curtain = 0.5 + 0.5 * sin(az * 18.0 + sin(t * 17.0 + uTime * 0.22 + az * 3.0) * 1.3 + uTime * 0.15);
    curtain = pow(curtain, 2.2);
    float ray = 0.5 + 0.5 * sin(az * 43.0 - uTime * 0.11 + warp * 5.0);
    float shimmer = 0.72 + 0.28 * sin(uTime * 0.37 + az * 4.0);
    vec3 acol = mix(vec3(0.30, 0.95, 0.62), vec3(0.48, 0.42, 1.0),
                    smoothstep(bandCenter, bandCenter + 0.24, t));
    float a = band * (0.16 + 0.70 * curtain * (0.50 + 0.45 * ray)) * shimmer;
    a *= smoothstep(0.02, 0.15, t) * (1.0 - smoothstep(0.55, 0.95, t));
    col += acol * a * uAurora * 1.05;
  }

  // ---- sun glow ----------------------------------------------------------
  float halo = pow(max(sunDot, 0.0), 6.0) * 0.28 + pow(max(sunDot, 0.0), 60.0) * 0.55;
  col += uSunColor * halo * smoothstep(-0.05, 0.22, t);

  // ---- distant layered hills + mountain silhouettes (soft, painterly) -----
  vec2 hz = normalize(dir.xz + vec2(0.0001));

  // far range: high, hazy peaks catching the last warm light on their tops
  float rFar = fbm(hz * 1.55 + vec2(2.3, 7.1), 4) * 0.68
             + fbm(hz * 3.9 + vec2(8.4, 1.2), 3) * 0.32;
  float topFar = 0.018 + rFar * 0.105;
  float mFar = (1.0 - smoothstep(topFar - 0.008, topFar + 0.001, t)) * smoothstep(0.0, 0.004, t);
  vec3 farCol = mix(uLow, uMountain, 0.46);
  farCol = mix(farCol, uMountain * 0.94, smoothstep(0.0, topFar, t) * 0.42);
  farCol += uSunColor * 0.08 * smoothstep(topFar * 0.7, topFar, t);
  col = mix(col, farCol, mFar * uMountainAmt * 0.72);

  // near ridge: lower, darker, gives the horizon a second layer of depth
  float rNear = fbm(hz * 5.4 + vec2(11.0, 4.0), 4) * 0.66
              + fbm(hz * 12.5 + vec2(3.0, 9.0), 3) * 0.34;
  float topNear = 0.004 + rNear * 0.052;
  float mNear = (1.0 - smoothstep(topNear - 0.004, topNear + 0.0007, t)) * smoothstep(0.0, 0.003, t);
  vec3 nearCol = mix(uMountain, uHigh, 0.40);
  nearCol = mix(nearCol, uMountain * 0.82, smoothstep(0.0, topNear, t) * 0.35);
  col = mix(col, nearCol, mNear * uMountainAmt);

  // ---- subtle warm shafts around the sunset point ------------------------
  float az = atan(dir.z, dir.x);
  float sunAz = atan(uSunDir.z, uSunDir.x);
  float shaft = pow(max(0.0, cos((az - sunAz) * 7.0 + 0.7)), 5.0);
  col += uSunColor * shaft * 0.06 * pow(max(sunDot, 0.0), 3.0)
       * smoothstep(0.02, 0.30, t) * (1.0 - smoothstep(0.30, 0.75, t));

  // ---- cirrus streaks ----------------------------------------------------
  vec2 cp = dir.xz / max(dir.y + 0.30, 0.05);
  float cir = fbm(vec2(cp.x * 0.18, cp.y * 1.5) + uCloudDrift * 0.55, 5);
  cir = smoothstep(0.50, 0.86, cir) * smoothstep(0.03, 0.30, t);
  vec3 cirCol = mix(uCloudShadow, uCloudLit, smoothstep(0.1, 0.62, cir));

  // ---- cumulus layer -----------------------------------------------------
  vec2 p = dir.xz / max(dir.y + 0.35, 0.10);
  p *= 2.2;
  p += uCloudDrift;
  vec2 warp = vec2(fbm(p * 0.55 + 4.7, 3), fbm(p * 0.55 + 12.1, 3)) - 0.5;
  vec2 q = p + warp * 0.55;

  // extra high-frequency detail breaks up the big soft blobs into pillowy
  // cumulus heads rather than one smooth mask
  float d = fbm(q, 5) + 0.085 * (fbm(q * 2.9 + 13.1, 3) - 0.5);
  float billow = smoothstep(0.46, 0.585, d);

  // sunward density difference gives the puffs a lit and a shaded side
  float dSun = fbm(q + uSunDir.xz * 0.38 + vec2(0.0, 0.06), 4)
             + 0.05 * (fbm((q + 3.7) * 2.9, 3) - 0.5);
  float lit = clamp(0.48 + (d - dSun) * 8.5, 0.0, 1.0);

  float band = smoothstep(-0.02, 0.07, t) * (1.0 - smoothstep(0.55, 1.0, t) * 0.72);
  vec3 cloudCol = mix(uCloudShadow * 0.92, uCloudLit, lit);

  // warm light catching the sunward faces + silver lining toward the sun
  cloudCol += uSunColor * lit * pow(max(sunDot, 0.0), 2.0) * 0.12;
  float rim = smoothstep(0.47, 0.60, d) * (1.0 - smoothstep(0.60, 0.86, d));
  cloudCol += uSunColor * rim * pow(max(sunDot, 0.0), 4.0) * 0.62;
  cloudCol = mix(cloudCol, uHorizon * 1.05, (1.0 - smoothstep(0.0, 0.28, t)) * 0.42);

  col = mix(col, cirCol, cir * uCirrus * 0.7);
  col = mix(col, cloudCol, billow * band * uCoverage);

  // ---- sun disc (drawn over the clouds' glow, under the thick ones) ------
  float disc = smoothstep(1.0 - 0.00045 * uSunDisc, 1.0 - 0.00025 * uSunDisc, sunDot);
  col += uSunCore * disc * 2.2 * uSunBoost * (1.0 - billow * uCoverage * 0.85);
  col += uSunColor * pow(max(sunDot, 0.0), 900.0) * 0.6;

  gl_FragColor = vec4(col, 1.0);
}
`;

export class Sky {
  constructor() {
    this.uniforms = {
      uZenith: { value: new THREE.Color('#2b3768') },
      uHigh: { value: new THREE.Color('#5a4a78') },
      uMid: { value: new THREE.Color('#9a6f86') },
      uLow: { value: new THREE.Color('#e0956f') },
      uHorizon: { value: new THREE.Color('#ffcf9b') },
      uSunColor: { value: new THREE.Color('#ffd6a0') },
      uSunCore: { value: new THREE.Color('#fff4e2') },
      uCloudLit: { value: new THREE.Color('#ffd7ac') },
      uCloudShadow: { value: new THREE.Color('#7b6a90') },
      uMountain: { value: new THREE.Color('#8f7c9e') },
      uMountainAmt: { value: 0.72 },
      uSunDir: { value: new THREE.Vector3(0, 0.909, 0).normalize() },
      uTime: { value: 0 },
      uCoverage: { value: 0.9 },
      uCirrus: { value: 0.55 },
      uStarAmt: { value: 0.0 },
      uAurora: { value: 0.0 },
      uGalaxy: { value: 0.0 },
      uStarDensity: { value: 0.978 },
      uSunDisc: { value: 1.0 },
      uSunBoost: { value: 1.0 },
      uCloudDrift: { value: new THREE.Vector2(0, 0) },
    };

    const geo = new THREE.SphereGeometry(1600, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;

    this.horizon = this.uniforms.uHorizon.value;
    this.sunDir = this.uniforms.uSunDir.value;
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    this.uniforms.uCloudDrift.value.x += dt * 0.0022;
    this.uniforms.uCloudDrift.value.y += dt * 0.0006;
  }

  // palette targets per keyframe (elevation of sun in degrees)
  applyPalette(p) {
    this.uniforms.uZenith.value.set(p.zenith);
    this.uniforms.uHigh.value.set(p.high);
    this.uniforms.uMid.value.set(p.mid);
    this.uniforms.uLow.value.set(p.low);
    this.uniforms.uHorizon.value.set(p.horizon);
    this.uniforms.uSunColor.value.set(p.sun);
    this.uniforms.uCloudLit.value.set(p.cloudLit);
    this.uniforms.uCloudShadow.value.set(p.cloudShadow);
    this.uniforms.uCoverage.value = p.coverage;
    this.uniforms.uCirrus.value = p.cirrus;
    this.uniforms.uStarAmt.value = p.stars;
  }
}
