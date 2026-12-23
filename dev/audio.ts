/** Listening bench for people, and a measuring bench for machines: window.__measure(name) renders offline and returns numbers. */
import { audio, handling, music, siren, AudioCore } from '../src/audio';
import { buffers } from '../src/audio/dsp';
import type { FlightEventType } from '../src/core/types';

const box = document.getElementById('b')!;
const btn = (t: string, f: () => void): void => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { audio.unlock(); setTimeout(f, 30); }; box.append(b); };
const head = (t: string): void => { const h = document.createElement('h3'); h.textContent = t; box.append(h); };
head('UI'); for (const s of ['tap', 'hover', 'slide', 'open', 'close', 'success', 'error', 'star', 'snap'] as const) btn(s, () => audio.ui(s));
head('Feet and hands'); for (const s of ['grass', 'sand', 'rock', 'metal', 'dust'] as const) btn(s, () => { for (let i = 0; i < 4; i++) setTimeout(() => audio.footstep(s), i * 480); }); for (const s of ['pickup', 'putdown', 'railPlant', 'railClank', 'slideOn', 'latch', 'swing'] as const) btn(s, () => handling(s));
head('Countdown'); btn('3 2 1 0', () => { [3, 2, 1, 0].forEach((n, i) => setTimeout(() => audio.countdown(n), i * 1000)); }); btn('siren on', () => siren(true)); btn('siren off', () => siren(false));
head('Places'); for (const s of ['coast', 'desert', 'alpine', 'moon', 'mars', 'workshop', null] as const) btn(String(s), () => audio.ambience(s, 5));
head('Music'); for (const s of ['title', 'workshop', 'field', 'flight', 'results', 'logbook', 'none'] as const) btn(s, () => music(s));
head('Flight'); let fly = 0;
for (const [n, off] of [['launch, watching from 80 m', 80], ['launch, on board', 1]] as const) btn(n, () => { clearInterval(fly); const t0 = performance.now(); let boom = false, burn = false; audio.event(ev('ignition'), off); fly = window.setInterval(() => { const t = (performance.now() - t0) / 1000, s = flight(t, off); audio.engine(s); if (s.mach > 1 && !boom) { boom = true; audio.event(ev('mach1'), s.distance); } if (t > 5 && !burn) { burn = true; audio.event(ev('separation'), s.distance); } if (t > 16) { clearInterval(fly); audio.engine(null); } }, 16); });
for (const e of ['ignition', 'mach1', 'separation', 'main', 'drogue', 'chuteFail', 'flutter', 'motorBurst', 'breakup', 'touchdown', 'impact'] as FlightEventType[]) btn(e, () => audio.event(ev(e), 60));
function ev(type: FlightEventType) { return { type, t: 0, altitude: 0, speed: 0, bodyId: 0, text: '' }; }
function flight(t: number, off: number) { const burn = 5, a = 90, v = t < burn ? a * t : Math.max(0, 450 - 14 * (t - burn)), y = t < burn ? a * t * t / 2 : 1125 + 450 * (t - burn) - 7 * (t - burn) ** 2; return { throttle: t < burn ? 1 : 0, thrust: t < burn ? 1500 : 0, distance: off < 5 ? off : Math.hypot(off, y), airDensity: 1.225 * Math.exp(-y / 8500), speed: v, mach: v / 335 }; }

/* ---------- offline measurement ---------- */
type Act = [number, (c: AudioCore) => void]; type Loop = (c: AudioCore, t: number) => void;
const S: Record<string, { sec: number; acts?: Act[]; every?: Loop }> = {};
for (const s of ['tap', 'hover', 'slide', 'open', 'close', 'success', 'error', 'star', 'snap'] as const) S['ui.' + s] = { sec: 1.6, acts: [[.1, (c) => c.ui(s)]] };
for (const s of ['grass', 'sand', 'rock', 'metal', 'dust'] as const) S['step.' + s] = { sec: .8, acts: [[.1, (c) => c.footstep(s)]] };
for (const s of ['pickup', 'putdown', 'railPlant', 'railClank', 'slideOn', 'latch', 'swing'] as const) S['hand.' + s] = { sec: 1.8, acts: [[.1, (c) => c.handling(s)]] };
for (const n of [10, 2, 0]) S['count.' + n] = { sec: 1.6, acts: [[.1, (c) => c.countdown(n)]] };
S['siren'] = { sec: 5, acts: [[.1, (c) => c.siren(true)], [3.5, (c) => c.siren(false)]] };
for (const p of ['coast', 'desert', 'alpine', 'moon', 'mars', 'workshop'] as const) S['amb.' + p] = { sec: 24, acts: [[0, (c) => c.place(p, p === 'moon' ? 0 : 5)]] };
for (const m of ['title', 'workshop', 'field', 'flight', 'results', 'logbook'] as const) S['music.' + m] = { sec: 24, acts: [[0, (c) => c.music(m)]] };
for (const e of ['ignition', 'mach1', 'separation', 'drogue', 'main', 'chuteFail', 'flutter', 'breakup', 'motorBurst', 'touchdown', 'impact'] as FlightEventType[]) S['ev.' + e] = { sec: 6, acts: [[.1, (c) => c.event(ev(e), 50)]] };
S['ev.motorBurst@2km'] = { sec: 12, acts: [[.1, (c) => c.event(ev('motorBurst'), 2000)]] };
const steady = (o: Partial<ReturnType<typeof flight>>) => (c: AudioCore) => c.engine({ throttle: 1, thrust: 200, distance: 20, airDensity: 1.225, speed: 0, mach: 0, ...o });
S['eng.small@15m'] = { sec: 4, every: steady({ thrust: 30, distance: 15 }) }; S['eng.mid@15m'] = { sec: 4, every: steady({ thrust: 600, distance: 15 }) }; S['eng.big@15m'] = { sec: 4, every: steady({ thrust: 60000, distance: 15 }) };
S['eng.big@1km'] = { sec: 8, every: steady({ thrust: 60000, distance: 1000 }) }; S['eng.big@4km'] = { sec: 18, every: steady({ thrust: 60000, distance: 3600 }) };
S['eng.vacuum.far'] = { sec: 4, every: steady({ airDensity: 0, distance: 200 }) }; S['eng.vacuum.onboard'] = { sec: 4, every: steady({ airDensity: 0, distance: 1 }) }; S['eng.moonpad@30m'] = { sec: 4, every: steady({ airDensity: 0, distance: 30 }) };
S['fly.watch'] = { sec: 16, every: (c, t) => c.engine(t < 15 ? flight(t, 80) : null), acts: [[2 / 1 * 1.87, (c) => c.event(ev('mach1'), 640)], [5, (c) => c.event(ev('separation'), 1100)]] };
S['fly.cut'] = { sec: 8, every: (c, t) => { const f = flight(t, 10); c.engine({ ...f, distance: t < 3 ? 12 : 1200 }); } };
S['everything'] = { sec: 10, acts: [[0, (c) => { c.volume(1, 1); c.place('coast', 14); c.music('results'); }], [1, (c) => c.event(ev('ignition'), 5)], [3, (c) => c.event(ev('motorBurst'), 5)], [3.02, (c) => { c.ui('success'); c.event(ev('impact'), 5); c.event(ev('mach1'), 5); c.countdown(0); }]], every: (c, t) => { if (t > 1) c.engine({ throttle: 1, thrust: 3e5, distance: 4, airDensity: 1.225, speed: 200, mach: .6 }); } };
S['silence'] = { sec: 2 };

async function render(name: string): Promise<AudioBuffer> {
  const s = S[name], sr = 44100, ctx = new OfflineAudioContext(2, Math.ceil(s.sec * sr), sr), core = new AudioCore(ctx, 7);
  const times = new Map<number, (() => void)[]>(), q = (t: number): number => Math.max(0, Math.round(t * sr / 128)) * 128 / sr, at = (t: number, f: () => void): void => { const k = q(t); (times.get(k) ?? times.set(k, []).get(k)!).push(f); };
  for (const [t, f] of s.acts ?? []) at(t, () => f(core));
  for (let t = 0; t < s.sec - .02; t += .12) at(t, () => core.tick());
  if (s.every) for (let t = 0; t < s.sec - .02; t += 1 / 40) at(t, () => s.every!(core, t));
  for (const [t, fs] of times) { if (t === 0) { fs.forEach((f) => f()); continue; } void ctx.suspend(t).then(() => { fs.forEach((f) => f()); void ctx.resume(); }); }
  return ctx.startRendering();
}
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
}
const dB = (x: number): number => Math.round(200 * Math.log10(Math.max(x, 1e-7))) / 10;
function stats(b: AudioBuffer) {
  const L = b.getChannelData(0), R = b.getChannelData(1), n = L.length, sr = b.sampleRate; let peak = 0, e = 0, m = 0, bad = 0, step = 0, first = -1;
  for (let i = 0; i < n; i++) { const l = L[i], r = R[i]; if (!Number.isFinite(l) || !Number.isFinite(r)) { bad++; continue; } const a = Math.max(Math.abs(l), Math.abs(r)); peak = Math.max(peak, a); if (first < 0 && a > .003) first = i / sr; e += (l * l + r * r) / 2; m += (l + r) / 2; if (i) step = Math.max(step, Math.abs(l - L[i - 1])); }
  const N = 4096, bands = [[20, 80], [80, 250], [250, 800], [800, 2500], [2500, 7000], [7000, 18000]], en = bands.map(() => 0); let tot = 0, cen = 0;
  for (let o = 0; o + N <= n; o += N) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[o + i] + R[o + i]) / 2 * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let k = 1; k < N / 2; k++) { const f = k * sr / N, p = re[k] ** 2 + im[k] ** 2; tot += p; cen += p * f; bands.forEach(([a, c], j) => { if (f >= a && f < c) en[j] += p; }); } }
  const env: number[] = []; const w = Math.floor(sr / 2); for (let o = 0; o + w <= n; o += w) { let s = 0; for (let i = 0; i < w; i++) s += L[o + i] ** 2; env.push(Math.round(dB(Math.sqrt(s / w)))); }
  return { peak: dB(peak), rms: dB(Math.sqrt(e / n)), dc: +(m / n).toExponential(1), bad, step: +step.toFixed(2), first: +first.toFixed(2), centroid: Math.round(cen / Math.max(tot, 1e-20)), bands: en.map((x) => Math.round(100 * x / Math.max(tot, 1e-20))), env: env.slice(0, 40) };
}
declare global { interface Window { __ready: boolean; __names: string[]; __measure(n: string): Promise<unknown>; __png(n: string): Promise<string> } }
window.__names = Object.keys(S); window.__measure = async (n) => { const t = performance.now(), b = await render(n); return { ms: Math.round(performance.now() - t), ...stats(b) }; };
/** spectrogram + waveform, to look at a sound */
window.__png = async (n) => {
  const b = await render(n), L = b.getChannelData(0), W = 900, H = 220, c = document.createElement('canvas'); c.width = W; c.height = H + 80; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H + 80); const im = g.createImageData(W, H), N = 2048;
  for (let x = 0; x < W; x++) { const o = Math.floor(x / W * (L.length - N)), re = new Float64Array(N), ii = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = L[o + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, ii); for (let y = 0; y < H; y++) { const f = 30 * Math.pow(600, 1 - y / H), k = Math.min(N / 2 - 1, f * N / b.sampleRate), k0 = Math.floor(k), p = 10 * Math.log10(re[k0] ** 2 + ii[k0] ** 2 + 1e-9), v = Math.max(0, Math.min(1, (p + 40) / 80)), q = (y * W + x) * 4; im.data[q] = 255 * Math.min(1, v * 1.8); im.data[q + 1] = 255 * Math.max(0, v * 1.8 - .7); im.data[q + 2] = 255 * Math.max(.15, Math.min(1, v < .5 ? v * 1.4 : 1.4 - v * 1.4)); im.data[q + 3] = 255; } }
  g.putImageData(im, 0, 0); g.fillStyle = '#14213d'; for (let x = 0; x < W; x++) { let m = 0; const a = Math.floor(x / W * L.length), e = Math.floor((x + 1) / W * L.length); for (let i = a; i < e; i++) m = Math.max(m, Math.abs(L[i])); g.fillRect(x, H + 40 - m * 38, 1, Math.max(1, m * 76)); }
  return c.toDataURL();
};
void buffers; window.__ready = true;
