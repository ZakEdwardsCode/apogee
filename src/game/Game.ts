/** Runs the show: one renderer, one loop, and the trips between the workshop, the launch sites and the report. */
import * as THREE from 'three';
import type { FrameCtx, Quality } from '@/core/contracts';
import { SITES } from '@/core/sites';
import { emit, get, makeLaunch, on, set, useGame, type Phase } from '@/core/store';
import type { FlightRecord, SiteId } from '@/core/types';
import { audio, music } from '@/audio';
import { baseLook, enterCareer, homeSite, strolling, useCareer } from '@/career/state';
import { TV } from '@/xbox/tv';
import { db } from '@/data';
import { autoQuality, Engine } from '@/render';
import { gpuName } from '@/render/quality';
import { cramped, guard, isXbox, isXboxApp } from '@/render/guard';
import { setUiSound, toast } from '@/ui/kit';
import { freshAnalysis, startAnalysis } from './analysis';
import { CameraOperator } from './camera/Shot';
import type { Character } from './character/Character';
import { Input } from './input';
import { loadCharacter, loadSite, loadWorldModule, makeVfx, makeWorkshop } from './modules';
import { FADE_MS, nextFrame, useShell, wait } from './shell';
import type { SiteStage } from './stage/SiteStage';
import type { WorkshopStage } from './stage/WorkshopStage';

const OUT: Phase[] = ['field', 'armed', 'flight', 'results'], TIERS: Quality[] = ['low', 'medium', 'high', 'ultra'];

/** no progress for this long means the connection has gone */
const STALL_MS = 60_000;
export class Game {
  engine!: Engine; input!: Input; op!: CameraOperator; shop: WorkshopStage | null = null; site: SiteStage | null = null; private character: Character | null = null;
  private ctx!: FrameCtx; private raf = 0; private last = 0; private time = 0; private stage: 'shop' | 'site' | 'none' = 'none'; private frozen = false; private off: (() => void)[] = []; private busy: Promise<void> = Promise.resolve(); private slow = 0; private returnTo: Phase | null = null;
  /** the debug hooks drive the clock themselves */
  manual = false; private lostContext = false; private phase: Phase = 'title'; private walkedOnce = false; private siteLoad: Promise<unknown> | null = null; private freezeAfter = 0; private shownAt = -9999; private smooth = 0; private climbed = false; private stable = 0;

  constructor(private canvas: HTMLCanvasElement) {}

  async boot(): Promise<void> {
    guard.mark('engine');
    const s = get(); const auto = s.settings.quality === 'auto'; this.engine = new Engine(this.canvas, { quality: auto ? undefined : s.settings.quality as Quality }); if (auto) this.engine.setQuality(autoQuality(this.engine.renderer)); this.input = new Input(this.canvas); this.op = new CameraOperator(this.engine.camera); this.engine.reducedMotion = s.settings.reducedMotion;
    this.ctx = { dt: 0, time: 0, camera: this.engine.camera, quality: this.engine.quality }; setUiSound((x) => audio.ui(x)); audio.setVolume(s.settings.volume, s.settings.music);
    const wake = (): void => audio.unlock(); for (const e of ['pointerdown', 'keydown', 'touchend'] as const) { addEventListener(e, wake, { passive: true }); this.off.push(() => removeEventListener(e, wake)); }
    const size = (): void => { this.engine.resize(innerWidth, innerHeight); if (this.frozen) this.freezeAfter = 2; }; size(); addEventListener('resize', size); this.off.push(() => removeEventListener('resize', size));
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.lostContext) return; this.lostContext = true; guard.mark('lost'); guard.report('lost', { why: (e as WebGLContextEvent).statusMessage, tier: this.engine.quality, phase: this.phase, stage: this.stage, chip: this.chip, programs: this.engine.renderer.info.programs?.length, textures: this.engine.renderer.info.memory.textures, frame: Math.round(this.pace) });
      // phones take the picture away from pages in the background; that says nothing about how much they can draw
      if (!document.hidden && performance.now() - this.shownAt > 3000) { guard.dropped(this.engine.quality); set((q) => ({ settings: { ...q.settings, quality: 'auto' } })); } comeBack(); });
    const seen = (): void => { if (!document.hidden) this.shownAt = performance.now(); }; document.addEventListener('visibilitychange', seen); this.off.push(() => document.removeEventListener('visibilitychange', seen));
    guard.busy(this.engine.quality); const bye = (): void => guard.busy(null); for (const e of ['beforeunload', 'pagehide'] as const) { addEventListener(e, bye); this.off.push(() => removeEventListener(e, bye)); }
    this.off.push(startAnalysis(), useGame.subscribe((q) => q.settings, (q, p) => { audio.setVolume(q.volume, q.music); this.engine.reducedMotion = q.reducedMotion; if (q.quality !== p.quality && !this.lostContext) { if (q.quality !== 'auto') guard.forget(); this.quality(q.quality === 'auto' ? autoQuality(this.engine.renderer) : q.quality); } }),
      useGame.subscribe((q) => q.phase, (p) => { if (p !== this.phase) this.external(p); }), on('go', ({ phase }) => this.go(phase)), on('startCountdown', () => { this.site?.startCountdown(this.walkedOnce ? 5 : 10); this.walkedOnce = true; }), on('abort', () => this.site?.abort()), on('skipFlight', () => this.fade(() => this.site?.skip())), on('relaunch', () => this.relaunch()), on('takeOver', () => { this.site?.run?.sim.takeOver?.(); }), on('pullChute', () => this.site?.run?.sim.pull?.()),
      on('replay', ({ flight }) => this.replay(flight)), on('exitReplay', () => { if (this.returnTo) { const r = this.returnTo; this.returnTo = null; this.go(r); } }), on('framePart', ({ part }) => this.shop?.framePart(part)), on('photo', () => this.photo()), useGame.subscribe((q) => q.launch.site, () => this.preload()));
    this.input.onKey = (c) => { if (c === 'KeyC' && get().phase === 'flight') { const m = ['chase', 'tracking', 'onboard', 'free', 'pad'] as const; set({ cameraMode: m[(m.indexOf(get().cameraMode) + 1) % m.length] }); } if (c === 'KeyP') this.photo(); };
    void db.ready?.().catch(() => { /* the game works without a shelf */ });
    this.chip = gpuName(this.engine.renderer.getContext()); if (TV) { await this.bootOutside(); return; } guard.mark('shop'); this.progress('Opening the workshop', 0.1); let opening = true; await this.openShop((k) => { if (opening) this.progress('Opening the workshop', 0.1 + k * 0.8); }); opening = false; /* a failed file can leave others still reporting */ this.progress('Opening the workshop', 1); await this.enterShop('title'); this.start(); guard.mark('running'); await nextFrame(); await nextFrame(); set({ loading: null }); useShell.setState({ cover: 'clear', booted: true });
  }
  /* ---------- the Xbox version lives outdoors: title, hub and walking about all share one live world ---------- */
  private async bootOutside(): Promise<void> {
    if (useCareer.getState().company) enterCareer(); this.off.push(useCareer.subscribe((s, p) => { if (s.on !== p.on || s.extras !== p.extras || s.jobs !== p.jobs || s.company !== p.company) this.rebuild(); }));
    guard.mark('outside'); await this.outside('title'); this.start(); guard.mark('running'); await nextFrame(); useShell.setState({ booted: true });
  }
  /** `p` over the live world, on foot. No sheet when you are already standing there. */
  private async outside(p: 'title' | 'site' | 'field'): Promise<void> {
    const id = p === 'field' ? get().launch.site : this.site?.site ?? homeSite(), here = this.site?.site === id;
    if (here && this.stage === 'site' && get().fieldStep === 'stroll' && this.site!.mode === 'field' && ['title', 'site', 'field', 'logbook'].includes(this.phase)) { this.freeze(false); this.setPhase(p, { fieldStep: 'stroll' }); return; }
    if (here) { useShell.setState({ cover: 'fade' }); await wait(this.manual ? 0 : FADE_MS); }
    const st = await this.openSite(id), cold = this.fresh; useShell.setState({ place: id }); if (cold) this.stage = 'none'; this.setPhase(p, { fieldStep: 'stroll', snap: null, countdown: null, events: [], prompt: null }); st.enterField(true, true); if (cold) { await this.warm(st); this.stage = 'site'; } music(p === 'title' ? 'title' : null); await this.settle();
  }
  private building = false;
  /** something was bought, or the company changed: the base outside follows */
  private rebuild(): void { if (this.building) return; this.building = true; void this.run(async () => { this.building = false; const s = this.site; if (s && this.stage === 'site' && get().fieldStep === 'stroll') await s.setBase(baseLook(s.site)); }); }
  /** a loader that only speaks while its trip is still on, and that gives up when nothing has moved for a while */
  private trip(label: string): { step: (k: number) => void; guard: <T>(job: Promise<T>, late?: (v: T) => void) => Promise<T>; done: () => void } {
    let on = true, top = 0, moved = performance.now(); this.progress(label, 0.02);
    return {
      step: (k) => { if (!on) return; moved = performance.now(); if (k > top) { top = k; this.progress(label, k); } }, done: () => { on = false; },
      guard: (job, late) => new Promise((ok, no) => {
        let over = false; moved = performance.now(); const t = setInterval(() => { if (document.hidden) moved = performance.now(); if (performance.now() - moved < STALL_MS) return; over = true; on = false; clearInterval(t); no(new Error(`${label}: stalled`)); }, 1000);
        job.then((v) => { clearInterval(t); if (over) late?.(v); else { moved = performance.now(); ok(v); } }, (e: unknown) => { clearInterval(t); on = false; if (!over) no(e); });
      }),
    };
  }
  private progress(label: string, progress: number): void { set({ loading: { label, progress: Math.min(1, progress) } }); }
  private quality(q: Quality): void { this.engine.setQuality(q); this.ctx.quality = q; if (this.frozen) this.freezeAfter = 2; }
  private async openShop(p: (k: number) => void): Promise<void> { if (this.shop) return; const [w, { WorkshopStage }] = await Promise.all([makeWorkshop(this.engine, p), import('./stage/WorkshopStage')]); freshAnalysis(); this.shop = new WorkshopStage(w, this.engine, this.input, this.op); }

  /* ---------- trips ---------- */
  private async run(job: () => Promise<void> | void): Promise<void> { this.busy = this.busy.then(async () => { try { await job(); } catch (e) { console.error(e); set({ loading: null }); useShell.setState({ cover: 'clear' }); toast('That did not load. Check the connection and try again.', { kind: 'bad' }); } }); return this.busy; }
  settled(): Promise<void> { return this.busy; }
  /** sheet down, change, sheet up */
  fade(fn: () => void | Promise<void>): Promise<void> { return this.run(async () => { useShell.setState({ cover: 'fade' }); await wait(this.manual ? 0 : FADE_MS); try { await fn(); } finally { this.input.flush(); await nextFrame(); await nextFrame(); useShell.setState({ cover: 'clear' }); } }); }
  private setPhase(p: Phase, more: Partial<ReturnType<typeof get>> = {}): void { this.phase = p; set({ ...more, phase: p }); }
  /** some panels change the phase in the store themselves */
  private external(p: Phase): void { const from = this.phase; this.phase = p; if (p === 'field' && from === 'armed') { this.site?.leaveArmed(); return; } this.phase = from; set({ phase: from }); this.go(p); }

  go(p: Phase): void {
    if (p !== 'results') this.returnTo = null;
    if (TV && (p === 'title' || p === 'site' || (p === 'field' && strolling()))) { void this.run(() => this.outside(p === 'field' ? 'field' : 'site')); return; }
    switch (p) {
      case 'title': case 'workshop': if (this.stage === 'shop') { void this.run(() => this.enterShop(p)); } else void this.fade(() => this.enterShop(p)); break;
      case 'site': void this.run(() => { this.setPhase('site'); this.freeze(true); this.preload(); }); break;
      case 'logbook': void this.run(() => { this.setPhase('logbook'); this.freeze(!TV || this.stage !== 'site'); music('logbook'); }); break;
      case 'field': void this.run(() => this.enterField()); break;
      case 'armed': void this.run(() => { if (this.site) { this.setPhase('armed'); this.site.enterArmed(); } }); break;
      default: break;
    }
  }
  private async enterShop(p: 'title' | 'workshop'): Promise<void> {
    if (!this.shop) { const t = this.trip('Back to the workshop'); useShell.setState({ cover: 'load' }); await wait(this.manual ? 0 : FADE_MS); this.leaveSite(); this.stage = 'none'; if (!TV || guard.lean()) { this.site?.dispose(); this.site = null; } guard.busy(this.engine.quality); this.stable = 0; await t.guard(this.openShop(t.step)); t.done(); set({ loading: null }); }
    this.freeze(false); this.leaveSite(); const cold = this.cold; this.stage = cold ? 'none' : 'shop'; this.setPhase(p, { snap: null, prompt: null, countdown: null }); this.engine.setMode('indoor'); this.shop!.enter(p === 'title'); if (cold) { this.cold = false; await this.warm(this.shop!); this.stage = 'shop'; } music(p === 'title' ? 'title' : null); audio.ambience('workshop', 0); }
  private leaveSite(): void { if (this.stage !== 'site') return; const s = this.site; if (s) { s.group.visible = false; s.quiet(); } this.engine.nearOverride = null; this.engine.setExposure(0); this.input.wantLock = false; this.input.releaseLock(); }
  private preload(): void { if (this.phase !== 'site') return; clearTimeout(this.preT); this.preT = window.setTimeout(() => { if (this.phase !== 'site' || this.stage === 'none') return; void Promise.all([loadSite(), loadWorldModule(), this.getCharacter()]).catch(() => { /* tried again on the way out */ }); }, 500); }
  private preT = 0; private cold = true; private chip = ''; private pace = 0;
  private async warm(s: SiteStage | WorkshopStage): Promise<void> { if (!isXbox()) return; guard.mark('warm'); s.update(this.ctx); await this.engine.warm(this.engine.scene, this.ctx, () => !this.lostContext); guard.mark('warmed'); }
  private async getCharacter(): Promise<Character> { return (this.character ??= await (await loadCharacter()).Character.load()); }

  /** make sure the right place is loaded, with a progress bar if it is not */
  private async openSite(id: SiteId): Promise<SiteStage> {
    const now = get().launch, launch = now.site === id ? now : makeLaunch(id), name = SITES[id].name;
    if (!this.site || this.site.site !== id) {
      const trip = this.trip(`Travelling to ${name}`), p = trip.step; useShell.setState({ cover: 'load' }); await wait(this.manual ? 0 : FADE_MS); this.freeze(false); this.shop?.leave(); this.site?.dispose(); this.site = null; this.stage = 'none'; this.engine.setMode('outdoor'); guard.busy(this.engine.quality); this.stable = 0; if (guard.lean()) { this.shop?.dispose(); this.shop = null; this.cold = true; }
      const [{ SiteStage }, { loadWorld }, character] = await trip.guard(Promise.all([loadSite(), loadWorldModule(), this.getCharacter()])); p(0.12); await trip.guard(this.engine.environment.setSite(id, launch.timeOfDay, launch.weather)); p(0.3); const vfx = await trip.guard(makeVfx(this.engine), (v) => (v as { dispose?(): void }).dispose?.()); p(0.36);
      const world = await trip.guard(loadWorld(id, this.engine.environment, (k) => p(0.36 + k * 0.56)), (w) => w.dispose()); freshAnalysis(); this.site = new SiteStage({ engine: this.engine, input: this.input, op: this.op, world, vfx, character, blink: (f) => void this.fade(f), arm: () => { this.setPhase('armed'); this.site!.enterArmed(); music('field'); }, liftOff: () => { this.setPhase('flight'); this.site!.enterFlight(); music('flight'); }, finished: (r, t) => void this.finish(r, t) }); p(0.95); trip.done(); this.fresh = true;
    } else { this.shop?.leave(); this.engine.setMode('outdoor'); await this.engine.environment.setSite(id, launch.timeOfDay, launch.weather); }
    guard.mark('base'); if (await this.site.setBase(baseLook(id))) this.fresh = true; this.freeze(false); this.shop?.leave(); this.site.group.visible = true; if (this.fresh) await this.warm(this.site); this.stage = 'site'; guard.mark('site'); this.engine.setFocus(null); audio.ambience(id, launch.weather.windSpeed); return this.site;
  }
  private fresh = false;
  private async enterField(): Promise<void> {
    const id = get().launch.site; const quick = this.site?.site === id; if (quick) { useShell.setState({ cover: 'fade' }); await wait(this.manual ? 0 : FADE_MS); }
    const st = await this.openSite(id); this.setPhase('field', { fieldStep: strolling() ? 'stroll' : 'carryRail', snap: null, countdown: null, events: [] }); freshAnalysis(); const cold = this.fresh; if (cold) this.stage = 'none'; st.enterField(true, strolling()); if (cold) { await this.warm(st); this.stage = 'site'; } music(null); useShell.setState({ place: id }); await this.settle(); 
  }
  /** a few frames behind the sheet, so shaders are ready and the sky has formed */
  private async settle(): Promise<void> { this.fresh = false; const n = this.manual ? 1 : 3; for (let i = 0; i < n; i++) { this.frame(1 / 60); await nextFrame(); } this.input.flush(); set({ loading: null }); useShell.setState({ cover: 'clear' }); }
  private relaunch(): void { void this.fade(async () => { const last = get().lastFlight; if (last && this.returnTo && last.design.id + last.design.updatedAt !== get().design.id + get().design.updatedAt) set({ design: structuredClone(last.design) }); this.returnTo = null; const l = last && last.launch.site === get().launch.site ? last.launch : get().launch; set({ launch: { ...get().launch, position: l.position, tilt: l.tilt, azimuth: l.azimuth, railLength: l.railLength, weather: { ...get().launch.weather }, seed: (get().launch.seed % 9973) + 1 } }); const st = await this.openSite(get().launch.site); freshAnalysis(); this.setPhase('armed', { snap: null, events: [], countdown: null }); st.rearm(); music('field'); set({ loading: null }); }); }
  private async finish(r: FlightRecord, thumb: string | undefined): Promise<void> {
    await this.fade(async () => { const st = this.site!; set({ lastFlight: r }); this.setPhase('results', { snap: null }); st.enterResults(r, get().analysis, false); let t = thumb; if (!t) { st.update({ ...this.ctx, dt: 1 / 60 }); t = st.lateThumbnail(); } music('results'); if (st.afloat) toast('It came down in the sea. It floats, so nothing is lost.'); void db.saveFlight(r, t || undefined).catch(() => toast('That flight could not be saved in this browser.', { kind: 'bad' })); });
  }
  private replay(f: FlightRecord): void {
    if (this.phase === 'results' && get().lastFlight?.id === f.id) return; const back = this.phase === 'logbook' ? 'logbook' as const : null;
    void this.run(async () => { useShell.setState({ cover: this.site?.site === f.launch.site ? 'fade' : 'load' }); await wait(this.manual ? 0 : FADE_MS); const keep = get().launch; set({ launch: { ...f.launch } }); const st = await this.openSite(f.launch.site); set({ launch: { ...keep, site: f.launch.site, position: f.launch.position }, lastFlight: f }); this.setPhase('results', { snap: null }); st.enterResults(f, null, true); this.returnTo = back; music('results'); await this.settle(); });
  }
  private photo(): void { if (this.stage === 'none') return; try { const a = document.createElement('a'); a.href = this.engine.capture(1920, 1080); a.download = `apogee-${get().design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'rocket'}.jpg`; a.click(); useShell.setState({ flash: useShell.getState().flash + 1 }); } catch { toast('The photo did not come out.', { kind: 'bad' }); } }
  skipStep(): void { if (this.phase === 'field') this.site?.flow.skip(); }

  /* ---------- the loop ---------- */
  /** behind full-page screens the last picture stays up, softened, and the graphics chip rests */
  private freeze(f: boolean): void { this.frozen = f; this.freezeAfter = 0; document.documentElement.classList.toggle('gx-still', f); }
  frame(dt: number): void {
    if (this.lostContext) return; this.time += dt; const c = this.ctx; c.dt = dt; c.time = this.time; c.quality = this.engine.quality; this.input.poll(dt); if (TV && this.phase === 'title' && !get().settings.reducedMotion) emit('look', { dx: dt * .045, dy: 0 });
    if (this.stage === 'shop') this.shop?.update(c); else if (this.stage === 'site') this.site?.update(c); else return; if (TV) this.aside(dt); this.engine.render(c);
  }
  private side = 0;
  /** on the title the figure stands to the right of the name, and eases back to the middle once you start */
  private aside(dt: number): void {
    const to = this.phase === 'title' ? 1 : 0; if (this.side === to) return; this.side = this.side === 0 && to === 1 ? 1 : this.side + (to - this.side) * (1 - Math.exp(-dt * 5)); if (Math.abs(this.side - to) < .002) this.side = to;
    const cam = this.engine.camera; if (this.side === 0) cam.clearViewOffset(); else cam.setViewOffset(1600, 900, -400 * this.side, 0, 1600, 900);
  }
  start(): void { cancelAnimationFrame(this.raf); this.last = performance.now(); const f = (now: number): void => { this.raf = requestAnimationFrame(f); if (this.manual || document.hidden) { this.last = now; return; } const raw = (now - this.last) / 1000; this.last = now; if (this.frozen && this.freezeAfter-- <= 0) return; this.watch(raw); this.frame(Math.min(0.1, Math.max(0, raw))); }; this.raf = requestAnimationFrame(f); }
  /** far too slow even at the lowest resolution: step the tier down */
  private watch(raw: number): void {
    if (this.lostContext) return; // nothing is being drawn, so nothing is running well
    if (this.stable < 12 && useShell.getState().cover === 'clear' && (this.stable += Math.min(raw, .1)) >= 12) { guard.busy(null); guard.mark('steady'); guard.report('steady', { chip: this.chip, tier: this.engine.quality, phase: this.phase, frame: Math.round(this.pace * 10) / 10, size: [this.canvas.width, this.canvas.height] }); }
    this.pace += (raw * 1000 - this.pace) * .05;
    this.climb(raw);
    if (isXboxApp() && this.engine.quality === 'high') return; // made for this console: only the size of the picture moves, never what grows in the field
    if (get().settings.quality !== 'auto' || raw > 1 || useShell.getState().cover !== 'clear') return; this.slow = raw > 1 / 26 ? this.slow + raw : Math.max(0, this.slow - raw * 2); if (this.slow > 5) { this.slow = 0; const i = TIERS.indexOf(this.engine.quality); if (i > 0) this.quality(TIERS[i - 1]); }
  }
  /** a console starts light; once it has run smoothly for a while it gets the better picture */
  private climb(raw: number): void {
    if (this.climbed || !isXbox() || isXboxApp() || get().settings.quality !== 'auto' || useShell.getState().cover !== 'clear') return; this.smooth = raw < 1 / 45 ? this.smooth + raw : Math.max(0, this.smooth - raw * 3); if (this.smooth < 6) return;
    this.climbed = true; const q = guard.cap(cramped() ? 'low' : 'medium'); if (TIERS.indexOf(q) > TIERS.indexOf(this.engine.quality)) { guard.mark('climb'); guard.busy(q); this.stable = 0; this.quality(q); }
  }
  dispose(): void { cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.site?.dispose(); this.shop?.dispose(); this.character?.dispose(); this.input.dispose(); this.engine.dispose(); void THREE; void this.siteLoad; void this.fresh; }
}
/** The browser took the picture away. Say so, wait until it will give it back, and open again. */
export function comeBack(): void {
  const console_ = isXbox(), t0 = Date.now(), say = (title: string, text: string, reload = false): void => useShell.setState({ error: { title, text, reload } });
  if (isXboxApp() && (cramped() || guard.looping())) { say(cramped() ? 'The Xbox needs one setting' : 'The picture keeps dropping out', cramped() ? 'It is only giving the game a little memory. Go back to Dev Home, highlight Apogee, press the View button, choose View details and change App to Game. Then open it again.' : 'Press the Xbox button, highlight Apogee, press Menu, then Quit. Then open it again. Your game is saved.', true); return; }
  if (guard.looping()) { say('The picture keeps dropping out', console_ ? 'Close Edge completely: press the Xbox button, highlight Edge, press Menu, then Quit. Then open the game again.' : 'Close other tabs and apps, then start again. Your game is saved.', true); return; }
  say('Getting the picture back', 'It dropped out, so the game is opening again. ' + (isXboxApp() ? '' : 'This can take up to three minutes. ') + 'Your game is saved.');
  const again = (): void => { if (canDraw()) { location.reload(); return; } if (Date.now() - t0 > 200_000) { say(isXboxApp() ? 'The game needs a restart' : 'The browser needs a restart', isXboxApp() ? 'Press the Xbox button, highlight Apogee, press Menu, then Quit. Then open it again. Your game is saved.' : console_ ? 'Press the Xbox button, highlight Edge, press Menu, then Quit. Open Edge and the game again. Your game is saved.' : 'Close the browser completely, then open the game again. Your game is saved.', true); return; } setTimeout(again, 5000); };
  setTimeout(again, 1500);
}
/** does this browser have what the picture needs? */
export function canDraw(): boolean { try { const c = document.createElement('canvas').getContext('webgl2'); if (!c) return false; c.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch { return false; } }
