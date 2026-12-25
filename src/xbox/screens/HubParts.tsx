/** Pieces every page of the hub is made from: the scrim, headings, tiles, sliders and choices. */
import type { CSSProperties, ReactNode } from 'react';
import { chapterOf, leaveCareer, enterCareer, strollAt, useCareer, type Career } from '@/career/state';
import { emit } from '@/core/store';
import { useShell } from '@/game/shell';
import { Icon, cx, uiSound } from '@/ui/kit';
import { useBench } from '@/ui/workshop/state';

export const pounds = (v: number): string => `£${Math.round(v).toLocaleString('en-GB')}`;
const clearUndo = (): void => useBench.setState({ past: [], future: [], baseline: null });
/** the company and the sandbox each keep their own rocket, so changing over swaps what is on the bench */
export function toCareer(name?: string): void { if (useCareer.getState().on) return; enterCareer(name); clearUndo(); }
export function toSandbox(): void { if (!useCareer.getState().on) return; leaveCareer(); clearUndo(); }
/** out of the menu and into the world you can see behind it */
export function toWorld(): void { uiSound('close'); const at = useShell.getState().place; if (at) strollAt(at); emit('go', { phase: 'field' }); }
export const chapter = (c: Career): number => c.company ? chapterOf(c) : 1;

export const Won = ({ n, size = 24 }: { n: number; size?: number }): ReactNode => <span className="xh-won" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map((i) => <Icon key={i} name={i < n ? 'star' : 'starOutline'} size={size} className={cx(i < n && 'is-won')} />)}</span>;
export const Meter = ({ k, tone }: { k: number; tone?: 'rex' }): ReactNode => <div className={cx('xh-meter', tone && `is-${tone}`)}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, k))})` }} /></div>;
export const Strip = ({ children, label, className }: { children: ReactNode; label: string; className?: string }): ReactNode => <div className={cx('xh-strip', className)} role="group" aria-label={label}>{children}</div>;
export const Group = ({ title, children }: { title: string; children: ReactNode }): ReactNode => <section className="xh-group"><h3>{title}</h3><div>{children}</div></section>;
interface TileProps { title: string; note?: ReactNode; pic?: ReactNode; foot?: ReactNode; first?: boolean; off?: boolean; on?: boolean; tone?: 'big' | 'go' | 'done'; wide?: boolean; onLit?: () => void; onPick: () => void; style?: CSSProperties }
export const Tile = ({ title, note, pic, foot, first, off, on, tone, wide, onLit, onPick, style }: TileProps): ReactNode => <button type="button" style={style} data-first={first || undefined} aria-disabled={off || undefined} className={cx('xh-tile', off && 'is-off', on && 'is-on', wide && 'is-wide', tone && `is-${tone}`)} onFocus={onLit} onClick={onPick}>{pic && <span className="xh-tile-p">{pic}</span>}<b>{title}</b>{note && <small>{note}</small>}{foot && <em>{foot}</em>}</button>;

export function Range({ label, value, text, min, max, step, onChange, first }: { label: string; value: number; text: string; min: number; max: number; step: number; onChange: (v: number) => void; first?: boolean }): ReactNode {
  return <label className="xh-row"><span>{label}</span><input type="range" className="xh-range" data-first={first || undefined} aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={value} style={{ '--k': `${(value - min) / (max - min || 1) * 100}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} /><b>{text}</b></label>;
}
export function Pills<T extends string>({ label, value, options, onChange, note, first }: { first?: boolean; label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; note?: string }): ReactNode {
  return <div className="xh-row" data-row="" role="radiogroup" aria-label={label}><span>{label}{note && <small>{note}</small>}</span><div className="xh-pills">{options.map((o) => <button key={o.id} type="button" role="radio" data-first={(first && o.id === value) || undefined} aria-checked={o.id === value} className={cx(o.id === value && 'is-on')} onClick={() => { uiSound('snap'); onChange(o.id); }}>{o.label}</button>)}</div></div>;
}
const YES = [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }] as const;
export const OnOff = ({ label, value, onChange, note }: { label: string; value: boolean; onChange: (v: boolean) => void; note?: string }): ReactNode => <Pills label={label} note={note} value={value ? 'on' : 'off'} options={[...YES]} onChange={(v) => onChange(v === 'on')} />;
