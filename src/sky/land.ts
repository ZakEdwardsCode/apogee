/** The islands. One height function, baked to a grid once at the start; everything else (feet, trees, houses, sea) asks this file. */
export const SIZE = 10240, N = 2048, CELL = SIZE / N, HALF = SIZE / 2;
export type Kind = 'green' | 'volcano' | 'mesa' | 'snow' | 'flat' | 'stack' | 'jungle' | 'ring';
export interface Isle { id: string; name: string; x: number; z: number; r: number; h: number; kind: Kind }
/** x east, z south: the game opens looking north (-z) from the cliff at home */
export const ISLES: Isle[] = [
  { id: 'home', name: 'Pelican Key', x: 0, z: 160, r: 430, h: 74, kind: 'green' },
  { id: 'harbour', name: 'Bea’s Harbour', x: 980, z: -760, r: 400, h: 86, kind: 'green' },
  { id: 'light', name: 'Moss’s Light', x: -640, z: -760, r: 125, h: 62, kind: 'stack' },
  { id: 'volcano', name: 'The Smoking Mountain', x: -260, z: -2700, r: 1080, h: 640, kind: 'volcano' },
  { id: 'mesa', name: 'Copper Flats', x: 2850, z: 250, r: 860, h: 270, kind: 'mesa' },
  { id: 'snow', name: 'Sefa’s Peak', x: -2950, z: -1250, r: 1180, h: 940, kind: 'snow' },
  { id: 'rex', name: 'Sterling Point', x: 2500, z: -3050, r: 640, h: 14, kind: 'flat' },
  { id: 'jungle', name: 'The Green Deep', x: -1750, z: 1250, r: 720, h: 190, kind: 'jungle' },
  { id: 'ring', name: 'The Ring', x: 950, z: 1850, r: 520, h: 16, kind: 'ring' },
  { id: 'n1', name: 'The Needles', x: 1750, z: -1900, r: 78, h: 230, kind: 'stack' }, { id: 'n2', name: 'The Needles', x: 1910, z: -1810, r: 56, h: 165, kind: 'stack' }, { id: 'n3', name: 'The Needles', x: 1650, z: -1760, r: 48, h: 120, kind: 'stack' },
  { id: 'n4', name: 'The Needles', x: 1860, z: -2060, r: 64, h: 280, kind: 'stack' }, { id: 'n5', name: 'The Needles', x: 2040, z: -1950, r: 40, h: 96, kind: 'stack' }, { id: 'n6', name: 'The Needles', x: 1590, z: -2010, r: 52, h: 185, kind: 'stack' },
];
{ let s = 77; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647; // small ones in between, so there is nearly always somewhere to come down
  for (let i = 0, made = 0; made < 30 && i < 900; i++) { const x = (r() - .5) * 8600, z = (r() - .5) * 8600, R = 45 + r() * 95; if (ISLES.some(q => Math.hypot(q.x - x, q.z - z) < q.r * 1.15 + R * 1.5 + 60)) continue; ISLES.push({ id: `s${made}`, name: '', x, z, r: R, h: 10 + r() * 34, kind: r() < .3 ? 'stack' : 'green' }); made++; } }
export const isle = (id: string): Isle => ISLES.find(i => i.id === id)!;
/** levelled ground for things that are built: x, z, flat radius, blend, height (or whatever the middle is) */
export interface Pad { x: number; z: number; r: number; soft: number; y?: number }
export const PADS: Pad[] = [
  { x: 0, z: -60, r: 15, soft: 26 }, { x: 34, z: 30, r: 22, soft: 30 }, { x: 980, z: -424, r: 22, soft: 34, y: 6 }, { x: -640, z: -760, r: 20, soft: 14 }, { x: 2500, z: -3050, r: 330, soft: 90, y: 9 },
  { x: 2790, z: 60, r: 34, soft: 40 }, { x: -2380, z: -900, r: 30, soft: 60 }, { x: -1690, z: 1130, r: 26, soft: 40 }, { x: 1790, z: -1905, r: 5, soft: 5 }, { x: -20, z: -2090, r: 20, soft: 40 }, { x: -2691, z: -1674, r: 13, soft: 20, y: 958 },
];
const ss = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export { ss, mix };
function hash(x: number, y: number): number { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise(x: number, y: number): number { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); const p = hash(X, Y), q = hash(X + 1, Y), r = hash(X, Y + 1), s = hash(X + 1, Y + 1); return p + (q - p) * u + (r - p + (p - q - r + s) * u) * v; }
export function fbm(x: number, y: number, o: number): number { let a = .5, s = 0, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); n += a; const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2 + 7.3; x = t + 3.1; a *= .5; } return s / n; }
const ridge = (x: number, y: number, o: number): number => { let a = .55, s = 0, n = 0, w = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(noise(x, y) * 2 - 1); v *= v; s += a * v * w; n += a; w = Math.min(1, v * 1.4); x = x * 2.07 + 11; y = y * 2.07 + 5; a *= .5; } return s / n; };

/** what covers the ground: r dry red, g ash or snow, b woodland, a sheltered (0 dark .. 1 open) */
export const cover = { red: 0, high: 0, wood: 0 };
export function raw(x: number, z: number): number {
  const sea = -34 + 10 * noise(x * .002, z * .002); let H = sea; cover.red = cover.high = cover.wood = 0;
  for (const q of ISLES) {
    const dx = x - q.x, dz = z - q.z, d0 = Math.sqrt(dx * dx + dz * dz); if (d0 > q.r * 1.5) continue;
    const stack = q.kind === 'stack', f = stack ? .02 : .0042, wob = (fbm(x * f + q.x, z * f, 3) - .5) * (stack ? .55 : .85), e = 1 - d0 / q.r + wob; let h: number;
    const shelf = mix(sea, 2.6, ss(-.34, .035, e)), rough = fbm(x * .011, z * .011, 4), wood = ss(.42, .62, fbm(x * .0065 + 9, z * .0065 + q.r, 3));
    switch (q.kind) {
      case 'stack': { h = mix(sea, q.h * (.93 + .1 * rough), ss(.05, .3, e + (rough - .5) * .12)) + (e > .3 ? (rough - .5) * 5 : 0); break; }
      case 'volcano': { const R = d0 / q.r, cone = Math.pow(Math.max(0, 1 - R * 1.02), 1.45), g = ridge(Math.atan2(dz, dx) * 3.2 + 9, R * 2.2, 4); h = shelf + q.h * cone * (.72 + .42 * g) + rough * 34 * ss(0, .2, e); const rim = q.h * .69; if (R < .19) h = mix(rim - 150, Math.max(h, rim), ss(.085, .175, R + (rough - .5) * .02)); break; }
      case 'mesa': { const t = Math.max(0, e - .06), n = fbm(x * .0042 + 3, z * .0042, 4), u = ss(.0, .75, t) * (.55 + .9 * n), st = 4.2, k = u * st, fl = Math.floor(k), step = (fl + ss(.62, .95, k - fl)) / st; const canyon = ss(.03, .075, Math.abs(noise(x * .0026 + 40, z * .0026 + 7) - .5)); h = shelf + q.h * step * mix(.12, 1, canyon) + rough * 7 * ss(0, .1, t); break; }
      case 'snow': { const u = ss(.02, 1.02, e), g = ridge(x * .0021 + 2, z * .0021 + 8, 5); h = shelf + q.h * Math.pow(u, 1.55) * (.46 + .78 * g) + rough * 26 * ss(.02, .2, e); break; }
      case 'flat': { h = shelf + 6.4 * ss(.03, .13, e); break; }
      case 'ring': { const R = d0 / q.r, w = Math.exp(-Math.pow((R - .74 + wob * .3) / .13, 2)), gap = ss(.2, .42, Math.abs(Math.atan2(dz, dx) - .5)); h = mix(sea + 20 * ss(1, .6, R), 4 + q.h * rough, w * gap); break; }
      case 'jungle': { const n = fbm(x * .0046, z * .0046, 4), cut = ss(.012, .075, Math.abs(noise(x * .0021 + 3.4, z * .0021 + 8.8) - .5)); h = shelf + (q.h * Math.pow(ss(.03, .8, e), 1.2) * (.45 + .95 * n)) * mix(.1, 1, cut) + rough * 9 * ss(0, .1, e); break; }
      default: { const cliff = ss(.07, .14, e) * q.h * (.24 + .3 * noise(x * .006 + q.r, z * .006)), side = noise(x * .0035 + 50, z * .0035 + q.r); h = shelf + cliff * ss(.42, .6, side) + q.h * Math.pow(ss(.03, .95, e), 1.35) * (.4 + .9 * rough); }
    }
    if (h > H) { H = h; cover.red = q.kind === 'mesa' ? 1 : 0; cover.high = q.kind === 'snow' ? ss(330, 520, h + rough * 170) : q.kind === 'volcano' ? ss(230, 400, h + rough * 130) : 0; cover.wood = q.kind === 'jungle' ? ss(.1, .4, wood + .45) : q.kind === 'mesa' ? wood * .16 : q.kind === 'flat' ? wood * ss(.34, .2, e) : q.kind === 'stack' ? wood * ss(.34, .5, e) : wood; }
  }
  return H;
}
/** 6 m squares with a stream in them, so nothing grows there */
export const WET = new Set<number>(), wetKey = (x: number, z: number): number => Math.floor((x + HALF) / 6) * 8192 + Math.floor((z + HALF) / 6);
/** metres; and beside each height, how craggy it is there (0 where things are built) */
export const H = new Float32Array(N * N), ROCK = new Float32Array(N * N), COVER = new Uint8Array(N * N * 4), /** x, y, z of the slope, and how gullied by water */ NORMAL = new Uint8Array(N * N * 4);
/** the highest and lowest ground in each block, for what can be skipped */
export const BLOCK = 16, NB = N / BLOCK, LO = new Float32Array(NB * NB), HI = new Float32Array(NB * NB);
/** the small shapes the grid is too wide to hold: a square of crags and a square of soft lumps that repeat. The same numbers move the ground on screen and under your feet. */
export const DN = 512, DS = 230, DETAIL = new Float32Array(DN * DN * 2), CRAG = 3.1, LUMP = .34;
function tile(x: number, y: number, n: number, o: number, sharp: boolean): number { let a = .5, s = 0, w = 0, k = 1; for (let i = 0; i < o; i++) { const X = Math.floor(x), Y = Math.floor(y), u0 = x - X, v0 = y - Y, u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0), p = (a2: number, b2: number): number => hash(((a2 % n) + n) % n + i * 977, ((b2 % n) + n) % n + 31 * i), q = p(X, Y), r = p(X + 1, Y), t = p(X, Y + 1), z = p(X + 1, Y + 1); let g = q + (r - q) * u + (t - q + (q - r - t + z) * u) * v; if (sharp) { g = 1 - Math.abs(g * 2 - 1); g = g * g * k; k = Math.min(1, g * 1.7 + .25); } s += a * g; w += a; x *= 2; y *= 2; n *= 2; a *= sharp ? .54 : .5; } return s / w; }

/** the shapes made by tools/world/bake_islands.mjs, unpacked */
export async function bake(file: Response, tick?: (k: number) => Promise<void>): Promise<void> {
  const Q = N * N, d = new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); await tick?.(.4); if (d.length !== Q * 8) throw new Error('the islands did not arrive whole');
  const P = new Uint16Array(Q); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const z = d[k]! | d[Q + k]! << 8, v = (z >> 1) ^ -(z & 1), g = i && j ? P[k - 1]! + P[k - N]! - P[k - N - 1]! : i ? P[k - 1]! : j ? P[k - N]! : 0; P[k] = g + v; H[k] = P[k]! / 50 - 60; }
  for (let c = 0; c < 4; c++) { let v = 0; const o = Q * (2 + c); for (let k = 0; k < Q; k++) COVER[k * 4 + c] = v = (v + d[o + k]!) & 255; } { let v = 0, w = 0; for (let k = 0; k < Q; k++) { v = (v + d[Q * 6 + k]!) & 255; w = (w + d[Q * 7 + k]!) & 255; ROCK[k] = v / 255; NORMAL[k * 4 + 3] = w; } } await tick?.(.7);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { if (H[k]! < -30) { NORMAL[k * 4] = NORMAL[k * 4 + 2] = 128; NORMAL[k * 4 + 1] = 255; continue; } const nx = (H[i ? k - 1 : k]! - H[i < N - 1 ? k + 1 : k]!) / (2 * CELL), nz = (H[j ? k - N : k]! - H[j < N - 1 ? k + N : k]!) / (2 * CELL), q = 1 / Math.sqrt(1 + nx * nx + nz * nz); NORMAL[k * 4] = (nx * q * .5 + .5) * 255; NORMAL[k * 4 + 1] = (q * .5 + .5) * 255; NORMAL[k * 4 + 2] = (nz * q * .5 + .5) * 255; } await tick?.(.85);
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) { const x = i / DN, y = j / DN, k = (j * DN + i) * 2; DETAIL[k] = (tile(x * 16, y * 16, 16, 5, true) - .42) * 1.5; DETAIL[k + 1] = (tile(x * 40, y * 40, 40, 3, false) - .5) * 2; }
  for (let b = 0; b < NB; b++) for (let a = 0; a < NB; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= BLOCK; j++) for (let i = 0; i <= BLOCK; i++) { const k = Math.min(N - 1, b * BLOCK + j) * N + Math.min(N - 1, a * BLOCK + i), h = H[k]!, r = ROCK[k]! * CRAG; if (h - r < lo) lo = h - r; if (h + r > hi) hi = h + r; } LO[b * NB + a] = lo; HI[b * NB + a] = hi; }
}
/** the ground, exactly as it is drawn */
export function ground(x: number, z: number): number {
  const u = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL)), v = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i, h = (H[k]! * (1 - a) + H[k + 1]! * a) * (1 - b) + (H[k + N]! * (1 - a) + H[k + N + 1]! * a) * b, r = (ROCK[k]! * (1 - a) + ROCK[k + 1]! * a) * (1 - b) + (ROCK[k + N]! * (1 - a) + ROCK[k + N + 1]! * a) * b; if (r < .002) return h;
  const U = x / DS * DN, V = z / DS * DN, I = Math.floor(U), J = Math.floor(V), A = U - I, B = V - J, M = DN - 1, p = ((J & M) * DN + (I & M)) * 2, q = ((J & M) * DN + ((I + 1) & M)) * 2, s = (((J + 1) & M) * DN + (I & M)) * 2, t = (((J + 1) & M) * DN + ((I + 1) & M)) * 2, f = (c: number): number => (DETAIL[p + c]! * (1 - A) + DETAIL[q + c]! * A) * (1 - B) + (DETAIL[s + c]! * (1 - A) + DETAIL[t + c]! * A) * B; return h + f(0) * r * CRAG + f(1) * Math.min(1, r * 16) * LUMP;
}
/** the same sum for the graphics card */
export const HEIGHT = /* glsl */ `uniform highp sampler2D tH, tD; vec2 hRaw(vec2 p){ vec2 u = clamp((p + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)}, vec2(0.0), vec2(${N - 2}.0)); ivec2 i = ivec2(floor(u)); vec2 f = u - vec2(i); return mix(mix(texelFetch(tH, i, 0).rg, texelFetch(tH, i + ivec2(1,0), 0).rg, f.x), mix(texelFetch(tH, i + ivec2(0,1), 0).rg, texelFetch(tH, i + ivec2(1,1), 0).rg, f.x), f.y); }
  float hAt(vec2 p, float k){ vec2 h = hRaw(p); if (h.y * k < .002) return h.x; vec2 u = p * ${(DN / DS).toFixed(6)}; ivec2 i = ivec2(floor(u)), m = ivec2(${DN - 1}); vec2 f = u - vec2(i); vec2 d = mix(mix(texelFetch(tD, i & m, 0).rg, texelFetch(tD, (i + ivec2(1,0)) & m, 0).rg, f.x), mix(texelFetch(tD, (i + ivec2(0,1)) & m, 0).rg, texelFetch(tD, (i + ivec2(1,1)) & m, 0).rg, f.x), f.y); return h.x + k * (d.x * h.y * ${CRAG.toFixed(2)} + d.y * min(1.0, h.y * 16.0) * ${LUMP.toFixed(2)}); }`;
export function slope(x: number, z: number): { x: number; z: number; up: number } { const nx = (ground(x - 3, z) - ground(x + 3, z)) / 6, nz = (ground(x, z - 3) - ground(x, z + 3)) / 6, q = 1 / Math.hypot(1, nx, nz); return { x: nx * q, z: nz * q, up: q }; }
export function coverAt(x: number, z: number): { red: number; high: number; wood: number } { const i = Math.min(N - 1, Math.max(0, Math.round((x + HALF) / CELL))), j = Math.min(N - 1, Math.max(0, Math.round((z + HALF) / CELL))), k = (j * N + i) * 4; return { red: COVER[k]! / 255, high: COVER[k + 1]! / 255, wood: COVER[k + 2]! / 255 }; }
/** which named place is this */
export function placeAt(x: number, z: number): Isle | null { let best: Isle | null = null, d = 1; for (const q of ISLES) { if (!q.name) continue; const e = Math.hypot(x - q.x, z - q.z) / (q.r * 1.05); if (e < d) { d = e; best = q; } } return best; }
