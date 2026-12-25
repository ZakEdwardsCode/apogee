/**
 * Controller menus, the way a console does them: a highlighted item, D-pad or left stick to move, A to choose, B to go back. No cursor, ever.
 * A screen that has things to choose wraps them in <Layer>. The layer opened last is the only one that listens.
 * Buttons with one fixed job (X to start, LB and RB for tabs) go in usePad().
 */
import { useEffect, useRef } from 'react';
import { TV } from './tv';

export type Btn = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'view' | 'menu' | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right';
export type Presses = Partial<Record<Btn, () => void>>;
const INDEX: Btn[] = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const KEYS: Record<string, Btn> = { Enter: 'a', Escape: 'b', KeyX: 'x', KeyY: 'y', KeyQ: 'lb', KeyE: 'rb', KeyM: 'menu', KeyV: 'view', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
type Dir = 'up' | 'down' | 'left' | 'right';
const isDir = (b: Btn): b is Dir => b === 'up' || b === 'down' || b === 'left' || b === 'right';

interface Entry { on: { current: Presses }; root: HTMLElement | null; /** what was highlighted, so closing a sheet puts you back */ last: HTMLElement | null }
const stack: Entry[] = []; const listeners = new Set<() => void>();
const top = (): Entry | undefined => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i]!.root) return stack[i]; return undefined; };
/** a menu is open, so walking and looking rest (Input reads this) */
export const menuOpen = (): boolean => !!top();

const CAN = 'button:not(:disabled),a[href],input:not(:disabled),[role=button],[data-nav]';
const shown = (e: HTMLElement): boolean => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert],[data-nav=off]'); };
export const items = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(CAN)].filter(shown);

let lit: HTMLElement | null = null;
export function focus(e: HTMLElement | null, scroll = true): void {
  if (lit && lit !== e) { lit.classList.remove('is-lit'); lit.removeAttribute('data-lit'); } lit = e; if (!e) return;
  e.classList.add('is-lit'); e.setAttribute('data-lit', ''); e.focus({ preventScroll: true }); if (scroll) e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); const t = top(); if (t) t.last = e;
}
export interface Box { left: number; right: number; top: number; bottom: number }
/** pure, so it can be tested: which box is next in a direction. Things straight ahead win over things off to the side. */
export function next(from: Box, all: Box[], dir: Dir): number {
  const cx = (b: Box): number => (b.left + b.right) / 2, cy = (b: Box): number => (b.top + b.bottom) / 2, flat = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = -1, least = Infinity;
  all.forEach((b, i) => {
    const ahead = flat ? (cx(b) - cx(from)) * sign : (cy(b) - cy(from)) * sign; if (ahead < 4) return;
    const gap = Math.max(0, flat ? (sign > 0 ? b.left - from.right : from.left - b.right) : sign > 0 ? b.top - from.bottom : from.top - b.bottom);
    const aside = flat ? Math.max(0, b.top - from.bottom, from.top - b.bottom) : Math.max(0, b.left - from.right, from.left - b.right), off = Math.abs(flat ? cy(b) - cy(from) : cx(b) - cx(from));
    // up and down take the next row, even when it is a short one
    const score = gap + aside * (flat ? 3 : 1.2) + off * .25; if (score < least) { least = score; best = i; }
  });
  return best;
}
function move(e: Entry, dir: Dir): void {
  const all = items(e.root!); if (!all.length) return; const now = lit && e.root!.contains(lit) && all.includes(lit) ? lit : null; if (!now) { focus(all[0]!); return; }
  if (now instanceof HTMLInputElement && now.type === 'range' && (dir === 'left' || dir === 'right')) { nudge(now, dir === 'right' ? 1 : -1); return; }
  const row = dir === 'left' || dir === 'right' ? now.closest('[data-row]') : null; // left and right stay inside a [data-row]
  const rest = all.filter((x) => x !== now && (!row || row.contains(x))), i = next(now.getBoundingClientRect(), rest.map((x) => x.getBoundingClientRect()), dir); if (i >= 0) { focus(rest[i]!); window.dispatchEvent(new CustomEvent('tv:move')); }
}
/** sliders: left and right change the value, faster the longer it is held */
function nudge(r: HTMLInputElement, by: number): void { const lo = +r.min || 0, hi = +(r.max || 100), st = +r.step || (hi - lo) / 100, k = Math.max(1, Math.round((hi - lo) / st / 100)) * (heldFor > 1.2 ? 4 : 1); const v = Math.max(lo, Math.min(hi, +r.value + by * st * k)); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(r, String(v)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }

let heldFor = 0;
export function press(b: Btn): void {
  const t = top();
  // newest first: a sheet's B wins over the screen behind it, and nothing behind an open layer is heard
  for (let i = stack.length - 1; i >= 0; i--) { const e = stack[i]!, f = e.on.current[b]; if (f) { f(); return; } if (e === t) break; }
  if (!t) return; if (isDir(b)) move(t, b); else if (b === 'a') { const all = items(t.root!); if (lit && all.includes(lit)) lit.click(); else if (all[0]) focus(all[0]); }
}
/** fixed jobs for buttons while a component is on screen */
export function usePad(on: Presses, active = true): void {
  const ref = useRef(on); ref.current = on;
  useEffect(() => { if (!active) return; const e: Entry = { on: ref, root: null, last: null }; stack.push(e); return () => { stack.splice(stack.indexOf(e), 1); }; }, [active]);
}
/** see <Layer> in Layer.tsx */
export function openLayer(root: HTMLElement, on: { current: Presses }): () => void {
  const e: Entry = { on, root, last: null }; stack.push(e); listeners.forEach((f) => f());
  const first = root.querySelector<HTMLElement>('[data-first]') ?? items(root)[0] ?? null; focus(first, false);
  return () => { stack.splice(stack.indexOf(e), 1); if (lit && root.contains(lit)) focus(null); const t = top(); if (t) focus(t.last && t.root!.contains(t.last) ? t.last : items(t.root!)[0] ?? null, false); listeners.forEach((f) => f()); };
}
export function startPad(): void {
  if (!TV) return; let prev: boolean[] = [], dir: Dir | null = null, wait = 0, last = performance.now();
  const loop = (now: number): void => {
    requestAnimationFrame(loop); const dt = (now - last) / 1000; last = now; const t = top();
    if (t && (!lit || !lit.isConnected || !t.root!.contains(lit))) { const all = items(t.root!); if (all.length) focus(all.find((x) => x.hasAttribute('data-first')) ?? all[0]!, false); }
    if (lit?.isConnected && !lit.classList.contains('is-lit')) lit.classList.add('is-lit'); // React rewrites class names when a choice changes; data-lit it leaves alone
    const g = navigator.getGamepads?.().find((p) => p?.connected); if (!g) { prev = []; return; }
    const on = g.buttons.map((q) => q.pressed || q.value > .5); INDEX.forEach((b, i) => { if (on[i] && !prev[i] && !isDir(b)) press(b); });
    const x = g.axes[0] ?? 0, y = g.axes[1] ?? 0, stick = !!t && Math.hypot(x, y) > .55; // out of menus the left stick walks
    const d: Dir | null = on[12] ? 'up' : on[13] ? 'down' : on[14] ? 'left' : on[15] ? 'right' : stick ? (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up') : null;
    if (d !== dir) { dir = d; heldFor = 0; wait = .38; if (d) press(d); } else if (d) { heldFor += dt; wait -= dt; if (wait <= 0) { wait = .11; press(d); } }
    const sy = g.axes[3] ?? 0; if (t && Math.abs(sy) > .2) { let e: HTMLElement | null = lit; while (e && e !== t.root && e.scrollHeight <= e.clientHeight + 2) e = e.parentElement; e?.scrollBy({ top: sy * 1100 * dt, behavior: 'instant' }); }
    prev = on;
  };
  requestAnimationFrame(loop);
  window.addEventListener('keydown', (e: KeyboardEvent) => { const b = KEYS[e.code]; if (!b || (e.target instanceof HTMLInputElement && e.target.type !== 'range')) return; if (menuOpen() || !/^(KeyE|Arrow)/.test(e.code)) { e.preventDefault(); e.stopPropagation(); press(b); } }, true);
}
