import * as THREE from 'three';
import type { Quality } from '@/core/contracts';
import { FS_VERT, FullscreenPass, triangle } from './fullscreen';
import { HAZE_GLSL } from './haze.glsl';
import type { NoiseSet } from './noise';
import { CONSOLE, CONSOLE_CLOUDS } from './console';
import type { CloudLook } from './sites';

/** view ray through each pixel, world space, z-depth 1 */
export const RAY_VERT = /* glsl */ `
varying highp vec3 vRay; varying vec2 vUv; uniform highp vec2 hzProj;
uniform highp mat4 uCamWorld; uniform float uFarPlane; uniform highp vec2 uJit; // uJit is only ever set for the march
void main() { vUv = uv; vRay = mat3(uCamWorld) * vec3((position.xy + uJit) * hzProj, -1.0); gl_Position = vec4(position.xy, uFarPlane, 1.0); }`;

export const DENSITY_GLSL = /* glsl */ `
uniform highp sampler3D tVol; uniform sampler2D tFlat;
uniform vec4 cDeck;     // base, top, cover, extinction per metre
uniform vec4 cShape;    // sheet 0..1, 3-D tile size, cirrus amount, cirrus height
uniform highp vec3 cWind;     // metres drifted x, z, churn
const highp mat3 TURN = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60);
// Slow part of the weather, metres to hundreds of kilometres: 0 = settled, 1 = heaped up.
float weather(highp vec2 xz) {
  highp vec2 q = xz + cWind.xy;
  float a = texture2D(tFlat, q / 46000.0).r;
  vec2 w = textureLod(tFlat, q / 900000.0 + 0.2, 0.0).ra - 0.5;
  float b = textureLod(tFlat, q / 390000.0 + w * 0.3 + 0.37, 0.0).r;
  if (cShape.x > 0.5) return smoothstep(4200.0, 8500.0, length(xz) + (a - 0.5) * 3500.0) * clamp(0.72 + (a - 0.5) * 1.3 + (b - 0.45) * 1.4, 0.0, 1.0) * cDeck.z;
  return smoothstep(0.0, 1.0, 0.5 + (a - 0.5) * 1.5 + (b - 0.5) * 2.1 + (cDeck.z - 0.5) * 1.3);
}
// How strongly one column of air is rising. Below 0 = clear. Cells about a tenth of the tile across, with lobes on their flanks.
float column(highp vec2 xz, float w, float lod, float far) { // far: seen from space, weather systems matter more than single heaps
  if (cShape.x > 0.5) return w;
  highp vec2 q = xz + cWind.xy; q = vec2(q.x * 0.891 + q.y * 0.454, q.y * 0.891 - q.x * 0.454) / cShape.y;
  // broad heaps a few kilometres long decide where cloud stands; the cells only shape it, so lumps merge instead of floating apart
  float mid = textureLod(tFlat, q * 0.71 + 0.31, max(lod - 0.5, 0.0)).r, g = textureLod(tFlat, q, lod).g;
  return clamp(mix((mid - 0.5) * 2.3 + (g - 0.6) * 0.95 + (w - 0.80) * 0.9, (w - 0.66) * 1.5 + (mid - 0.5) * 1.5 + (g - 0.6) * 0.45, far), -0.3, 1.0);
}
// fine: 0 = soft far version, 1 = with billows; detail: small cauliflower lumps
float cloudAt(highp vec2 xz, highp float h, float cov, float fine, float detail) {
  float hn = (h - cDeck.x) / (cDeck.y - cDeck.x);
  if (hn <= 0.0 || hn >= 1.0) return 0.0;
  if (cShape.x < 0.5) { // cumulus: every column starts at the same flat base and domes over
    float core = cov - pow(hn, 1.2);
    if (core < -0.2) return 0.0;
    float grow = smoothstep(0.0, 0.22, hn);
    if (fine > 0.0) {
      highp vec3 q = TURN * (vec3(xz.x + cWind.x, h, xz.y + cWind.y) / (cShape.y * 0.15));
      core += (textureLod(tVol, q, 0.0).r - 0.56) * mix(0.16, 0.85, grow) * fine;
      if (detail > 0.0 && core > -0.02 && core < 0.3) {
        float e = textureLod(tVol, q * 4.3 + vec3(0.0, cWind.z, 0.0), 0.0).g;
        core -= mix(e, 1.0 - e, grow) * 0.23 * detail;
      }
    }
    return clamp(core / mix(0.55, 0.09, fine), 0.0, 1.0) * mix(0.10, 1.0, fine * fine) * smoothstep(0.0, 0.05, hn) * mix(0.55, 1.0, hn);
  }
  if (cov < 0.01) return 0.0;
  highp vec2 r = xz + cWind.xy;
  float topH = 0.2 + 0.75 * smoothstep(0.32, 0.72, textureLod(tFlat, r / 21000.0 + 0.3, 1.0).r) + 0.35 * (textureLod(tFlat, r / 12000.0, 2.0).g - 0.35); // rolling tops
  float prof = smoothstep(0.0, 0.07, hn) * (1.0 - smoothstep(topH * 0.45, topH, hn));
  float far = clamp((0.30 - (1.0 - cov * prof) * 0.68) / 0.24, 0.0, 1.0);
  if (fine <= 0.0) return far * 0.5;
  // turned off-axis so the noise lattice never lines up with the horizon
  highp vec3 q = TURN * (vec3(r.x, h * 1.15, r.y) / cShape.y);
  float n = textureLod(tVol, q, 0.0).r;
  float d = clamp((n - 0.16 - (1.0 - cov * prof) * 0.68) / 0.3, 0.0, 1.0);
  if (d > 0.0 && detail > 0.0) {
    float e = textureLod(tVol, q * 6.7 + vec3(0.0, cWind.z, 0.0), 0.0).g;
    float er = mix(e, 1.0 - e, clamp(hn * 5.0, 0.0, 1.0));
    d = clamp((d - er * 0.55 * detail * (1.0 - d * 0.75)) / 0.66, 0.0, 1.0);
  }
  return mix(far * 0.5, clamp(d * 1.7, 0.0, 1.0), clamp(fine * 4.0, 0.0, 1.0));
}`;

const MARCH = /* glsl */ `
precision highp float; precision highp sampler3D;
layout(location = 0) out highp vec4 outCol; layout(location = 1) out highp vec4 outDist;
varying highp vec3 vRay; varying vec2 vUv;
${HAZE_GLSL}
${DENSITY_GLSL}
uniform highp vec3 cCam; uniform vec3 cSunCol, cAmbTop, cAmbLow, cHighSun; uniform float cFrame, cPix;
highp float altAt(highp float t, highp float b, highp float c) { highp float q = c + 2.0 * b * t + t * t; return q / (sqrt(hzR * hzR + q) + hzR); }
// distance to the shell at height s: x = first, y = second positive crossing, -1 = none
highp vec2 shell(highp float b, highp float r, highp float s) {
  highp float c = (hzAlt - s) * (2.0 * hzR + hzAlt + s), disc = b * b - c;
  if (disc <= 0.0) return vec2(-1.0);
  highp float q = sqrt(disc);
  highp float t0 = b > 0.0 ? -b - q : c / (-b + q), t1 = b > 0.0 ? -c / (b + q) : -b + q;
  return vec2(t0, t1);
}
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.566 * pow(max(k, 1e-3), 1.5)); }
void main() {
  highp vec3 dir = normalize(vRay);
  highp float r = hzR + hzAlt, b = r * dot(dir, hzUp), c0 = hzAlt * (2.0 * hzR + hzAlt);
  highp vec2 lo = shell(b, r, cDeck.x), hi = shell(b, r, cDeck.y), gr = shell(b, r, min(0.0, cDeck.x - 10.0));
  highp float t0 = 0.0, t1 = -1.0;
  if (hzAlt < cDeck.x) { t0 = lo.y; t1 = hi.y; if (gr.x > 0.0 && cDeck.x > 0.0) t1 = -1.0; }
  else if (hzAlt <= cDeck.y) { t1 = lo.x > 0.0 ? lo.x : hi.y; }
  else if (hi.x > 0.0) { t0 = hi.x; t1 = lo.x > 0.0 ? lo.x : hi.y; }
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + cFrame * 0.61803399);
  vec3 L = vec3(0.0); float T = 1.0; highp float wd = 0.0; float wa = 0.0;
  float cs = dot(dir, hzSun);
  float ph0 = mix(hg(cs, 0.78), hg(cs, -0.18), 0.55) , ph1 = mix(hg(cs, 0.45), hg(cs, -0.1), 0.5), ph2 = 0.0796;
  float thick = cDeck.y - cDeck.x;
  if (t1 > t0 && t0 < 420000.0) {
    highp float len = min(t1 - t0, 60000.0 + t0);
    highp float dt = max(len / float(STEPS) * 1.25, thick / float(STEPS)), big = dt * 1.7, small = dt * 0.45, t = t0 + big * noise;
    float empty = 9.0; // long strides through clear air, short ones once something is found
    for (int i = 0; i < STEPS; i++) {
      if (t > t1 || T < 0.012) break;
      highp float h = altAt(t, b, c0);
      highp vec2 xz = cCam.xz + dir.xz * t;
      float fine = clamp(1.0 - (t - 22000.0) / 70000.0, 0.0, 1.0);
      float w = weather(xz), lod = clamp(log2(t * cPix / cShape.y * 512.0), 0.0, 3.0), cov = column(xz, w, lod, 1.0 - fine);
      float detail = 1.0 - smoothstep(14000.0, 34000.0, t);
      float d = cov > -0.2 ? cloudAt(xz, h, cov, fine, detail) : 0.0;
      if (d > 0.0 && empty > 8.0) { t = max(t - big, t0) + small * noise; empty = 0.0; continue; }
      highp float st = empty > 8.0 ? big : small;
      if (d > 0.0) {
        empty = 0.0;
        float od = 0.0, step = thick * mix(0.09, 0.03, fine);
        highp float lt = step * (0.4 + 0.5 * noise);
        for (int j = 0; j < LIGHT; j++) {
          highp vec2 lx = xz + hzSun.xz * lt; highp float lh = h + hzSun.y * lt;
          od += cloudAt(lx, lh, column(lx, w, lod, 1.0 - fine), j < 2 ? fine : 0.0, 0.0) * step; step *= 1.75; lt += step;
        }
        od *= cDeck.w;
        float hn = clamp((h - cDeck.x) / thick, 0.0, 1.0);
        // three octaves of ever softer scattering stand in for light bouncing many times inside
        vec3 S = cSunCol * (min(ph0, 1.2) * exp(-od) + ph1 * 0.62 * exp(-od * 0.45) + ph2 * 0.75 * exp(-od * 0.13)) * mix(2.5, 1.95, fine) * (1.0 - 0.4 * exp(-d * 4.0) * (0.5 - 0.5 * cs)) * mix(mix(0.95, 0.6, smoothstep(0.03, 0.35, -dir.y)), 1.12, smoothstep(0.0, 0.6, hn));
        S += mix(cAmbLow, cAmbTop, sqrt(hn)) * (0.35 + 0.5 * (1.0 - d * 0.6)) * (cShape.x > 0.5 ? 0.45 + 0.9 * hn : 1.0);
        float a = 1.0 - exp(-d * cDeck.w * float(st));
        L += T * S * a; wd += t * T * a; wa += T * a; T *= 1.0 - a;
      } else empty += 1.0;
      t += st;
    }
    T = mix(T, 1.0, smoothstep(300000.0, 420000.0, t0)); L *= 1.0 - smoothstep(300000.0, 420000.0, t0);
  }
  float a = 1.0 - T; if (a < 0.01) { a = 0.0; L = vec3(0.0); }
  highp float dist = wa > 1e-4 ? wd / wa : 0.0;
  vec3 col = vec3(0.0);
  if (a > 0.0) { vec3 add; vec3 thr = hzSegment(dir * dist, add); thr = mix(thr, vec3(dot(thr, vec3(0.3, 0.5, 0.2))), 0.7); col = L * thr + add * a; }
  // thin ice cloud, one sheet
  if (cShape.z > 0.0) {
    highp vec2 ci = shell(b, r, cShape.w);
    highp float tc = hzAlt < cShape.w ? ((gr.x > 0.0) ? -1.0 : ci.y) : ci.x;
    if (tc > 0.0 && tc < 500000.0) {
      highp vec2 p = cCam.xz + dir.xz * tc + cWind.xy * 2.0;
      // combed by the wind but bent twice over, so no line runs straight to the horizon
      vec2 w1 = textureLod(tFlat, p / 170000.0 + 0.13, 4.5).rb - vec2(0.5, 0.6), w2 = textureLod(tFlat, p / 90000.0 + 0.71, 4.0).rg - vec2(0.5, 0.6);
      highp vec2 k = p + w1 * 42000.0 + w2 * 9000.0;
      highp vec2 q = vec2(k.x * 0.8 + k.y * 0.6, -k.x * 0.6 + k.y * 0.8);
      float veil = texture2D(tFlat, vec2(q.x / 61000.0, q.y / 37000.0)).r, hair = texture2D(tFlat, vec2(q.x / 30000.0, q.y / 11000.0) + 0.4).r;
      float patchy = smoothstep(0.50, 0.74, texture2D(tFlat, p / 210000.0 + 0.6 + w2 * 0.03).r + w1.x * 0.35);
      float ca = smoothstep(0.34, 0.95, veil * 0.6 + hair * 0.5) * patchy * cShape.z;
      ca *= (1.0 - 0.75 * smoothstep(30000.0, 130000.0, tc)) * (1.0 - smoothstep(200000.0, 420000.0, tc)) * (hzAlt > cShape.w ? 0.5 : 1.0);
      if (ca > 0.003) {
        vec3 S = cHighSun * (0.16 + hg(cs, 0.72) * 0.9) + cAmbTop * 0.5;
        vec3 add; vec3 thr = hzSegment(dir * tc, add);
        vec3 cc = (S * thr + add) * ca;
        if (tc < dist && a > 0.0) { col = cc + col * (1.0 - ca); dist = mix(dist, tc, ca * (1.0 - a)); }
        else { col = col + cc * (1.0 - a); if (a <= 0.0) dist = tc; }
        a = 1.0 - (1.0 - a) * (1.0 - ca);
      }
    }
  }
  outCol = vec4(min(col, vec3(60.0)), a);
  outDist = vec4(dist * 0.001 * a, 0.0, 0.0, 1.0);
}`;

const RESOLVE = /* glsl */ `
precision highp float;
layout(location = 0) out highp vec4 outCol; layout(location = 1) out highp vec4 outDist;
varying highp vec3 vRay; varying vec2 vUv;
uniform highp sampler2D tNow, tNowD, tOld, tOldD; uniform highp mat4 uPrevVP; uniform highp vec3 uMove; uniform float uKeep; uniform vec2 uTexel;
void main() {
  vec4 c = texture2D(tNow, vUv); float d = texture2D(tNowD, vUv).r;
  vec4 mn = c, mx = c, av = c; highp float sd = d;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    vec4 s = texture2D(tNow, vUv + vec2(float(x), float(y)) * uTexel); mn = min(mn, s); mx = max(mx, s); av += s; sd += texture2D(tNowD, vUv + vec2(float(x), float(y)) * uTexel).r;
  }
  float dn = av.a > 0.003 ? sd / av.a : 0.0; av /= 9.0;
  float dist = av.a > 0.003 ? dn * 1000.0 : 1e6;
  vec4 clip = uPrevVP * vec4(normalize(vRay) * dist + uMove, 1.0);
  vec2 uv = clip.xy / max(clip.w, 1e-4) * 0.5 + 0.5;
  float ok = (clip.w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? uKeep : 0.0;
  vec4 span = (mx - mn) * 0.35 + 0.01;
  vec4 old = clamp(texture2D(tOld, uv), mn - span, mx + span);
  outCol = mix(mix(c, av, 0.35), old, ok);
  vec4 rawOld = texture2D(tOld, uv); float dold = rawOld.a > 0.003 ? texture2D(tOldD, uv).r / rawOld.a : 0.0;
  float wn = av.a * (1.0 - ok), wo = rawOld.a * ok; // average distances by how much cloud each sample really saw
  outDist = vec4((wn + wo > 1e-4 ? (dn * wn + dold * wo) / (wn + wo) : 0.0) * outCol.a, 0.0, 0.0, 1.0);
}`;

const SHADOW = /* glsl */ `
precision highp float; varying vec2 vUv; precision highp sampler3D;
${DENSITY_GLSL}
uniform vec4 sBox; uniform vec3 sSun;
void main() {
  highp vec2 p = sBox.xy + (vUv * 2.0 - 1.0) * sBox.z;
  float od = 0.0, thick = cDeck.y - cDeck.x; vec2 slope = sSun.xz / max(sSun.y, 0.06);
  for (int i = 0; i < 5; i++) {
    float h = cDeck.x + thick * (float(i) + 0.5) / 5.0; highp vec2 q = p + slope * h;
    od += cloudAt(q, h, column(q, weather(q), 1.0, 0.0), 0.0, 0.0) * thick / 5.0;
  }
  gl_FragColor = vec4(vec3(0.16 + 0.84 * exp(-od * cDeck.w * 0.22)), 1.0);
}`;

const SHOW = /* glsl */ `
precision highp float; varying highp vec3 vRay; varying vec2 vUv;
uniform highp sampler2D tCloud, tCloudD; uniform highp vec2 uNF; uniform float uSolid;
void main() {
  vec4 c = texture2D(tCloud, vUv);
  if (c.a < (uSolid > 0.5 ? 0.6 : 0.004)) discard;
  highp float dist = texture2D(tCloudD, vUv).r / c.a * 1000.0;
  highp float z = max(dist / length(vRay), uNF.x * 1.01);
  z *= 1.0 - min(z / (uNF.x * 4.0e6), 0.5);  // lean towards the viewer by the depth buffer's own error
  gl_FragDepth = min((uNF.y / (uNF.y - uNF.x)) * (1.0 - uNF.x / z), 0.99999988);
  gl_FragColor = c;
}`;

const TIERS: Record<Quality, { scale: number; steps: number; light: number; /** most rays per frame, whatever the window */ rays: number }> = {
  low: { scale: 0.25, steps: 26, light: 2, rays: 60e3 }, medium: { scale: 0.3, steps: 36, light: 2, rays: 140e3 },
  high: { scale: 0.5, steps: 64, light: 4, rays: 520e3 }, ultra: { scale: 0.5, steps: 100, light: 5, rays: 900e3 },
};

if (CONSOLE) TIERS.high = CONSOLE_CLOUDS;

export class Clouds {
  readonly group = new THREE.Group();
  private march!: FullscreenPass; private resolve: FullscreenPass; readonly shadow: FullscreenPass;
  private now: THREE.WebGLRenderTarget; private hist: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; private flip = 0;
  private show: THREE.ShaderMaterial; private solid: THREE.ShaderMaterial;
  private prevVP = new THREE.Matrix4(); private prevPos = new THREE.Vector3(); private fresh = true; private frame = 0;
  private w = 0; private h = 0; private quality: Quality = 'high';
  private rot = new THREE.Matrix4();
  readonly uniforms: Record<string, THREE.IUniform>;
  active = false;

  constructor(private haze: Record<string, THREE.IUniform>, noise: NoiseSet) {
    this.uniforms = {
      ...haze, tVol: { value: noise.vol }, tFlat: { value: noise.flat },
      cDeck: { value: new THREE.Vector4() }, cShape: { value: new THREE.Vector4() }, cWind: { value: new THREE.Vector3() },
      cCam: { value: new THREE.Vector3() }, cSunCol: { value: new THREE.Color() }, cHighSun: { value: new THREE.Color() },
      cAmbTop: { value: new THREE.Color() }, cAmbLow: { value: new THREE.Color() }, cFrame: { value: 0 }, cPix: { value: 0.002 }, uJit: { value: new THREE.Vector2() },
      uCamWorld: { value: new THREE.Matrix4() }, uFarPlane: { value: 0 },
      sBox: { value: new THREE.Vector4(0, 0, 9000, 0) }, sSun: { value: new THREE.Vector3() },
    };
    const mk = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.now = mk(); this.hist = [mk(), mk()];
    this.resolve = new FullscreenPass(new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: RAY_VERT, fragmentShader: RESOLVE,
      uniforms: { hzProj: haze.hzProj!, uCamWorld: this.uniforms.uCamWorld!, uFarPlane: { value: 0 }, tNow: { value: this.now.textures[0] }, tNowD: { value: this.now.textures[1] }, tOld: { value: null }, tOldD: { value: null }, uPrevVP: { value: new THREE.Matrix4() }, uMove: { value: new THREE.Vector3() }, uKeep: { value: 0 }, uTexel: { value: new THREE.Vector2() } },
    }));
    this.shadow = new FullscreenPass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: SHADOW, uniforms: this.uniforms }));
    const show = (solid: boolean) => new THREE.ShaderMaterial({
      vertexShader: RAY_VERT, fragmentShader: SHOW, transparent: true, depthTest: true, depthWrite: solid, colorWrite: !solid,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { hzProj: haze.hzProj!, uCamWorld: this.uniforms.uCamWorld!, uFarPlane: { value: 0 }, tCloud: { value: null }, tCloudD: { value: null }, uNF: { value: new THREE.Vector2(0.1, 3e5) }, uSolid: { value: solid ? 1 : 0 } }, toneMapped: false,
    });
    this.show = show(false); this.solid = show(true);
    // drawn after everything solid and before any see-through effect, so smoke layers correctly
    [this.show, this.solid].forEach((m, i) => { const q = new THREE.Mesh(triangle, m); q.frustumCulled = false; q.renderOrder = -900 + i; q.userData.noPick = true; q.raycast = () => {}; this.group.add(q); });
    this.setQuality('high');
  }

  setQuality(q: Quality): void {
    this.quality = q; this.march?.dispose();
    this.march = new FullscreenPass(new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: RAY_VERT, fragmentShader: MARCH, uniforms: this.uniforms, defines: { STEPS: TIERS[q].steps, LIGHT: TIERS[q].light },
    }));
    this.w = 0;
  }
  setLook(c: CloudLook | null, gust: number): void {
    this.active = !!c; this.group.visible = this.active; this.reset();
    if (!c) return;
    this.uniforms.cDeck!.value.set(c.base, c.top, THREE.MathUtils.clamp(c.cover + (c.sheet ? 0 : (gust - 0.3) * 0.18), 0, 1), c.density);
    this.uniforms.cShape!.value.set(c.sheet, c.tile, c.cirrus, c.cirrusAlt);
  }
  reset(): void { this.fresh = true; }

  /** Marches the clouds into a small buffer; the quads in `group` then show it inside the main render. */
  render(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, width: number, height: number, passes = 1): void {
    if (!this.active) return;
    const tier = TIERS[this.quality], s = Math.min(tier.scale, Math.sqrt(tier.rays / (width * height))), w = Math.max(8, Math.round(width * s)), h = Math.max(8, Math.round(height * s));
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.now.setSize(w, h); this.hist[0].setSize(w, h); this.hist[1].setSize(w, h); this.fresh = true; }
    const u = this.uniforms, ru = this.resolve.material.uniforms;
    u.uCamWorld!.value.copy(cam.matrixWorld); u.cCam!.value.copy(cam.position);
    u.cPix!.value = 2 * (this.haze.hzProj!.value as THREE.Vector2).y / h;
    ru.uTexel!.value.set(1 / w, 1 / h);
    this.rot.copy(cam.matrixWorldInverse).setPosition(0, 0, 0);
    this.rot.premultiply(cam.projectionMatrix); // rays are camera-relative, so no big numbers reach the GPU
    for (let i = 0; i < passes; i++) {
      // rays wander inside their pixel, so the small buffer gathers real detail and soft edges over a few frames
      const n = this.frame % 64; u.uJit!.value.set(((n * 0.7548777) % 1 - 0.5) * 2 / w, ((n * 0.5698403) % 1 - 0.5) * 2 / h);
      u.cFrame!.value = this.frame++ % 64;
      this.march.render(r, this.now);
      const from = this.hist[this.flip]!, to = this.hist[1 - this.flip]!;
      ru.tOld!.value = from.textures[0]; ru.tOldD!.value = from.textures[1];
      ru.uPrevVP!.value.copy(this.prevVP); ru.uMove!.value.subVectors(cam.position, this.prevPos);
      ru.uKeep!.value = this.fresh ? 0 : passes > 1 ? 1 - 1 / Math.min(i + 1, 12) : 0.9;
      this.resolve.render(r, to);
      this.flip = 1 - this.flip; this.fresh = false;
      this.prevVP.copy(this.rot); this.prevPos.copy(cam.position);
    }
    const out = this.hist[this.flip]!;
    for (const m of [this.show, this.solid]) { m.uniforms.tCloud!.value = out.textures[0]; m.uniforms.tCloudD!.value = out.textures[1]; m.uniforms.uNF!.value.set(cam.near, cam.far); }
  }
  dispose(): void { this.now.dispose(); this.hist.forEach(t => t.dispose()); this.march.dispose(); this.resolve.dispose(); this.shadow.dispose(); this.show.dispose(); this.solid.dispose(); }
}
