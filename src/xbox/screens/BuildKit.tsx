/** The settings kit for a television: rows you move between with up and down and change with left and right. Shared by the workshop, results and logbook. */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import type { EquationId } from '@/learn/ids';
import { onLocked, buy, chapterOf, useCareer } from '@/career/state';
import { lockOn, type Upgrade } from '@/career/parts';
import { useGame } from '@/core/store';
import type { FlightRecord } from '@/core/types';
import { Icon, PAINTS, colourOf, cx, format, num, toast, uiSound, unitFor, type ButtonProps, type IconName, type SliderProps, type StatProps } from '@/ui/kit';
import type { Skin } from '@/ui/workshop/skin';
import { Glyph, Hints, type Pic } from '../Glyph';
import { Layer } from '../Layer';
import { focus, items, next, type Presses } from '../pad';
import { typeText } from './BuildKeys';
import './Build.css';

export const money = (v: number): string => `£${Math.round(v).toLocaleString('en-GB')}`;

/* ---------- moving about ---------- */
type Dir = 'left' | 'right' | 'up' | 'down';
export interface RowActs extends Presses { /** the equation behind this row */ eq?: { id: EquationId; stage?: number; flight?: FlightRecord | null } }
const rows = new WeakMap<Element, { current: RowActs }>();
const lit = (): HTMLElement | null => document.querySelector<HTMLElement>('.is-lit');
export const litRow = (): RowActs | undefined => { const e = lit(); return e ? rows.get(e)?.current : undefined; };
function step(dir: Dir): void {
  const now = lit(), root = now?.closest<HTMLElement>('.bx-layer'); if (!now || !root) return; const rest = items(root).filter((x) => x !== now), i = next(now.getBoundingClientRect(), rest.map((x) => x.getBoundingClientRect()), dir);
  if (i >= 0) { focus(rest[i]!, false); window.dispatchEvent(new CustomEvent('tv:move')); }
  // nothing more to highlight that way, but there may be more to read
  else if (dir === 'up' || dir === 'down') root.querySelector('.bx-glide')?.dispatchEvent(new CustomEvent('bx:nudge', { detail: dir === 'down' ? 150 : -150 }));
}
const does = (b: 'left' | 'right') => (): void => { const f = litRow()?.[b]; if (f) f(); else step(b); };
/** React rewrites the class list when a class changes, which would take the highlight off the item that has it */
export function useKeepLit(ref: { current: HTMLElement | null }): void { useLayoutEffect(() => { const e = ref.current; if (e && document.activeElement === e) e.classList.add('is-lit'); }); }
/** a <Layer> whose rows can take left and right for themselves */
export function Panel({ on, className, children, ...rest }: { on?: Presses; children: ReactNode } & HTMLAttributes<HTMLDivElement>): ReactNode {
  return <Layer className={cx('bx-layer', className)} on={{ left: does('left'), right: does('right'), up: () => step('up'), down: () => step('down'), a: () => { const e = lit(), f = litRow()?.a; if (f) f(); else e?.click(); }, y: () => { const q = litRow()?.eq; if (q) explain(q.id, q.stage, q.flight); }, ...on }} {...rest}>{children}</Layer>;
}
/** how big a step to take: one at first, more the longer the button is held */
let was = 0, count = 0, way = 0;
export function pace(dir: number): number { const now = performance.now(); count = dir === way && now - was < 200 ? count + 1 : 0; way = dir; was = now; return count < 6 ? 1 : count < 18 ? 3 : 8; }

/** A list taller than its space: it slides so the highlighted row is always in view. Nothing to scroll. */
export function Glide({ children, className }: { children: ReactNode; className?: string }): ReactNode {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), at = useRef(0);
  const place = useCallback((): void => {
    const b = box.current, n = inner.current; if (!b || !n) return; const H = b.clientHeight, all = n.offsetHeight, e = n.querySelector<HTMLElement>('.is-lit') ?? (n.contains(document.activeElement) ? document.activeElement as HTMLElement : null); let y = at.current;
    if (e && e.offsetHeight < H) { const r = e.getBoundingClientRect(), m = n.getBoundingClientRect(), t = r.top - m.top, d = t + r.height, edge = Math.min(74, Math.max(0, (H - r.height) / 2)); if (t - edge < y) y = t - edge; if (d + edge > y + H) y = d + edge - H; }
    y = Math.max(0, Math.min(all - H, y)); if (Math.abs(y - at.current) > .5) { at.current = y; n.style.transform = `translateY(${-y}px)`; } b.classList.toggle('is-above', y > 2); b.classList.toggle('is-below', y < all - H - 2);
  }, []);
  useLayoutEffect(() => { const o = new ResizeObserver(place); o.observe(inner.current!); o.observe(box.current!); return () => o.disconnect(); }, [place]);
  useEffect(() => { const b = box.current!, f = (e: Event): void => { const n = inner.current!, room = Math.max(0, n.offsetHeight - b.clientHeight), y = Math.max(0, Math.min(room, at.current + (e as CustomEvent<number>).detail)); at.current = y; n.style.transform = `translateY(${-y}px)`; b.classList.toggle('is-above', y > 2); b.classList.toggle('is-below', y < room - 2); }; b.addEventListener('bx:nudge', f); return () => b.removeEventListener('bx:nudge', f); }, []);
  return <div ref={box} className={cx('bx-glide', className)} onFocus={() => place()}><div ref={inner}>{children}</div></div>;
}

/* ---------- what opens over a screen ---------- */
interface Over { eq: { id: EquationId; stage?: number; flight?: FlightRecord | null } | null; offer: Upgrade | null; ask: { title: string; text: string; yes: string; no?: string; bad?: boolean; run: () => void } | null }
export const useOver = create<Over>()(() => ({ eq: null, offer: null, ask: null }));
export function explain(id: EquationId, stage?: number, flight?: FlightRecord | null): void { uiSound('open'); useOver.setState({ eq: { id, stage, flight } }); }
export const askFirst = (ask: Over['ask']): void => useOver.setState({ ask });
/** the change that was refused, so buying the part finishes the job */
let retry: (() => void) | null = null; const attempt = (f: () => void): void => { retry = f; f(); retry = null; };
let again: (() => void) | null = null;
/** the career says no to a part: offer to buy it on the spot */
export function useOffers(): void { useEffect(() => { onLocked((u) => { again = retry; uiSound('open'); useOver.setState({ offer: u }); }); return () => onLocked((u) => toast(`You need ${u.name} for that. It is ${money(u.price)} in the shop.`, { kind: 'bad' })); }, []); }
export function OfferBox(): ReactNode {
  const u = useOver((s) => s.offer), c = useCareer(); if (!u) return null; const shut = (): void => useOver.setState({ offer: null }), soon = u.chapter > chapterOf(c), poor = c.cash < u.price;
  const get = (): void => { if (soon || poor || !buy(u)) { uiSound('error'); return; } uiSound('success'); shut(); toast(`${u.name} is yours`, { kind: 'good' }); const f = again; again = null; if (f) attempt(f); };
  return <div className="ak-root bx-veil"><Panel className="bx-ask" on={{ b: shut, a: soon || poor ? shut : get }}>
    <span className="bx-ask-icon"><Icon name={u.icon as IconName} size={44} /></span><h2>{u.name}</h2><p>{u.blurb}</p><div className="bx-price"><b>{money(u.price)}</b><span>You have {money(c.cash)}</span></div>
    {soon ? <p className="bx-warn">The shop sells this from chapter {u.chapter}.</p> : poor ? <p className="bx-warn">You need {money(u.price - c.cash)} more. A job or two should do it.</p> : null}
    <Hints of={soon || poor ? [['a', 'Back to the rocket']] : [['a', `Buy for ${money(u.price)}`], ['b', 'Not now']]} /></Panel></div>;
}
export function AskBox(): ReactNode {
  const q = useOver((s) => s.ask); if (!q) return null; const shut = (): void => useOver.setState({ ask: null });
  return <div className="ak-root bx-veil"><Panel className="bx-ask" on={{ b: shut, a: () => { shut(); q.run(); } }}><h2>{q.title}</h2><p>{q.text}</p><Hints of={[['a', q.yes], ['b', q.no ?? 'Never mind']]} /></Panel></div>;
}

/* ---------- tabs ---------- */
export function BumperTabs<T extends string>({ of, value }: { of: { id: T; label: string }[]; value: T }): ReactNode {
  return <div className="bx-tabs" role="tablist">{of.length > 1 && <Glyph b="lb" />}{of.map((o) => <span key={o.id} role="tab" aria-selected={o.id === value}>{o.label}</span>)}{of.length > 1 && <Glyph b="rb" />}</div>;
}
export function turn<T>(of: { id: T }[], value: T, by: number): T { const i = of.findIndex((o) => o.id === value); uiSound('tap'); return of[(i + by + of.length) % of.length]!.id; }
export const Foot = ({ of }: { of: ([Pic, string] | false | null | undefined)[] }): ReactNode => <div className="bx-foot"><Hints of={of.filter((x): x is [Pic, string] => !!x)} /></div>;

/* ---------- groups of settings ---------- */
export interface Groups { now: string; of: (key: string, more: boolean) => string; note: (g: string, n: number) => void; help: HTMLElement | null; aside: HTMLElement | null }
export const GroupCtx = createContext<Groups>({ now: '', of: () => '', note: () => { /* no groups here */ }, help: null, aside: null });
const InMore = createContext(false);

export interface RowProps { name: string; control?: string; acts: RowActs; hint?: ReactNode; warn?: boolean; className?: string; style?: CSSProperties; hints?: [Pic, string][]; children: ReactNode; first?: boolean }
export function Row({ name, control, acts, hint, warn, className, style, children, first }: RowProps): ReactNode {
  const g = useContext(GroupCtx), more = useContext(InMore), mine = g.of(control ?? name, more), ref = useRef<HTMLDivElement>(null), a = useRef(acts), [on, setOn] = useState(false), note = g.note; a.current = acts; useKeepLit(ref);
  useEffect(() => { note(mine, 1); return () => note(mine, -1); }, [mine, note]);
  const here = mine === g.now; useLayoutEffect(() => { if (here && ref.current) rows.set(ref.current, a); }, [here]);
  if (!here) return null;
  return <div ref={ref} data-nav="" data-row={control ?? name} data-first={first ? '' : undefined} tabIndex={-1} className={cx('bx-row', className)} style={style} onFocus={() => setOn(true)} onBlur={() => setOn(false)}>{children}{on && g.help && createPortal(<HelpLine warn={warn} eq={!!acts.eq}>{hint}</HelpLine>, g.help)}</div>;
}
const HelpLine = ({ warn, eq, children }: { warn?: boolean; eq: boolean; children: ReactNode }): ReactNode => <><p className={cx(warn && 'is-warn')}>{children}</p>{eq && <span><Glyph b="y" />See the sum</span>}</>;

/* ---------- each kind of row ---------- */
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
function nice(raw: number): number { const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
/** the same rules as the phone's slider: limits set by other parts, a green stretch, a hatched stretch you cannot reach */
function Slide(p: SliderProps): ReactNode {
  const { value, min, max, log } = p, imperial = useGame((s) => s.settings.imperial), u = unitFor(p.quantity, max, imperial), mul = Math.abs(u.mul), fine = p.step ?? nice(((max - min) * mul) / 250) / mul;
  const lo = Math.max(min, p.limitMin ?? min), hi = Math.min(max, Math.max(lo, p.limitMax ?? max)), live = useRef(value), [bump, setBump] = useState(false), from = useRef(value), timer = useRef(0), [, tick] = useState(0); live.current = value;
  const toK = (v: number): number => clamp(log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), 0, 1), dpOf = (s: number): number => p.dp ?? clamp(-Math.floor(Math.log10(s * mul) + 1e-6), 0, 3);
  const stepAt = (v: number): number => (log && !p.step ? Math.max(1e-9, Math.min(nice(v * .015 * mul) / mul, fine)) : fine);
  const go = (dir: number): void => {
    const s = stepAt(live.current), n = pace(dir), v0 = live.current; let v = Math.round((v0 + dir * s * n) / s) * s; const out = (v > hi + s * .01 && hi < max) || (v < lo - s * .01 && lo > min); v = clamp(v, lo, hi); setBump(out);
    clearTimeout(timer.current); if (Math.abs(from.current - v0) < 1e-12) from.current = v0; timer.current = window.setTimeout(() => { from.current = live.current; setBump(false); tick((k) => k + 1); }, 1600);
    if (Math.abs(v - v0) > s * 1e-3) { uiSound('slide'); attempt(() => p.onChange(v)); } else if (out) uiSound('error');
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const over = value > hi * (1 + 1e-6) || value < lo * (1 - 1e-6) - 1e-12, warn = (bump || over) && !!p.limitText, shown = num(value * u.mul + u.add, dpOf(stepAt(value))), d = (value - from.current) * u.mul, pc = (k: number): string => `${k * 100}%`;
  return <Row name={p.label} control={p.id} acts={{ left: () => go(-1), right: () => go(1), a: () => { /* nothing to press */ }, eq: p.eq && { id: p.eq, stage: p.stage } }} hint={warn ? p.limitText : p.hint} warn={warn} className={cx('bx-slide', warn && 'is-limit')} style={{ '--c': colourOf(p.quantity).fill, '--k': pc(toK(value)) } as CSSProperties}>
    <span className="bx-name">{p.label}</span><span className="bx-read">{Math.abs(d) > stepAt(value) * mul * .05 && !p.display && <em>{d > 0 ? '+' : ''}{num(d, dpOf(stepAt(value)))}</em>}{p.display ? <b>{p.display(value)}</b> : <><b>{shown}</b><small>{u.unit}</small></>}</span>
    <span className="bx-track">{p.sweet && <i className="is-sweet" style={{ left: pc(toK(p.sweet[0])), right: pc(1 - toK(p.sweet[1])) }} />}{hi < max && <i className="is-nogo" style={{ left: pc(toK(hi)), right: 0 }} />}{lo > min && <i className="is-nogo" style={{ left: 0, right: pc(1 - toK(lo)) }} />}<i className="is-fill" /><i className="is-thumb" /></span></Row>;
}
interface Opt { id: string; label: string; note?: string; disabled?: boolean }
function Choose({ name, control, options, value, onChange, draw, lock }: { name: string; control?: string; options: Opt[]; value: string; onChange: (v: string) => void; draw?: (id: string, on: boolean) => ReactNode; lock?: string }): ReactNode {
  const c = useCareer(), shut = (id: string): Upgrade | null => (c.on && lock ? lockOn(`${lock}:${id}`, c.owned) : null), [look, setLook] = useState<string | null>(null), at = look ?? value, o = options.find((x) => x.id === at) ?? options[0]!, need = shut(o.id), i = options.indexOf(o);
  useEffect(() => setLook(null), [value]);
  const go = (d: number): void => { const n = options[(i + d + options.length) % options.length]!; uiSound('snap'); if (shut(n.id)) { setLook(n.id); return; } setLook(n.id); attempt(() => onChange(n.id)); };
  return <Row name={name} control={control} acts={{ left: () => go(-1), right: () => go(1), a: () => { if (need) attempt(() => onChange(o.id)); else go(1); } }} hint={need ? <>{o.note} <b className="bx-lock"><Glyph b="a" /> Buy {need.name}, {money(need.price)}</b></> : o.note} className={cx('bx-choose', !!draw && 'has-art', !!need && 'is-shut')}>
    <span className="bx-name">{name}</span><span className="bx-pick"><Icon name="left" size={24} />{draw && <i className="bx-art">{draw(o.id, true)}</i>}<b>{o.label}</b>{need && <em><Icon name="lock" size={18} />{money(need.price)}</em>}<Icon name="right" size={24} /></span>
    <span className="bx-dots">{options.map((x) => <i key={x.id} className={cx(x.id === o.id && 'is-on', x.id === value && 'is-set', !!shut(x.id) && 'is-shut')} />)}</span></Row>;
}
const NAMES = ['White', 'Ink', 'Grey', 'Marmalade', 'Sunshine', 'Raspberry', 'Sky', 'Navy', 'Leaf', 'Violet', 'Pink', 'Lagoon'];
function Paints({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }): ReactNode {
  const i = PAINTS.findIndex((c) => c.toLowerCase() === value.toLowerCase()), n = PAINTS.length + 1, at = i < 0 ? PAINTS.length : i, [mix, setMix] = useState(i < 0), here = mix ? PAINTS.length : at;
  const go = (d: number): void => { const k = (here + d + n) % n; uiSound('tap'); if (k === PAINTS.length) { setMix(true); return; } setMix(false); onChange(PAINTS[k]!); };
  return <><Row name={label} acts={{ left: () => go(-1), right: () => go(1), a: () => { if (mix) useMixer.setState({ of: { label, value, onChange } }); } }} hint={mix ? <><b className="bx-lock"><Glyph b="a" /> Mix your own colour</b></> : NAMES[at]} className="bx-paints">
    <span className="bx-name">{label}</span><span className="bx-swatches">{PAINTS.map((c, k) => <i key={c} className={cx(k === here && 'is-on')} style={{ background: c }} />)}<i className={cx('is-mix', mix && 'is-on')} style={i < 0 ? { background: value } : undefined}><Icon name="plus" size={16} /></i></span></Row></>;
}
const useMixer = create<{ of: { label: string; value: string; onChange: (h: string) => void } | null }>()(() => ({ of: null }));
const toHsl = (hex: string): [number, number, number] => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255) as [number, number, number], hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; };
const toHex = (h: number, s: number, l: number): string => '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
export function Mixer(): ReactNode { const m = useMixer((s) => s.of); return m && <MixerBox key={m.label} m={m} />; }
function MixerBox({ m }: { m: { label: string; value: string; onChange: (h: string) => void } }): ReactNode {
  const [c, setC] = useState(() => toHsl(m.value)), shut = (): void => useMixer.setState({ of: null }), put = (i: number, v: number): void => { const n = [...c] as [number, number, number]; n[i] = v; setC(n); m.onChange(toHex(...n)); }, hex = toHex(...c);
  return <div className="ak-root bx-veil is-side"><GroupCtx.Provider value={{ now: '', of: () => '', note: () => { /* one group */ }, help: null, aside: null }}><Panel className="bx-ask is-mixer" on={{ b: shut, a: shut }}><h2>{m.label}</h2><span className="bx-blob" style={{ background: hex }} />
    <Slide label="Hue" quantity="angle" value={c[0] * Math.PI / 180} min={0} max={Math.PI * 2} step={Math.PI / 45} display={(v) => `${Math.round(v * 180 / Math.PI)}°`} onChange={(v) => put(0, Math.min(359.9, v * 180 / Math.PI))} /><Slide label="Strength" quantity="percent" value={c[1]} min={0} max={1} step={.02} dp={0} onChange={(v) => put(1, v)} /><Slide label="Lightness" quantity="percent" value={c[2]} min={0} max={1} step={.02} dp={0} onChange={(v) => put(2, v)} />
    <Hints of={[['dpad', 'Change'], ['a', 'Done']]} /></Panel></GroupCtx.Provider></div>;
}
function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }): ReactNode {
  const flip = (): void => { uiSound('snap'); attempt(() => onChange(!checked)); };
  return <Row name={label} acts={{ a: flip, left: () => checked && flip(), right: () => !checked && flip() }} hint={hint} className={cx('bx-switch', checked && 'is-on')}><span className="bx-name">{label}</span><span className="bx-toggle"><b>{checked ? 'On' : 'Off'}</b><i /></span></Row>;
}
function Press({ children, onClick, variant, icon, disabled }: ButtonProps): ReactNode {
  const name = typeof children === 'string' ? children : 'button'; const go = (): void => { uiSound('tap'); attempt(() => (onClick as (() => void) | undefined)?.()); };
  if (disabled) return null; return <Row name={name} acts={{ a: go }} className={cx('bx-press', variant === 'danger' && 'is-bad')}><b>{icon && <Icon name={icon} size={24} />}{children}</b><Glyph b="a" /></Row>;
}
const Scale = ({ onChange }: { onChange: (k: number) => void }): ReactNode => <Row name="Whole rocket" acts={{ left: () => { uiSound('snap'); onChange(1 / 1.1); }, right: () => { uiSound('snap'); onChange(1.1); } }} hint="Makes every part bigger or smaller together, a tenth at a time." className="bx-choose"><span className="bx-name">Whole rocket</span><span className="bx-pick"><Icon name="minus" size={24} /><b>Resize by 10%</b><Icon name="plus" size={24} /></span></Row>;

/** a number on a tile; Y shows where it comes from */
export function Tile({ label, value, quantity, eq, stage, flight, baseline, goodWhen, dp, note, best, className }: StatProps & { best?: ReactNode }): ReactNode {
  const imperial = useGame((s) => s.settings.imperial), f = format(value, quantity, { imperial, dp }), d = baseline != null && value != null ? value - baseline : 0, some = Math.abs(d) > Math.max(1e-9, Math.abs(value ?? 0) * .002), df = some ? format(d, quantity, { imperial, signed: true, ref: value ?? undefined, dp }) : null, ref = useRef<HTMLDivElement>(null), a = useRef<RowActs>({}); a.current = { eq: eq && { id: eq, stage, flight } };
  useLayoutEffect(() => { if (ref.current) rows.set(ref.current, a); }, []);
  return <div ref={ref} data-nav={eq ? '' : undefined} tabIndex={-1} className={cx('bx-tile', className)} style={{ '--c': colourOf(quantity).fill } as CSSProperties}><span>{label}</span><b>{f.unit === 'Mach' && <small>Mach </small>}{f.value}{f.unit && f.unit !== 'Mach' && <small>{f.unit}</small>}{df && <em className={cx(goodWhen && ((d > 0) === (goodWhen === 'up') ? 'is-good' : 'is-poor'))}>{df.text}</em>}</b>{note && <p>{note}</p>}{best}</div>;
}
/** something with no value of its own that can still be highlighted, such as a sentence with an equation behind it */
export function Spot({ acts, className, children, first }: { acts?: RowActs; className?: string; children: ReactNode; first?: boolean }): ReactNode {
  const ref = useRef<HTMLDivElement>(null), a = useRef<RowActs>({}); a.current = acts ?? {}; useKeepLit(ref); useLayoutEffect(() => { if (ref.current) rows.set(ref.current, a); }, []);
  return <div ref={ref} data-nav="" data-first={first ? '' : undefined} tabIndex={-1} className={cx('bx-spot', className)}>{children}</div>;
}

const Beside = ({ children }: { children: ReactNode }): ReactNode => { const g = useContext(GroupCtx); return g.aside ? createPortal(children, g.aside) : null; };
export const TV_SKIN: Skin = {
  Slider: Slide, Stat: Tile, Swatches: Paints, Toggle: Switch, Button: Press, Resize: Scale, Aside: Beside,
  More: ({ children }) => <InMore.Provider value>{children}</InMore.Provider>,
  PickGrid: (({ options, value, onChange, label, draw, lock }: { options: Opt[]; value: string; onChange: (v: string) => void; label: string; draw: (id: string, on: boolean) => ReactNode; lock?: string }) => <Choose name={label} options={options} value={value} onChange={onChange} draw={draw} lock={lock} />) as unknown as Skin['PickGrid'],
  Segmented: (({ options, value, onChange, label }: { options: Opt[]; value: string; onChange: (v: string) => void; label: string }) => <Choose name={label} options={options} value={value} onChange={onChange} />) as unknown as Skin['Segmented'],
  TextField: ({ label, value, maxLength, placeholder, onChange }) => <Row name={label} acts={{ a: () => typeText({ title: label, value: String(value ?? ''), max: maxLength ?? 32, done: (v) => onChange?.({ target: { value: v } } as unknown as Parameters<NonNullable<typeof onChange>>[0]) }) }} className="bx-press"><span className="bx-name">{label}</span><b>{String(value ?? '') || <i>{placeholder}</i>}</b><Glyph b="a" /></Row>,
};
/** one group holding everything, for short lists of choices */
export function OneGroup({ children, help }: { children: ReactNode; help?: HTMLElement | null }): ReactNode { const v = useMemo<Groups>(() => ({ now: '', of: () => '', note: () => { /* one group */ }, help: help ?? null, aside: null }), [help]); return <GroupCtx.Provider value={v}>{children}</GroupCtx.Provider>; }
export { Choose, Slide, Switch, Press };
