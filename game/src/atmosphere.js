// Time of day: sun path, palettes, lights. A slow, looping dusk.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

// keyframes by sun elevation in degrees (descending order)
const KEYS = [
  {
    el: 16,
    zenith: '#35538c', high: '#5c6a9e', mid: '#b48b99', low: '#e9aa80', horizon: '#ffe2b8',
    sun: '#ffe2b0', cloudLit: '#ffe6c4', cloudShadow: '#9b87a0', coverage: 0.92, cirrus: 0.45, stars: 0,
    hemiSky: '#9fb4d8', hemiGround: '#c99a63', sunLight: '#ffe0b2', sunI: 2.6, hemiI: 1.45,
  },
  {
    el: 7,
    zenith: '#30457f', high: '#57619a', mid: '#b17e8f', low: '#e9956f', horizon: '#ffcf9b',
    sun: '#ffd49b', cloudLit: '#ffd7ae', cloudShadow: '#87718f', coverage: 0.95, cirrus: 0.5, stars: 0,
    hemiSky: '#94a8cf', hemiGround: '#bd8f57', sunLight: '#ffd49b', sunI: 2.2, hemiI: 1.4,
  },
  {
    el: 2,
    zenith: '#28366f', high: '#4a4d86', mid: '#9e6480', low: '#e07a5d', horizon: '#ffbb80',
    sun: '#ffb469', cloudLit: '#ffc190', cloudShadow: '#6f5779', coverage: 0.95, cirrus: 0.55, stars: 0.0,
    hemiSky: '#8799c4', hemiGround: '#b28350', sunLight: '#ffb877', sunI: 1.7, hemiI: 1.3,
  },
  {
    el: -3,
    zenith: '#1f2c60', high: '#3d3568', mid: '#6f4a70', low: '#b5637a', horizon: '#f09a6a',
    sun: '#ff9a5a', cloudLit: '#e8998d', cloudShadow: '#4f4066', coverage: 0.9, cirrus: 0.5, stars: 0.35,
    hemiSky: '#6879ab', hemiGround: '#96704a', sunLight: '#f09562', sunI: 0.9, hemiI: 1.1,
  },
  {
    el: -8,
    zenith: '#141d44', high: '#24234e', mid: '#43304f', low: '#75455e', horizon: '#c07a68',
    sun: '#e08a55', cloudLit: '#b57a80', cloudShadow: '#382f4a', coverage: 0.8, cirrus: 0.35, stars: 0.85,
    hemiSky: '#4a5b86', hemiGround: '#6a543c', sunLight: '#c07a52', sunI: 0.45, hemiI: 0.85,
  },
];

const colorA = new THREE.Color();
const colorB = new THREE.Color();

function mixHex(a, b, t, out) {
  colorA.set(a);
  colorB.set(b);
  out.copy(colorA).lerp(colorB, t);
  return out;
}

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.sun = new THREE.DirectionalLight('#ffd9a6', 2.2);
    this.sun.position.set(80, 60, -300);
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight('#94a8cf', '#b0824d', 0.85);
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight('#8a7898', 0.32);
    scene.add(this.ambient);

    // soft warm fill from the opposite side of the sunset, like light bouncing
    // off the bright horizon behind the viewer — keeps shaded farmhouse walls
    // and tree canopies from collapsing into cold silhouettes
    this.fill = new THREE.DirectionalLight('#ffcfae', 0.34);
    this.fill.position.set(-60, 45, 220);
    scene.add(this.fill);
    scene.add(this.fill.target);

    this.fog = new THREE.FogExp2('#ffcf9b', 0.0042);
    scene.fog = this.fog;

    this.sunDir = new THREE.Vector3(0.18, 0.18, -0.97).normalize();
    this.elevation = 6;
    this.palette = {};
    this.time = 0.50;         // 0..1 through the keyframes — static, no cycle (sunset)

    // wind, exposed for the grass and audio
    this.wind = 0.45;
    this.windDir = new THREE.Vector2(0.83, 0.56).normalize();
  }

  setPhase(t) { this.time = clamp(t, 0, 0.999); }

  update(dt, ctx) {
    const p = this.time * (KEYS.length - 1);
    const i = Math.min(Math.floor(p), KEYS.length - 2);
    const f = smoothstep(0, 1, p - i);
    const a = KEYS[i], b = KEYS[i + 1];

    this.elapsed = (this.elapsed || 0) + dt;

    // ---- sun ----
    const elDeg = lerp(a.el, b.el, f);
    this.elevation = elDeg;
    const el = (elDeg * Math.PI) / 180;
    const az = -1.389;
    this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();

    this.sun.position.copy(this.sunDir).multiplyScalar(400);
    this.sun.target.position.set(0, 0, 0);

    mixHex(a.sunLight, b.sunLight, f, this.sun.color);
    this.sun.intensity = lerp(a.sunI, b.sunI, f);
    mixHex(a.hemiSky, b.hemiSky, f, this.hemi.color);
    mixHex(a.hemiGround, b.hemiGround, f, this.hemi.groundColor);
    this.hemi.intensity = lerp(a.hemiI, b.hemiI, f);

    // ---- sky palette ----
    const u = ctx.sky.uniforms;
    mixHex(a.zenith, b.zenith, f, u.uZenith.value);
    mixHex(a.high, b.high, f, u.uHigh.value);
    mixHex(a.mid, b.mid, f, u.uMid.value);
    mixHex(a.low, b.low, f, u.uLow.value);
    mixHex(a.horizon, b.horizon, f, u.uHorizon.value);
    mixHex(a.sun, b.sun, f, u.uSunColor.value);
    mixHex(a.cloudLit, b.cloudLit, f, u.uCloudLit.value);
    mixHex(a.cloudShadow, b.cloudShadow, f, u.uCloudShadow.value);
    u.uCoverage.value = lerp(a.coverage, b.coverage, f);
    u.uCirrus.value = lerp(a.cirrus, b.cirrus, f);
    u.uStarAmt.value = lerp(a.stars, b.stars, f);
    u.uSunDir.value.copy(this.sunDir);

    // ---- fog follows the horizon ----
    mixHex(a.horizon, b.horizon, f, this.fog.color);
    this.fog.color.multiplyScalar(0.96);
    const dusk = smoothstep(8, -6, elDeg);
    this.fog.density = lerp(0.0023, 0.0040, dusk);

    // ---- wind: long slow swells ----
    const t = this.elapsed;
    this.wind = 0.40 + 0.16 * Math.sin(t * 0.13) + 0.09 * Math.sin(t * 0.37 + 1.7);
    const wdirAng = 0.58 + 0.22 * Math.sin(t * 0.019);
    this.windDir.set(Math.cos(wdirAng), Math.sin(wdirAng));

    // ---- grass + post ----
    for (const field of ctx.fields) {
      const fu = field.material.uniforms;
      fu.uSunDir.value.copy(this.sunDir);
      fu.uSunColor.value.copy(u.uSunColor.value);
      fu.uFogColor.value.copy(this.fog.color);
      fu.uFogDensity.value = this.fog.density;
      fu.uWindStrength.value = this.wind * (field.windScale ?? 0.95);
      fu.uWindDir.value.copy(this.windDir);
      fu.uSkyColor.value.copy(this.hemi.color);
      fu.uBacklight.value = lerp(0.95, 0.4, dusk);
      fu.uLightLevel.value = lerp(1.0, 0.52, dusk);
    }

    const post = ctx.post;
    post.compMat.uniforms.uWarmTint.value.copy(u.uSunColor.value).lerp(new THREE.Color('#ffffff'), 0.35);
    post.compMat.uniforms.uShadowTint.value.copy(u.uLow.value).multiplyScalar(0.18);
    post.compMat.uniforms.uExposure.value = lerp(0.94, 1.35, dusk);
  }

  get isDusk() { return this.elevation < 2; }
}
