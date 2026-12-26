/**
 * Ground cover that follows the player: identical square cells of instances, placed on the terrain in the vertex shader
 * (height, density, colour all read from the terrain maps), culled per cell on the CPU.
 */
import * as THREE from 'three';
import type { Quality } from '@/core/contracts';
import { patch, propMaterial, sunPatch, HEIGHT_GLSL, type Shared, TONE_GLSL } from './shared';
import { rng } from './trees';
import { CONSOLE } from '@/render/console';
import { Planted, type Seeds } from './planted';
export interface CoverSpec {
  geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial;
  cell: number; perCell: number;                // instances in one cell
  inner: number; outer: number;                 // metres; fades across the last part of each
  /** GLSL float in 0..1 (or above): chance of growing. sees: vec4 W (splat weights 0..3), vec2 p, float up (height above datum), float clump (slow noise -1..1), float rnd */
  density: string; size: [number, number]; blade: boolean; sink?: number; minQ?: Quality; tint?: boolean; sway?: number; shadow?: boolean; align?: number;
  /** cell is dropped when this is false for the splat weights at every one of nine points in it */
  grows?: (w0: number, w1: number, w2: number, w3: number) => boolean;
  tall?: string;   // GLSL multiplier for the height
}
const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'], DENS: Record<Quality, number> = { low: .25, medium: .5, high: .8, ultra: 1.4 };
const RMUL: Record<Quality, number> = { low: .6, medium: .8, high: 1, ultra: 1.25 };

export function bladeClump(seed: number, blades: number, segs: number, spread: number, width: number): THREE.BufferGeometry {
  const r = rng(seed), p: number[] = [], n: number[] = [], u: number[] = [], ix: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, f = r() * 6.28, h = .55 + r() * .55, lean = .10 + r() * .55, w = width * (.7 + r() * .6), cx = Math.cos(f), cz = Math.sin(f), o = p.length / 3, id = r();
    for (let i = 0; i <= segs; i++) { const t = i / segs, k = lean * t * t * h, y = h * (t - lean * .32 * t * t), ww = w * (1 - t * t * .85) * .5, lx = x + -cz * k, lz = z + cx * k, tip = i === segs; const nx = -(-cz) * 1, nz = -cx; for (const s of tip ? [0] : [-1, 1]) { p.push(lx + cx * ww * s, y, lz + cz * ww * s); n.push(nx * .8 + cx * s * .55, .5, nz * .8 + cz * s * .55); u.push(id, t); } }
    for (let i = 0; i < segs; i++) { const q = o + i * 2; if (i === segs - 1) ix.push(q, q + 1, q + 2); else ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
/** little open flower heads on stalks, for the middle distance */
export function flowerHeads(seed: number, n: number, spread: number, size: number): THREE.BufferGeometry {
  const r = rng(seed), p: number[] = [], nn: number[] = [], u: number[] = [], ix: number[] = [];
  for (let k = 0; k < n; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, y = .7 + r() * .4, s = size * (.7 + r() * .6), tx = (r() - .5) * .9, tz = (r() - .5) * .9, o = p.length / 3; const m = 5, id = r(); for (let i = 0; i < m; i++) { const q = i / m * 6.28, dx = Math.cos(q) * s, dz = Math.sin(q) * s; p.push(x + dx, y + dx * tx + dz * tz, z + dz); nn.push(tx * .4, 1, tz * .4); u.push(id, 1); } for (let i = 2; i < m; i++) ix.push(o, o + i, o + i - 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
/** a blade narrower than a pixel cannot show a dark root and a bright tip, only flicker between them, so part of that contrast goes with distance. Part, never all: a lawn without it is paint. */
const CALM = /* glsl */ `float calm = smoothstep(10.0, 70.0, length(vViewPosition)) * 0.55;`;
const BLADE = /* glsl */ `${CALM} float alt = fract(vRnd * 7.7);
          vec3 g = vTint * (0.80 + 0.36 * vRnd); g = mix(g, g * vec3(1.32, 1.20, 0.64), smoothstep(0.30, 1.0, vH) * (0.30 + 0.45 * alt)); if (vRnd > 0.94) g = mix(g, vec3(0.42, 0.34, 0.16), 0.45);
          g *= mix(vec3(0.70, 0.66, 0.56), vec3(1.24), smoothstep(0.0, 0.85, vH));   /* the foot of a blade takes the soil's shade, never black */ diffuseColor.rgb = mix(g, vTint * 1.02, calm);`;
/** Console: the further off, the fewer and the broader. Plants leave one by one, last in the list first, each shrinking away before its square stops drawing it. */
const LEAST = .28, thin = (s: CoverSpec): [number, number] => s.inner > 0 && s.blade ? [s.inner, s.outer * .8] : s.blade ? [4, s.outer] : [s.outer * .15, s.outer * .7];
const keepAt = (s: CoverSpec, d: number): number => { const [a, b] = thin(s), t = Math.min(1, Math.max(0, (d - a) / (b - a))); return 1 - (1 - LEAST) * t * t * (3 - 2 * t); };
/** plain little flower heads, a pixel wide or less for most of their reach */
const heads = (s: CoverSpec): boolean => !s.blade && !s.material.map;
const STEPS = 8;
/** what grows at p: up = ground height, dens = chance of growing */
const WHERE = (s: CoverSpec, seen: string): string => /* glsl */ `int lv = wLevel(p); vec3 q = vec3(p / (2.0 * wHalf[lv]) + 0.5, float(lv)); vec3 sp = textureLod(tSplat, q, 0.0).rgb; vec4 W = vec4(max(0.0, 1.0 - sp.r - sp.g - sp.b), sp); float clump = clamp((textureLod(wD, p / 487.0 + 0.13, 0.0).r + textureLod(wD, p.yx / 173.0 + 0.37, 0.0).r * 0.6) * uClump, -1.0, 1.0);
    float up = ${seen}wGround(p)${seen ? ' : 0.0' : ''}; float dens = ${s.density};`;
/** the same, read back from Planted; the square's row travels in the height of its matrix, which nothing else uses */
const READ = /* glsl */ `ivec2 bk = ivec2(gl_InstanceID, int(modelMatrix[3][1] + 0.5) - 1); highp vec4 b0 = texelFetch(tBk0, bk, 0); vec4 b1 = texelFetch(tBk1, bk, 0); float up = b0.x, dens = b0.y;`;
const VERT = (s: CoverSpec, baked: boolean) => /* glsl */ `
  vec3 transformed = vec3(0.0); vec3 cvN = vec3(0.0, 1.0, 0.0);
  { highp vec2 p = (modelMatrix * vec4(aOff.x, 0.0, aOff.y, 1.0)).xz; float rnd = aOff.z, rot = aOff.w * 6.2832 + modelMatrix[3][0] * 1.7 + modelMatrix[3][2] * 2.3;
    float D = distance(vec3(p.x, wCam.y - uCamUp, p.y), wCam) , jit = fract(rnd * 7.31); float vis = smoothstep(uRing.y, uRing.y * 0.72, D + jit * uRing.y * 0.14) * (uRing.x > 0.0 ? smoothstep(uRing.x * 0.78, uRing.x * 1.02, D + jit * uRing.x * 0.12) : 1.0);
    ${baked ? `float keep = 1.0 - ${(1 - LEAST).toFixed(3)} * smoothstep(${thin(s).map(x => x.toFixed(2)).join(', ')}, D); vis *= clamp((keep * 1.1 - float(gl_InstanceID) / uMany) * 10.0, 0.0, 1.0);` : ''}
    ${baked ? READ : WHERE(s, 'vis > 0.0 ? ')} float grow = smoothstep(0.0, 0.18, dens - rnd) * vis; 
    for (int i = 0; i < 4; i++) if (wScorch[i].w > 0.0) grow *= 1.0 - wScorch[i].w * smoothstep(1.05, 0.6, distance(p, wScorch[i].xy) / wScorch[i].z);
    ${baked ? '' : 'for (int i = 0; i < 16; i++) { vec2 e = abs(p - wSlab[i].xy) - wSlab[i].zw; if (max(e.x, e.y) < 0.0) grow = 0.0; }'}
    if (grow <= 0.004 || up > 1e4) { transformed = vec3(0.0, -1e6, 0.0); vLit = 0.0; vTint = vec3(0.0); }
    else {
      float tall = ${baked ? (s.blade && !s.inner ? 'b1.a * mix(0.72, 1.30, fract(rnd * 57.0))' : 'b1.a') : s.tall ?? '1.0'}, sz = mix(${s.size[0].toFixed(3)}, ${s.size[1].toFixed(3)}, fract(rnd * 13.7)) * mix(0.35, 1.0, grow); float c = cos(rot), si = sin(rot); mat2 R = mat2(c, si, -si, c);
      vec3 v = position * sz; v.y *= tall; ${baked ? `v.xz *= inversesqrt(keep)${s.blade && !s.inner ? ' * mix(0.95, 1.45, fract(rnd * 23.0))' : ''}${heads(s) ? ' * clamp(D * 0.030, 1.0, 1.6)' : ''};` : ''} v.xz = R * v.xz; vec3 nn = normal; nn.xz = R * nn.xz; cvN = nn;
      ${s.align ? `{ vec2 g = ${baked ? 'b0.zw' : 'vec2(wBase(p + vec2(1.0, 0.0)) - wBase(p - vec2(1.0, 0.0)), wBase(p + vec2(0.0, 1.0)) - wBase(p - vec2(0.0, 1.0))) * 0.5'}; v.y += dot(v.xz, g) * ${s.align.toFixed(2)}; }` : ''}
      float k = max(v.y, 0.0); vec2 w = wWind.xy; float spd = min(wWind.z, 18.0);
      float gust = 0.5 + 0.5 * sin(dot(p, w) * 0.16 - wT * (0.8 + spd * 0.13) + 1.5 * sin(dot(p, vec2(-w.y, w.x)) * 0.07 + wT * 0.21)); float flut = sin(wT * (3.0 + spd * 0.22) + rnd * 40.0 + dot(p, vec2(1.7, 2.3)));
      vec2 bend = w * spd * (0.018 + 0.05 * gust) + (w * 0.6 + vec2(-w.y, w.x) * 0.5) * flut * 0.012 * spd * 0.5; bend *= ${(s.sway ?? 1).toFixed(2)};
      vec2 fp = p - wPlayer.xz; float pd = length(fp); bend += fp / max(pd, 0.05) * smoothstep(0.75, 0.15, pd) * 1.3 * step(abs(wPlayer.y - up), 2.5);
      vec2 fb = p - wBlast.xz; float bd = length(fb); float bl = wBlast.w * exp(-bd * bd / 420.0); bend += fb / max(bd, 0.2) * bl * (1.9 + 0.5 * sin(wT * 31.0 + rnd * 60.0));
      float L = length(bend); bend *= min(1.0, 1.5 / max(L, 1e-3)); L = min(L, 1.5); v.xz += bend * k * (0.4 + 0.6 * k / max(sz * tall, 0.05)); v.y -= k * L * L * 0.27;
      ${s.blade ? `{ vec3 vd = normalize(wCam - vec3(p.x, up, p.y)); v.xz += vec2(vd.z, -vd.x) * (uv.x > 2.0 ? 1.0 : 0.0); }` : ''}
      transformed = vec3(p.x, up - ${(s.sink ?? 0).toFixed(3)} * sz, p.y) + v; transformed.y -= wCurve(p); transformed = ${baked ? 'transpose(mat3(modelMatrix)) * (transformed - modelMatrix[3].xyz)' : '(inverse(modelMatrix) * vec4(transformed, 1.0)).xyz'};
      vLit = wShade(p).r; vTint = ${baked ? 'b1.rgb * wMown(vec3(p.x, up, p.y), vec4(0.0, 1.0, 0.0, 0.0)) * wFeet(vec3(p.x, up, p.y))' : 'textureLod(tMacro, q, 0.0).rgb'}; vH = uv.y; vRnd = fract(rnd * 31.0 + uv.x * 3.0); vUp = v.y;
    } }
`;
export class Cover {
  readonly group = new THREE.Group(); private specs: { s: CoverSpec; pool: THREE.Mesh[]; geo: THREE.InstancedBufferGeometry[]; ring: THREE.Vector2; q: Quality | ''; bake: THREE.ShaderMaterial | null; seeds: Seeds[]; many: { value: number } }[] = [];
  private planted: Planted | null = null;
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private box = new THREE.Box3(); private camUp = { value: 2 };
  constructor(private sh: Shared, private maps: { macro: THREE.Texture; splat: THREE.Texture }, private clump: number) { this.group.name = 'cover'; const r = (sh.env as unknown as { renderer?: THREE.WebGLRenderer }).renderer; if (CONSOLE && r) this.planted = new Planted(r, sh); }
  private memo = new Map<string, boolean>();
  private alive(s: CoverSpec, k: number, x: number, z: number): boolean {
    if (!s.grows) return true; const key = k + '|' + x + '|' + z, m = this.memo.get(key); if (m !== undefined) return m; if (this.memo.size > 6000) this.memo.clear();
    const D = this.maps.splat.image as { data: Uint8Array; width: number }, n = D.width, H = this.sh.hf.meta.half; let r = false;
    for (let i = -1; i <= 1 && !r; i++) for (let j = -1; j <= 1 && !r; j++) { const px = x + i * s.cell / 2, pz = z + j * s.cell / 2, e = Math.max(Math.abs(px), Math.abs(pz)); let l = 0; while (l < 4 && e > H[l]! * .97) l++; const u = Math.min(n - 1, Math.max(0, Math.floor((px / (2 * H[l]!) + .5) * n))), v = Math.min(n - 1, Math.max(0, Math.floor((pz / (2 * H[l]!) + .5) * n))), o = (l * n * n + v * n + u) * 4, a = D.data[o]! / 255, b = D.data[o + 1]! / 255, c = D.data[o + 2]! / 255; r = s.grows(Math.max(0, 1 - a - b - c), a, b, c); }
    this.memo.set(key, r); return r;
  }
  add(s: CoverSpec): void {
    const ring = new THREE.Vector2(s.inner, s.outer), many = { value: 1 }, m = s.material; if (CONSOLE && m.alphaTest > 0) m.alphaToCoverage = true; const u = { ...this.sh.u, tSplat: { value: this.maps.splat }, tMacro: { value: this.maps.macro }, uRing: { value: ring }, uCamUp: this.camUp, uClump: { value: this.clump }, ...(this.planted ? { tBk0: { value: this.planted.rt.textures[0] }, tBk1: { value: this.planted.rt.textures[1] }, uMany: many } : {}) }, baked = !!this.planted;
    const f = [s.density, s.tall, s.size, s.sink, s.sway, s.blade, s.align, s.tint].join('~');
    patch(m, 'wcover' + f, u, sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}\nattribute vec4 aOff; uniform highp sampler2DArray tSplat, tMacro; uniform vec2 uRing; uniform float uCamUp, uClump; ${baked ? `uniform highp sampler2D tBk0, tBk1; uniform float uMany;\n${TONE_GLSL(this.sh.site)}` : ''} varying float vLit, vH, vRnd, vUp; varying vec3 vTint;`)
        .replace('#include <beginnormal_vertex>', VERT(s, baked) + (baked ? '\n vec3 objectNormal = transpose(mat3(modelMatrix)) * cvN;' : '\n vec3 objectNormal = mat3(inverse(modelMatrix)) * cvN;')).replace('#include <begin_vertex>', '');
      let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit, vH, vRnd, vUp; varying vec3 vTint;');
      if (s.blade) fs = fs.replace('#include <map_fragment>', CONSOLE ? BLADE : /* glsl */ `
          vec3 g = vTint * (0.72 + 0.5 * vRnd); g = mix(g, g * vec3(1.35, 1.22, 0.62), smoothstep(0.35, 1.0, vH) * (0.35 + 0.5 * vRnd)); if (vRnd > 0.93) g = mix(g, vec3(0.42, 0.34, 0.16), 0.6);
          diffuseColor.rgb = g * mix(0.42, 1.38, smoothstep(0.0, 0.7, vH));`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ' + (CONSOLE ? 'mix(0.84, 1.0, calm)' : '0.74') + '));')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n { float b = max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.2, 1.15, 0.45) * directionalLights[0].color * wLit * (0.12 + 0.75 * b * b * b * b) * smoothstep(0.1, 0.9, vH) * 0.55 ${CONSOLE ? '* (1.0 - calm)' : ''} * RECIPROCAL_PI; }\n#endif`)
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ' + (CONSOLE ? 'mix(mix(0.72, 1.0, vH), 1.0, calm)' : 'mix(0.55, 1.0, vH)') + '; reflectedLight.indirectSpecular *= vH * 0.5;');
      else if (CONSOLE && heads(s)) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n{ float calm = smoothstep(12.0, 60.0, length(vViewPosition)); diffuseColor.rgb = mix(diffuseColor.rgb, vTint, 0.35 * calm); }').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 1.35;');
      else if (s.material.side === THREE.DoubleSide) fs = (CONSOLE ? fs.replace('#include <color_fragment>', `#include <color_fragment>\n{ ${CALM} diffuseColor.rgb = mix(max(diffuseColor.rgb, vTint * 0.35), vTint, 0.5 * calm); }`) : fs).replace('#include <normal_fragment_maps>', 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.7));').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 1.35;');
      else if (s.tint) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n{ float lm = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vTint * lm * 3.0, 0.75) * (0.8 + 0.4 * vRnd); ' + (CONSOLE ? CALM + ' diffuseColor.rgb = mix(diffuseColor.rgb, vTint, 0.5 * calm);' : '') + ' }');
      sh.fragmentShader = fs; sunPatch(sh, 'vLit');
    });
    this.sh.env.applyHaze(m); this.specs.push({ s, pool: [], geo: [], ring, q: '', seeds: [], many, bake: this.planted ? this.planted.material(u, WHERE(s, ''), s.tall ?? '1.0') : null });
  }
  private setup(e: (typeof this.specs)[number], q: Quality): void {
    if (e.q === q) return; e.q = q; e.geo.forEach(g => g.dispose()); e.geo = []; e.ring.set(e.s.inner * RMUL[q], e.s.outer * RMUL[q]); const n = Math.min(this.planted ? Planted.most : 1e9, Math.round(e.s.perCell * DENS[q] * (CONSOLE ? (e.s.blade ? (e.s.inner > 0 ? .85 : 1.1) : e.s.material.alphaTest > 0 ? .8 : 1) : 1))), r = rng(e.s.perCell * 7 + e.s.cell * 131);
    e.seeds.forEach(x => x.tex.dispose()); e.seeds = []; this.planted?.clear();
    for (let v = 0; v < 3; v++) { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = (r() - .5) * e.s.cell; a[i * 4 + 1] = (r() - .5) * e.s.cell; a[i * 4 + 2] = r(); a[i * 4 + 3] = r(); } const g = new THREE.InstancedBufferGeometry(); g.index = e.s.geometry.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, e.s.geometry.getAttribute(k)); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; e.geo.push(g); if (this.planted) { e.seeds.push(Planted.seeds(a, n)); for (let k = 1; k < STEPS; k++) { const h = new THREE.InstancedBufferGeometry(); h.index = g.index; for (const [w, x] of Object.entries(g.attributes)) h.setAttribute(w, x); h.instanceCount = Math.ceil(n * k / STEPS); e.geo.push(h); } e.geo.push(e.geo.splice(e.geo.length - STEPS, 1)[0]!); } }
    e.many.value = n;
    e.pool.forEach(m => m.removeFromParent()); e.pool = [];
  }
  update(cam: THREE.PerspectiveCamera, q: Quality): void {
    const cy = cam.position.y - this.sh.hf.base(cam.position.x, cam.position.z); this.camUp.value = cy; this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const pl = this.planted; pl?.begin(); let spare = 3;   // squares worked out ahead of need, a few a frame
    for (const e of this.specs) {
      const on = ORDER.indexOf(q) >= ORDER.indexOf(e.s.minQ ?? 'low') && cy < e.ring.y * 1.1; let used = 0;
      if (on) { this.setup(e, q); const c = e.s.cell, R = e.ring.y, n = Math.ceil(R / c) + 1, ix = Math.round(cam.position.x / c), iz = Math.round(cam.position.z / c);
        for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
          const x = (ix + i) * c, z = (iz + j) * c, dx = Math.max(0, Math.abs(x - cam.position.x) - c / 2), dz = Math.max(0, Math.abs(z - cam.position.z) - c / 2), fx = Math.abs(x - cam.position.x) + c / 2, fz = Math.abs(z - cam.position.z) + c / 2;
          if (dx * dx + dz * dz > R * R || (e.ring.x > 0 && fx * fx + fz * fz < e.ring.x * e.ring.x * .55)) continue; const id = this.specs.indexOf(e); if (!this.alive(e.s, id, x, z)) continue; const hsh = ((ix + i) * 73856093) ^ ((iz + j) * 19349663), va = Math.abs(hsh) % 3, a = ((hsh >>> 5) & 3) * Math.PI / 2; const h = this.sh.hf.base(x, z), m = c * .35 + 1; this.box.min.set(x - c / 2 - 1, h - m, z - c / 2 - 1); this.box.max.set(x + c / 2 + 1, h + m, z + c / 2 + 1); if (!this.fr.intersectsBox(this.box)) { if (pl && spare > 0) { const key = `${id}|${x}|${z}`; if (!pl.has(key)) { spare--; pl.row(key, e.bake!, e.seeds[va]!, x, z, a); } } continue; }
          let o = e.pool[used]; if (!o) { o = new THREE.Mesh(e.geo[0]!, e.s.material); o.frustumCulled = false; o.receiveShadow = true; o.castShadow = false; o.matrixAutoUpdate = false; e.pool.push(o); this.group.add(o); }
          o.geometry = e.geo[pl ? va * STEPS + Math.min(STEPS, Math.ceil(Math.min(1, keepAt(e.s, Math.hypot(dx, dz, cy)) * 1.1) * STEPS)) - 1 : va]!; o.matrix.makeRotationY(a).setPosition(x, pl ? pl.row(`${id}|${x}|${z}`, e.bake!, e.seeds[va]!, x, z, a) + 1 : 0, z); o.matrixWorld.copy(o.matrix); o.matrixWorldNeedsUpdate = false; o.visible = true; used++;
        } }
      for (let i = used; i < e.pool.length; i++) e.pool[i]!.visible = false;
    }
    pl?.end();
  }
  dispose(): void { this.planted?.dispose(); for (const e of this.specs) { e.bake?.dispose(); e.seeds.forEach(x => x.tex.dispose()); e.geo.forEach(g => g.dispose()); e.s.geometry.dispose(); e.s.material.dispose(); } this.specs = []; }
}
export { propMaterial };
