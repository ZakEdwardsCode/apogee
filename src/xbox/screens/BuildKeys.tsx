/** Typing with a controller. A grid of keys; X rubs out, Y is a space, Menu is done. */
import { useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { uiSound } from '@/ui/kit';
import { Hints } from '../Glyph';
import { Layer } from '../Layer';

interface Ask { title: string; value: string; max: number; done: (v: string) => void }
const useKeys = create<{ ask: Ask | null }>()(() => ({ ask: null }));
export const typeText = (ask: Ask): void => useKeys.setState({ ask });
const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL’', 'ZXCVBNM,.-', '!?&()/:+’"'].map((r) => [...r]);

function Board({ ask }: { ask: Ask }): ReactNode {
  const [text, setText] = useState(ask.value), [big, setBig] = useState(!ask.value || ask.value.endsWith(' '));
  const shut = (): void => useKeys.setState({ ask: null }); const put = (c: string): void => { uiSound('tap'); setText((t) => (t.length < ask.max ? t + c : t)); if (c === ' ') setBig(true); else if (/[a-z]/i.test(c)) setBig(false); };
  const rub = (): void => { uiSound('tap'); setText((t) => t.slice(0, -1)); }, done = (): void => { uiSound('success'); ask.done(text.trim()); shut(); };
  return <div className="ak-root bx-veil"><Layer className="bx-layer bx-keys" on={{ b: shut, x: rub, y: () => put(' '), menu: done, lb: () => setBig(!big), rb: () => setBig(!big) }}>
    <h2>{ask.title}</h2><p className="bx-typed">{text}<i /><small>{text.length}/{ask.max}</small></p>
    <div className="bx-board">{ROWS.map((r, i) => r.map((c, k) => { const s = big ? c : c.toLowerCase(); return <button key={`${i}${k}`} type="button" data-first={i === 1 && k === 0 ? '' : undefined} onClick={() => put(s)}>{s}</button>; }))}
      <button type="button" className="is-wide" aria-pressed={big} onClick={() => setBig(!big)}>Capitals</button><button type="button" className="is-space" onClick={() => put(' ')}>Space</button><button type="button" className="is-wide" onClick={rub}>Rub out</button><button type="button" className="is-wide is-go" onClick={done}>Done</button></div>
    <Hints of={[['a', 'Type'], ['x', 'Rub out'], ['y', 'Space'], ['lb', 'Capitals'], ['menu', 'Done'], ['b', 'Never mind']]} />
  </Layer></div>;
}
export const KeysHost = (): ReactNode => { const a = useKeys((s) => s.ask); return a && <Board ask={a} />; };
