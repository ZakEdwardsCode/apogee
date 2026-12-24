import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './icons';
import { uiSound } from './sound';

export const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

/* ---------- Buttons ---------- */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = the one orange thing to do next; secondary = white with outline; quiet = text only */
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 's' | 'm' | 'l';
  icon?: IconName; iconRight?: IconName;
  /** fill the row */
  block?: boolean;
}
export function Button({ variant = 'secondary', size = 'm', icon, iconRight, block, className, children, onClick, type = 'button', ...rest }: ButtonProps): ReactNode {
  return (
    <button type={type} className={cx('ak-btn', `ak-btn-${variant}`, `ak-btn-${size}`, block && 'ak-block', className)}
      onClick={(e) => { uiSound('tap'); onClick?.(e); }} {...rest}>
      {icon && <Icon name={icon} size={size === 'l' ? 24 : 20} />}<span>{children}</span>{iconRight && <Icon name={iconRight} size={size === 'l' ? 24 : 20} />}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { icon: IconName; label: string; /** toggled on */ active?: boolean; variant?: 'card' | 'plain'; /** show the label as a tooltip (default true) */ tip?: boolean; tipSide?: 'top' | 'bottom' }
export function IconButton({ icon, label, active, variant = 'card', tip = true, tipSide, className, onClick, ...rest }: IconButtonProps): ReactNode {
  const b = (
    <button type="button" aria-label={label} aria-pressed={active} className={cx('ak-ibtn', variant === 'plain' && 'ak-ibtn-plain', active && 'is-on', className)}
      onClick={(e) => { uiSound('tap'); onClick?.(e); }} {...rest}><Icon name={icon} /></button>
  );
  return tip ? <Tooltip text={label} side={tipSide}>{b}</Tooltip> : b;
}

/* ---------- Card ---------- */
export function Card({ title, tag, actions, pad = true, className, children, ...rest }: { title?: ReactNode; /** part number shown in a little plate, e.g. "B3" */ tag?: string; actions?: ReactNode; pad?: boolean } & Omit<HTMLAttributes<HTMLElement>, 'title'>): ReactNode {
  return (
    <section className={cx('ak-card', pad && 'ak-pad', className)} {...rest}>
      {(title || actions) && <header className="ak-card-head">{tag && <PartTag>{tag}</PartTag>}<h2>{title}</h2>{actions && <div className="ak-card-actions">{actions}</div>}</header>}
      {children}
    </section>
  );
}
/** the embossed number plate you find on a model-kit sprue */
export const PartTag = ({ children, on }: { children: ReactNode; on?: boolean }): ReactNode => <span className={cx('ak-tag', on && 'is-on')}>{children}</span>;

/* ---------- Tabs + Segmented ---------- */
export interface Option<T extends string> { id: T; label: string; icon?: IconName; disabled?: boolean }
function arrowNav(e: KeyboardEvent<HTMLElement>): void {
  const k = e.key; if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]; const i = all.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return; e.preventDefault(); e.stopPropagation();
  const n = k === 'Home' ? 0 : k === 'End' ? all.length - 1 : (i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
  all[n].focus(); all[n].click();
}
export function Tabs<T extends string>({ options, value, onChange, label, className }: { options: Option<T>[]; value: T; onChange: (v: T) => void; label: string; className?: string }): ReactNode {
  return (
    <div role="tablist" aria-label={label} className={cx('ak-tabs', className)} onKeyDown={arrowNav}>
      {options.map((o) => <button key={o.id} role="tab" type="button" aria-selected={o.id === value} tabIndex={o.id === value ? 0 : -1} disabled={o.disabled}
        onClick={() => { uiSound('tap'); onChange(o.id); }}>{o.icon && <Icon name={o.icon} size={20} />}{o.label}</button>)}
    </div>
  );
}
export function Segmented<T extends string>({ options, value, onChange, label, showLabel, className }: { options: Option<T>[]; value: T; onChange: (v: T) => void; label: string; showLabel?: boolean; className?: string }): ReactNode {
  return (
    <div className={cx('ak-field', className)}>
      {showLabel && <div className="ak-label">{label}</div>}
      <div role="radiogroup" aria-label={label} className="ak-seg" onKeyDown={arrowNav}>
        {options.map((o) => <button key={o.id} role="radio" type="button" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1} disabled={o.disabled}
          onClick={() => { uiSound('tap'); onChange(o.id); }}>{o.icon && <Icon name={o.icon} size={20} />}{o.label}</button>)}
      </div>
    </div>
  );
}

/** Grid of drawn choices (nose shapes, fin planforms, materials...). */
/** the career sets this; a locked choice shows a padlock and what opens it */
let lockOf: (key: string) => string | null = () => null;
export function setPickLock(f: typeof lockOf): void { lockOf = f; }
export function PickGrid<T extends string>({ options, value, onChange, label, showLabel = true, columns, draw, lock }: {
  /** kind of part, such as "nose", so padlocks can be shown */ lock?: string;
  options: { id: T; label: string; note?: string; disabled?: boolean }[]; value: T; onChange: (v: T) => void; label: string; showLabel?: boolean; columns?: number; draw: (id: T, on: boolean) => ReactNode;
}): ReactNode {
  const cur = options.find((o) => o.id === value);
  return (
    <div className="ak-field">
      {showLabel && <div className="ak-label">{label}</div>}
      <div role="radiogroup" aria-label={label} className="ak-pick" style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined} onKeyDown={arrowNav}>
        {options.map((o) => { const shut = lock ? lockOf(`${lock}:${o.id}`) : null; return <button key={o.id} type="button" role="radio" className={shut ? 'is-shut' : undefined} aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1} disabled={o.disabled} title={shut ? `Needs ${shut}` : o.note}
          onClick={() => { uiSound('snap'); onChange(o.id); }}><span className="ak-pick-art">{draw(o.id, o.id === value)}</span><span className="ak-pick-name">{o.label}</span>{shut && <Icon name="lock" size={15} className="ak-pick-lock" />}</button>; })}
      </div>
      {cur?.note && <p className="ak-hint">{cur.note}</p>}
    </div>
  );
}

/* ---------- Toggle ---------- */
export function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} className="ak-toggle" onClick={() => { uiSound('snap'); onChange(!checked); }}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span><i aria-hidden="true" />
    </button>
  );
}

/* ---------- Colour ---------- */
export const PAINTS = ['#ffffff', '#14213d', '#8b98b3', '#ff5a1f', '#ffc61a', '#e5295f', '#1f8fff', '#0a3f8a', '#17a865', '#7a4dff', '#ff8fb8', '#23c7c0'];
const PAINT_NAMES = ['White', 'Ink', 'Grey', 'Marmalade', 'Sunshine', 'Raspberry', 'Sky', 'Navy', 'Leaf', 'Violet', 'Pink', 'Lagoon'];
export function Swatches({ label, value, onChange, colours = PAINTS }: { label: string; value: string; onChange: (hex: string) => void; colours?: string[] }): ReactNode {
  const custom = !colours.some((c) => c.toLowerCase() === value.toLowerCase());
  return (
    <div className="ak-field">
      <div className="ak-label">{label}</div>
      <div className="ak-swatches" role="radiogroup" aria-label={label} onKeyDown={arrowNav}>
        {colours.map((c, i) => { const on = c.toLowerCase() === value.toLowerCase(); return (
          <button key={c} type="button" role="radio" aria-checked={on} tabIndex={on || (custom && i === 0) ? 0 : -1} aria-label={PAINT_NAMES[PAINTS.indexOf(c)] ?? c} style={{ '--c': c } as CSSProperties} onClick={() => { uiSound('tap'); onChange(c); }} />); })}
        <label className={cx('ak-mix', custom && 'is-on')} style={{ '--c': custom ? value : '#fff' } as CSSProperties} title="Mix your own">
          <Icon name="plus" size={18} /><input type="color" value={value} aria-label={`${label}: mix your own`} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}
export const ColourPicker = Swatches;

/* ---------- Text field ---------- */
export function TextField({ label, hint, error, className, ...rest }: { label: string; hint?: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const id = useId();
  return (
    <div className={cx('ak-field', className)}><label className="ak-label" htmlFor={id}>{label}</label>
      <input id={id} className="ak-input" aria-invalid={!!error} aria-describedby={error || hint ? id + 'h' : undefined} {...rest} />
      {(error || hint) && <p id={id + 'h'} className={cx('ak-hint', error && 'is-bad')}>{error || hint}</p>}</div>
  );
}

/* ---------- Disclosure ---------- */
export function More({ label = 'More', closeLabel = 'Fewer options', open: forced, defaultOpen = false, onToggle, children }: { label?: string; closeLabel?: string; open?: boolean; defaultOpen?: boolean; onToggle?: (o: boolean) => void; children: ReactNode }): ReactNode {
  const [own, setOwn] = useState(defaultOpen); const open = forced ?? own; const id = useId();
  return (
    <div className={cx('ak-more', open && 'is-open')}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { uiSound(open ? 'close' : 'open'); setOwn(!open); onToggle?.(!open); }}>{open ? closeLabel : label}<Icon name={open ? 'up' : 'down'} size={18} /></button>
      {open && <div id={id} className="ak-more-body">{children}</div>}
    </div>
  );
}

/* ---------- Tooltip ---------- */
export function Tooltip({ text, side = 'bottom', children, block }: { text: ReactNode; side?: 'top' | 'bottom'; children: ReactNode; block?: boolean }): ReactNode {
  const ref = useRef<HTMLSpanElement>(null); const tip = useRef<HTMLDivElement>(null); const timer = useRef(0);
  const [on, setOn] = useState(false); const [pos, setPos] = useState<CSSProperties>({ left: -999, top: -999 });
  const show = (ms: number): void => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOn(true), ms); };
  const hide = (): void => { clearTimeout(timer.current); setOn(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!on || !ref.current || !tip.current) return;
    const r = (ref.current.firstElementChild ?? ref.current).getBoundingClientRect(); const t = tip.current.getBoundingClientRect();
    const below = side === 'bottom' ? r.bottom + 8 + t.height < innerHeight : r.top - 8 - t.height < 0;
    setPos({ left: Math.max(8, Math.min(innerWidth - t.width - 8, (r.left + r.right) / 2 - t.width / 2)), top: below ? r.bottom + 8 : r.top - t.height - 8 });
  }, [on, side, text]);
  return (
    <span ref={ref} className={cx('ak-tipwrap', block && 'ak-block')} onPointerEnter={(e) => { if (e.pointerType === 'mouse') show(380); }} onPointerLeave={hide} onPointerDown={hide}
      onFocus={(e) => { if (e.target.matches(':focus-visible')) show(120); }} onBlur={hide}>
      {children}{on && text && createPortal(<div ref={tip} role="tooltip" className="ak-tip" style={pos}>{text}</div>, document.body)}
    </span>
  );
}

/* ---------- Sheet / modal ---------- */
export function Sheet({ open, onClose, title, tag, wide, side, actions, footer, children }: {
  open: boolean; onClose: () => void; title: string; tag?: string; /** up to 1080 px instead of 560 */ wide?: boolean; /** a drawer along the right edge rather than a centred sheet */ side?: boolean; actions?: ReactNode; footer?: ReactNode; children: ReactNode;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null); const close = useRef(onClose); close.current = onClose; const id = useId();
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null; const el = ref.current; uiSound('open');
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el)?.focus();
    const key = (e: globalThis.KeyboardEvent): void => {
      if ((e.target as Element | null)?.closest?.('.eq-card')) return;
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !el) return;
      const f = [...el.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]),a[href],input:not(:disabled),select,textarea,[tabindex="0"]')].filter((x) => x.offsetParent);
      if (!f.length) return; const a = document.activeElement;
      if (e.shiftKey ? a === f[0] || a === el : a === f[f.length - 1]) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); before?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className={cx('ak-scrim', side && 'ak-scrim-side')} onPointerDown={(e) => { if (e.target === e.currentTarget) { uiSound('close'); onClose(); } }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={cx('ak-sheet', wide && 'ak-sheet-wide', side && 'ak-sheet-side')}>
        <header>{tag && <PartTag>{tag}</PartTag>}<h2 id={id}>{title}</h2>{actions}<IconButton icon="close" label="Close" tip={false} variant="plain" onClick={onClose} /></header>
        <div className="ak-sheet-body">{children}</div>{footer && <footer>{footer}</footer>}
      </div>
    </div>, document.body);
}

/* ---------- Toast ---------- */
export interface ToastOpts { kind?: 'info' | 'good' | 'warn' | 'bad'; action?: { label: string; run: () => void }; ms?: number }
interface ToastItem extends ToastOpts { id: number; text: string }
let items: ToastItem[] = []; let tid = 0; const subs = new Set<() => void>();
const push = (n: ToastItem[]): void => { items = n; subs.forEach((s) => s()); };
/** toast('Saved', { kind: 'good' }) */
export function toast(text: string, o: ToastOpts = {}): void {
  const id = ++tid; push([...items.filter((i) => i.text !== text).slice(-2), { ...o, id, text }]);
  uiSound(o.kind === 'good' ? 'success' : o.kind === 'bad' ? 'error' : 'open'); setTimeout(() => push(items.filter((i) => i.id !== id)), o.ms ?? 4200);
}
const TOAST_ICON: Record<string, IconName> = { info: 'info', good: 'check', warn: 'warning', bad: 'danger' };
/** Mount once, near the app root. */
export function ToastHost(): ReactNode {
  const [, tick] = useState(0); useEffect(() => { const s = (): void => tick((n) => n + 1); subs.add(s); return () => { subs.delete(s); }; }, []);
  return createPortal(<div className="ak-toasts" role="status" aria-live="polite">{items.map((t) => (
    <div key={t.id} className={cx('ak-toast', `is-${t.kind ?? 'info'}`)}><Icon name={TOAST_ICON[t.kind ?? 'info']} /><span>{t.text}</span>
      {t.action && <button type="button" onClick={() => { t.action!.run(); push(items.filter((i) => i.id !== t.id)); }}>{t.action.label}</button>}</div>))}</div>, document.body);
}
