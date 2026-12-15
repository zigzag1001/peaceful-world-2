// Winter air: gentle falling snow wrapping around the walker, and tiny
// sun-caught sparkles resting on the snow.
import * as THREE from 'three';
import { terrainHeight, WORLD_SIZE } from './world.js';
import { makeRng } from './util.js';

const SNOW_VERT = /* glsl */`
precision highp float;
attribute float aPhase;
attribute float aSize;
attribute float aSpeed;
uniform float uTime;
uniform float uScale;
uniform float uSize;
uniform float uFall;
uniform vec3 uPlayer;
uniform float uBox;
uniform float uHeight;
varying float vFade;

void main() {
  float t = uTime;
  float W = uBox;
  float H = uHeight;
  float fall = 0.55 + aSpeed * 0.85;

  float x = mod(position.x - uFall * fall * 0.38 + sin(t * 0.41 + aPhase * 6.28) * 0.8, W) - W * 0.5 + uPlayer.x;
  float z = mod(position.z + uFall * fall * 0.16 + cos(t * 0.33 + aPhase * 5.10) * 0.8, W) - W * 0.5 + uPlayer.z;
  float y = uPlayer.y + mod(position.y - uFall * fall, H) - 1.5;

  vec3 world = vec3(x, y, z);
  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.1);
  float hd = length(world.xz - uPlayer.xz);
  vFade = (1.0 - smoothstep(W * 0.32, W * 0.5, hd)) * smoothstep(0.5, 1.8, dist);
  gl_PointSize = clamp(aSize * uSize * uScale / dist, 1.0, 14.0 * uSize);
}
`;

const SNOW_FRAG = /* glsl */`
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.50, 0.06, d);
  a *= a;
  gl_FragColor = vec4(uColor, a * uOpacity * vFade);
}
`;

const SPARK_VERT = /* glsl */`
precision highp float;
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uScale;
varying float vI;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.5 + 0.5 * sin(uTime * 1.25 + aPhase * 47.0);
  vI = pow(tw, 6.0) + 0.12;
  gl_PointSize = aSize * uScale / max(-mv.z, 0.3);
}
`;

const SPARK_FRAG = /* glsl */`
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying float vI;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.05, d);
  a *= a;
  gl_FragColor = vec4(uColor * vI, a * vI * uOpacity);
}
`;

export class Snowfall {
  constructor(scene) {
    const rng = makeRng(7331);
    const BASE_COUNT = 1300;
    const MAX_COUNT = BASE_COUNT * 5;
    const BOX = 46;
    const HEIGHT = 26;
    const pos = [];
    const phase = [];
    const size = [];
    const speed = [];
    for (let i = 0; i < MAX_COUNT; i++) {
      pos.push(rng() * BOX, rng() * HEIGHT, rng() * BOX);
      phase.push(rng());
      size.push(0.008 + rng() * 0.018);
      speed.push(rng());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(phase), 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(new Float32Array(speed), 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 700 },
        uSize: { value: 1.0 },
        uFall: { value: 0.0 },
        uPlayer: { value: new THREE.Vector3() },
        uBox: { value: BOX },
        uHeight: { value: HEIGHT },
        uColor: { value: new THREE.Color('#eef3ff') },
        uOpacity: { value: 0.54 },
      },
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this.baseCount = BASE_COUNT;
    this.maxCount = MAX_COUNT;
    this.fallTime = 0;
    this.speedScale = 1;
    this.sizeScale = 1;
    this.amount = 1;
    this.points.geometry.setDrawRange(0, BASE_COUNT);

    // sparkles resting on the snow near the walker
    const rngS = makeRng(9917);
    const SCOUNT = 680;
    const spos = [];
    const sphase = [];
    const ssize = [];
    for (let i = 0; i < SCOUNT; i++) {
      const a = rngS() * Math.PI * 2;
      const r = Math.sqrt(rngS()) * 58;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      spos.push(x, terrainHeight(x, z) + 0.05 + rngS() * 0.12, z);
      sphase.push(rngS());
      ssize.push(0.022 + rngS() * 0.030);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3));
    sg.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(sphase), 1));
    sg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(ssize), 1));
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 700 },
        uColor: { value: new THREE.Color('#ffe3cb') },
        uOpacity: { value: 0.8 },
      },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sparkles = new THREE.Points(sg, this.sparkMat);
    this.sparkles.frustumCulled = false;
    this.sparkles.renderOrder = 2;
    scene.add(this.sparkles);
    this.sparkleScale = 1;
  }

  setAmount(v) {
    this.amount = Math.max(0, Math.min(5, v));
    const n = Math.min(this.maxCount, Math.round(this.baseCount * this.amount));
    this.points.geometry.setDrawRange(0, n);
  }

  setSize(v) {
    this.sizeScale = Math.max(0.2, Math.min(5, v));
    this.material.uniforms.uSize.value = this.sizeScale;
  }

  setSpeed(v) {
    this.speedScale = Math.max(0, Math.min(5, v));
  }

  setSparkle(v) {
    this.sparkleScale = Math.max(0, Math.min(5, v));
  }

  update(dt, time, player, dusk, viewport = {}) {
    const h = viewport.height || 900;
    const fov = viewport.fov || 58;
    const scale = h / (2 * Math.tan((fov * Math.PI) / 360));
    const u = this.material.uniforms;
    this.fallTime += dt * this.speedScale;
    u.uTime.value = time;
    u.uScale.value = scale;
    u.uFall.value = this.fallTime;
    u.uPlayer.value.copy(player);
    u.uOpacity.value = 0.50 + dusk * 0.16;

    const su = this.sparkMat.uniforms;
    su.uTime.value = time;
    su.uScale.value = scale;
    // sparkles read strongest in the low sun, then fade into the blue dusk
    su.uOpacity.value = 0.85 * (1 - 0.55 * dusk) * this.sparkleScale;
  }
}

// ---------------------------------------------------------------- spindrift
// Low ribbons of wind-driven powder streaming over the snow, drawn as one
// terrain-hugging translucent sheet with scrolling fbm wisps.
const SPINDRIFT_VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SPINDRIFT_FRAG = /* glsl */`
precision highp float;
uniform float uTime, uWind, uOpacity, uAmount, uSize;
uniform vec2 uWindDir;
uniform vec3 uPlayer, uColor;
varying vec3 vWorld;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 wind = normalize(uWindDir + vec2(0.0001));
  vec2 acrossW = vec2(-wind.y, wind.x);
  float along = dot(vWorld.xz, wind);
  float across = dot(vWorld.xz, acrossW);
  float t = uTime * (0.35 + uWind * 0.7);
  float sz = 1.0 / max(uSize, 0.05);
  float al = along * sz;
  float ac = across * sz;
  float ts = t * sz;

  float n1 = fbm3(vec2((al - ts * 1.4) * 0.055, ac * 0.28) + vec2(0.0, 3.1));
  float n2 = fbm3(vec2((al - ts * 2.8) * 0.16 + 11.3,
                       ac * 0.75 - 4.7 + sin(al * 0.09) * 0.6));
  float n = n1 * 0.62 + n2 * 0.38;
  float wisp = smoothstep(0.44, 0.63, n);
  float st = fbm3(vec2((al - ts * 3.6) * 0.30 + 5.0, ac * 1.45 + 7.0));
  float streak = smoothstep(0.55, 0.72, st) * smoothstep(0.47, 0.62, n1);

  float dist = distance(vWorld.xz, uPlayer.xz);
  float fade = smoothstep(1.6, 5.0, dist) * (1.0 - smoothstep(30.0, 68.0, dist));
  float a = (wisp * 0.55 + streak * 0.38) * uOpacity * uAmount * fade;
  a *= 0.75 + 0.25 * n;
  vec3 col = uColor * (0.88 + 0.22 * n1);
  gl_FragColor = vec4(col, a);
}
`;

export class Spindrift {
  constructor(scene) {
    const seg = 160;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, terrainHeight(x, z) + 0.27);
    }
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: 0.4 },
        uWindDir: { value: new THREE.Vector2(0.83, 0.56) },
        uPlayer: { value: new THREE.Vector3() },
        uColor: { value: new THREE.Color('#f6e9f2') },
        uOpacity: { value: 0.46 },
        uAmount: { value: 0.29 },
        uSize: { value: 1.0 },
      },
      vertexShader: SPINDRIFT_VERT,
      fragmentShader: SPINDRIFT_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'spindrift';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.animTime = 0;
    this.amount = 0.29;
    this.speedScale = 0.40;
    this.sizeScale = 1;
  }

  update(dt, time, player, wind, windDir, dusk) {
    this.animTime += dt * this.speedScale;
    const u = this.material.uniforms;
    u.uTime.value = this.animTime;
    u.uPlayer.value.copy(player);
    u.uWind.value = wind;
    u.uWindDir.value.copy(windDir);
    u.uAmount.value = this.amount;
    u.uSize.value = this.sizeScale;
    u.uOpacity.value = 0.46 * (1.0 - 0.18 * dusk);
  }
}

// ---------------------------------------------------------------- chimney smoke
const SMOKE_VERT = /* glsl */`
precision highp float;
attribute vec3 aSeed;
uniform float uTime, uScale, uWind;
uniform vec2 uWindDir;
varying float vAlpha;
varying float vSeed;
void main() {
  float phase = aSeed.x;
  float life = fract(uTime * (0.075 + aSeed.z * 0.035) + phase);
  vec2 w = normalize(uWindDir + vec2(0.0001));
  vec2 side = vec2(-w.y, w.x);
  vec3 p = position;
  p.y += life * (2.2 + aSeed.z * 1.3);
  p.xz += w * (life * life * (1.1 + uWind * 1.8) + life * 0.35) * (0.7 + aSeed.y * 0.7);
  p.xz += side * ((aSeed.y - 0.5) * 0.3 + sin(life * 8.0 + phase * 31.0 + uTime * 0.2) * life * 0.55);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = 0.38 + life * 1.7 + aSeed.y * 0.25;
  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.5), 1.0, 110.0);
  vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.50, 1.0, life));
  vSeed = aSeed.z;
}
`;

const SMOKE_FRAG = /* glsl */`
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.50, 0.06, d);
  a *= a;
  gl_FragColor = vec4(uColor * (0.90 + 0.14 * vSeed), a * vAlpha * uOpacity);
}
`;

export class ChimneySmoke {
  constructor(scene, emitters = []) {
    const rng = makeRng(9182);
    const per = 18;
    const pos = [], seed = [];
    for (const e of emitters) {
      for (let i = 0; i < per; i++) {
        pos.push(e.x, e.y, e.z);
        seed.push(rng(), rng(), rng());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 700 },
        uWind: { value: 0.4 },
        uWindDir: { value: new THREE.Vector2(0.83, 0.56) },
        uColor: { value: new THREE.Color('#cbbdd8') },
        uOpacity: { value: 0.34 },
      },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.name = 'chimney-smoke';
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  update(dt, time, wind, windDir, viewport = {}) {
    const h = viewport.height || 900;
    const fov = viewport.fov || 58;
    const scale = h / (2 * Math.tan((fov * Math.PI) / 360));
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uScale.value = scale;
    u.uWind.value = wind;
    u.uWindDir.value.copy(windDir);
  }
}
