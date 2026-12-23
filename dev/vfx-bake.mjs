// Bakes the smoke atlas: 16 raymarched cauliflower puffs with light transmittance from six directions.
// puff_a.webp = light from +x, +y, +z (towards viewer); puff_b.webp = from -x, -y and opacity.
// Run: node dev/vfx-bake.mjs
import sharp from 'sharp';
const N = 192, Z = 112, G = 4;
let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const V = 96;
function worley(cells) {
  const p = new Float32Array(cells ** 3 * 3).map(() => rnd()), out = new Float32Array(V ** 3), k = cells / V;
  for (let z = 0; z < V; z++) for (let y = 0; y < V; y++) for (let x = 0; x < V; x++) {
    const X = x * k, Y = y * k, Q = z * k, cx = X | 0, cy = Y | 0, cz = Q | 0; let d = 9;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
      const i = cx + a, j = cy + b, l = cz + c, q = ((((l + cells) % cells) * cells + ((j + cells) % cells)) * cells + ((i + cells) % cells)) * 3;
      const e = (i + p[q] - X) ** 2 + (j + p[q + 1] - Y) ** 2 + (l + p[q + 2] - Q) ** 2; if (e < d) d = e;
    }
    out[(z * V + y) * V + x] = 1 - Math.min(1, Math.sqrt(d));
  }
  return out;
}
const oct = [worley(4), worley(8), worley(16), worley(32)], vol = new Float32Array(V ** 3);
for (let i = 0; i < vol.length; i++) vol[i] = (oct[0][i] + oct[1][i] * 0.55 + oct[2][i] * 0.3 + oct[3][i] * 0.16) / 2.01;
const S = (x, y, z) => { const f = (v) => { v -= Math.floor(v); return v * V; }; x = f(x); y = f(y); z = f(z); const a = x | 0, b = y | 0, c = z | 0, u = x - a, v = y - b, w = z - c, A = (a + 1) % V, B = (b + 1) % V, C = (c + 1) % V;
  const g = (i, j, k) => vol[(k * V + j) * V + i], m = (p, q, t) => p + (q - p) * t;
  return m(m(m(g(a, b, c), g(A, b, c), u), m(g(a, B, c), g(A, B, c), u), v), m(m(g(a, b, C), g(A, b, C), u), m(g(a, B, C), g(A, B, C), u), v), w); };
const W = N * G, A = Buffer.alloc(W * W * 3), B = Buffer.alloc(W * W * 3), D = new Float32Array(N * N * Z);
const dirs = [new Float32Array(N * N * Z), new Float32Array(N * N * Z), new Float32Array(N * N * Z), new Float32Array(N * N * Z), new Float32Array(N * N * Z)];
for (let f = 0; f < G * G; f++) {
  const blobs = [[0, 0, 0, 0.5]]; for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, h = rnd() * 2 - 1, r = 0.2 + rnd() * 0.2; blobs.push([Math.cos(a) * Math.sqrt(1 - h * h) * r, h * r, Math.sin(a) * Math.sqrt(1 - h * h) * r, 0.24 + rnd() * 0.2]); }
  const ox = rnd(), oy = rnd(), oz = rnd(), sc = 0.42;
  for (let z = 0; z < Z; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = (x + 0.5) / N * 2 - 1, Y = 1 - (y + 0.5) / N * 2, Q = ((z + 0.5) / Z * 2 - 1) * 0.8; let d = -9;
    for (const b of blobs) d = Math.max(d, 1 - Math.hypot(X - b[0], Y - b[1], Q - b[2]) / b[3]);
    const i = (z * N + y) * N + x; if (d < -0.75) { D[i] = 0; continue; }
    const n = S(X * sc + ox, Y * sc + oy, Q * sc + oz);
    const e = d * 0.95 + (n - 0.5) * 1.9; const lim = Math.max(0, 1 - Math.max(Math.abs(X), Math.abs(Y)) ** 6);
    D[i] = Math.max(0, Math.min(1, e * 1.7)) * lim * lim;
  }
  // optical depth towards each light, softened a touch so the light looks scattered
  const kx = 10.5 / N, at = (x, y, z) => (z * N + y) * N + x;
  const sweep = (out, n1, n2, n3, idx) => { for (let a = 0; a < n1; a++) for (let b = 0; b < n2; b++) { let t = 0; for (let c = 0; c < n3; c++) { const i = idx(a, b, c); t += D[i] * 0.5; out[i] = t; t += D[i] * 0.5; } } };
  sweep(dirs[0], Z, N, N, (a, b, c) => at(N - 1 - c, b, a)); sweep(dirs[1], Z, N, N, (a, b, c) => at(b, c, a)); sweep(dirs[2], N, N, Z, (a, b, c) => at(b, a, Z - 1 - c));
  sweep(dirs[3], Z, N, N, (a, b, c) => at(c, b, a)); sweep(dirs[4], Z, N, N, (a, b, c) => at(b, N - 1 - c, a));
  const sz = (0.8 * 2 / Z) / (2 / N);
  const px = (f % G) * N, py = ((f / G) | 0) * N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let T = 1; const L = [0, 0, 0, 0, 0];
    for (let z = Z - 1; z >= 0; z--) { const i = at(x, y, z), d = D[i]; if (d < 1e-4) continue; const a = 1 - Math.exp(-d * kx * 1.15 * sz);
      for (let q = 0; q < 5; q++) { const o = dirs[q][i] * kx * (q === 2 ? sz : 1); L[q] += T * a * (0.62 * Math.exp(-o * 1.5) + 0.38 * Math.exp(-o * 0.28)); } T *= 1 - a; }
    const al = 1 - T, o = ((py + y) * W + px + x) * 3, n = al > 1e-3 ? 1 / al : 0, c = (v) => Math.max(0, Math.min(255, Math.round(v * n * 255 / 0.98)));
    A[o] = c(L[0]); A[o + 1] = c(L[1]); A[o + 2] = c(L[2]); B[o] = c(L[3]); B[o + 1] = c(L[4]); B[o + 2] = Math.round(al * 255);
  }
  // bleed colour outwards so mip-mapping never picks up black
  for (let pass = 0; pass < 24; pass++) { const at2 = (x, y) => ((py + y) * W + px + x) * 3, todo = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = at2(x, y); if (A[o] + A[o + 1] + A[o + 2]) continue; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const p = at2(X, Y); if (A[p] + A[p + 1] + A[p + 2]) { todo.push([o, p]); break; } } } for (const [o, p] of todo) { A[o] = A[p]; A[o + 1] = A[p + 1]; A[o + 2] = A[p + 2]; B[o] = B[p]; B[o + 1] = B[p + 1]; } }
}
for (const [n, b] of [['puff_a', A], ['puff_b', B]]) { const r = await sharp(b, { raw: { width: W, height: W, channels: 3 } }).webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(new URL(`../public/assets/vfx/${n}.webp`, import.meta.url).pathname); console.log(n, r.size); }
