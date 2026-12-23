import { buffers, burst, clamp, filter, gain, mallet, pan, tone, type Ctx } from './dsp';

export type UiSound = 'tap' | 'hover' | 'slide' | 'open' | 'close' | 'success' | 'error' | 'star' | 'snap';
export type Surface = 'grass' | 'sand' | 'rock' | 'metal' | 'dust';
export type Handling = 'pickup' | 'putdown' | 'railPlant' | 'railClank' | 'slideOn' | 'latch' | 'swing';

/* ---------- interface: a box of wooden and plastic toys ---------- */
let starRun = 0, starAt = -9, slideStep = 0;
export function uiSound(ctx: Ctx, t: number, s: UiSound, out: AudioNode, room: AudioNode, rnd: () => number): void {
  const b = buffers(ctx), v = 1 + (rnd() - .5) * .05;
  switch (s) {
    case 'tap':
      mallet(ctx, t, 640 * v, .34, .09, out); burst(ctx, t, b.pink, { peak: .5, decay: .02, type: 'bandpass', f: 1500, q: 1.2 }, out); break;
    case 'hover':
      tone(ctx, t, 1350 * v, { peak: .055, attack: .002, decay: .035 }, out); burst(ctx, t, b.white, { peak: .05, decay: .008, type: 'highpass', f: 3000 }, out); break;
    case 'slide': {
      slideStep = (slideStep + 1) % 5; const f = 1500 + slideStep * 60;
      burst(ctx, t, b.white, { peak: .22, attack: .0006, decay: .012, type: 'bandpass', f, q: 3 }, out); tone(ctx, t, 430 * v, { peak: .06, decay: .018 }, out); break;
    }
    case 'open': mallet(ctx, t, 523.3, .26, .12, out); mallet(ctx, t + .055, 784, .28, .18, out); break;
    case 'close': mallet(ctx, t, 784, .22, .1, out); mallet(ctx, t + .055, 523.3, .26, .14, out); break;
    case 'success': [587.3, 740, 880, 1174.7].forEach((f, i) => { mallet(ctx, t + i * .075, f, .26, .42, out); mallet(ctx, t + i * .075, f, .12, .5, room); }); break;
    case 'error':
      for (const [dt, f] of [[0, 233], [.13, 185]]) { tone(ctx, t + dt, f, { type: 'triangle', peak: .4, attack: .004, decay: .13 }, out); burst(ctx, t + dt, b.pink, { peak: .4, decay: .03, f: 700 }, out); } break;
    case 'star': {
      starRun = t - starAt < 1.8 ? Math.min(starRun + 1, 4) : 0; starAt = t;
      const base = 880 * Math.pow(2, [0, 2, 4, 7, 9][starRun] / 12);
      for (const [m, g, d] of [[1, .24, 1.1], [2, .13, .9], [2.997, .07, .6], [4.21, .04, .35]]) { tone(ctx, t, base * m, { peak: g, attack: .003, decay: d }, out); tone(ctx, t, base * m, { peak: g * .5, attack: .003, decay: d }, room); }
      for (let i = 0; i < 6; i++) tone(ctx, t + .05 + i * .045 + rnd() * .02, 2637 * Math.pow(2, [0, 2, 4, 7, 9, 12][Math.floor(rnd() * 6)] / 12), { peak: .035, decay: .12 }, pan(ctx, rnd() * 1.4 - .7, room));
      break;
    }
    case 'snap':   // two plastic parts meeting: the pinch, then the body resonance
      burst(ctx, t, b.white, { peak: .3, attack: .0005, decay: .007, type: 'bandpass', f: 3400, q: 1.4 }, out);
      burst(ctx, t + .022, b.white, { peak: .85, attack: .0005, decay: .012, type: 'bandpass', f: 2100, q: 1.6 }, out);
      tone(ctx, t + .022, 1040 * v, { to: 820, peak: .3, attack: .001, decay: .045 }, out); tone(ctx, t + .022, 310 * v, { peak: .42, attack: .001, decay: .06 }, out);
  }
}

/* ---------- on foot ---------- */
export function footstepSound(ctx: Ctx, t: number, s: Surface, out: AudioNode, rnd: () => number): void {
  const b = buffers(ctx), v = .85 + rnd() * .3, side = pan(ctx, (rnd() - .5) * .3, out), seed = rnd();
  const two = (f: (at: number, k: number) => void): void => { f(t, 1); f(t + .07 + rnd() * .02, .62); };
  if (s === 'grass') two((at, k) => { burst(ctx, at, b.white, { peak: .75 * k * v, attack: .012, decay: .09, type: 'bandpass', f: 3000 * v, q: .5, seed }, side); burst(ctx, at, b.brown, { peak: .35 * k, attack: .004, decay: .06, f: 230 }, side); });
  else if (s === 'sand') two((at, k) => { burst(ctx, at, b.pink, { peak: .8 * k * v, attack: .016, decay: .12, type: 'bandpass', f: 1500 * v, to: 750, q: .6, seed }, side); burst(ctx, at, b.crackle, { peak: .7 * k, attack: .01, decay: .07, type: 'highpass', f: 1500, seed }, side); burst(ctx, at, b.brown, { peak: .5 * k, attack: .004, decay: .06, f: 170 }, side); });
  else if (s === 'rock') { tone(ctx, t, 190 * v, { to: 120, peak: .12, attack: .001, decay: .05 }, side); burst(ctx, t, b.pink, { peak: 1.8 * v, attack: .001, decay: .028, type: 'bandpass', f: 1250 * v, q: .8, seed }, side); burst(ctx, t + .05, b.crackle, { peak: 1.0, attack: .006, decay: .08, type: 'bandpass', f: 3200, q: .7, seed }, side); }
  else if (s === 'metal') { for (const [f, g, d] of [[182, .3, .16], [417, .16, .2], [761, .09, .16], [1390, .06, .1]]) tone(ctx, t, f * (1 + (rnd() - .5) * .01), { peak: g * v, attack: .001, decay: d }, side); burst(ctx, t, b.white, { peak: .35, attack: .0006, decay: .012, type: 'bandpass', f: 2600, q: .8 }, side); }
  else { tone(ctx, t, 95 * v, { to: 58, peak: .42, attack: .006, decay: .09 }, side); burst(ctx, t, b.brown, { peak: .7, attack: .01, decay: .13, f: 300, seed }, side); }   // felt through the suit, not heard
}

export function handlingSound(ctx: Ctx, t: number, s: Handling, out: AudioNode, room: AudioNode, rnd: () => number): void {
  const b = buffers(ctx);
  const clank = (at: number, f: number, p: number, d: number): void => { for (const [m, g, k] of [[1, 1, 1], [2.32, .55, .8], [3.87, .4, .55], [6.1, .22, .35], [8.9, .12, .2]]) { tone(ctx, at, f * m * (1 + (rnd() - .5) * .006), { peak: p * g * .3, attack: .001, decay: d * k }, out); tone(ctx, at, f * m, { peak: p * g * .1, attack: .001, decay: d * k }, room); } burst(ctx, at, b.white, { peak: p * .6, attack: .0006, decay: .01, type: 'bandpass', f: 2800, q: .7 }, out); };
  if (s === 'pickup') { burst(ctx, t, b.pink, { peak: .5, attack: .03, decay: .12, type: 'bandpass', f: 700, to: 1500, q: .7 }, out); tone(ctx, t + .1, 240, { peak: .22, decay: .07 }, out); burst(ctx, t + .1, b.pink, { peak: .5, decay: .02, type: 'bandpass', f: 1400, q: 1 }, out); }
  else if (s === 'putdown') { tone(ctx, t, 150, { to: 90, peak: .4, decay: .09 }, out); burst(ctx, t, b.pink, { peak: .8, decay: .04, f: 900 }, out); }
  else if (s === 'railPlant') { tone(ctx, t, 110, { to: 55, peak: .7, attack: .002, decay: .16 }, out); burst(ctx, t, b.brown, { peak: 1.2, decay: .12, f: 500 }, out); clank(t + .015, 330, .5, .5); burst(ctx, t + .09, b.crackle, { peak: .7, attack: .01, decay: .14, type: 'bandpass', f: 1800, q: .5 }, out); }
  else if (s === 'railClank') clank(t, 410 + rnd() * 60, .55, .55);
  else if (s === 'slideOn') { burst(ctx, t, b.pink, { peak: .42, attack: .12, decay: .5, type: 'bandpass', f: 900, to: 2600, glide: .6, q: 2.2 }, out); burst(ctx, t, b.crackle, { peak: .3, attack: .1, decay: .5, type: 'bandpass', f: 2400, q: 2 }, out); clank(t + .62, 520, .45, .4); }
  else if (s === 'latch') { burst(ctx, t, b.white, { peak: .4, attack: .0006, decay: .01, type: 'bandpass', f: 3100, q: 1.5 }, out); clank(t + .07, 680, .4, .25); }
  else burst(ctx, t, b.pink, { peak: .4, attack: .09, decay: .16, type: 'bandpass', f: 480, to: 900, q: 1.1 }, out);
}

/* ---------- countdown ---------- */
export function countdownSound(ctx: Ctx, t: number, n: number, out: AudioNode, echo: AudioNode): void {
  // a little loudspeaker on a pole: band-limited, slightly gritty, with an answer from across the field
  const spk = filter(ctx, 'bandpass', 1150, .55, out), e = gain(ctx, .5, echo); spk.connect(e);
  const beep = (at: number, f: number, len: number, p: number): void => {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(p, at + .006); g.gain.setValueAtTime(p, at + len); g.gain.linearRampToValueAtTime(0, at + len + .03); g.connect(spk);
    for (const [m, a, ty] of [[1, .7, 'triangle'], [2, .22, 'sine'], [3.01, .07, 'sine']] as const) { const o = ctx.createOscillator(); o.type = ty; o.frequency.value = f * m; o.connect(gain(ctx, a, g)); o.start(at); o.stop(at + len + .05); }
  };
  if (n > 3) beep(t, 660, .085, .5);
  else if (n > 0) { beep(t, 880, .09, .6); beep(t + .14, 880, .09, .5); }
  else { beep(t, 1318.5, .55, .62); beep(t, 1760, .55, .2); }
}

/** wailing horn; returns a function that stops it */
export function sirenSound(ctx: Ctx, t: number, out: AudioNode, echo: AudioNode): () => void {
  const horn = filter(ctx, 'bandpass', 900, .7), g = gain(ctx, 0); horn.connect(g); g.connect(out); g.connect(gain(ctx, .6, echo)); g.gain.setTargetAtTime(.32, t, .25);
  const lfo = ctx.createOscillator(); lfo.frequency.value = .28; const os: OscillatorNode[] = [lfo];
  for (const [f, a] of [[430, .5], [433.5, .4]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; lfo.connect(gain(ctx, 130, o.frequency as unknown as AudioNode)); o.connect(gain(ctx, a, horn)); os.push(o); }
  for (const o of os) o.start(t);
  return () => { const n = ctx.currentTime; g.gain.setTargetAtTime(0, n, .3); for (const o of os) o.stop(n + 2); };
}

/* ---------- flight events, heard from `distance` metres away ---------- */
export function eventSound(ctx: Ctx, now: number, type: string, distance: number, rho: number, thrust: number, out: AudioNode, echo: AudioNode, rnd: () => number): void {
  const b = buffers(ctx), d = Math.max(0, distance), vac = rho < 1e-4;
  if (vac && d > 6 && !(type === 'touchdown' || type === 'impact')) return;
  const t = now + (vac ? .005 : Math.min(d / 335, 40));
  const loud = Math.pow(1 + d / 40, -.6) * (vac ? .35 : clamp(Math.sqrt(rho / 1.225), .02, 1)), cut = vac ? 160 : clamp(17000 / (1 + d / 300), 160, 17000);
  if (loud < .002) return;
  const lp = filter(ctx, 'lowpass', cut, .5), g = gain(ctx, loud, out); lp.connect(g); if (!vac) lp.connect(gain(ctx, loud * clamp(.25 + d / 1500, .25, .9), echo));
  const size = clamp(Math.log10(Math.max(10, thrust) / 8) / 4, .1, 1);
  const thump = (at: number, f: number, p: number, dec: number): void => { tone(ctx, at, f, { to: f * .42, glide: dec, peak: p, attack: .003, decay: dec }, lp); };
  switch (type) {
    case 'ignition': case 'stageIgnition':
      burst(ctx, t, b.white, { peak: .5, attack: .001, decay: .03, type: 'bandpass', f: 2200, q: .6 }, lp); burst(ctx, t + .02, b.pink, { peak: 1.2, attack: .02, decay: .45, f: 3200, to: 260, glide: .5 }, lp); thump(t + .02, 95, .7 * size + .2, .4); break;
    case 'mach1':   // the N-shaped wave: nose shock, then tail shock
      for (const [dt, p] of [[0, 1], [.115, .85]]) { thump(t + dt, 125, 1.0 * p, .15); burst(ctx, t + dt, b.white, { peak: 1.5 * p, attack: .0008, decay: .04, f: 3500 }, lp); burst(ctx, t + dt, b.brown, { peak: 1.6 * p, attack: .003, decay: .3, f: 240 }, lp); } break;
    case 'separation':
      for (const [f, p] of [[210, .5], [508, .3], [873, .2], [1433, .12]]) tone(ctx, t, f, { peak: p, attack: .001, decay: .22 }, lp); burst(ctx, t, b.pink, { peak: 1.3, attack: .001, decay: .05, f: 2400 }, lp); thump(t, 130, .6, .12); burst(ctx, t + .05, b.white, { peak: .22, attack: .02, decay: .35, type: 'bandpass', f: 3800, to: 1200, q: .6 }, lp); break;
    case 'apogee': break;
    case 'drogue': case 'main': {
      const big = type === 'main' ? 1 : .55;
      burst(ctx, t, b.white, { peak: .9, attack: .0006, decay: .02, type: 'bandpass', f: 1500, q: .6 }, lp); thump(t, 210, .7, .07);   // ejection pop
      const w = t + .28;                                                                                                               // cloth fills
      burst(ctx, w, b.pink, { peak: 1.1 * big, attack: .1, decay: .22, f: 420, to: 1500, glide: .16, q: .9 }, lp); thump(w + .12, 105, .9 * big, .22);
      for (let i = 0; i < 7; i++) burst(ctx, w + .16 + i * .065 + rnd() * .025, b.pink, { peak: .5 * big * Math.pow(.78, i), attack: .006, decay: .04, type: 'bandpass', f: 900 + rnd() * 700, q: .7 }, lp); break;
    }
    case 'chuteFail': for (let i = 0; i < 12; i++) burst(ctx, t + .1 + i * .07 + rnd() * .03, b.pink, { peak: .5, attack: .005, decay: .045, type: 'bandpass', f: 800 + rnd() * 900, q: .7 }, lp); break;
    case 'flutter': for (let i = 0; i < 26; i++) { const at = t + i * .031; tone(ctx, at, 118 + i * 2, { peak: .12 + .016 * i, attack: .003, decay: .025, type: 'triangle' }, lp); burst(ctx, at, b.pink, { peak: .1 + .02 * i, attack: .002, decay: .02, type: 'bandpass', f: 700, q: 1 }, lp); } break;
    case 'breakup': case 'motorBurst': {
      const p = type === 'motorBurst' ? 1.25 : .85;
      burst(ctx, t, b.white, { peak: 1.1 * p, attack: .0006, decay: .07, f: 9000, to: 900, glide: .1 }, lp); thump(t, 120, 1.3 * p, .55); burst(ctx, t + .004, b.brown, { peak: 2.4 * p, attack: .004, decay: 1.1, f: 900, to: 90, glide: 1.2 }, lp); burst(ctx, t + .02, b.crackle, { peak: 1.7 * p, attack: .01, decay: .9, type: 'bandpass', f: 1300, q: .4 }, lp);
      for (let i = 0; i < 9; i++) { const at = t + .12 + rnd() * .9; tone(ctx, at, 500 + rnd() * 1500, { peak: .07, attack: .001, decay: .07 }, lp); burst(ctx, at, b.pink, { peak: .3 * rnd(), decay: .04, type: 'bandpass', f: 1500 + rnd() * 1500, q: 1 }, lp); }
      if (!vac) for (const [dt, k] of [[.55, .5], [1.15, .34], [2.0, .22], [3.1, .13]]) burst(ctx, t + dt * (1 + d / 4000), b.brown, { peak: 1.6 * k * p, attack: .12, decay: .9, f: 260 - dt * 40 }, lp);   // rolls round the hills
      break;
    }
    case 'touchdown': thump(t, 92, .8, .14); burst(ctx, t, b.brown, { peak: 1.1, attack: .003, decay: .12, f: 420 }, lp); burst(ctx, t + .05, b.crackle, { peak: .7, attack: .02, decay: .2, type: 'bandpass', f: 1700, q: .5 }, lp); break;
    case 'impact': thump(t, 78, 1.3, .3); burst(ctx, t, b.pink, { peak: 1.6, attack: .001, decay: .16, f: 2600, to: 260 }, lp); for (const f of [340, 717, 1190]) tone(ctx, t + .004, f * (1 + rnd() * .04), { peak: .22, attack: .001, decay: .14, type: 'triangle' }, lp); burst(ctx, t + .08, b.crackle, { peak: 1, attack: .03, decay: .5, type: 'bandpass', f: 1300, q: .5 }, lp); break;
  }
}
