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
varying float vI;

void main() {
  vec3 p = position;
  float t = uTime;
  p.x += sin(t * 0.31 + aPhase * 6.28) * 1.35;
  p.z += cos(t * 0.24 + aPhase * 4.10) * 1.35;
  p.y += sin(t * 0.47 + aPhase * 3.30) * 0.42 + sin(t * 0.11 + aPhase) * 0.6;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSize * uScale * (1.0 / max(-mv.z, 0.1));
  vI = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 1.35 + aPhase * 12.0), 2.0);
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
    const rng = makeRng(4242);
    const pos = [];
    // dense in the hollow, sparse across the field
    for (let i = 0; i < 260; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * LANDMARKS.hollow.r;
      const x = LANDMARKS.hollow.x + Math.cos(a) * r;
      const z = LANDMARKS.hollow.z + Math.sin(a) * r;
      pos.push(x, terrainHeight(x, z) + 0.4 + rng() * 2.6, z);
    }
    for (let i = 0; i < 220; i++) {
      const a = rng() * Math.PI * 2;
      const r = 6 + Math.sqrt(rng()) * 95;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, terrainHeight(x, z) + 0.3 + rng() * 3.0, z);
    }
    this.points = makePoints(pos, { color: '#ffe9a6', size: 0.045 });
    scene.add(this.points);

    // pale drifting motes, catch the last light
    const motes = [];
    for (let i = 0; i < 320; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 60;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      motes.push(x, terrainHeight(x, z) + 0.3 + rng() * 4.5, z);
    }
    this.motes = makePoints(motes, { color: '#ffd9a8', size: 0.018 });
    scene.add(this.motes);
  }

  update(dt, time, dusk, viewport = {}) {
    const px = viewport.height && viewport.fov
      ? viewport.height / (2 * Math.tan((viewport.fov * Math.PI) / 360))
      : 700;
    this.points.material.uniforms.uScale.value = px;
    this.motes.material.uniforms.uScale.value = px;
    this.points.material.uniforms.uTime.value = time;
    this.points.material.uniforms.uOpacity.value = Math.max(0, dusk - 0.35) * 1.6;
    this.motes.material.uniforms.uTime.value = time;
    this.motes.material.uniforms.uOpacity.value = 0.03 + (1 - dusk) * 0.16;
  }
}
