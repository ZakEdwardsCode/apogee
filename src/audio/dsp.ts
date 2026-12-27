/** Small building blocks: noise, impulse responses, envelopes. Everything is made here, nothing is downloaded. */
export type Ctx = BaseAudioContext;

/** Deterministic random numbers, so the offline checks measure the same sound every time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface Buffers { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer; crackle: AudioBuffer; room: AudioBuffer; valley: AudioBuffer }

const cache = new Map<number, Buffers>();
/** made while the game is still loading, so the first press of a button does not stop the picture */
export function readyBuffers(): void { try { const c = new AudioContext(), rate = c.sampleRate; void c.close(); buffers(new OfflineAudioContext(1, 1, rate)); } catch { /* it will be made when it is needed */ } }

/** Removes DC, crossfades the ends so the loop has no seam, and scales to a known RMS. */
function polish(d: Float32Array, n: number, rms: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(n), x = d.length - n;
  for (let i = 0; i < n; i++) out[i] = d[i];
  for (let i = 0; i < x; i++) { const a = i / x; out[i] = d[i] * Math.sqrt(a) + d[n + i] * Math.sqrt(1 - a); }
  let m = 0, e = 0;
  for (let i = 0; i < n; i++) m += out[i];
  m /= n;
  for (let i = 0; i < n; i++) { out[i] -= m; e += out[i] * out[i]; }
  const k = rms / Math.sqrt(e / n);
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}

export function buffers(ctx: Ctx): Buffers {
  const hit = cache.get(ctx.sampleRate); if (hit) return hit;
  const sr = ctx.sampleRate, r = rng(20260);
  const make = (sec: number, rms: number, gen: () => number): AudioBuffer => {
    const n = Math.floor(sec * sr), x = Math.floor(.25 * sr), raw = new Float32Array(n + x);
    for (let i = 0; i < raw.length; i++) raw[i] = gen();
    const b = ctx.createBuffer(1, n, sr); b.copyToChannel(polish(raw, n, rms), 0); return b;
  };
  const white = make(3.1, .25, () => r() * 2 - 1);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;
  const pink = make(5.3, .25, () => {
    const w = r() * 2 - 1;
    b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852;
    b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898;
    return b0 + b1 + b2 + b3 + b4 + b5 + w * .5362;
  });
  let br = 0;
  const brown = make(7.7, .25, () => { br = br * .9985 + (r() * 2 - 1) * .04; return br; });
  // Crackle: a loud jet throws out sudden pressure rises followed by slow falls. The lopsided shape is what
  // the ear hears as "tearing cloth", so each grain is a near-vertical step with a longer, shallower tail.
  let level = 0, target = 0, rise = 0, burst = 0;
  const crackle = make(9.1, .2, () => {
    if (r() < 1.2 / sr) burst = 1;
    burst *= 1 - 5 / sr;
    if (r() < (260 + 1500 * burst) / sr) { target = Math.pow(r(), 3.2) * (1 + burst); rise = 3 + r() * 4; }
    if (rise > 0) { level += (target - level) * .6; rise--; } else level *= 1 - 1500 / sr;
    return level;
  });
  const b = { white, pink, brown, crackle, room: impulse(ctx, .9, 4.2, 5200, 1, 11), valley: impulse(ctx, 4.2, 1.5, 1500, .35, 12, [.42, .95, 1.55, 2.3]) };
  cache.set(ctx.sampleRate, b); return b;
}

/** Synthetic reverb. `slaps` adds discrete late echoes, such as hills answering back. */
function impulse(ctx: Ctx, sec: number, decay: number, lp: number, gain: number, seed: number, slaps: number[] = []): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 31 + c), d = new Float32Array(n); let y = 0, e = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n; let a = Math.pow(1 - t, decay) * Math.exp(-3 * t);
      for (const s of slaps) { const u = i / sr - s * (1 + c * .035); if (u > 0) a += .9 * Math.exp(-u * 7) * Math.exp(-s * .7) * Math.min(1, u * 40); }
      const cut = 1 - Math.exp(-2 * Math.PI * lp * (1 - .75 * t) / sr);
      y += ((r() * 2 - 1) - y) * cut; d[i] = y * a * Math.min(1, i / (sr * .002)); e += d[i] * d[i];
    }
    const k = gain / Math.sqrt(e);
    for (let i = 0; i < n; i++) d[i] *= k;
    b.copyToChannel(d, c);
  }
  return b;
}

export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function gain(ctx: Ctx, v: number, to?: AudioNode): GainNode { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
export function filter(ctx: Ctx, type: BiquadFilterType, f: number, q: number, to?: AudioNode): BiquadFilterNode {
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, ctx.sampleRate * .45); b.Q.value = q; if (to) b.connect(to); return b;
}
export function pan(ctx: Ctx, p: number, to: AudioNode): StereoPannerNode { const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(to); return n; }

export function loop(ctx: Ctx, buf: AudioBuffer, to: AudioNode, rate = 1, at = 0): AudioBufferSourceNode {
  const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(at, (at * 7.31) % buf.duration); return s;
}

/** Percussive envelope that always starts and ends at zero, so nothing clicks. */
export function hit(ctx: Ctx, t: number, peak: number, attack: number, decay: number, to: AudioNode): GainNode {
  const g = ctx.createGain(), p = g.gain;
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + attack); p.setTargetAtTime(0, t + attack, decay / 4); p.setValueAtTime(0, t + attack + decay * 2.2);
  g.connect(to); return g;
}

export function tone(ctx: Ctx, t: number, f: number, o: { type?: OscillatorType; to?: number; glide?: number; peak: number; attack?: number; decay: number; detune?: number }, out: AudioNode): void {
  const a = o.attack ?? .002, end = t + a + o.decay * 2.2, s = ctx.createOscillator();
  s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(f, t); s.detune.value = o.detune ?? 0;
  if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? o.decay));
  s.connect(hit(ctx, t, o.peak, a, o.decay, out)); s.start(t); s.stop(end);
}

export function burst(ctx: Ctx, t: number, buf: AudioBuffer, o: { peak: number; attack?: number; decay: number; type?: BiquadFilterType; f?: number; to?: number; glide?: number; q?: number; rate?: number; seed?: number }, out: AudioNode): void {
  const a = o.attack ?? .002, end = t + a + o.decay * 2.2, s = ctx.createBufferSource();
  s.buffer = buf; s.loop = true; s.playbackRate.value = o.rate ?? 1;
  let dst: AudioNode = hit(ctx, t, o.peak, a, o.decay, out);
  if (o.f) {
    const b = filter(ctx, o.type ?? 'lowpass', o.f, o.q ?? .7, dst);
    if (o.to) { b.frequency.setValueAtTime(o.f, t); b.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? o.decay)); }
    dst = b;
  }
  s.connect(dst); s.start(t, ((o.seed ?? t * 13.7) % 1) * buf.duration); s.stop(end);
}

/** wooden bar: a fundamental, the bar's 4th harmonic and a little mallet noise */
export function mallet(ctx: Ctx, t: number, f: number, peak: number, decay: number, out: AudioNode, bright = 1): void {
  tone(ctx, t, f, { peak, attack: .003, decay }, out);
  tone(ctx, t, f * 3.93, { peak: peak * .28 * bright, attack: .001, decay: decay * .22 }, out);
  tone(ctx, t, f * 9.4, { peak: peak * .07 * bright, attack: .001, decay: decay * .08 }, out);
  burst(ctx, t, buffers(ctx).white, { peak: peak * .16 * bright, attack: .0008, decay: .012, type: 'bandpass', f: 2400, q: .8 }, out);
}
