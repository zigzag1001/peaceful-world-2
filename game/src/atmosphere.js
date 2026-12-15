// Time of day: sun path, palettes, lights. A slow, looping dusk.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';
import { IS_WINTER } from './level.js';

// keyframes by sun elevation in degrees (descending order)
const SUMMER_KEYS = [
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

// winter palettes: rose and apricot at the horizon falling through lilac into
// indigo; snow bounces a cold blue fill, stars and an aurora arrive at dusk
const WINTER_KEYS = [
  {
    el: 14,
    zenith: '#28427c', high: '#54629c', mid: '#b589a8', low: '#f0a48a', horizon: '#ffe1c0',
    sun: '#ffddb4', cloudLit: '#ffe6d0', cloudShadow: '#817fae', coverage: 0.78, cirrus: 0.48,
    stars: 0, aurora: 0, galaxy: 0, mountain: '#9393bc',
    hemiSky: '#d2dbf6', hemiGround: '#afbde0', sunLight: '#ffdfbc', sunI: 2.1, hemiI: 1.52,
  },
  {
    el: 8,
    zenith: '#273c78', high: '#4f569a', mid: '#b37b9f', low: '#ef8e79', horizon: '#ffd3ab',
    sun: '#ffd09e', cloudLit: '#ffd8bc', cloudShadow: '#71699b', coverage: 0.80, cirrus: 0.5,
    stars: 0, aurora: 0, galaxy: 0.05, mountain: '#8d8db8',
    hemiSky: '#c6d0f3', hemiGround: '#a4b4da', sunLight: '#ffd3a4', sunI: 1.9, hemiI: 1.47,
  },
  {
    el: 2,
    zenith: '#17225a', high: '#3b387d', mid: '#995b8d', low: '#ee7669', horizon: '#ffbe8e',
    sun: '#ffae74', cloudLit: '#ffb094', cloudShadow: '#514173', coverage: 0.64, cirrus: 0.46,
    stars: 0.06, aurora: 0.10, galaxy: 0.10, mountain: '#8888b6',
    hemiSky: '#bcc7ee', hemiGround: '#99aad4', sunLight: '#ffb984', sunI: 1.7, hemiI: 1.40,
  },
  {
    el: -3.5,
    zenith: '#0a133d', high: '#151f4f', mid: '#292a5e', low: '#7a476b', horizon: '#d47a76',
    sun: '#ff9068', cloudLit: '#4d3a5c', cloudShadow: '#161a3c', coverage: 0.21, cirrus: 0.28,
    stars: 0.72, aurora: 0.68, galaxy: 0.10, mountain: '#343c78',
    hemiSky: '#7a86c9', hemiGround: '#6f7db6', sunLight: '#ff9c70', sunI: 0.9, hemiI: 1.08,
  },
  {
    el: -9,
    zenith: '#050e2d', high: '#0c1840', mid: '#17204c', low: '#3c2d5a', horizon: '#95617c',
    sun: '#ff8a60', cloudLit: '#2c233b', cloudShadow: '#080c22', coverage: 0.09, cirrus: 0.18,
    stars: 1.00, aurora: 1.00, galaxy: 0.08, mountain: '#242b5c',
    hemiSky: '#6b7ac2', hemiGround: '#5c6dab', sunLight: '#ff8a62', sunI: 0.38, hemiI: 1.00,
  },
];

const KEYS = IS_WINTER ? WINTER_KEYS : SUMMER_KEYS;

const colorA = new THREE.Color();
const colorB = new THREE.Color();
const shadowTintTemp = new THREE.Color('#38447a');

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

    this.sun = new THREE.DirectionalLight(IS_WINTER ? '#ffddb8' : '#ffd9a6', IS_WINTER ? 1.8 : 2.2);
    this.sun.position.set(80, 60, -300);
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(
      IS_WINTER ? '#99acda' : '#94a8cf',
      IS_WINTER ? '#889bc4' : '#b0824d',
      IS_WINTER ? 1.2 : 0.85,
    );
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(IS_WINTER ? '#949cc8' : '#8a7898', 0.34);
    scene.add(this.ambient);

    // soft warm fill from the opposite side of the sunset, like light bouncing
    // off the bright horizon behind the viewer — keeps shaded farmhouse walls
    // and tree canopies from collapsing into cold silhouettes
    this.fill = new THREE.DirectionalLight(IS_WINTER ? '#ffd3c4' : '#ffcfae', IS_WINTER ? 0.24 : 0.34);
    this.fill.position.set(-60, 45, 220);
    scene.add(this.fill);
    scene.add(this.fill.target);

    this.fog = new THREE.FogExp2(IS_WINTER ? '#f0c5b6' : '#ffcf9b', IS_WINTER ? 0.0034 : 0.0042);
    scene.fog = this.fog;

    this.sunDir = new THREE.Vector3(0.18, 0.18, -0.97).normalize();
    this.elevation = 6;
    this.palette = {};
    // winter opens in full starlight (aurora and stars); summer at sunset
    this.time = IS_WINTER ? 0.99 : 0.50;   // 0..1 through the keyframes — static, no cycle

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
    if (u.uAurora) u.uAurora.value = lerp(a.aurora ?? 0, b.aurora ?? 0, f);
    if (u.uGalaxy) u.uGalaxy.value = lerp(a.galaxy ?? 0, b.galaxy ?? 0, f);
    if (u.uStarDensity) u.uStarDensity.value = IS_WINTER ? 0.90 : 0.94;
    if (u.uSunDisc) u.uSunDisc.value = IS_WINTER ? 1.7 : 1.0;
    if (u.uSunBoost) u.uSunBoost.value = IS_WINTER ? 1.6 : 1.0;
    if (a.mountain && b.mountain) mixHex(a.mountain, b.mountain, f, u.uMountain.value);
    u.uSunDir.value.copy(this.sunDir);

    // ---- fog follows the horizon ----
    mixHex(a.horizon, b.horizon, f, this.fog.color);
    this.fog.color.multiplyScalar(IS_WINTER ? 0.92 : 0.96);
    const dusk = smoothstep(8, -6, elDeg);
    this.fog.density = IS_WINTER ? lerp(0.0028, 0.0048, dusk) : lerp(0.0023, 0.0040, dusk);

    // ---- wind: long slow swells ----
    const t = this.elapsed;
    this.wind = IS_WINTER
      ? 0.34 + 0.14 * Math.sin(t * 0.13) + 0.07 * Math.sin(t * 0.37 + 1.7)
      : 0.40 + 0.16 * Math.sin(t * 0.13) + 0.09 * Math.sin(t * 0.37 + 1.7);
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
    if (IS_WINTER) {
      post.compMat.uniforms.uWarmTint.value.copy(u.uSunColor.value).lerp(new THREE.Color('#fff1ee'), 0.30);
      post.compMat.uniforms.uShadowTint.value.copy(shadowTintTemp).multiplyScalar(0.34);
      post.compMat.uniforms.uExposure.value = lerp(0.90, 1.14, dusk);
      post.compMat.uniforms.uSat.value = 1.02;
    } else {
      post.compMat.uniforms.uWarmTint.value.copy(u.uSunColor.value).lerp(new THREE.Color('#ffffff'), 0.35);
      post.compMat.uniforms.uShadowTint.value.copy(u.uLow.value).multiplyScalar(0.18);
      post.compMat.uniforms.uExposure.value = lerp(0.94, 1.35, dusk);
    }
  }

  get isDusk() { return this.elevation < 2; }
}
