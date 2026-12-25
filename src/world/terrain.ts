/** CDLOD terrain: one instanced grid tile, quadtree selection on the CPU, heights and morphing in the vertex shader. */
import * as THREE from 'three';
import type { FrameCtx, IEnvironment, Quality } from '@/core/contracts';
import { LEVELS, N } from './heightfield';
import { CONSOLE } from '@/render/console';
import { HEIGHT_GLSL, TONE_GLSL, patch, sunPatch, type Shared } from './shared';

export interface GroundLook {
  layers: [string, string, string, string];      // layer 0 fills whatever 1..3 leave
  scale: [number, number, number, number];       // metres per texture repeat
  bump: [number, number, number, number]; contrast: [number, number, number, number];
  rough: [number, number, number, number];       // roughness multiplier-ish target
  far: [number, number, number, number];         // how much of the pattern survives in the enlarged far copies
  sea?: number; tint?: [number, number, number]; cliff: number;    // index of the layer mapped on the walls
}
const CELLS: Record<Quality, number> = { low: 16, medium: 20, high: CONSOLE ? 22 : 28, ultra: 40 };
const S0 = 0.25, REACH = 195000;

export class Terrain {
  readonly mesh: THREE.Mesh; readonly material: THREE.MeshStandardMaterial;
  private geo: THREE.InstancedBufferGeometry; private inst: THREE.InstancedBufferAttribute; private cells = 0; private range = 0;
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private box = new THREE.Box3(); private bounds = new Map<number, [number, number]>(); private count = 0;
  private cx = 0; private cy = 0; private cz = 0; private maxLevel = 14; private textures: THREE.Texture[] = []; private last = new THREE.Matrix4(); private lastCells = 0;
  private uRange = { value: 200 }; private uAlt = { value: 2 };
  drawn = 0; maps!: { macro: THREE.Texture; splat: THREE.Texture };
  private constructor(private sh: Shared, private look: GroundLook) {
    this.geo = new THREE.InstancedBufferGeometry(); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(1600 * 3), 3); this.inst.setUsage(THREE.DynamicDrawUsage);
    this.material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    this.mesh = new THREE.Mesh(this.geo, this.material); this.mesh.name = 'terrain'; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.castShadow = false;
    if (CONSOLE) this.mesh.renderOrder = 100; // the dearest pixels in the game: draw them last, only where no plant or building already stands
  }
  static async create(sh: Shared, look: GroundLook, env: IEnvironment, layerSize = 1024): Promise<Terrain> {
    const t = new Terrain(sh, look);
    const [m, g] = await Promise.all([
      sh.hf.call<{ colour: Uint8Array<ArrayBuffer>; splat: Uint8Array<ArrayBuffer> }>('maps'),
      sh.hf.call<{ colour: Uint8Array<ArrayBuffer>; data: Uint8Array<ArrayBuffer>; mean: number[][] }>('layers', { layers: look.layers, size: layerSize }),
    ]);
    const arr = (d: Uint8Array<ArrayBuffer>, s: number, n: number, srgb: boolean, wrap: boolean) => { const x = new THREE.DataArrayTexture(d, s, s, n); x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.generateMipmaps = true; x.anisotropy = 8; if (wrap) x.wrapS = x.wrapT = THREE.RepeatWrapping; x.needsUpdate = true; t.textures.push(x); return x; };
    t.setup(env, arr(m.colour, N, LEVELS, true, false), arr(m.splat, N, LEVELS, false, false), arr(g.colour, layerSize, 4, true, true), arr(g.data, layerSize, 4, false, true), g.mean);
    return t;
  }
  private setup(env: IEnvironment, macro: THREE.Texture, splat: THREE.Texture, lc: THREE.Texture, ld: THREE.Texture, mean: number[][]): void {
    this.maps = { macro, splat }; const L = CONSOLE ? quiet(this.look) : this.look, lawn = CONSOLE ? L.layers.findIndex(n => /grass/.test(n)) : -1, v4 = (a: number[]) => new THREE.Vector4(...(a as [number, number, number, number]));
    const u = { ...this.sh.u, tMacro: { value: macro }, tSplat: { value: splat }, tCol: { value: lc }, tDat: { value: ld }, uMean: { value: mean.map(v4) }, uScale: { value: v4(L.scale) }, uBump: { value: v4(L.bump) }, uCon: { value: v4(L.contrast) }, uRgh: { value: v4(L.rough) }, uFar: { value: v4(L.far) }, uSea: { value: L.sea ?? -1e5 }, uRange: this.uRange, uAlt: this.uAlt };
    patch(this.material, `wterrain${L.cliff}${L.sea !== undefined ? 's' : ''}${lawn}`, u, s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}\nattribute vec3 aNode; uniform float uRange, uAlt; varying highp vec3 vP; varying float vPad;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', /* glsl */ `
          highp vec2 xz = aNode.xy + position.xz * aNode.z;
          { highp float d = length(vec3(xz - wCam.xz, uAlt)); float k = clamp((d / (uRange * aNode.z) - 0.74) / 0.24, 0.0, 1.0); xz -= fract(position.xz * 0.5) * 2.0 * aNode.z * k; }
          highp vec3 transformed = vec3(xz.x, wGround(xz), xz.y); vP = transformed; vPad = wPadK(xz); transformed.y -= wCurve(xz);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}\n${CONSOLE ? TONE_GLSL(this.sh.site) : ''}\n${GROUND_GLSL(L.cliff, lawn)}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\n Ground gd = ground(vP); diffuseColor.rgb = gd.c;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gd.r;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(mat3(viewMatrix) * gd.n); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gd.ao; reflectedLight.indirectSpecular *= gd.ao * gd.ao; reflectedLight.directDiffuse *= gd.cav;');
      sunPatch(s, 'gd.lit');
    });
    const e = env as IEnvironment & { applyTerrainBlend?: (m: THREE.Material, a?: number, b?: number) => void };
    if (e.applyTerrainBlend) e.applyTerrainBlend(this.material, 45000, 110000); else env.applyHaze(this.material);
  }
  private grid(q: Quality): void {
    const n = CELLS[q]; if (n === this.cells) return; this.cells = n; this.range = n * 6.25; this.uRange.value = this.range;
    const p = new Float32Array((n + 1) ** 2 * 3), ix: number[] = []; for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) { const i = (z * (n + 1) + x) * 3; p[i] = x; p[i + 2] = z; }
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1; if ((x + z) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
    this.geo.dispose(); const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix); g.setAttribute('aNode', this.inst); this.mesh.geometry = g; this.bounds.clear();
    this.maxLevel = Math.ceil(Math.log2(REACH / (n * S0)));
  }
  private range2(x: number, z: number, s: number, l: number): [number, number] {
    const key = ((Math.round(x / s) + 4096) * 8192 + Math.round(z / s) + 4096) * 32 + l; let b = this.bounds.get(key); if (b) return b;
    let a = 1e9, c = -1e9; const n = s > 400 ? 9 : 4; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const h = this.sh.hf.base(x + s * i / n, z + s * j / n); if (h < a) a = h; if (h > c) c = h; }
    const m = Math.min((c - a) * .35 + .4, 400), r = this.sh.u.wR!.value as number, e = Math.hypot(Math.max(Math.abs(x), Math.abs(x + s)), Math.max(Math.abs(z), Math.abs(z + s))), f = Math.hypot(Math.min(Math.abs(x), Math.abs(x + s)), Math.min(Math.abs(z), Math.abs(z + s))) * .7;
    b = [a - m - e * e / (2 * r), c + m - (x * (x + s) < 0 || z * (z + s) < 0 ? 0 : f * f / (2 * r))]; if (this.bounds.size > 20000) this.bounds.clear(); this.bounds.set(key, b); return b;
  }
  private walk(x: number, z: number, l: number): void {
    const s = this.cells * S0 * 2 ** l, [y0, y1] = this.range2(x, z, s, l);
    if (this.look.sea !== undefined && y1 < this.look.sea - 40 && l < this.maxLevel) return;      // deep sea bed, hidden by the water
    this.box.min.set(x, y0, z); this.box.max.set(x + s, y1, z + s); if (!this.frustum.intersectsBox(this.box)) return;
    const dx = Math.max(x - this.cx, 0, this.cx - x - s), dz = Math.max(z - this.cz, 0, this.cz - z - s), al = this.uAlt.value, d2 = dx * dx + al * al + dz * dz, rr = this.range * S0 * 2 ** (l - 1);
    if (l > 0 && d2 < rr * rr) { const h = s / 2; this.walk(x, z, l - 1); this.walk(x + h, z, l - 1); this.walk(x, z + h, l - 1); this.walk(x + h, z + h, l - 1); return; }
    if (this.count >= 1600 || d2 > REACH * REACH) return; const a = this.inst.array as Float32Array, i = this.count++ * 3; a[i] = x; a[i + 1] = z; a[i + 2] = s / this.cells;
  }
  update(ctx: FrameCtx): void {
    this.grid(ctx.quality); const c = ctx.camera; c.updateMatrixWorld(); this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.last.equals(this.pm) && this.lastCells === this.cells) return; this.last.copy(this.pm); this.lastCells = this.cells;
    this.frustum.setFromProjectionMatrix(this.pm); this.cx = c.position.x; this.cy = c.position.y; this.cz = c.position.z; this.count = 0; this.uAlt.value = Math.max(0, this.cy - this.sh.hf.base(this.cx, this.cz));
    const s = this.cells * S0 * 2 ** this.maxLevel; for (const x of [-s, 0]) for (const z of [-s, 0]) this.walk(x, z, this.maxLevel);
    this.geo.instanceCount = this.drawn = this.count; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, this.count * 3); this.inst.needsUpdate = true;
  }
  dispose(): void { this.geo.dispose(); this.material.dispose(); this.textures.forEach(t => t.dispose()); }
}
/** On a television a lawn is colour, not leaves: the photograph's own light and dark, read over and over into the distance, is what looks like grain. Grass layers keep a third of it; every layer lets go of its finest marks further off. */
const quiet = (L: GroundLook): GroundLook => { const g = L.layers.map(n => /grass/.test(n)), f = (a: number[], k: number) => a.map((v, i) => g[i] ? v * k : v) as [number, number, number, number]; return { ...L, contrast: f(L.contrast, .32), bump: f(L.bump, .35) }; };
const GROUND_GLSL = (cliff: number, lawn: number) => /* glsl */ `
uniform highp sampler2DArray wN, tMacro, tSplat, tCol, tDat; uniform vec4 uMean[4], uScale, uBump, uCon, uRgh, uFar; uniform float uSea; varying highp vec3 vP; varying float vPad;
struct Ground { vec3 c; vec3 n; float r, ao, cav, lit; };
// two shifted copies chosen by slow noise, so no repeat is ever seen twice in a row
void tex2(int i, highp vec2 uv, highp vec2 gx, highp vec2 gy, float k, out vec3 c, out vec4 d) {
  float q = k * 8.0, f = fract(q), a = floor(q); vec2 o1 = sin(vec2(3.1, 7.3) * (a + float(i) * 5.0)) * 3.7, o2 = sin(vec2(3.1, 7.3) * (a + 1.0 + float(i) * 5.0)) * 3.7;
  vec4 d1 = textureGrad(tDat, vec3(uv + o1, float(i)), gx, gy), d2 = d1; float m = smoothstep(0.25, 0.75, f);
  if (m > 0.004) { d2 = textureGrad(tDat, vec3(uv + o2, float(i)), gx, gy); m = smoothstep(0.0, 1.0, clamp(m + (d2.a - d1.a) * 0.8 * (1.0 - abs(m * 2.0 - 1.0)), 0.0, 1.0)); }
  vec3 c1 = m < 0.996 ? textureGrad(tCol, vec3(uv + o1, float(i)), gx, gy).rgb : vec3(0.0), c2 = m > 0.004 ? textureGrad(tCol, vec3(uv + o2, float(i)), gx, gy).rgb : vec3(0.0);
  c = mix(c1, c2, m); d = mix(d1, d2, m);
}
// colour as a ratio to the layer's mean, data = nx ny rough height
void layer1(int i, highp vec2 p, highp vec2 gx, highp vec2 gy, float k, float lod, out vec3 c, out vec4 d) {
  float o = floor(lod), f = smoothstep(0.55, 1.0, lod - o); highp float s = uScale[i] * exp2(o * 2.0); float ka = pow(uFar[i], o), kb = ka * uFar[i];
  tex2(i, p / s, gx / s, gy / s, k, c, d); c = mix(vec3(1.0), c / uMean[i].rgb, uCon[i] * ka); d.xy = (d.xy * 2.0 - 1.0) * uBump[i] * ka; d.a = mix(uMean[i].a, d.a, ka);
  if (f > 0.01) { vec3 c2; vec4 d2; tex2(i, p.yx / (s * 4.0) + 0.37, gx.yx / (s * 4.0), gy.yx / (s * 4.0), k, c2, d2); c2 = mix(vec3(1.0), c2 / uMean[i].rgb, uCon[i] * kb); d2.xy = (d2.yx * 2.0 - 1.0) * vec2(-1.0, -1.0) * uBump[i] * kb; d2.a = mix(uMean[i].a, d2.a, kb); c = mix(c, c2, f); d = mix(d, d2, f); }
}
highp vec2 gPx, gPy;
vec4 lv1(highp sampler2DArray t, highp vec2 p, int l) { highp float s = 1.0 / (2.0 * wHalf[l]); return textureGrad(t, vec3(p * s + 0.5, float(l)), gPx * s, gPy * s); }
vec4 lv(highp sampler2DArray t, highp vec2 p, int l, float w) { vec4 a = lv1(t, p, l); return w >= 1.0 || l == 4 ? a : mix(lv1(t, p, l + 1), a, w); }
Ground ground(highp vec3 P) {
  Ground g; highp vec2 p = P.xz; gPx = dFdx(p)${CONSOLE ? ' * 1.25' : ''}; gPy = dFdy(p)${CONSOLE ? ' * 1.25' : ''}; int l = wLevel(p); float w = l < 4 ? wEdge(l, p) : 1.0; float dist = length(vViewPosition);
  vec2 nn = lv(wN, p, l, w).xy; vec3 macro = lv(tMacro, p, l, w).rgb; vec3 sp = lv(tSplat, p, l, w).rgb; vec4 sh = lv(wS, p, l, w);
  vec4 det = texture(wD, p / 64.0), det2 = mix(texture(wD, p.yx / 487.0 + 0.21, 4.5), texture(wD, p / 1733.0 + 0.6, 4.5), 0.4); float near = smoothstep(260.0, 60.0, dist) * vPad;
  vec3 N = vec3(nn.x, 0.0, nn.y); N.y = sqrt(max(1.0 - dot(N, N), 0.02)); vec3 N0 = N; N = normalize(N - vec3(det.y, 0.0, det.z) * near);
  float k = clamp(0.5 + det2.x * 9.0 + det.x * 1.2, 0.0, 1.0);
  highp vec3 gX = dFdx(P), gY = dFdy(P); vec4 W = vec4(max(0.0, 1.0 - sp.r - sp.g - sp.b), sp); float lod = max(0.0, log2(max(dist, 1.0) / 22.0) * 0.5);
  vec3 C[4]; vec4 D[4]; float top = -9.0; vec3 NN = vec3(0.0);
  for (int i = 0; i < 4; i++) { C[i] = vec3(1.0); D[i] = vec4(0.0, 0.0, 1.0, 0.0); if (W[i] < 0.03) { W[i] = -9.0; continue; }
    if (i == ${cliff}) {   // walls: two side projections plus the top one
      vec3 a = pow(abs(N0), vec3(5.0)); a /= a.x + a.y + a.z; vec3 c; vec4 d; C[i] = vec3(0.0); D[i] = vec4(0.0); vec3 pn = vec3(0.0);
      if (a.x > 0.04) { layer1(i, vec2(P.z, -P.y), vec2(gX.z, -gX.y), vec2(gY.z, -gY.y), k, lod, c, d); C[i] += c * a.x; D[i] += d * a.x; pn += vec3(0.0, d.y, d.x) * a.x; }
      if (a.z > 0.04) { layer1(i, vec2(P.x + 17.0, -P.y), vec2(gX.x, -gX.y), vec2(gY.x, -gY.y), k, lod, c, d); C[i] += c * a.z; D[i] += d * a.z; pn += vec3(d.x, d.y, 0.0) * a.z; }
      if (a.y > 0.04) { layer1(i, p, gPx, gPy, k, lod, c, d); C[i] += c * a.y; D[i] += d * a.y; pn += vec3(d.x, 0.0, -d.y) * a.y; }
      float s_ = a.x * step(0.04, a.x) + a.z * step(0.04, a.z) + a.y * step(0.04, a.y); C[i] /= s_; D[i] /= s_; NN = pn;
    } else layer1(i, p, gPx, gPy, k, lod, C[i], D[i]);
    W[i] += (D[i].a - 0.5) * 0.55 * smoothstep(0.0, 0.25, W[i]); top = max(top, W[i]); }
  vec3 c = vec3(0.0), n = vec3(0.0); float r = 0.0, hh = 0.0, t = 0.0;
  for (int i = 0; i < 4; i++) { float q = max(W[i] - top + 0.16, 0.0); if (q <= 0.0) continue; t += q; c += C[i] * q; r += D[i].b * uRgh[i] * q; hh += D[i].a * q; n += (i == ${cliff} ? NN : vec3(D[i].x, 0.0, -D[i].y)) * q; }
  c /= t; n /= t; r /= t; hh /= t;${CONSOLE ? ' float off = smoothstep(8.0, 60.0, dist); c = mix(c, vec3(1.0), off * 0.45); n *= 1.0 - off * 0.6; hh = mix(hh, 0.6, off * 0.7);' : ''}
  g.c = macro * clamp(c, 0.0, 2.6); g.n = normalize(N + n); g.cav = mix(0.72, 1.0, smoothstep(0.05, 0.5, hh)); g.ao = sh.b * mix(0.55, 1.0, smoothstep(0.0, 0.6, hh)); g.lit = sh.r;
  g.c *= 1.0 + clamp(det2.x * 1.4 + det.x * 0.7 * near, -0.10, 0.10);
  ${lawn >= 0 ? `{ float gr = ${['1.0 - sp.r - sp.g - sp.b', 'sp.r', 'sp.g', 'sp.b'][lawn]}; gr = smoothstep(0.3, 0.8, gr); g.cav = mix(g.cav, 1.0, gr * 0.8); g.ao = mix(g.ao, sh.b, gr * 0.8); }` : ''}
  ${CONSOLE ? `{ float foot = wFoot(P); g.c *= wLawn(p, nn, vec4(max(0.0, 1.0 - sp.r - sp.g - sp.b), sp), foot) * wMown(P, vec4(max(0.0, 1.0 - sp.r - sp.g - sp.b), sp)) * wTouched(p, clamp(log2(dist * 0.02), 0.0, 5.0)) * wFeet(P); }` : ''}
  ${''}if (P.y < uSea + 1.3) {   // wet sand, then the bed with moving light on it
    float line = uSea + 0.22 + 0.16 * sin(wT * 0.55 + p.x * 0.045 + p.y * 0.03) + det.x * 2.0; float wet = 1.0 - smoothstep(line, line + 0.55, P.y); g.c *= mix(1.0, 0.60, wet); r = mix(r, 0.16 + hh * 0.2, wet * 0.9); g.n = normalize(mix(g.n, N0, wet * 0.6));
    float dp = uSea - P.y; if (dp > 0.0) { highp vec2 q = p * 0.55; float a = 0.0; for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.3 + wT * 0.9), cos(q.x * 1.1 - wT * 0.7)) * 0.6; a += abs(sin(q.x) + cos(q.y)); q = mat2(0.8, -0.6, 0.6, 0.8) * q * 1.35; } g.c *= 1.0 + (exp(-abs(a - 1.6) * 2.4) * 1.5 - 0.3) * smoothstep(0.0, 0.5, dp) * exp(-dp * 0.3) * smoothstep(140.0, 30.0, dist); r = 0.9; }
  }
  for (int i = 0; i < 4; i++) if (wScorch[i].w > 0.0) { float q = distance(p, wScorch[i].xy) / wScorch[i].z; float a = atan(p.y - wScorch[i].y, p.x - wScorch[i].x); q *= 1.0 + 0.16 * sin(a * 9.0 + float(i)) + 0.1 * sin(a * 23.0) + det.x * 2.0; g.c *= 1.0 - wScorch[i].w * 0.82 * smoothstep(1.0, 0.15, q) * mix(1.0, 0.75, hh); }
  g.r = clamp(r, 0.08, 1.0); return g;
}`;
