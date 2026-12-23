/** Procedural textures shared by every rocket. Built once, lazily. */
import * as THREE from 'three';

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let noise: THREE.DataTexture | null = null;
/** R: soft fbm, G: fine grain, B: blotches, A: second fbm. Tileable. */
export function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const S = 256, data = new Uint8Array(S * S * 4), rnd = mulberry(7);
  const lat = (n: number) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd(); return g; };
  const layer = (oct: number[], amp: number[]) => {
    const out = new Float32Array(S * S);
    oct.forEach((n, o) => {
      const g = lat(n), k = n / S;
      for (let y = 0; y < S; y++) {
        const fy = y * k, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % n) * n, b = ((y0 + 1) % n) * n;
        for (let x = 0; x < S; x++) {
          const fx = x * k, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c = x0 % n, d = (x0 + 1) % n;
          out[y * S + x] += amp[o] * ((g[a + c] * (1 - sx) + g[a + d] * sx) * (1 - sy) + (g[b + c] * (1 - sx) + g[b + d] * sx) * sy);
        }
      }
    });
    const s = amp.reduce((p, q) => p + q, 0);
    for (let i = 0; i < out.length; i++) out[i] /= s;
    return out;
  };
  const R = layer([4, 8, 16, 32, 64], [1, 0.6, 0.35, 0.2, 0.12]);
  const G = layer([64, 128], [0.5, 1]);
  const B = layer([8, 32], [1, 0.3]);
  const A = layer([4, 8, 16, 32, 64], [1, 0.6, 0.35, 0.2, 0.12]);
  const st = (v: number, k: number) => Math.max(0, Math.min(255, ((v - 0.5) * k + 0.5) * 255));
  for (let i = 0; i < S * S; i++) { data[i * 4] = st(R[i], 1.9); data[i * 4 + 1] = st(G[i], 1.3); data[i * 4 + 2] = st(B[i], 1.6); data[i * 4 + 3] = st(A[i], 1.9); }
  noise = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true; noise.anisotropy = 8; noise.needsUpdate = true;
  return noise;
}

const FONT = `'Rubik Variable', Rubik, 'Helvetica Neue', Arial, sans-serif`;
function finishCanvas(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export interface Decal { texture: THREE.CanvasTexture; aspect: number }
/** R = lettering, G = outline halo. */
export function drawDecal(text: string, reuse?: Decal): Decal {
  const W = 2048, H = 256;
  const c = (reuse?.texture.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  if (c.width !== W) { c.width = W; c.height = H; }
  const g = c.getContext('2d')!;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const s = text.slice(0, 24).toUpperCase();
  let px = 214;
  g.font = `900 italic ${px}px ${FONT}`; g.letterSpacing = '6px';
  let w = g.measureText(s).width;
  if (w > W - 90) { px *= (W - 90) / w; g.font = `900 italic ${px}px ${FONT}`; w = g.measureText(s).width; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = '#0f0'; g.fillStyle = '#0f0'; g.lineWidth = px * 0.13; g.strokeText(s, W / 2, H / 2 + px * 0.04); g.fillText(s, W / 2, H / 2 + px * 0.04);
  g.fillStyle = '#f00'; g.fillText(s, W / 2, H / 2 + px * 0.04);
  if (reuse) { reuse.texture.needsUpdate = true; reuse.aspect = (w + 60) / W; return reuse; }
  return { texture: finishCanvas(c), aspect: (w + 60) / W };
}

let marks: THREE.CanvasTexture | null = null;
/** Four small technical decals stacked in one atlas (each row 1024x256). */
export function marksTexture(): THREE.CanvasTexture {
  if (marks) return marks;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d')!;
  const draw = () => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const T = (s: string, x: number, y: number, px: number, w = 600) => { g.font = `${w} ${px}px ${FONT}`; g.letterSpacing = '3px'; g.fillText(s, x, y); };
    // row 0: serial plate
    g.lineWidth = 6; g.strokeRect(10, 10, 1004, 236); g.fillRect(10, 10, 210, 236);
    g.fillStyle = '#000'; T('AP', 44, 160, 110, 900); g.fillStyle = '#fff';
    T('APOGEE FLIGHT WORKS', 250, 84, 56, 800); T('SER NO 0417   MFG LOT 7C', 250, 150, 44, 500); T('LIFT HERE ONLY', 250, 216, 44, 500);
    // row 1: no step + arrows
    g.lineWidth = 9; g.beginPath(); g.arc(128, 384, 86, 0, 7); g.stroke(); g.beginPath(); g.moveTo(68, 324); g.lineTo(188, 444); g.stroke();
    T('NO STEP', 250, 372, 96, 900); T('FIN FILLET 48 H CURE', 250, 452, 48, 500);
    // row 2: up arrow with hatching
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(20 + i * 44, 740); g.lineTo(42 + i * 44, 740); g.lineTo(92 + i * 44, 540); g.lineTo(70 + i * 44, 540); g.fill(); }
    T('ARM SWITCH', 520, 628, 66, 800); T('PULL PIN LAST', 520, 700, 48, 500);
    // row 3: ruler
    g.fillRect(10, 1000, 1004, 5);
    for (let i = 0; i <= 50; i++) { const h = i % 10 === 0 ? 110 : i % 5 === 0 ? 74 : 42; g.fillRect(12 + i * 20, 1000 - h, 4, h); if (i % 10 === 0 && i < 50) T(String(i), 22 + i * 20, 880, 40, 600); }
  };
  draw();
  marks = finishCanvas(c);
  if (typeof document !== 'undefined' && document.fonts) {
    void document.fonts.load(`900 40px 'Rubik Variable'`).then(() => { draw(); marks!.needsUpdate = true; }).catch(() => undefined);
  }
  return marks;
}

let pcb: THREE.CanvasTexture | null = null;
export function pcbTexture(): THREE.CanvasTexture {
  if (pcb) return pcb;
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d')!, r = mulberry(3);
  g.fillStyle = '#0b5d3b'; g.fillRect(0, 0, 256, 512);
  g.strokeStyle = '#168a58'; g.lineWidth = 3;
  for (let i = 0; i < 60; i++) { let x = (r() * 32 | 0) * 8, y = (r() * 64 | 0) * 8; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { if (r() > 0.5) x += (r() * 12 - 6 | 0) * 8; else y += (r() * 16 - 8 | 0) * 8; g.lineTo(x, y); } g.stroke(); g.fillStyle = '#d9b65a'; g.fillRect(x - 3, y - 3, 7, 7); }
  g.fillStyle = '#e8f4ee'; g.font = `700 20px ${FONT}`; g.fillText('ALT-3  REV C', 60, 500);
  for (let i = 0; i < 26; i++) { g.fillStyle = r() > 0.5 ? '#caa36a' : '#1b1b1f'; g.fillRect(r() * 236, r() * 470, 10 + r() * 10, 6 + r() * 6); }
  pcb = finishCanvas(c); pcb.colorSpace = THREE.SRGBColorSpace;
  return pcb;
}

let cg: THREE.CanvasTexture | null = null, cp: THREE.CanvasTexture | null = null;
export function markerTexture(kind: 'cg' | 'cp'): THREE.CanvasTexture {
  if (kind === 'cg' && cg) return cg;
  if (kind === 'cp' && cp) return cp;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.translate(128, 128);
  const disc = (r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  disc(122, 'rgba(20,33,61,0.22)');
  if (kind === 'cg') {
    disc(114, '#ffffff'); disc(100, '#14213d');
    g.fillStyle = '#fff';
    for (const a of [0, Math.PI]) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 90, a, a + Math.PI / 2); g.fill(); }
  } else { disc(114, '#ffffff'); disc(100, '#e5162f'); disc(66, '#ffffff'); disc(34, '#e5162f'); }
  const t = finishCanvas(c); t.colorSpace = THREE.SRGBColorSpace;
  if (kind === 'cg') cg = t; else cp = t;
  return t;
}
