/** Off-thread terrain work: decodes the baked heights, builds normals, ambient occlusion, the fine detail tile and sun shadows. */
/// <reference lib="webworker" />
import type { SiteId } from '@/core/types';
export const N = 1024, DN = 512, DTILE = 64;
export interface Meta { n: number; half: number[]; min: number[]; step: number[]; scatter: Record<string, number[]> }

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v: number): number {
  f32[0] = v; const x = u32[0]!, s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return e < -10 ? s : s | (((x & 0x7fffff) | 0x800000) >> (14 - e));
  return e >= 31 ? s | 0x7bff : s | (e << 10) | ((x & 0x7fffff) >> 13);
}
async function gunzip(b: ArrayBuffer): Promise<Uint8Array> {
  const h = new Uint8Array(b, 0, 2); if (h[0] !== 0x1f || h[1] !== 0x8b) return new Uint8Array(b);   // a server may already have unzipped it
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
let H: Float32Array, meta: Meta, ao: Uint8Array;

function normals(): Uint16Array {
  const out = new Uint16Array(N * N * 5 * 2);
  for (let l = 0; l < 5; l++) {
    const o = l * N * N, k = 1 / (4 * meta.half[l]! / N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const xa = x > 0 ? x - 1 : x, xb = x < N - 1 ? x + 1 : x, za = z > 0 ? z - 1 : z, zb = z < N - 1 ? z + 1 : z;
      const gx = (H[o + z * N + xb]! - H[o + z * N + xa]!) * k, gz = (H[o + zb * N + x]! - H[o + za * N + x]!) * k, i = 1 / Math.sqrt(1 + gx * gx + gz * gz), q = (o + z * N + x) * 2;
      out[q] = half(-gx * i); out[q + 1] = half(-gz * i);
    }
  }
  return out;
}
/** Broad ambient occlusion: how far a point sits below its blurred surroundings, at three sizes. */
function occlusion(): Uint8Array {
  const out = new Uint8Array(N * N * 5), a = new Float32Array(N * N), b = new Float32Array(N * N), acc = new Float32Array(N * N);
  for (let l = 0; l < 5; l++) {
    const o = l * N * N, dx = 2 * meta.half[l]! / N; acc.fill(0);
    for (const r of [2, 7, 22]) {
      const w = 2 * r + 1;
      for (let z = 0; z < N; z++) { let s = 0; for (let x = -r; x <= r; x++) s += H[o + z * N + Math.max(0, x)]!; for (let x = 0; x < N; x++) { a[z * N + x] = s / w; s += H[o + z * N + Math.min(N - 1, x + r + 1)]! - H[o + z * N + Math.max(0, x - r)]!; } }
      for (let x = 0; x < N; x++) { let s = 0; for (let z = -r; z <= r; z++) s += a[Math.max(0, z) * N + x]!; for (let z = 0; z < N; z++) { b[z * N + x] = s / w; s += a[Math.min(N - 1, z + r + 1) * N + x]! - a[Math.max(0, z - r) * N + x]!; } }
      const k = 1 / (r * dx * .42); for (let i = 0; i < N * N; i++) acc[i] = acc[i]! + Math.max(-.4, Math.min(1, (b[i]! - H[o + i]!) * k)) * .55;
    }
    for (let i = 0; i < N * N; i++) out[o + i] = Math.max(0, Math.min(255, 255 * (1 - .75 * Math.max(0, acc[i]!))));
  }
  return out;
}
/**
 * Sweeps each level away from the sun carrying the height of the shadow surface, coarse to fine so a far mountain still
 * shades the near ground. R = soft visibility at the ground, G = sqrt(height of shadow above ground / 400), B = AO.
 */
function shadows(sun: [number, number, number]): Uint8Array {
  const out = new Uint8Array(N * N * 5 * 4), S = new Float32Array(N * N), D = new Float32Array(N * N); let pS = new Float32Array(0), pD = pS;
  const hl = Math.hypot(sun[0], sun[2]) || 1e-4, tan = sun[1] / hl, up = sun[1] > .02;
  const ux = sun[0] / hl, uz = sun[2] / hl, xm = Math.abs(ux) > Math.abs(uz), step = 1 / Math.max(Math.abs(ux), Math.abs(uz));
  for (let l = 4; l >= 0; l--) {
    const o = l * N * N, dx = 2 * meta.half[l]! / N, run = step * dx, drop = run * tan, mj = Math.sign(xm ? ux : uz), mn = (xm ? uz : ux) * step;
    const k = l < 4 ? meta.half[l]! / meta.half[l + 1]! : 1;
    const seed = (x: number, z: number): [number, number] => { if (l === 4) return [-1e9, 0]; const X = Math.min(N - 1, Math.max(0, Math.round(((x + .5) / N * 2 - 1) * k * N / 2 + N / 2 - .5))), Z = Math.min(N - 1, Math.max(0, Math.round(((z + .5) / N * 2 - 1) * k * N / 2 + N / 2 - .5))); return [pS[Z * N + X]!, pD[Z * N + X]!]; };
    for (let a = 0; a < N; a++) {
      const i = mj > 0 ? N - 1 - a : a, pi = i + mj;
      for (let j = 0; j < N; j++) {
        const x = xm ? i : j, z = xm ? j : i, q = z * N + x, h = H[o + q]!; let s: number, d: number;
        if (pi < 0 || pi >= N) [s, d] = seed(x, z);
        else {
          const jf = j + mn, j0 = Math.floor(jf), f = jf - j0;
          if (j0 < 0 || j0 + 1 >= N) [s, d] = seed(x, z);
          else { const q0 = xm ? j0 * N + pi : pi * N + j0, q1 = xm ? q0 + N : q0 + 1; s = S[q0]! * (1 - f) + S[q1]! * f - drop; d = (S[q0]! > S[q1]! ? D[q0]! : D[q1]!) + run; }
        }
        // soft edge: the sun is half a degree wide, widened a little so texels do not show
        const w = d * .006 + dx * .22 + .02, e = s - h; let v = up ? 1 - Math.max(0, Math.min(1, (e + w) / (2 * w))) : 0; if (d <= 0) v = up ? 1 : 0;
        if (h >= s) { S[q] = h; D[q] = 0; } else { S[q] = s; D[q] = d; }
        v = v * v * (3 - 2 * v); const p = (o + q) * 4; out[p] = v * 255; out[p + 1] = Math.sqrt(Math.max(0, Math.min(1, e / 400))) * 255; out[p + 2] = ao[o + q]!; out[p + 3] = 255;
      }
    }
    pS = S.slice(); pD = D.slice();
  }
  return out;
}
/** 64 m wrap-around tile of centimetre-scale relief: height, then slope */
function detail(site: SiteId): Uint16Array {
  const g = new Float32Array(DN * DN), P = new Uint8Array(512); let r = 7; const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) >>> 8) / 16777216; for (let i = 0; i < 256; i++) P[i] = P[i + 256] = rnd() * 256;
  const noise = (x: number, y: number, per: number, s: number) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const gr = (i: number, j: number) => { const a = P[(P[(((X + i) % per + per) % per + s) & 255]! + (((Y + j) % per + per) % per)) & 255]! * .02454; return Math.cos(a) * (fx - i) + Math.sin(a) * (fy - j); };
    return ((gr(0, 0) * (1 - u) + gr(1, 0) * u) * (1 - v) + (gr(0, 1) * (1 - u) + gr(1, 1) * u) * v) * 1.5;
  };
  const amp = { coast: [.05, .02, .008], desert: [.03, .018, .008], alpine: [.10, .04, .012], moon: [.05, .025, .010], mars: [.05, .03, .010] }[site];
  for (let z = 0; z < DN; z++) for (let x = 0; x < DN; x++) { const u = x / DN, v = z / DN; g[z * DN + x] = noise(u * 10, v * 10, 10, 3) * amp[0]! + noise(u * 28, v * 28, 28, 19) * amp[1]! + noise(u * 74, v * 74, 74, 47) * amp[2]!; }
  const pits = site === 'moon' ? 620 : 0;
  for (let i = 0; i < pits; i++) {
    const R = .32 * Math.pow(1 - rnd() * .985, -.55), cx = rnd() * DN, cz = rnd() * DN, D = R * .26 * (.4 + rnd() * .6), px = R / DTILE * DN, w = Math.ceil(px * 2.2);
    for (let dz = -w; dz <= w; dz++) for (let dx = -w; dx <= w; dx++) { const d = Math.hypot(dx - (cx % 1), dz - (cz % 1)) / px; if (d > 2.2) continue; const q = ((((cz | 0) + dz) % DN + DN) % DN) * DN + (((cx | 0) + dx) % DN + DN) % DN; g[q] = g[q]! + (d < 1 ? -D * (1 - d * d) + D * .22 * Math.max(0, (d - .5) / .5) ** 2 : D * .22 * Math.exp(-(d - 1) * 3.4)); }
  }
  const out = new Uint16Array(DN * DN * 4), k = DN / DTILE / 2;
  for (let z = 0; z < DN; z++) for (let x = 0; x < DN; x++) { const q = z * DN + x, m = DN - 1; out[q * 4] = half(g[q]!); out[q * 4 + 1] = half((g[z * DN + ((x + 1) & m)]! - g[z * DN + ((x - 1) & m)]!) * k); out[q * 4 + 2] = half((g[((z + 1) & m) * DN + x]! - g[((z - 1) & m) * DN + x]!) * k); out[q * 4 + 3] = half(1); }
  return out;
}
/** the console's own copy when it has one, else the website's */
let host = '', mine = new Set<string>();
async function get(url: string): Promise<Response> { const p = new URL(url).pathname; if (mine.has(p)) try { const r = await fetch(host + p); if (r.ok) return r; } catch { /* the website has it too */ } return fetch(url); }
async function pixels(url: string, w: number, h: number): Promise<Uint8ClampedArray> {
  const r = await get(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const bm = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(bm, 0, 0, w, h); bm.close(); return x.getImageData(0, 0, w, h).data;
}
self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data as { id: number; op: string; site: SiteId; base: string; sun: [number, number, number]; layers: string[]; size: number; here: { host: string; files: string[] } };
  host = m.here.host; if (mine.size !== m.here.files.length) mine = new Set(m.here.files);
  try {
    if (m.op === 'heights') {
      const dir = `${m.base}terrain/${m.site}/`; meta = await (await get(dir + 'meta.json')).json() as Meta; H = new Float32Array(N * N * 5);
      await Promise.all([0, 1, 2, 3, 4].map(async l => {
        const r = await get(`${dir}h${l}.bin`); if (!r.ok) throw new Error('heights ' + r.status); const b = await gunzip(await r.arrayBuffer()), n2 = N * N, q = new Int32Array(n2), mn = meta.min[l]!, st = meta.step[l]!, o = l * n2;
        for (let i = 0; i < n2; i++) { const zz = b[i]! | (b[n2 + i]! << 8), e = zz & 1 ? -((zz + 1) >> 1) : zz >> 1, x = i & (N - 1), p = i < N ? (x ? q[i - 1]! : 0) : x ? q[i - 1]! + q[i - N]! - q[i - N - 1]! : q[i - N]!; const v = (p + e) & 65535; q[i] = v; H[o + i] = v * st + mn; }
      }));
      ao = occlusion(); const nrm = normals(), det = detail(m.site), hc = H.slice();
      postMessage({ id: m.id, heights: hc, normals: nrm, detail: det, meta }, { transfer: [hc.buffer, nrm.buffer, det.buffer] });
    } else if (m.op === 'shadows') { const s = shadows(m.sun); postMessage({ id: m.id, data: s }, { transfer: [s.buffer] }); }
    else if (m.op === 'maps') {     // macro colour (sRGB) and splat weights, five levels each
      const c = new Uint8Array(N * N * 20), s = new Uint8Array(N * N * 20);
      await Promise.all([0, 1, 2, 3, 4].flatMap(l => [pixels(`${m.base}terrain/${m.site}/c${l}.webp`, N, N).then(d => c.set(d, l * N * N * 4)), pixels(`${m.base}terrain/${m.site}/s${l}.webp`, N, N).then(d => s.set(d, l * N * N * 4))]));
      postMessage({ id: m.id, colour: c, splat: s }, { transfer: [c.buffer, s.buffer] });
    } else if (m.op === 'layers') {  // four scanned grounds: colour, and nx|ny|rough|height unpacked from the grey 2x2 sheet
      const S = m.size, n = m.layers.length, c = new Uint8Array(S * S * 4 * n), d = new Uint8Array(S * S * 4 * n), mean: number[][] = [];
      await Promise.all(m.layers.map(async (id, i) => {
        const [a, b] = await Promise.all([pixels(`${m.base}tex/${id}_c.webp`, S, S), pixels(`${m.base}tex/${id}_d.webp`, S * 2, S * 2)]); const o = i * S * S * 4; c.set(a, o); const t = [0, 0, 0]; let hs = 0;
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = o + (y * S + x) * 4, p = (y * S * 2 + x) * 4, w = S * 2 * S * 4; d[q] = b[p]!; d[q + 1] = b[p + S * 4]!; d[q + 2] = b[p + w]!; d[q + 3] = b[p + w + S * 4]!; hs += d[q + 3]!; }
        let k = 0; for (let j = 0; j < S * S * 4; j += 52) { k++; for (let e = 0; e < 3; e++) t[e]! += Math.pow(a[j + e]! / 255, 2.2); } mean[i] = [...t.map(v => v / k), hs / (S * S * 255)];
      }));
      postMessage({ id: m.id, colour: c, data: d, mean }, { transfer: [c.buffer, d.buffer] });
    }
  } catch (e) { postMessage({ id: m.id, error: String(e) }); }
};
