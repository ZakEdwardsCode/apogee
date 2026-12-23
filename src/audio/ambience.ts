import type { SiteId } from '../core/types';
import { buffers, burst, clamp, filter, gain, loop, pan, tone, type Ctx } from './dsp';

export type Place = SiteId | 'workshop';

/** One place's soundscape. Beds are looping noise shaped by slow oscillators; creatures and bells are scheduled a little ahead. */
export class Ambience {
  private readonly out: GainNode; private readonly src: AudioScheduledSourceNode[] = [];
  private wind: { g: GainNode; f: BiquadFilterNode; base: number; k: number; f0: number } | null = null;
  private next: number[] = []; private dead = false;

  constructor(private readonly ctx: Ctx, readonly place: Place, dst: AudioNode, private readonly echo: AudioNode, private readonly rnd: () => number, windSpeed: number) {
    const t = ctx.currentTime; this.out = gain(ctx, 0, dst); this.out.gain.setTargetAtTime(1, t, .8);
    const b = buffers(ctx);
    switch (place) {
      case 'coast': this.waves(.5, 1); this.air(.05, .014, 420, windSpeed); break;
      case 'desert': this.air(.06, .016, 340, windSpeed); this.insects(.02, 5200); break;
      case 'alpine': this.air(.09, .017, 520, windSpeed); break;
      case 'mars': this.air(.05, .006, 880, windSpeed, 2.6); this.suit(.6); break;
      case 'moon': this.suit(1); break;
      case 'workshop': {
        const l = filter(ctx, 'lowpass', 190, .5, gain(ctx, .055, this.out)); this.src.push(loop(ctx, b.brown, l, .9, t)); this.waves(.16, .55); break;
      }
    }
    this.next = [t + 1.5 + rnd() * 2, t + 3 + rnd() * 4, t + 1];
    this.setWind(windSpeed);
  }

  private lfo(f: number, depth: number, to: AudioParam, phase = 0): void {
    const o = this.ctx.createOscillator(); o.frequency.value = f; const g = this.ctx.createGain(); g.gain.value = depth; o.connect(g); g.connect(to); o.start(this.ctx.currentTime + phase); this.src.push(o);
  }
  private air(base: number, k: number, f0: number, w: number, q = .7): void {
    const c = this.ctx, g = gain(c, base + k * w, this.out), f = filter(c, 'bandpass', f0, q, g); this.src.push(loop(c, buffers(c).pink, f, .8, c.currentTime));
    this.lfo(.083, f0 * .28, f.frequency); this.lfo(.21, f0 * .16, f.frequency, .7); this.lfo(.13, base * .55, g.gain, .3);
    const leaf = filter(c, 'highpass', 2600, .5, gain(c, base * .13, this.out)); this.src.push(loop(c, buffers(c).white, leaf, 1, c.currentTime)); this.wind = { g, f, base, k, f0 };
  }
  /** three overlapping swells, each with its own slow period, so the pattern never quite repeats */
  private waves(level: number, bright: number): void {
    const c = this.ctx, b = buffers(c);
    for (const [per, p, f, a] of [[7.3, -.4, 620, .5], [9.7, .35, 900, .42], [12.9, 0, 420, .55]]) {
      const pn = pan(c, p, this.out), g = gain(c, level * a * .22, pn), lp = filter(c, 'lowpass', f * bright, .4, g); this.src.push(loop(c, b.pink, lp, .85 + p * .2, c.currentTime));
      this.lfo(1 / per, level * a * .2, g.gain, per * .2); this.lfo(1 / per, f * bright * .55, lp.frequency, per * .32);
    }
  }
  private insects(level: number, f: number): void {
    const c = this.ctx, b = buffers(c);
    for (const [p, df, am, sw] of [[-.6, 0, 38, .11], [.5, 700, 47, .071]]) {
      const g = gain(c, level * .5, pan(c, p, this.out)), trem = gain(c, .5, g), bp = filter(c, 'bandpass', f + df, 9, trem); this.src.push(loop(c, b.white, bp, 1, c.currentTime)); this.lfo(am, .5, trem.gain); this.lfo(sw, level * .45, g.gain);
    }
  }
  private suit(level: number): void {
    const c = this.ctx, b = buffers(c), t = c.currentTime;
    this.src.push(loop(c, b.pink, filter(c, 'bandpass', 2300, .5, gain(c, .010 * level, this.out)), 1, t), loop(c, b.brown, filter(c, 'lowpass', 120, .7, gain(c, .05 * level, this.out)), .7, t));
  }

  setWind(w: number): void {
    if (!this.wind) return; const { g, f, base, k, f0 } = this.wind, t = this.ctx.currentTime;
    g.gain.setTargetAtTime(base + k * clamp(w, 0, 30), t, .8); f.frequency.setTargetAtTime(f0 * (1 + .035 * clamp(w, 0, 30)), t, .8);
  }

  /** schedules whatever is due before now + ahead */
  tick(now: number, ahead: number): void {
    if (this.dead) return; const c = this.ctx, r = this.rnd, h = now + ahead, N = this.next; for (let i = 0; i < 3; i++) if (N[i] < now - .5) N[i] = now + r();
    if ((this.place === 'coast' || this.place === 'workshop') && N[0] < h) { this.gull(N[0], this.place === 'coast' ? 1 : .22); N[0] += (this.place === 'coast' ? 5 : 14) + r() * 13; }
    if (this.place === 'alpine') {
      if (N[0] < h) { this.bird(N[0]); N[0] += 2.5 + r() * 6; }
      if (N[1] < h) { this.bells(N[1]); N[1] += 4 + r() * 7; }
    }
    if (this.place === 'desert' && N[0] < h) { this.cricket(N[0]); N[0] += 6 + r() * 9; }
    if ((this.place === 'moon' || this.place === 'mars') && N[2] < h) { this.breath(N[2], this.place === 'moon' ? 1 : .6); N[2] += 4.4 + r() * .8; }
  }
  private send(p: number, dry: number, wet: number): AudioNode { const c = this.ctx, g = gain(c, 1), pn = pan(c, p, gain(c, dry, this.out)); g.connect(pn); g.connect(gain(c, wet, this.echo)); return g; }
  private gull(t: number, k: number): void {
    const c = this.ctx, r = this.rnd, to = this.send(r() * 1.6 - .8, .05 * k, .035 * k), n = 3 + Math.floor(r() * 4), base = 820 + r() * 260; let at = t;
    for (let i = 0; i < n; i++) {
      const len = i === 0 ? .42 : .2 + r() * .08, o = c.createOscillator(), f = o.frequency; o.type = 'sawtooth';
      f.setValueAtTime(base, at); f.linearRampToValueAtTime(base * 1.62, at + len * .3); f.linearRampToValueAtTime(base * .92, at + len);
      const g = gain(c, 0, to); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + len * .2); g.gain.linearRampToValueAtTime(0, at + len);
      const f1 = filter(c, 'bandpass', 1900, 2.2, g), f2 = filter(c, 'bandpass', 3300, 3, g); o.connect(f1); o.connect(f2); o.start(at); o.stop(at + len + .02); at += len + .07 + r() * .06;
    }
  }
  private bird(t: number): void {
    const c = this.ctx, r = this.rnd, to = this.send(r() * 1.8 - .9, .022, .022), f = 3100 + r() * 1700, n = 3 + Math.floor(r() * 7), up = r() > .5 ? 1.25 : .78; let at = t;
    for (let i = 0; i < n; i++) { tone(c, at, f * (1 + .1 * (i % 3)), { to: f * up * (1 + .1 * (i % 3)), glide: .06, peak: .9, attack: .008, decay: .045 }, to); at += .085 + (i % 3 === 2 ? .1 : 0) + r() * .02; }
  }
  private bells(t: number): void {
    const c = this.ctx, r = this.rnd, to = this.send(r() * 1.2 - .6, .014, .03); let at = t;
    for (let i = 0; i < 2 + r() * 4; i++) { const f = [466, 523, 587, 698][Math.floor(r() * 4)]; for (const [m, a, d] of [[1, 1, .5], [1.51, .5, .35], [2.67, .45, .25], [4.1, .2, .12]]) tone(c, at, f * m, { peak: a * .7, attack: .002, decay: d }, to); at += .18 + r() * .55; }
  }
  private cricket(t: number): void { const c = this.ctx, r = this.rnd, to = this.send(r() * 1.6 - .8, .018, .006); for (let i = 0; i < 4 + r() * 4; i++) for (let k = 0; k < 4; k++) tone(c, t + i * .34 + k * .028, 4350, { peak: .8, attack: .004, decay: .012 }, to); }
  private breath(t: number, k: number): void {
    const c = this.ctx, b = buffers(c);
    burst(c, t, b.pink, { peak: .10 * k, attack: .75, decay: .5, type: 'bandpass', f: 700, to: 1250, glide: 1, q: 1.4 }, this.out);
    burst(c, t + 1.75, b.pink, { peak: .085 * k, attack: .4, decay: 1.1, type: 'bandpass', f: 900, to: 420, glide: 1.4, q: 1.1 }, this.out);
  }

  stop(): void {
    if (this.dead) return; this.dead = true; const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, .5);
    for (const s of this.src) s.stop(t + 3); if (this.src[0]) this.src[0].onended = () => this.out.disconnect(); else this.out.disconnect();
  }
}
