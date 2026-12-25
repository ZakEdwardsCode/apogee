/** In the Xbox app there is no browser pointer, so the controller moves one of ours: left stick points, A presses, right stick scrolls, B goes back. */
import { useGame } from '@/core/store';

const DEAD = 0.18, dz = (v: number): number => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));
export function startPadPointer(): () => void {
  const el = document.createElement('div'); el.className = 'gx-pad'; el.setAttribute('aria-hidden', 'true'); document.body.append(el);
  let x = innerWidth / 2, y = innerHeight * .6, prev: boolean[] = [], raf = 0, last = performance.now(), free = false, held: Element | null = null, range: HTMLInputElement | null = null, over: Element | null = null, phase = '';
  const at = (): Element | null => document.elementFromPoint(x, y);
  const fire = (t: Element, type: string, down: boolean): void => { const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: type.endsWith('move') ? -1 : 0, buttons: down ? 1 : 0, view: window }; t.dispatchEvent(new PointerEvent(type, o)); };
  const slide = (): void => { if (!range) return; const r = range.getBoundingClientRect(), lo = +range.min || 0, hi = +(range.max || 100), st = +range.step || 0, k = Math.max(0, Math.min(1, (x - r.left) / r.width)); let v = lo + k * (hi - lo); if (st) v = lo + Math.round((v - lo) / st) * st; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(range, String(v)); range.dispatchEvent(new Event('input', { bubbles: true })); };
  const scroller = (): Element | null => { for (let e = at(); e; e = e.parentElement) { const s = getComputedStyle(e); if ((/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2)) return e; } return null; };
  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now; const g = navigator.getGamepads?.().find((p) => p?.connected); if (!g) { el.classList.remove('is-on'); return; }
    const p = useGame.getState().phase; if (p !== phase) { phase = p; free = false; }
    const b = (i: number): boolean => !!g.buttons[i]?.pressed, hit = (i: number): boolean => b(i) && !prev[i], sheet = !!document.querySelector('.ak-scrim');
    if (hit(9) || hit(8)) free = !free; // Menu or View: swap between walking and pointing
    const on = p !== 'field' || free || sheet; padPointer.on = on; el.classList.toggle('is-on', on);
    if (on) {
      const mx = dz(g.axes[0] ?? 0), my = dz(g.axes[1] ?? 0), m = Math.hypot(mx, my), v = innerHeight * (.35 + 1.05 * m) * dt;
      if (m) { x = Math.max(2, Math.min(innerWidth - 2, x + mx * v)); y = Math.max(2, Math.min(innerHeight - 2, y + my * v)); }
      const t = at(), target = t?.closest('button,a,input,label,[role=tab],[role=radio],[role=switch]') ?? null; el.classList.toggle('is-over', !!target); el.style.transform = `translate(${x}px,${y}px)`;
      if (target !== over) { over?.classList.remove('is-pad-over'); target?.classList.add('is-pad-over'); over = target; }
      if (m && (held || t)) fire(held ?? t!, 'pointermove', !!held); if (m && range) slide();
      if (hit(0) && t) { held = t; fire(t, 'pointerdown', true); if (t instanceof HTMLInputElement && t.type === 'range') { range = t; slide(); } else if (target instanceof HTMLElement) target.focus({ preventScroll: true }); el.classList.add('is-down'); }
      if (!b(0) && held) { fire(held, 'pointerup', false); const c = held; held = null; if (range) { range.dispatchEvent(new Event('change', { bubbles: true })); range = null; } else { const now_ = at(); const hitEl = now_ && (c.contains(now_) || now_.contains(c)) ? c : null; if (hitEl) hitEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window })); } el.classList.remove('is-down'); }
      const sx = dz(g.axes[2] ?? 0), sy = dz(g.axes[3] ?? 0); if (sx || sy) { const s = scroller(); if (s) s.scrollBy({ left: sx * 1100 * dt, top: sy * 1100 * dt, behavior: 'instant' }); }
      if (hit(1)) { const back = [...document.querySelectorAll<HTMLElement>('.ak-scrim [aria-label="Close"], .ak-scrim button')].find((q) => /^(Close|Cancel|Back|Done)/.test(q.ariaLabel ?? q.innerText)); if (back) back.click(); else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); }
    } else if (over) { over.classList.remove('is-pad-over'); over = null; }
    prev = g.buttons.map((q) => q.pressed);
  };
  raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); el.remove(); };
}
/** while our pointer is out the walking controls rest */
export const padPointer = { on: false };
