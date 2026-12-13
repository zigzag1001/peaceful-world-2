// Painterly post: Kuwahara brush smoothing + bloom + grade + grain.
import * as THREE from 'three';

const quadVert = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const brightFrag = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uThreshold, uSoft;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(uThreshold, uThreshold + uSoft, l);
  gl_FragColor = vec4(c * knee, 1.0);
}
`;

const blurFrag = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uDir;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  vec2 o1 = uDir * 1.3846153846;
  vec2 o2 = uDir * 3.2307692308;
  sum += (texture2D(tDiffuse, vUv + o1).rgb + texture2D(tDiffuse, vUv - o1).rgb) * 0.3162162162;
  sum += (texture2D(tDiffuse, vUv + o2).rgb + texture2D(tDiffuse, vUv - o2).rgb) * 0.0702702703;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const compFrag = /* glsl */`
precision highp float;
varying vec2 vUv;

uniform sampler2D tScene, tBloom1, tBloom2;
uniform vec2 uResolution;
uniform float uTime, uPaint, uRadius, uExposure, uSat, uVignette, uGrain;
uniform float uBloom;
uniform vec3 uWarmTint, uShadowTint;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// integer-ish hash: stable at any resolution. fract(sin(x)*n) loses precision
// at 1080p and collapses into a diagonal lattice — that was the striping.
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// 4-quadrant Kuwahara: keeps edges, flattens texture into brush strokes
vec3 kuwahara(vec2 uv, vec2 texel, float r) {
  float best = 1e9;
  vec3 result = vec3(0.0);
  for (int q = 0; q < 4; q++) {
    vec2 off = vec2((q == 0 || q == 2) ? -r : 0.0, (q < 2) ? -r : 0.0);
    vec3 m = vec3(0.0);
    float lm = 0.0, lm2 = 0.0;
    for (int y = 0; y < 4; y++) {
      for (int x = 0; x < 4; x++) {
        vec2 o = off + vec2(float(x), float(y)) * (r / 3.0);
        vec3 s = texture2D(tScene, uv + texel * o).rgb;
        m += s;
        float l = luma(s);
        lm += l; lm2 += l * l;
      }
    }
    m *= 0.0625;
    lm *= 0.0625; lm2 *= 0.0625;
    float v = lm2 - lm * lm;
    if (v < best) { best = v; result = m; }
  }
  return result;
}

void main() {
  vec2 uv = vUv;
  vec2 texel = 1.0 / uResolution;

  vec3 c = texture2D(tScene, uv).rgb;

  if (uPaint > 0.001) {
    vec3 k = kuwahara(uv, texel, max(uRadius, 1.0));
    c = mix(c, k, uPaint);
  }

  vec3 bloom = texture2D(tBloom1, uv).rgb * 0.65 + texture2D(tBloom2, uv).rgb * 0.85;
  c += bloom * uBloom;

  c = aces(c * uExposure);

  float l = luma(c);
  c += (1.0 - l) * uShadowTint * 0.6;
  c = mix(c, c * uWarmTint, smoothstep(0.35, 1.0, l));
  float l2 = luma(c);
  c = mix(vec3(l2), c, uSat);

  // vignette
  vec2 d = uv - 0.5;
  float vig = 1.0 - uVignette * dot(d, d) * 1.9;
  c *= clamp(vig, 0.0, 1.0);

  // canvas tooth: per-pixel and static, so it reads as paper and never crawls
  float n = hash12(gl_FragCoord.xy);
  c += (n - 0.5) * uGrain;

  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(c, 1.0);
}
`;

const quadGeo = new THREE.PlaneGeometry(2, 2);

export class PainterlyPost {
  constructor(renderer) {
    this.renderer = renderer;
    this.quad = new THREE.Mesh(quadGeo, null);
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene();
    this.qScene.add(this.quad);
    this.qCam = new THREE.Camera();

    const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
    this.samples = 4;
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      samples: this.samples,
    });
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtC = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtD = new THREE.WebGLRenderTarget(1, 1, rtOpts);

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.72 }, uSoft: { value: 0.45 } },
      vertexShader: quadVert, fragmentShader: brightFrag, depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: quadVert, fragmentShader: blurFrag, depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom1: { value: null },
        tBloom2: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uPaint: { value: 0.9 },
        uRadius: { value: 1.9 },
        uExposure: { value: 0.92 },
        uSat: { value: 1.12 },
        uVignette: { value: 0.30 },
        uGrain: { value: 0.016 },
        uBloom: { value: 0.30 },
        uWarmTint: { value: new THREE.Color('#ffd9b0') },
        uShadowTint: { value: new THREE.Color('#2a2340') },
      },
      vertexShader: quadVert, fragmentShader: compFrag, depthTest: false, depthWrite: false,
    });
    this.width = 1; this.height = 1;
  }

  // multisampled scene target: the real anti-aliasing for grass and silhouettes
  setSamples(n) {
    if (this.samples === n) return;
    this.samples = n;
    this.sceneRT.dispose();
    this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      samples: n,
    });
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    this.sceneRT.setSize(w, h);
    const hw = Math.max(1, Math.floor(w / 2)), hh = Math.max(1, Math.floor(h / 2));
    const qw = Math.max(1, Math.floor(w / 4)), qh = Math.max(1, Math.floor(h / 4));
    this.rtA.setSize(hw, hh); this.rtB.setSize(hw, hh);
    this.rtC.setSize(qw, qh); this.rtD.setSize(qw, qh);
    this.compMat.uniforms.uResolution.value.set(w, h);
  }

  blit(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.qScene, this.qCam);
  }

  render(scene, camera, time) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    // bloom
    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.blit(this.brightMat, this.rtA);

    const blur = (src, dst, dx, dy) => {
      this.blurMat.uniforms.tDiffuse.value = src.texture;
      this.blurMat.uniforms.uDir.value.set(dx / src.width, dy / src.height);
      this.blit(this.blurMat, dst);
    };
    blur(this.rtA, this.rtB, 1, 0);
    blur(this.rtB, this.rtA, 0, 1);

    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1.5 / this.rtA.width, 0);
    this.blit(this.blurMat, this.rtC);
    this.blurMat.uniforms.uDir.value.set(0, 1.5 / this.rtA.height);
    this.blit(this.blurMat, this.rtD);
    // rtD holds the quarter-res blurred bloom; reuse rtC for the soft half-res copy

    this.compMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compMat.uniforms.tBloom1.value = this.rtA.texture;
    this.compMat.uniforms.tBloom2.value = this.rtD.texture;
    this.compMat.uniforms.uTime.value = time;
    this.blit(this.compMat, null);
  }
}
