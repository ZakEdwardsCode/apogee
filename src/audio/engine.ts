import { buffers, clamp, filter, gain, loop, smooth, type Ctx } from './dsp';

export interface EngineState { throttle: number; thrust: number; distance: number; airDensity: number; speed: number; mach: number }

const HIST = 1024, MAX_DELAY = 14;

/**
 * The rocket. Sound leaves the nozzle now and reaches the listener later, so throttle is applied BEFORE a long delay
 * line. The delay follows the true retarded time, which gives distance lag and Doppler shift for free and stays
 * well-behaved when the rocket flies away faster than its own noise.
 */
export class RocketVoice {
  private readonly src: AudioBufferSourceNode[] = [];
  private readonly osc: OscillatorNode[] = [];
  private readonly out: GainNode;
  private readonly rumbleLp: BiquadFilterNode; private readonly rumble: GainNode;
  private readonly body: GainNode; private readonly bodyBp: BiquadFilterNode;
  private readonly crackle: GainNode; private readonly crackleBp: BiquadFilterNode;
  private readonly hiss: GainNode;
  private readonly delay: DelayNode; private readonly air: BiquadFilterNode; private readonly far: GainNode; private readonly cut: GainNode;
  private readonly hum: GainNode; private readonly wind: GainNode; private readonly windBp: BiquadFilterNode;
  private readonly ht = new Float64Array(HIST); private readonly hd = new Float32Array(HIST); private readonly hr = new Float32Array(HIST);
  private n = 0; private read = 0; private last = -1; private lastD = 0; private stopped = false; private muteUntil = 0;

  constructor(private readonly ctx: Ctx, dst: AudioNode, echo: AudioNode) {
    const b = buffers(ctx), t = ctx.currentTime;
    this.out = gain(ctx, 1, dst);
    this.cut = gain(ctx, 1, this.out); this.cut.connect(echo);
    this.far = gain(ctx, 0, this.cut);
    this.air = filter(ctx, 'lowpass', 16000, .5, this.far);
    const air2 = filter(ctx, 'highpass', 42, .6, this.air);
    this.delay = ctx.createDelay(MAX_DELAY); this.delay.connect(air2);
    this.rumble = gain(ctx, 0, this.delay); this.rumbleLp = filter(ctx, 'lowpass', 110, .8, this.rumble);
    this.body = gain(ctx, 0, this.delay); this.bodyBp = filter(ctx, 'bandpass', 320, .45, this.body);
    this.crackle = gain(ctx, 0, this.delay); this.crackleBp = filter(ctx, 'bandpass', 1300, .5, this.crackle);
    this.hiss = gain(ctx, 0, this.delay); const hp = filter(ctx, 'highpass', 3200, .5, this.hiss);
    this.src.push(loop(ctx, b.brown, this.rumbleLp, 1, t), loop(ctx, b.pink, this.bodyBp, .9, t), loop(ctx, b.crackle, this.crackleBp, 1, t), loop(ctx, b.white, hp, 1, t));
    // slow flutter of the flame
    const lfo = ctx.createOscillator(), depth = gain(ctx, .16); lfo.frequency.value = 6.3; const amp = gain(ctx, 1); lfo.connect(depth);
    this.rumbleLp.disconnect(); this.rumbleLp.connect(amp); amp.connect(this.rumble); depth.connect(amp.gain); lfo.start(t); this.osc.push(lfo);
    // carried through the airframe, so it needs no air at all
    this.hum = gain(ctx, 0, this.out); const humLp = filter(ctx, 'lowpass', 150, .9, this.hum);
    for (const [f, g] of [[41, .5], [61.7, .32], [83, .18]]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(gain(ctx, g, humLp)); o.start(t); this.osc.push(o); }
    this.src.push(loop(ctx, b.brown, gain(ctx, .8, humLp), .8, t));
    // air rushing past
    this.wind = gain(ctx, 0, this.out); this.windBp = filter(ctx, 'bandpass', 500, .6, this.wind); this.src.push(loop(ctx, b.pink, this.windBp, 1.1, t));
  }

  set(s: EngineState): void {
    if (this.stopped) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (this.last >= 0 && now - this.last < .012) return;
    const dt = this.last < 0 ? 0 : now - this.last; this.last = now;
    const d = clamp(Number.isFinite(s.distance) ? s.distance : 1e5, 0, 4e5), rho = clamp(s.airDensity / 1.225, 0, 1.3), th = clamp(s.throttle, 0, 1);
    const c = 335;
    // a camera cut is not a fast rocket: jump there silently
    const jump = dt > 0 && Math.abs(d - this.lastD) > 40 + 9000 * dt; this.lastD = d;
    const i = this.n % HIST; this.ht[i] = now; this.hd[i] = d; this.hr[i] = rho; this.n++;
    if (jump || this.n === 1) { this.read = this.n - 1; }
    // walk forward to the newest sample whose sound has already arrived, then interpolate the true emission time
    this.read = Math.max(this.read, this.n - HIST + 1);
    while (this.read < this.n - 1 && this.ht[(this.read + 1) % HIST] + this.hd[(this.read + 1) % HIST] / c <= now) this.read++;
    const k = this.read % HIST, k2 = Math.min(this.read + 1, this.n - 1) % HIST, f0 = this.ht[k] + this.hd[k] / c, f1 = this.ht[k2] + this.hd[k2] / c;
    // nothing has reached us yet (first call, or just after a cut): behave as if the distance had always been this
    const wait = f0 > now ? this.hd[k] / c : now - (this.ht[k] + (f1 > f0 ? Math.min(1, (now - f0) / (f1 - f0)) * (this.ht[k2] - this.ht[k]) : 0));
    // listener side: spreading, absorption, thin air
    const heard = this.hd[k], air = Math.min(this.hr[k], rho * 4 + .0001);
    const dl = clamp(wait, 0, MAX_DELAY - .1);
    if (this.n === 1) this.delay.delayTime.setValueAtTime(dl, now);
    else if (jump) {
      this.cut.gain.cancelScheduledValues(now); this.cut.gain.setTargetAtTime(0, now, .012);
      this.delay.delayTime.cancelScheduledValues(now); this.delay.delayTime.setValueAtTime(dl, now + .07);
      this.cut.gain.setTargetAtTime(1, now + .08, .03); this.muteUntil = now + .08;
    } else if (now >= this.muteUntil) this.delay.delayTime.setTargetAtTime(dl, now, .05);
    const spread = Math.pow(1 + heard / 30, -.62) * (1 - .97 * smooth(9000, 60000, heard));
    this.far.gain.setTargetAtTime(spread * Math.sqrt(air) * smooth(0, .004, air), now, .05);
    this.air.frequency.setTargetAtTime(clamp(17000 / (1 + heard / 260), 140, 17000) * (.35 + .65 * Math.sqrt(Math.min(1, air))), now, .08);
    // source side: bigger motors are louder, lower and crackle more
    const size = clamp(Math.log10(Math.max(1, s.thrust) / 8) / 4, 0, 1), lit = th > .004 ? Math.pow(th, .55) : 0;
    const loud = lit * (.42 + .58 * size), T = lit > 0 ? .035 : .09;
    this.rumble.gain.setTargetAtTime(loud * (.8 + 1.3 * size), now, T); this.rumbleLp.frequency.setTargetAtTime(190 - 90 * size, now, .1);
    this.body.gain.setTargetAtTime(loud * (1.2 + .7 * size), now, T); this.bodyBp.frequency.setTargetAtTime(620 - 360 * size, now, .1);
    this.crackle.gain.setTargetAtTime(loud * (.7 + 1.9 * size) * (.4 + .6 * th), now, T); this.crackleBp.frequency.setTargetAtTime(2100 - 1000 * size, now, .1);
    this.hiss.gain.setTargetAtTime(loud * (.42 - .22 * size), now, T);
    // on board, or through the ground beside the pad
    const near = Math.max(1 - smooth(2, 7, d), .22 * (1 - smooth(60, 500, d)) * (1 - smooth(5, 40, s.speed)));
    this.hum.gain.setTargetAtTime(lit * near * (.05 + .10 * size), now, .06);
    const q = .5 * s.airDensity * s.speed * s.speed, w = 1 - smooth(10, 70, d);
    this.wind.gain.setTargetAtTime(w * .55 * clamp(Math.pow(q / 60000, .4), 0, 1), now, .1);
    this.windBp.frequency.setTargetAtTime(clamp(260 + s.speed * 3, 260, 2400), now, .1);
  }

  /** fades out and frees everything */
  stop(): void {
    if (this.stopped) return; this.stopped = true;
    const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, .15); this.cut.gain.setTargetAtTime(0, t, .15);
    for (const s of this.src) s.stop(t + 1.2); for (const o of this.osc) o.stop(t + 1.2);
    this.src[0].onended = () => { this.out.disconnect(); this.cut.disconnect(); };
  }
}
