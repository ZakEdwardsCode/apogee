import type { FlightEvent } from '../core/types';
import { Ambience, type Place } from './ambience';
import { buffers, gain, rng, type Ctx } from './dsp';
import { RocketVoice, type EngineState } from './engine';
import { Music, type Mood } from './music';
import { countdownSound, eventSound, footstepSound, handlingSound, sirenSound, uiSound, type Handling, type Surface, type UiSound } from './oneshots';

/** The whole mixer, on any audio context: the live one in the game, an offline one in the tests. */
export class AudioCore {
  readonly master: GainNode; readonly musicVol: GainNode;
  private readonly duck: GainNode; private readonly fx: GainNode; private readonly rocketBus: GainNode; private readonly amb: GainNode; private readonly room: GainNode; private readonly valley: GainNode;
  private voice: RocketVoice | null = null; private ambience: Ambience | null = null; private mus: Music | null = null; private stopSiren: (() => void) | null = null;
  private readonly rnd: () => number; private rho = 1.225; private thrust = 200; private lastSlide = -1; private lastHover = -1; private lastDuck = -1; private readonly booked = new Map<string, number>();

  constructor(readonly ctx: Ctx, seed = 1) {
    this.rnd = rng(seed);
    // master: level, then a fast limiter, then a gentle soft clip that can never pass 0.98
    const clip = ctx.createWaveShaper(), N = 2049, c = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < .7 ? a : .7 + .27 * Math.tanh((a - .7) / .27)); }
    clip.curve = c; clip.connect(ctx.destination);
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .16;
    // the browser's compressor adds make-up gain; take it back out
    const trim = gain(ctx, .62, clip); lim.connect(trim);
    const dc = ctx.createBiquadFilter(); dc.type = 'highpass'; dc.frequency.value = 18; dc.Q.value = .5; dc.connect(lim);
    this.master = gain(ctx, .8, dc);
    const conv = (b: AudioBuffer, v: number): GainNode => { const k = ctx.createConvolver(); k.normalize = false; k.buffer = b; k.connect(gain(ctx, v, this.master)); return gain(ctx, 1, k); };
    const b = buffers(ctx); this.room = conv(b.room, .5); this.valley = conv(b.valley, .85);
    this.fx = gain(ctx, .8, this.master); this.rocketBus = gain(ctx, .95, this.master); this.amb = gain(ctx, .8, this.master);
    this.musicVol = gain(ctx, .5, this.master); this.duck = gain(ctx, 1, this.musicVol);
  }
  private get now(): number { return this.ctx.currentTime + .003; }

  tick(ahead = .35): void { const t = this.ctx.currentTime; this.ambience?.tick(t, ahead); this.mus?.tick(t, ahead); }
  volume(master: number, music: number): void { const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(Math.pow(Math.max(0, Math.min(1, master)), 1.6) * 1.15, t, .04); this.musicVol.gain.setTargetAtTime(Math.pow(Math.max(0, Math.min(1, music)), 1.4) * 1.8, t, .08); }

  ui(s: UiSound): void {
    const t = this.now; if (s === 'slide') { if (t - this.lastSlide < .038) return; this.lastSlide = t; } if (s === 'hover') { if (t - this.lastHover < .06) return; this.lastHover = t; }
    uiSound(this.ctx, t, s, this.fx, this.room, this.rnd);
  }
  footstep(s: Surface): void { footstepSound(this.ctx, this.now, s, this.fx, this.rnd); }
  handling(s: Handling): void { handlingSound(this.ctx, this.now, s, this.fx, this.room, this.rnd); }
  countdown(n: number): void { countdownSound(this.ctx, this.now, n, this.fx, this.valley); }
  siren(on: boolean): void { if (on && !this.stopSiren) this.stopSiren = sirenSound(this.ctx, this.now, this.fx, this.valley); else if (!on && this.stopSiren) { this.stopSiren(); this.stopSiren = null; } }

  place(p: Place | null, wind: number): void {
    if (this.ambience && this.ambience.place === p) { this.ambience.setWind(wind); return; }
    this.ambience?.stop(); this.ambience = p ? new Ambience(this.ctx, p, this.amb, this.valley, this.rnd, wind) : null;
  }
  music(m: Mood): void { if ((this.mus?.mood ?? 'none') === m) return; this.mus?.stop(); this.mus = m === 'none' ? null : new Music(this.ctx, m, this.duck, this.room, this.rnd); }
  get mood(): Mood { return this.mus?.mood ?? 'none'; }

  engine(s: EngineState | null): void {
    const t = this.ctx.currentTime;
    if (!s) { if (this.voice) { this.voice.stop(); this.voice = null; this.duck.gain.setTargetAtTime(1, t, 1.2); this.amb.gain.setTargetAtTime(.8, t, .8); } return; }
    this.voice ??= new RocketVoice(this.ctx, this.rocketBus, gain(this.ctx, .22, this.valley));
    this.voice.set(s); this.rho = s.airDensity; if (s.thrust > 1) this.thrust = s.thrust;
    if (t - this.lastDuck > .1) { this.lastDuck = t; const loud = s.throttle * Math.min(1, 200 / (50 + s.distance)); this.duck.gain.setTargetAtTime(1 - .72 * loud, t, .35); this.amb.gain.setTargetAtTime(.8 * (1 - .6 * loud), t, .3); }
  }
  event(e: FlightEvent, distance: number): void {
    // events such as a touchdown can be reported once per body; do not stack identical ones
    const t = this.now, k = e.type, last = this.booked.get(k) ?? -9; if (t - last < .08) return; this.booked.set(k, t);
    eventSound(this.ctx, t, k, distance, this.rho, this.thrust, this.rocketBus, this.valley, this.rnd);
  }
}
