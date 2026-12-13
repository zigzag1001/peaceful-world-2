// Slow, gentle first-person walker: pointer-lock or drag look, WASD / touch.
import * as THREE from 'three';
import { terrainHeight, WORLD_SIZE } from './world.js';
import { clamp, lerp } from './util.js';

export class Walker {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.position = new THREE.Vector3(0, 0, 30);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;               // facing -Z (the sun)
    this.pitch = -0.04;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.eye = 1.62;
    this.bob = 0;
    this.speed = 0;
    this.keys = new Set();
    this.colliders = [];
    this.locked = false;
    this.lookSpeed = 1;
    this.walkSpeed = 1.55;
    this.slowSpeed = 0.72;
    this.runSpeed = 3.15;
    this.dragging = false;
    this.lastX = 0; this.lastY = 0;
    this.touch = null;
    this.stepPhase = 0;
    this.onStep = null;
    this.enabled = false;

    this._bind();
  }

  _bind() {
    const el = this.dom;
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.toggleSit();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    el.addEventListener('click', () => {
      if (!this.enabled) return;
      if (!this.locked && el.requestPointerLock) el.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) this.look(e.movementX, e.movementY);
      else if (this.dragging) {
        this.look(e.clientX - this.lastX, e.clientY - this.lastY);
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (!this.locked) { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; }
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });

    // touch: drag to look, two-finger touch to walk forward
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        this.touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, walk: false };
      } else if (e.touches.length >= 2) {
        this.touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, walk: true };
      }
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!this.touch) return;
      const t = e.touches[0];
      this.look((t.clientX - this.touch.x) * 1.6, (t.clientY - this.touch.y) * 1.6);
      this.touch.x = t.clientX; this.touch.y = t.clientY;
    }, { passive: true });
    el.addEventListener('touchend', () => { this.touch = null; }, { passive: true });
  }

  look(dx, dy) {
    const s = (this.lookSpeed || 1) * (this.locked ? 0.0021 : 0.0028);
    this.targetYaw -= dx * s;
    this.targetPitch = clamp(this.targetPitch - dy * s, -1.15, 0.95);
  }

  place(x, z) {
    this.position.set(x, terrainHeight(x, z), z);
  }

  update(dt) {
    // ease the view
    const k = 1 - Math.pow(0.0016, dt);
    this.yaw = lerp(this.yaw, this.targetYaw, k);
    this.pitch = lerp(this.pitch, this.targetPitch, k);

    let ix = 0, iz = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.touch && this.touch.walk) iz -= 1;
    }
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const slow = this.keys.has('KeyC');
    let maxSpeed = this.walkSpeed;
    if (slow) maxSpeed = this.slowSpeed;
    else if (run) maxSpeed = this.runSpeed;

    const len = Math.hypot(ix, iz) || 1;
    ix /= len; iz /= len;

    // camera-relative movement on the ground plane.
    // camera yaw 0 looks down -Z, so forward = (-sin, -cos), right = (cos, -sin)
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = cos * ix + sin * iz;
    const wz = -sin * ix + cos * iz;

    const accel = 1 - Math.pow(0.0009, dt);
    this.velocity.x = lerp(this.velocity.x, wx * maxSpeed, accel);
    this.velocity.z = lerp(this.velocity.z, wz * maxSpeed, accel);

    const nx = this.position.x + this.velocity.x * dt;
    const nz = this.position.z + this.velocity.z * dt;

    // push out of colliders
    let px = nx, pz = nz;
    for (const c of this.colliders) {
      const dx = px - c.x, dz = pz - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r && d > 0.0001) {
        px = c.x + (dx / d) * c.r;
        pz = c.z + (dz / d) * c.r;
      }
    }

    // world edge
    const lim = WORLD_SIZE * 0.46;
    px = clamp(px, -lim, lim);
    pz = clamp(pz, -lim, lim);

    this.position.x = px;
    this.position.z = pz;
    const ground = terrainHeight(px, pz);
    this.position.y = ground;

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);

    // footsteps + head bob
    this.stepPhase += (Math.min(this.speed, 2.2) / 0.72) * dt * Math.PI * 1.05;
    const amp = Math.min(this.speed / 1.5, 1) * 0.038;
    this.bob = Math.sin(this.stepPhase * 2) * amp;
    const sway = Math.cos(this.stepPhase) * amp * 0.7;

    if (this.onStep && this.speed > 0.25) {
      const prev = Math.sin((this.stepPhase - Math.min(this.speed, 2.2) / 0.72 * dt * Math.PI * 1.05) * 2);
      if (Math.sign(prev) !== Math.sign(Math.sin(this.stepPhase * 2))) this.onStep(this.speed);
    }

    const eyeH = this.eye;
    const breathe = Math.sin(performance.now() * 0.0009) * 0.012;

    this.camera.position.set(
      this.position.x + sway * 0.5,
      this.position.y + eyeH + this.bob + breathe,
      this.position.z,
    );
    this.camera.rotation.set(0, 0, 0);
    this.camera.rotateY(this.yaw);
    this.camera.rotateX(this.pitch);
    this.camera.rotateZ(sway * 0.05 + Math.sin(this.stepPhase) * 0.004);
  }
}
