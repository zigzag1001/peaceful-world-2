// Fireflies and floating motes: additive point sprites with soft twinkle.
import * as THREE from 'three';
import { terrainHeight, LANDMARKS } from './world.js';
import { makeRng } from './util.js';

const VERT = /* glsl */`
precision highp float;
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uScale;
uniform float uDrift;
uniform float uTwinkle;
uniform float uSizeMul;
varying float vI;

void main() {
  vec3 p = position;
  float t = uTime;
  p.x += sin(t * 0.31 + aPhase * 6.28) * 1.35 * uDrift;
  p.z += cos(t * 0.24 + aPhase * 4.10) * 1.35 * uDrift;
  p.y += sin(t * 0.47 + aPhase * 3.30) * 0.42 * uDrift + sin(t * 0.11 + aPhase) * 0.6 * uDrift;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSize * uScale * uSizeMul * (1.0 / max(-mv.z, 0.1));
  vI = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * uTwinkle + aPhase * 12.0), 2.0);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying float vI;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.02, d);
  a *= a;
  gl_FragColor = vec4(uColor * vI, a * vI * uOpacity);
}
`;

function makePoints(positions, opts) {
  const n = positions.length / 3;
  const phase = new Float32Array(n);
  const size = new Float32Array(n);
  const rng = makeRng(99);
  for (let i = 0; i < n; i++) {
    phase[i] = rng();
    size[i] = opts.size * (0.55 + rng() * 0.9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 700 },
      uDrift: { value: 1 },
      uTwinkle: { value: 1.35 },
      uSizeMul: { value: 1 },
      uColor: { value: new THREE.Color(opts.color) },
      uOpacity: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return points;
}

export class Fireflies {
  constructor(scene) {
    this.scene = scene;
    // Live tuning surface, driven by the temporary pause-menu panel.
    // These defaults are what the game ships with.
    this.params = {
      count: 480,     // fireflies, split 54/46 between the hollow and the field
      size: 1.0,      // point size multiplier
      glow: 1.0,      // opacity multiplier
      twinkle: 1.35,  // twinkle rate
      drift: 1.0,     // wander amplitude
      motes: 320,     // pale drifting motes
    };
    this.points = null;
    this.motes = null;
    this.rebuild();
  }

  /** regenerate both clouds from this.params — call after count/motes change */
  rebuild() {
    const p = this.params;
    this.dispose();

    // separate seeded streams, so changing one total leaves the other cloud
    // exactly where it was
    const rngH = makeRng(4242);
    const rngF = makeRng(8181);
    const nHollow = Math.round(p.count * 0.54);
    const pos = [];
    // dense in the hollow
    for (let i = 0; i < nHollow; i++) {
      const a = rngH() * Math.PI * 2;
      const r = Math.sqrt(rngH()) * LANDMARKS.hollow.r;
      const x = LANDMARKS.hollow.x + Math.cos(a) * r;
      const z = LANDMARKS.hollow.z + Math.sin(a) * r;
      pos.push(x, terrainHeight(x, z) + 0.4 + rngH() * 2.6, z);
    }
    // sparse across the field
    for (let i = 0; i < p.count - nHollow; i++) {
      const a = rngF() * Math.PI * 2;
      const r = 6 + Math.sqrt(rngF()) * 95;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, terrainHeight(x, z) + 0.3 + rngF() * 3.0, z);
    }
    this.points = makePoints(pos, { color: '#ffe9a6', size: 0.045 });
    this.scene.add(this.points);

    // pale drifting motes, catch the last light
    const rngM = makeRng(777);
    const motes = [];
    for (let i = 0; i < p.motes; i++) {
      const a = rngM() * Math.PI * 2;
      const r = Math.sqrt(rngM()) * 60;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      motes.push(x, terrainHeight(x, z) + 0.3 + rngM() * 4.5, z);
    }
    this.motes = makePoints(motes, { color: '#ffd9a8', size: 0.018 });
    this.scene.add(this.motes);

    this.applyParams();
  }

  /** push the non-geometry parameters onto both materials */
  applyParams() {
    const p = this.params;
    for (const pts of [this.points, this.motes]) {
      if (!pts) continue;
      const u = pts.material.uniforms;
      u.uTwinkle.value = p.twinkle;
      u.uDrift.value = p.drift;
      u.uSizeMul.value = p.size;
    }
  }

  dispose() {
    for (const pts of [this.points, this.motes]) {
      if (!pts) continue;
      this.scene.remove(pts);
      pts.geometry.dispose();
      pts.material.dispose();
    }
    this.points = null;
    this.motes = null;
  }

  update(dt, time, dusk, viewport = {}) {
    if (!this.points || !this.motes) return;
    const p = this.params;
    const px = viewport.height && viewport.fov
      ? viewport.height / (2 * Math.tan((viewport.fov * Math.PI) / 360))
      : 700;
    const up = this.points.material.uniforms;
    const um = this.motes.material.uniforms;
    up.uScale.value = px;
    up.uTime.value = time;
    up.uOpacity.value = Math.max(0, dusk - 0.35) * 1.6 * p.glow;
    um.uScale.value = px;
    um.uTime.value = time;
    um.uOpacity.value = (0.03 + (1 - dusk) * 0.16) * p.glow;
  }
}
