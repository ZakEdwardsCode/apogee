/** Small solid shapes joined into one, each corner carrying its own colour. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const rnd = (seed: number): (() => number) => { let s = (seed * 7919 + 13) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
type C = string | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);
export const PAINT = 0, TIMBER = 1, METAL = 2, STONE = 3, CLOTH = 4, TILE = 5;
/** browns are wood, dull blues and greys are metal, pale tans are stone; everything else is paint */
const hsl = { h: 0, s: 0, l: 0 }; function guess(c: THREE.Color): number { c.getHSL(hsl); return hsl.h > .05 && hsl.h < .12 && hsl.s > .24 && hsl.l < .36 ? TIMBER : hsl.h > .5 && hsl.h < .66 && hsl.s < .45 && hsl.l < .3 ? METAL : hsl.h > .07 && hsl.h < .15 && hsl.s > .08 && hsl.s < .35 && hsl.l > .24 && hsl.l < .62 ? STONE : PAINT; }
/** gives every built thing its surface: grain, seams and rivets, stone courses, weave. Worked out in the shader, so it costs no pictures. */
export function surface(s: { vertexShader: string; fragmentShader: string }, local = false): void {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vSp, vSn; varying float vSk;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vSk = aE.y; ${local ? 'vSp = position; vSn = normal;' : 'vSp = (modelMatrix * vec4(position, 1.0)).xyz; vSn = mat3(modelMatrix) * normal;'}`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vSp, vSn; varying float vSk; float sH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float sN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
    float sLine(float x, float w){ float f = abs(fract(x) - .5), a = fwidth(x); return smoothstep(.5 - w - a, .5 - w + a, f) * clamp(w * 3.0 / max(a, 1e-4), 0.0, 1.0); }
    /* x: height for the bump, y: shade, z: shine */ vec3 sSurf(vec3 p, vec3 n, float k){ vec3 a = abs(n); vec2 q = a.y > max(a.x, a.z) ? p.xz : vec2(a.x > a.z ? p.z : p.x, p.y); float big = sN(q * .35) * .6 + sN(q * 1.3) * .4;
      if (k < .5) { float f = sN(q * 9.0) * .5 + sN(q * 23.0) * .5; float run = a.y < .5 ? smoothstep(.55, 1.0, sN(vec2(q.x * 5.0, q.y * .35))) : 0.0; return vec3(f * .010, .90 + .14 * big + .04 * f - .10 * run, .12); }
      if (k < 1.5) { float r = floor(q.y * 4.5), g = sN(vec2(q.x * 2.2 + r * 7.3, q.y * 38.0)) * .6 + sN(vec2(q.x * 6.0, q.y * 90.0)) * .4, l = sLine(q.y * 4.5, .035); return vec3(g * .012 - l * .03, (.72 + .34 * g + .16 * (sH(vec2(r, 3.0)) - .5)) * (1.0 - .45 * l), .08); }
      if (k < 2.5) { vec2 t = q / vec2(2.4, 1.6); float l = max(sLine(t.x, .006), sLine(t.y, .009)); vec2 c = abs(fract(t) - .5) * vec2(2.4, 1.6); vec2 rv = vec2(min(1.2 - c.x, .8 - c.y), 0.0); float along = 1.2 - c.x < .8 - c.y ? q.y : q.x; float rr = length(vec2(rv.x - .07, (fract(along * 5.0) - .5) * .2)); float riv = smoothstep(.022, .012, rr); float st = sN(vec2(q.x * 7.0, q.y * .5)); return vec3(riv * .008 - l * .02, .84 + .14 * big + .10 * st - .35 * l + .10 * riv, .75); }
      if (k < 3.5) { float r = floor(q.y / .55); vec2 t = vec2(q.x / 1.15 + sH(vec2(r, 1.0)), q.y / .55); vec2 e = min(fract(t), 1.0 - fract(t)) * vec2(1.15, .55); float m = smoothstep(.012, .05, min(e.x, e.y) + (sN(q * 11.0) - .5) * .03), f = sN(q * 6.0) * .6 + sN(q * 19.0) * .4; return vec3(m * .035 + f * .025, mix(.50, .84 + .30 * (sH(floor(t)) - .5), m) * (.76 + .42 * f), .05); }
      if (k < 4.5) { float w = sin(q.x * 160.0) * sin(q.y * 160.0), f = sN(q * vec2(3.0, 1.2)); return vec3(f * .05, .86 + .20 * f + .03 * w, .05); }
      float r = floor(q.y / .24); vec2 t = vec2(q.x / .3 + mod(r, 2.0) * .5, q.y / .24); float u = fract(t.x); return vec3(sin(u * 3.1416) * .03 + fract(t.y) * .02, .72 + .30 * sin(u * 3.1416) + .18 * (sH(floor(t)) - .5), .16); }
    vec3 sBump(vec3 vp, vec3 n, float h, float k){ vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float d = dot(sx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * n - g * k); } vec3 sS = vec3(0.0, 1.0, .1); float sF = 0.0;`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n sF = exp(-length(vViewPosition) / 60.0); sS = sSurf(vSp, normalize(vSn), vSk); diffuseColor.rgb *= mix(1.0, sS.y, .25 + .75 * sF);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (sF > .12) normal = sBump(-vViewPosition, normal, sS.x, sF * 1.3);')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(.95, .34, sS.z * sF + sS.z * .3 * (1.0 - sF)); if (vSk > 4.5 && vSk < 5.5) roughnessFactor = .7;');
}
export class Shape {
  private g: THREE.BufferGeometry[] = []; private base = new THREE.Matrix4(); private hard: Float32Array[] = []; private kind = -1; private ghost = false;
  /** what the next pieces are made of, for the surface: PAINT, WOOD, METAL, STONE, CLOTH, TILE; without it the colour decides */ as(k: number): this { this.kind = k; return this; }
  /** the next pieces are only for show: you pass through them */ soft(on = true): this { this.ghost = on; return this; }
  /** any placing at all, not just turned on the spot */ on(m: THREE.Matrix4): this { this.base.copy(m); return this; }
  at(x: number, y: number, z: number, ry = 0, s = 1): this { this.base.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s)); return this; }
  add(geo: THREE.BufferGeometry, col: C, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, glow = 0, sway = 0): this {
    let g = geo.index ? geo.toNonIndexed() : geo; g = g.clone(); g.deleteAttribute('uv'); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); g.applyMatrix4(this.base);
    { g.computeBoundingBox(); const b = g.boundingBox!, d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].sort((p, q) => p - q); if (!this.ghost && d[2]! > .42 && d[1]! > .1) this.hard.push(new Float32Array(g.attributes.position!.array)); } const P = g.attributes.position!, N = g.attributes.normal!, n = P.count, c = new Float32Array(n * 3), e = new Float32Array(n * 2), p = new THREE.Vector3(), q = new THREE.Vector3(), f = typeof col === 'string' ? new THREE.Color(col) : null;
    for (let i = 0; i < n; i++) { const k = f ?? (col as Exclude<C, string>)(p.fromBufferAttribute(P, i), q.fromBufferAttribute(N, i)); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; e[i * 2] = glow; e[i * 2 + 1] = sway || (this.kind >= 0 ? this.kind : guess(k)); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 2)); this.g.push(g); return this;
  }
  box(w: number, h: number, d: number, col: C, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, glow = 0): this { return this.add(new THREE.BoxGeometry(w, h, d), col, x, y + h / 2, z, rx, ry, rz, glow); }
  cyl(a: number, b: number, h: number, col: C, x = 0, y = 0, z = 0, seg = 12, rx = 0, ry = 0, rz = 0, glow = 0): this { return this.add(new THREE.CylinderGeometry(a, b, h, seg), col, x, y + h / 2, z, rx, ry, rz, glow); }
  ball(r: number, col: C, x = 0, y = 0, z = 0, d = 2, glow = 0): this { return this.add(new THREE.IcosahedronGeometry(r, d), col, x, y, z, 0, 0, 0, glow); }
  /** a beam between two points */
  bar(a: number[], b: number[], r: number, col: C, seg = 6): this { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q), m = A.add(B).multiplyScalar(.5); return this.add(new THREE.CylinderGeometry(r, r, L, seg), col, m.x, m.y, m.z, e.x, e.y, e.z); }
  get empty(): boolean { return !this.g.length; }
  done(): THREE.BufferGeometry { const g = mergeGeometries(this.g.map(x => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'color', 'aE'].includes(k)) x.deleteAttribute(k); return x; })); this.g = []; const n = this.hard.reduce((a, h) => a + h.length, 0), all = new Float32Array(n); let o = 0; for (const h of this.hard) { all.set(h, o); o += h.length; } g.userData.solid = all; this.hard = []; g.computeBoundingSphere(); return g; }
}
/** a lumpy ball with soft normals: leaves, bushes, boulders */
export function blob(r: number, detail: number, lump: number, seed: number, flat = 1): THREE.BufferGeometry { const g = new THREE.IcosahedronGeometry(r, detail), P = g.attributes.position!, N = g.attributes.normal!, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const k = 1 + lump * (Math.sin(v.x * 5 + seed) * Math.sin(v.y * 6 + seed * 2) + .6 * Math.sin(v.z * 9 + seed * 3) * Math.sin(v.x * 8 - seed)); P.setXYZ(i, v.x * r * k, v.y * r * k * flat, v.z * r * k); N.setXYZ(i, v.x, v.y, v.z); } return g; }
