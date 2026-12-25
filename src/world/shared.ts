/** Uniforms and GLSL shared by terrain, plants and props, plus the helper that patches built-in materials. */
import * as THREE from 'three';
import type { SiteId } from '@/core/types';
import { SITES } from '@/core/sites';
import type { IEnvironment } from '@/core/contracts';
import { CONSOLE } from '@/render/console';
import { DN, LEVELS, N, type HeightField } from './heightfield';

export const MAX_PADS = 6;
export class Shared {
  readonly u: Record<string, THREE.IUniform>;
  readonly heightTex: THREE.DataArrayTexture; readonly normalTex: THREE.DataArrayTexture; readonly detailTex: THREE.DataTexture; readonly shadowTex: THREE.DataArrayTexture;
  constructor(readonly hf: HeightField, readonly site: SiteId, readonly env: IEnvironment) {
    const arr = (d: ArrayBufferView<ArrayBuffer>, f: THREE.PixelFormat, t: THREE.TextureDataType, fmt: THREE.PixelFormatGPU | null, linear: boolean, mips: boolean) => { const x = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, N, N, LEVELS); x.format = f; x.type = t; if (fmt) x.internalFormat = fmt; x.minFilter = linear ? (mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter) : THREE.NearestFilter; x.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; x.generateMipmaps = mips; x.unpackAlignment = 1; x.needsUpdate = true; return x; };
    this.heightTex = arr(hf.heights as Float32Array<ArrayBuffer>, THREE.RedFormat, THREE.FloatType, 'R32F', false, false);
    this.normalTex = arr(hf.normals as Uint16Array<ArrayBuffer>, THREE.RGFormat, THREE.HalfFloatType, 'RG16F', true, true); this.normalTex.anisotropy = 4;
    this.shadowTex = arr(new Uint8Array(N * N * LEVELS * 4).fill(255), THREE.RGBAFormat, THREE.UnsignedByteType, null, true, false);
    const d = this.detailTex = new THREE.DataTexture(hf.detailHalf as Uint16Array<ArrayBuffer>, DN, DN, THREE.RGBAFormat, THREE.HalfFloatType); d.wrapS = d.wrapT = THREE.RepeatWrapping; d.magFilter = THREE.LinearFilter; d.minFilter = THREE.LinearMipmapLinearFilter; d.generateMipmaps = true; d.anisotropy = 4; d.needsUpdate = true;
    const pads = Array.from({ length: MAX_PADS }, (_, i) => new THREE.Vector4(...(hf.pads[i] ?? [1e7, 1e7, 0, 1])));
    this.u = {
      wH: { value: this.heightTex }, wN: { value: this.normalTex }, wS: { value: this.shadowTex }, wD: { value: d }, wHalf: { value: hf.meta.half }, wPads: { value: pads },
      wR: { value: SITES[site].radius }, wCam: { value: new THREE.Vector3() }, wT: { value: 0 }, wWind: { value: new THREE.Vector3(0, 0, 3) },     // xz direction it blows TOWARDS, z = speed
      wPlayer: { value: new THREE.Vector3(1e6, 0, 0) }, wBlast: { value: new THREE.Vector4(1e6, 0, 1e6, 0) }, wSlab: { value: Array.from({ length: 16 }, () => new THREE.Vector4(1e7, 1e7, 0, 0)) }, wScorch: { value: Array.from({ length: 4 }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) },
      ...(CONSOLE ? { wTouch: { value: null }, wTouchOn: { value: 0 } } : {}),   // where things meet the ground (contact.ts), and how many times it has been worked out
    };
  }
  private busy = false; private want: THREE.Vector3 | null = null; private done = new THREE.Vector3(9, 9, 9);
  /** Re-sweeps the terrain shadows when the sun has moved. Resolves when the texture is current. */
  async sun(dir: THREE.Vector3): Promise<void> {
    if (this.done.distanceToSquared(dir) < 4e-6) return; if (this.busy) { this.want = dir.clone(); return; }
    this.busy = true; this.done.copy(dir);
    try { const r = await this.hf.call<{ data: Uint8Array }>('shadows', { sun: dir.toArray() }); this.shadowTex.image.data!.set(r.data); this.shadowTex.needsUpdate = true; } catch { /* the page is going away */ } finally { this.busy = false; }
    if (this.want) { const w = this.want; this.want = null; await this.sun(w); }
  }
  dispose(): void { this.heightTex.dispose(); this.normalTex.dispose(); this.shadowTex.dispose(); this.detailTex.dispose(); }
}
export const HEIGHT_GLSL = /* glsl */ `
#ifndef W_HEIGHT
#define W_HEIGHT
uniform highp sampler2DArray wH; uniform highp sampler2D wD; uniform highp sampler2DArray wS;
uniform float wHalf[5]; uniform highp vec4 wPads[${MAX_PADS}]; uniform float wR; uniform highp vec3 wCam; uniform float wT; uniform vec3 wWind; uniform highp vec3 wPlayer; uniform highp vec4 wBlast; uniform highp vec4 wScorch[4]; uniform highp vec4 wSlab[16];
float wLev(int l, highp vec2 p) {
  highp vec2 t = (p + wHalf[l]) * (${N}.0 / (2.0 * wHalf[l])) - 0.5, i = floor(t); vec2 f = t - i; ivec2 b = ivec2(i);
  vec2 f2 = f * f, f3 = f2 * f, w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec4 wx = vec4(w0.x, w1.x, w2.x, w3.x), wy = vec4(w0.y, w1.y, w2.y, w3.y); float r = 0.0;
  for (int j = 0; j < 4; j++) { vec4 c; for (int k = 0; k < 4; k++) c[k] = texelFetch(wH, ivec3(clamp(b + ivec2(k - 1, j - 1), ivec2(0), ivec2(${N - 1})), l), 0).r; r += dot(c, wx) * wy[j]; }
  return r;
}
float wEdge(int l, highp vec2 p) { return 1.0 - smoothstep(0.86, 0.97, max(abs(p.x), abs(p.y)) / wHalf[l]); }
int wLevel(highp vec2 p) { for (int l = 0; l < 4; l++) if (wEdge(l, p) > 0.0) return l; return 4; }
float wNear(highp vec2 p) { int l = wLevel(p); return texelFetch(wH, ivec3(clamp(ivec2((p + wHalf[l]) * (${N}.0 / (2.0 * wHalf[l]))), ivec2(0), ivec2(${N - 1})), l), 0).r; }
float wPadK(highp vec2 p) { float k = 1.0; for (int i = 0; i < ${MAX_PADS}; i++) k = min(k, smoothstep(wPads[i].z, wPads[i].w, distance(p, wPads[i].xy))); return k; }
float wDetail(highp vec2 p) { highp vec2 t = p * ${(DN / 64).toFixed(1)}, i = floor(t); vec2 f = t - i; ivec2 a = ivec2(i) & ${DN - 1}, b = (ivec2(i) + 1) & ${DN - 1};
  return mix(mix(texelFetch(wD, a, 0).r, texelFetch(wD, ivec2(b.x, a.y), 0).r, f.x), mix(texelFetch(wD, ivec2(a.x, b.y), 0).r, texelFetch(wD, b, 0).r, f.x), f.y) * wPadK(p); }
float wBase(highp vec2 p) { int l = wLevel(p); float a = wLev(l, p), w = l < 4 ? wEdge(l, p) : 1.0; return w >= 1.0 ? a : mix(wLev(l + 1, p), a, w); }
float wGround(highp vec2 p) { return wBase(p) + (max(abs(p.x), abs(p.y)) < 3000.0 ? wDetail(p) : 0.0); }
float wCurve(highp vec2 p) { return dot(p, p) / (2.0 * wR); }
vec4 wShade(highp vec2 p) { int l = wLevel(p); return textureLod(wS, vec3(p / (2.0 * wHalf[l]) + 0.5, float(l)), 0.0); }
// sunlight reaching a point \`up\` metres above the ground
float wSunAt(highp vec2 p, float up) { vec4 s = wShade(p); float e = s.g * s.g * 400.0; return max(s.r, smoothstep(-0.6, 0.6, up - e) * step(0.3, up)); }
#endif
`;
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
/** Adds a patch to a material without losing one that is already there. `wLit` multiplies the sun in the result. */
export function patch(m: THREE.Material, key: string, uniforms: Record<string, THREE.IUniform>, fn: (s: Shader) => void): void {
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); Object.assign(s.uniforms, uniforms); fn(s); };
  const k0 = pk(); m.customProgramCacheKey = () => k0 + '|' + key;
}
export function sunPatch(s: Shader, litExpr: string): void { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', `float wLit = ${litExpr};\n#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= wLit; reflectedLight.directSpecular *= wLit;`); }
/** the fine contact map covers this square of ground, the coarse one everything within FAR metres */
export const NEAR = { x: 0, z: 0, h: 64 }, FAR = 288;
/** which ground layer is lawn, how strong the relief noise is there, and whether anybody mows it */
const LAWNS: Partial<Record<SiteId, { w: string; k: number; mown: boolean }>> = { coast: { w: 'W.y', k: 20, mown: true }, alpine: { w: 'W.x', k: 10, mown: false } };
/**
 * Console: everything that colours the ground broadly, shared by the ground and by what grows on it so that a blade always starts in the colour it stands in.
 * Nothing here is finer than a metre or two, and what a far pixel could no longer hold fades out first, so none of it can shimmer.
 */
export const TONE_GLSL = (site: SiteId): string => { const L = LAWNS[site]; return /* glsl */ `
uniform highp sampler2D wTouch; uniform float wTouchOn;
float wFoot(highp vec3 P) { float D = distance(P, wCam); return D * D * 0.0011 / max(wCam.y - P.y, 0.6); }   // how much ground one pixel covers, lengthways
vec3 wTouched(highp vec2 p, float lod) {
  if (wTouchOn < 0.5 || max(abs(p.x), abs(p.y)) > ${FAR - 4}.0) return vec3(1.0); highp vec2 q = p - vec2(${NEAR.x.toFixed(1)}, ${NEAR.z.toFixed(1)}); bool fine = max(abs(q.x), abs(q.y)) < ${NEAR.h - 2}.0;
  vec2 t = textureLod(wTouch, fine ? vec2(q.x / ${NEAR.h * 4}.0 + 0.25, q.y / ${NEAR.h * 2}.0 + 0.5) : vec2(p.x / ${FAR * 4}.0 + 0.75, p.y / ${FAR * 2}.0 + 0.5), fine ? lod : max(lod - 2.0, 0.0)).rg;
  return mix(vec3(1.0), vec3(0.24, 0.29, 0.30), 1.0 - (1.0 - 0.72 * t.r) * (1.0 - 0.70 * t.g)); }
float wFeet(highp vec3 P) { float h = max(wPlayer.y - P.y, 0.0), r = 0.40 + 0.35 * h; vec2 d = P.xz - wPlayer.xz; return 1.0 - 0.58 * exp(-dot(d, d) / (r * r)) * exp(-h * 1.5); }
${L ? `// clover, dry patches, a lift on the banks that face the light. n = how the ground leans
vec3 wLawn(highp vec2 p, vec2 n, vec4 W, float foot) {
  float gr = smoothstep(0.3, 0.8, ${L.w}); if (gr <= 0.0) return vec3(1.0);
  float a = textureLod(wD, p / 47.0 + 0.31, 3.5).x * ${L.k}.0, b = textureLod(wD, p.yx / 151.0 + 0.77, 3.5).x * ${L.k}.0, c = textureLod(wD, p / 487.0 + 0.6, 3.5).x * ${L.k}.0;
  vec3 t = vec3(0.74, 0.80, 0.66);   // without the photograph's dark gaps the same green reads paler: this deepens it again
  t *= mix(vec3(1.0), c > 0.0 ? vec3(1.14, 1.06, 0.90) : vec3(0.80, 0.89, 0.90), min(abs(c) * 1.6, 1.0));
  t *= mix(vec3(1.0), vec3(1.30, 1.12, 0.84), smoothstep(0.10, 0.62, b + a * 0.25) * 0.75 * smoothstep(12.0, 4.0, foot));
  t *= mix(vec3(1.0), vec3(0.74, 0.90, 0.92), smoothstep(0.12, 0.50, a - b * 0.5) * 0.70 * smoothstep(5.0, 1.5, foot));
  t *= 1.0 + clamp((n.y - n.x) * 1.4, -0.16, 0.16);
  return mix(vec3(1.0), t, gr); }` : 'vec3 wLawn(highp vec2 p, vec2 n, vec4 W, float foot) { return vec3(1.0); }'}
${L?.mown ? `// the mower goes up and down towards the pad, and each pass lays the grass the other way
vec3 wMown(highp vec3 P, vec4 W) { float kept = (1.0 - wPadK(P.xz)) * smoothstep(0.3, 0.8, ${L.w}); if (kept <= 0.0) return vec3(1.0);
  float D = distance(P, wCam), foot = D * 0.0011 * (1.0 + abs(P.x - wCam.x) / max(wCam.y - P.y, 0.6)); float s = smoothstep(-0.45, 0.45, sin(P.x * ${(Math.PI / 1.9).toFixed(4)})) * 2.0 - 1.0;
  return 1.0 + s * kept * smoothstep(1.3, 0.4, foot) * vec3(0.105, 0.085, 0.060); }` : 'vec3 wMown(highp vec3 P, vec4 W) { return vec3(1.0); }'}
`; };
/** Console: scattered things melt in and out over a tenth of their distance, through the chip's own edge smoothing. aLod = where this shape takes over, where it hands on (0 = never). */
export const MELT = 0.07;
const FADE_V = /* glsl */ `
      vFade = 1.0;
      #ifdef USE_INSTANCING
        if (aLod.y > 0.0) { highp float D = distance(wO, wCam); vFade = (aLod.x > 0.0 ? smoothstep(aLod.x, aLod.x * ${(1 + MELT).toFixed(2)}, D) : 1.0) * (1.0 - smoothstep(aLod.y * ${(1 + MELT).toFixed(2)}, aLod.y * ${(1 + MELT * 2).toFixed(2)}, D)); if (vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
      #endif`;
const FADE_F = /* glsl */ `
#ifdef ALPHA_TO_COVERAGE
  #ifndef USE_ALPHATEST
    gl_FragColor.a = 1.0;
  #endif
  gl_FragColor.a *= vFade;
#endif`;
/** Ordinary props and instanced rocks: terrain shadow, planet curvature, optional translucency-free wind sway. */
export function propMaterial<T extends THREE.Material>(m: T, sh: Shared, opt: { sway?: number } = {}): T {
  patch(m, 'wprop' + (opt.sway ?? 0), sh.u, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}\nvarying float vLit;`)
      .replace('#include <project_vertex>', /* glsl */ `
      highp vec4 wp0 = vec4(transformed, 1.0); mat4 wIM = mat4(1.0);
      #ifdef USE_INSTANCING
        wIM = instanceMatrix;
      #endif
      highp vec3 wO = (modelMatrix * wIM * vec4(0.0, 0.0, 0.0, 1.0)).xyz; highp vec3 wW = (modelMatrix * wIM * wp0).xyz;
      ${opt.sway ? `{ float k = max(wW.y - wO.y, 0.0) * ${opt.sway.toFixed(3)}; float g = 0.5 + 0.5 * sin(wT * 0.9 + dot(wO.xz, vec2(0.05, 0.07))); vec2 o = wWind.xy * (0.25 + 0.75 * g) * min(wWind.z, 16.0) * k * 0.05 + vec2(sin(wT * 5.1 + wW.x * 3.0 + wO.z), cos(wT * 4.3 + wW.z * 3.0 + wO.x)) * k * 0.006 * min(wWind.z, 12.0);
        float bd = distance(wO.xz, wBlast.xz); o += normalize(wO.xz - wBlast.xz + 1e-3) * wBlast.w * k * 1.2 * exp(-bd * bd / 300.0); vec3 lo = vec3(o.x, 0.0, o.y); transformed += (transpose(mat3(modelMatrix * wIM)) * lo) / max(dot((modelMatrix * wIM)[0].xyz, (modelMatrix * wIM)[0].xyz), 1e-6); wW.xz += o; }` : ''}
      vLit = wSunAt(wW.xz, wW.y - wNear(wW.xz)); 
      { mat3 q = mat3(modelMatrix * wIM); transformed -= (transpose(q) * vec3(0.0, wCurve(wO.xz), 0.0)) / max(dot(q[0], q[0]), 1e-6); }
      #include <project_vertex>${CONSOLE ? FADE_V : ''}`);
    if (CONSOLE) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#ifdef USE_INSTANCING\nattribute vec2 aLod;\n#endif\nvarying float vFade;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <opaque_fragment>', `#include <opaque_fragment>${FADE_F}`); }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;'); sunPatch(s, 'vLit');
  });
  sh.env.applyHaze(m); return m;
}
