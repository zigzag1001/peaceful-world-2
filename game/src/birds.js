// Distant flocks crossing the sky.
//
// Each bird is nothing but two wings: a pair of tapered quads hinged at the
// centre. The beat is a rotation about the flight axis applied in the vertex
// shader, so the wings swing up and down like limbs. A whole flock is one
// InstancedMesh, so it costs a single draw call.
import * as THREE from '../vendor/three.module.js';

const FLAP_RATE = 2.6;    // rad/s — one beat every ~2.4 s

function birdGeometry(wingScale) {
  // wingScale is the wing length: chord and sweep stay put, so a short wing
  // simply reaches less far out
  const g = new THREE.BufferGeometry();
  const span = 1.0 * wingScale;
  const sweep = 0.66;
  const lift = 0.50;
  const chord = 0.16;

  const tri = [];
  const wing = (mirror) => {
    const m = mirror ? -1 : 1;
    // the root sits a hair off centre so the shader can tell which wing a
    // vertex belongs to (x = 0 would pick the wrong side and shear)
    const p0 = [m * 0.004, 0, chord];
    const p1 = [m * 0.60 * span, 0.56 * lift, -0.56 * sweep];
    const p2 = [m * 0.96 * span, 0.98 * lift, -0.86 * sweep];
    const p3 = [m * 0.92 * span, 0.80 * lift, -1.02 * sweep];
    const p4 = [m * 0.004, 0, -0.22];
    for (const [a, b, c] of [[p0, p1, p2], [p0, p2, p3], [p0, p3, p4]]) {
      tri.push(...a, ...b, ...c);
    }
  };
  wing(false);
  wing(true);

  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3));
  g.computeVertexNormals();
  return g;
}

function birdMaterial() {
  const m = new THREE.MeshBasicMaterial({
    color: 0x2a1e19,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    fog: false,          // stay a silhouette instead of dissolving into haze
  });

  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uRate = { value: FLAP_RATE };
    shader.uniforms.uAmp = { value: 0.55 };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uRate;
uniform float uAmp;
attribute float aPhase;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // hinge at the body: the wings swing about the flight axis, mirrored
        float ang = sin(uTime * uRate + aPhase) * uAmp;
        float side = position.x < 0.0 ? -1.0 : 1.0;
        float c = cos(ang * side), s = sin(ang * side);
        transformed.xy = vec2(transformed.x * c - transformed.y * s,
                              transformed.x * s + transformed.y * c);`,
      );
    m.userData.shader = shader;
  };

  return m;
}

export class BirdFlocks {
  constructor(scene, rng = Math.random) {
    this.scene = scene;
    this.rng = rng;
    this.wingSpan = 0.2;      // wing length
    this.sizeScale = 0.4;
    this.maxBirds = 12;
    this.every = 10;          // average seconds between flocks
    this.flapRate = FLAP_RATE;
    this.flapAmp = 0.55;

    this.material = birdMaterial();
    this.flocks = [];
    this.timer = 5 + rng() * 10;
    this.time = 0;
  }

  // each flock gets its own geometry so it can carry a stable per-bird phase
  _makeGeometry(count) {
    const geo = birdGeometry(this.wingSpan);
    const arr = new Float32Array(count);
    for (let i = 0; i < count; i++) arr[i] = this.rng() * Math.PI * 2;
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(arr, 1));
    return geo;
  }

  clear() {
    for (const f of this.flocks) {
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
    this.flocks.length = 0;
  }

  spawn() {
    const rng = this.rng;
    const count = Math.max(3, 4 + ((rng() * Math.max(1, this.maxBirds - 3)) | 0));
    const radius = 108 + rng() * 54;        // how far out the crossing happens
    const az = rng() * Math.PI * 2;
    const alt = 16 + rng() * 15;
    const speed = 5.5 + rng() * 3.2;
    const spin = rng() < 0.5 ? 1 : -1;

    // fly along the tangent of that circle, starting off to one side
    const cx = Math.cos(az), cz = Math.sin(az);
    const tx = -cz * spin, tz = cx * spin;
    const halfSpan = 95;
    const origin = new THREE.Vector3(
      cx * radius - tx * halfSpan,
      alt,
      cz * radius - tz * halfSpan,
    );

    const offsets = [];
    for (let i = 0; i < count; i++) {
      const rank = Math.ceil(i / 2);
      const side = i % 2 === 0 ? 1 : -1;
      offsets.push({
        back: rank * (3.4 + rng() * 2.2),
        out: side * rank * (3.6 + rng() * 2.6) * (i === 0 ? 0 : 1),
        bob: rng() * Math.PI * 2,
      });
    }

    const mesh = new THREE.InstancedMesh(this._makeGeometry(count), this.material, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.scene.add(mesh);

    this.flocks.push({
      mesh,
      origin,
      dir: new THREE.Vector3(tx, 0, tz),
      side: new THREE.Vector3(-tz, 0, tx),
      speed,
      alt,
      offset: -14 - rng() * 20,              // start behind the crossing point
      t: 0,
      span: (halfSpan * 2) / speed,
      size: 4.0 + rng() * 1.4,
      offsets,
    });
  }

  update(dt) {
    this.time += dt;

    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.flocks.length < 4) {
        this.spawn();
        this.timer = this.every * (0.7 + this.rng() * 0.6);
      } else {
        this.timer = 4;                      // the sky is already busy
      }
    }

    const sh = this.material.userData.shader;
    if (sh) {
      sh.uniforms.uTime.value = this.time;
      sh.uniforms.uRate.value = this.flapRate;
      sh.uniforms.uAmp.value = this.flapAmp;
    }

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    for (let fi = this.flocks.length - 1; fi >= 0; fi--) {
      const f = this.flocks[fi];
      f.t += dt;
      const travel = f.offset + f.t * f.speed;

      // fade in from nothing, fade out at the far end
      const rampIn = Math.min(1, f.t / 2.5);
      const rampOut = Math.min(1, (f.span * f.speed - f.t * f.speed) / 28);
      const fade = Math.max(0, Math.min(rampIn, rampOut));

      if (fade <= 0.001 && f.t > f.span + 8) {
        this.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.dispose();
        this.flocks.splice(fi, 1);
        continue;
      }

      const yaw = Math.atan2(-f.dir.x, -f.dir.z);

      for (let i = 0; i < f.offsets.length; i++) {
        const o = f.offsets[i];
        pos.copy(f.origin)
          .addScaledVector(f.dir, travel - o.back)
          .addScaledVector(f.side, o.out);
        pos.y = f.alt + Math.sin(this.time * 1.3 + o.bob) * 0.45;

        const s = f.size * this.sizeScale * fade;
        scl.set(s, s, s);
        q.setFromEuler(e.set(0, yaw + Math.sin(this.time * 0.9 + o.bob) * 0.12, 0));
        m.compose(pos, q, scl);
        f.mesh.setMatrixAt(i, m);
      }
      f.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
