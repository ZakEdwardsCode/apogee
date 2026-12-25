/** Keyboard, mouse, gamepad and touch folded into one small state. */
import { on } from '@/core/store';
import { menuOpen } from '@/xbox/pad';
import { TV } from '@/xbox/tv';
import { padPointer } from './padPointer';

const typing = (e: Event): boolean => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };

export class Input {
  /** metres-per-pixel style look deltas gathered since the last read */
  private dx = 0; private dy = 0; private wheel = 0;
  private keys = new Set<string>(); private pad = { x: 0, y: 0, run: false }; private touch = { x: 0, y: 0 };
  private jumpQ = false; private interactQ = false; private off: (() => void)[] = []; private padPrev: boolean[] = []; private vx = 0; private vy = 0;
  private pointers = new Map<number, { x: number; y: number; moved: number; t: number }>(); private pinch = 0;
  /** lock the pointer when the picture is clicked (walking about) */
  wantLock = false; enabled = true;
  /** seconds since the player last moved the view themselves */
  lookIdle = 99;
  /** a tap or click on the picture that was not a drag */
  onTap: ((x: number, y: number) => void) | null = null;
  /** clicking to grab the pointer also counts as the player's first gesture */
  onGesture: (() => void) | null = null;
  onKey: ((code: string) => void) | null = null;

  constructor(private el: HTMLElement) {
    const l = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions): void => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    l(window, 'keydown', (e) => {
      if (!this.enabled || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; this.onGesture?.();
      const onButton = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement;
      if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
      if (/^(Arrow|Space)/.test(e.code) && this.wantLock) e.preventDefault();
      if (e.repeat) return; this.keys.add(e.code); if (e.code === 'Space') this.jumpQ = true; if (e.code === 'KeyE' || e.code === 'Enter') this.interactQ = true; this.onKey?.(e.code);
    });
    l(window, 'keyup', (e) => { this.keys.delete(e.code); }); l(window, 'blur', () => { this.keys.clear(); this.pointers.clear(); });
    l(el, 'pointerdown', (e) => {
      this.onGesture?.(); if (!this.enabled || document.pointerLockElement === el) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() }); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
      if (this.pointers.size === 2) this.pinch = this.spread();
    });
    l(window, 'pointermove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === el) { this.turn(e.movementX, e.movementY); return; }
      const p = this.pointers.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
      if (this.pointers.size === 2) { const s = this.spread(); this.wheel += (this.pinch - s) * 0.012; this.pinch = s; return; } if (p.moved > 4) this.turn(dx, dy);
    });
    const up = (e: PointerEvent): void => {
      const p = this.pointers.get(e.pointerId); if (!p) return; this.pointers.delete(e.pointerId);
      if (e.type === 'pointerup' && p.moved < 6 && performance.now() - p.t < 400) { this.onTap?.(e.clientX, e.clientY); if (this.wantLock && e.pointerType === 'mouse') { try { void (el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { /* drag still works */ }); } catch { /* drag still works */ } } }
    };
    l(window, 'pointerup', up); l(window, 'pointercancel', up);
    l(el, 'wheel', (e) => { e.preventDefault(); this.wheel += Math.max(-1.5, Math.min(1.5, e.deltaY / 100)); }, { passive: false });
    l(el, 'contextmenu', (e) => e.preventDefault());
    this.off.push(on('move', (m) => { this.touch.x = m.x; this.touch.y = m.y; }), on('look', (m) => { this.dx += m.dx; this.dy += m.dy; this.lookIdle = 0; }), on('interact', () => { this.interactQ = true; }));
  }
  private spread(): number { const [a, b] = [...this.pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  private turn(dx: number, dy: number): void { this.dx += dx * 0.0032; this.dy += dy * 0.0032; if (dx || dy) this.lookIdle = 0; }
  get dragging(): boolean { return [...this.pointers.values()].some((p) => p.moved > 4); }
  get locked(): boolean { return document.pointerLockElement === this.el; }
  releaseLock(): void { if (this.locked) document.exitPointerLock(); }

  poll(dt: number): void {
    this.lookIdle += dt; const g = navigator.getGamepads?.().find((p) => p?.connected); if (!g || (TV ? menuOpen() : padPointer.on)) { this.pad.x = this.pad.y = 0; this.vx = this.vy = 0; this.padPrev = g?.buttons.map((x) => x.pressed) ?? []; return; }
    const dz = (v: number): number => Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84; const b = (i: number): boolean => !!g.buttons[i]?.pressed, hit = (i: number): boolean => b(i) && !this.padPrev[i];
    if (TV) { const x = g.axes[0] ?? 0, y = g.axes[1] ?? 0, m = Math.hypot(x, y), k = m < 0.14 ? 0 : Math.min(1, (m - 0.14) / 0.78) / m; this.pad.x = x * k; this.pad.y = -y * k; this.wheel += ((g.buttons[6]?.value ?? 0) - (g.buttons[7]?.value ?? 0)) * dt * 6; } // round dead zone: no snapping to north, south, east and west
    else { this.pad.x = dz(g.axes[0] ?? 0); this.pad.y = -dz(g.axes[1] ?? 0); this.pad.run = b(10) || b(5) || b(7); }
    // the view speeds up and slows down over a few hundredths of a second instead of starting dead
    const lx = dz(g.axes[2] ?? 0), ly = dz(g.axes[3] ?? 0), e = 1 - Math.exp(-22 * dt); this.vx += (lx * Math.abs(lx) * 2.8 - this.vx) * e; this.vy += (ly * Math.abs(ly) * 2 - this.vy) * e; this.dx += this.vx * dt; this.dy += this.vy * dt; if (lx || ly) this.lookIdle = 0;
    if (!TV) { if (hit(0)) this.jumpQ = true; if (hit(2) || hit(3)) this.interactQ = true; if (hit(4)) this.onKey?.('KeyC'); if (b(12)) this.wheel -= dt * 3; if (b(13)) this.wheel += dt * 3; } // on the Xbox the screens own the buttons
    this.padPrev = g.buttons.map((x) => x.pressed);
  }
  /** x right, y forwards, length up to 1 */
  move(out: { x: number; y: number }): { x: number; y: number } {
    const k = (...c: string[]): number => (c.some((q) => this.keys.has(q)) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.pad.x + this.touch.x, y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.pad.y + this.touch.y;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } out.x = x; out.y = y; return out;
  }
  get run(): boolean { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.pad.run || Math.hypot(this.touch.x, this.touch.y) > 0.92; }
  /** 0 walking .. 1 running. On the Xbox it comes from how far the left stick is pushed; undefined means there is only walk or run */
  get pace(): number | undefined { if (!TV || !(this.pad.x || this.pad.y)) return undefined; const k = Math.min(1, Math.max(0, (Math.hypot(this.pad.x, this.pad.y) - 0.45) / 0.5)); return k * k * (3 - 2 * k); }
  down(code: string): boolean { return this.keys.has(code); }
  look(out: { x: number; y: number }): { x: number; y: number } { out.x = this.dx; out.y = this.dy; this.dx = this.dy = 0; return out; }
  zoom(): number { const w = this.wheel; this.wheel = 0; return w; }
  takeJump(): boolean { const j = this.jumpQ; this.jumpQ = false; return j; }
  takeInteract(): boolean { const j = this.interactQ; this.interactQ = false; return j; }
  /** forget anything pressed during a fade */
  flush(): void { this.jumpQ = this.interactQ = false; this.dx = this.dy = this.wheel = 0; }
  dispose(): void { this.releaseLock(); this.off.forEach((f) => f()); }
}
