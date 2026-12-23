import { buffers, burst, filter, gain, mallet, pan, tone, type Ctx } from './dsp';

export type Mood = 'title' | 'workshop' | 'field' | 'flight' | 'results' | 'logbook' | 'none';

interface Style { bpm: number; prog: number[][]; density: number; pad: number; bass: number; pluck: 'kalimba' | 'nylon' | 'bell'; shaker: number; level: number; octave: number }
// chords as semitones above D: root for the bass, then pad notes. Everything sits over the D major pentatonic.
const I = [0, 12, 16, 19, 26], IV = [-7, 9, 12, 17, 19], V = [-5, 7, 14, 19, 21], vi = [-3, 9, 12, 16, 19], ii = [2, 9, 14, 17, 21], I3 = [4, 12, 16, 19, 24];
const STYLES: Record<Exclude<Mood, 'none'>, Style> = {
  title: { bpm: 80, prog: [I, IV, vi, V, I, ii, IV, V], density: .5, pad: 1, bass: .8, pluck: 'kalimba', shaker: 0, level: 1, octave: 0 },
  workshop: { bpm: 94, prog: [I, I, IV, IV, vi, V, IV, I3], density: .62, pad: .5, bass: .9, pluck: 'nylon', shaker: .5, level: .85, octave: 0 },
  field: { bpm: 66, prog: [I, IV, I, vi, IV, ii], density: .24, pad: .8, bass: .35, pluck: 'kalimba', shaker: 0, level: .6, octave: 0 },
  flight: { bpm: 100, prog: [vi, IV, I, V], density: .16, pad: .9, bass: .5, pluck: 'bell', shaker: 0, level: .5, octave: 0 },
  results: { bpm: 88, prog: [IV, V, I3, vi, IV, V, I, I], density: .58, pad: .8, bass: .8, pluck: 'bell', shaker: .25, level: .85, octave: 12 },
  logbook: { bpm: 72, prog: [I, vi, IV, I3], density: .36, pad: .8, bass: .5, pluck: 'nylon', shaker: 0, level: .7, octave: 0 },
};
const PENTA = [0, 2, 4, 7, 9], D3 = 146.832;
const hz = (semi: number): number => D3 * Math.pow(2, semi / 12);
const degree = (d: number): number => PENTA[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5);

/** Slow generative tune: a short motif is written, repeated, nudged, and replaced every few bars. */
export class Music {
  private readonly out: GainNode; private readonly dry: GainNode; private readonly padBus: BiquadFilterNode; private readonly echoIn: GainNode;
  private step = 0; private at: number; private motif: (number | null)[] = []; private pos = 7; private dead = false; private readonly st: Style; private readonly lfo: OscillatorNode;

  constructor(private readonly ctx: Ctx, readonly mood: Exclude<Mood, 'none'>, dst: AudioNode, room: AudioNode, private readonly rnd: () => number) {
    this.st = STYLES[mood]; const t = ctx.currentTime, beat = 60 / this.st.bpm; this.at = t + .35;
    this.out = gain(ctx, 0, dst); this.out.gain.setTargetAtTime(this.st.level, t, 1.1);
    this.dry = gain(ctx, 1, this.out); this.dry.connect(gain(ctx, .22, room));
    // dotted-eighth echo that darkens as it repeats
    this.echoIn = gain(ctx, .3); const d = ctx.createDelay(2), fb = gain(ctx, .36), lp = filter(ctx, 'lowpass', 2300, .5); d.delayTime.value = beat * .75; this.echoIn.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.out);
    this.padBus = filter(ctx, 'lowpass', 900, .4, this.dry); this.lfo = ctx.createOscillator(); this.lfo.frequency.value = .045; const g = ctx.createGain(); g.gain.value = 320; this.lfo.connect(g); g.connect(this.padBus.frequency); this.lfo.start(t);
    this.write();
  }

  /** eight eighth-notes, moving mostly by step, landing on something */
  private write(): void {
    const r = this.rnd; let p = 5 + Math.floor(r() * 5);
    this.motif = Array.from({ length: 8 }, (_, i): number | null => {
      const strong = i % 2 === 0, play = r() < this.st.density * (strong ? 1.25 : .75);
      const jump = r(); p += jump < .4 ? 1 : jump < .8 ? -1 : jump < .9 ? 2 : -2; p = Math.max(3, Math.min(12, p)); return play ? p : null;
    });
    if (this.motif.filter((x) => x !== null).length === 0) this.motif = [p, null, null, p + 1, null, null, null, null];
  }

  private pluck(t: number, semi: number, v: number, p: number): void {
    const c = this.ctx, f = hz(semi + this.st.octave), to = pan(c, p, this.dry); const wet = pan(c, -p, this.echoIn);
    for (const [n, k] of [[to, 1], [wet, .6]] as [AudioNode, number][]) {
      if (this.st.pluck === 'kalimba') mallet(c, t, f, .11 * v * k, .75, n, .8);
      else if (this.st.pluck === 'bell') { tone(c, t, f, { peak: .085 * v * k, attack: .004, decay: 1.3 }, n); tone(c, t, f * 2.002, { peak: .04 * v * k, decay: .8 }, n); tone(c, t, f * 5.4, { peak: .008 * v * k, decay: .18 }, n); }
      else { const l = filter(c, 'lowpass', 2600, .6, n); l.frequency.setValueAtTime(2600 + 1400 * v, t); l.frequency.exponentialRampToValueAtTime(520, t + .3); tone(c, t, f, { type: 'triangle', peak: .15 * v * k, attack: .003, decay: .5 }, l); tone(c, t, f * 1.003, { type: 'sawtooth', peak: .035 * v * k, attack: .002, decay: .28 }, l); burst(c, t, buffers(c).pink, { peak: .05 * v * k, decay: .012, type: 'bandpass', f: 1800, q: 1 }, n); }
    }
  }

  tick(now: number, ahead: number): void {
    if (this.dead) return; const c = this.ctx, S = this.st, eighth = 30 / S.bpm, r = this.rnd;
    if (this.at < now - .3) this.at = now + .1;
    while (this.at < now + ahead) {
      const i = this.step % 8, bar = Math.floor(this.step / 8), ch = S.prog[bar % S.prog.length], swing = i % 2 ? eighth * (S.pluck === 'nylon' ? .16 : .05) : 0, t = this.at + swing;
      if (i === 0) {
        const len = eighth * 8;
        for (let k = 1; k < ch.length; k++) for (const det of [-5, 6]) {
          const o = c.createOscillator(), g = gain(c, 0, pan(c, (k % 2 ? -.35 : .35) * (det > 0 ? 1 : .5), this.padBus)); o.type = k > 2 ? 'triangle' : 'sawtooth'; o.frequency.value = hz(ch[k]); o.detune.value = det + (r() - .5) * 3;
          const p = S.pad * (k > 2 ? .032 : .013); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p, t + len * .4); g.gain.setTargetAtTime(0, t + len * .8, len * .18); o.connect(g); o.start(t); o.stop(t + len * 1.9);
        }
        if (bar % 4 === 0 && bar > 0 && r() < .75) this.write(); else if (bar % 2 === 0 && bar > 0) { const j = Math.floor(r() * 8), m = this.motif[j]; this.motif[j] = m === null ? this.pos : (r() < .3 ? null : m + (r() < .5 ? 1 : -1)); }
      }
      if (i === 0 || (i === 5 && S.bass > .6 && bar % 2 === 1)) { const f = hz(ch[0] - 12 + (ch[0] < -4 ? 12 : 0)); tone(c, t, f, { peak: .16 * S.bass, attack: .012, decay: 1.1 }, this.dry); tone(c, t, f * 2, { peak: .045 * S.bass, attack: .01, decay: .6 }, this.dry); }
      const m = this.motif[i]; if (m !== null && !(bar % 8 === 7 && i > 3)) { this.pos = m; this.pluck(t + r() * .008, degree(m) + 12, (i % 4 === 0 ? 1 : .72) * (.85 + r() * .3), (m - 7) * .07); }
      if (S.pluck === 'nylon' && (i === 3 || i === 6) && r() < .6) this.pluck(t, ch[2 + Math.floor(r() * 3)], .42, .3);
      if (S.shaker && bar >= 2) burst(c, t, buffers(c).white, { peak: .022 * S.shaker * (i % 2 ? 1 : .55), attack: .012, decay: .035, type: 'highpass', f: 6500 }, pan(c, .25, this.out));
      this.step++; this.at += eighth;
    }
  }

  stop(): void {
    if (this.dead) return; this.dead = true; const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, .6); this.lfo.stop(t + 4); this.lfo.onended = () => { this.out.disconnect(); this.echoIn.disconnect(); };
  }
}
