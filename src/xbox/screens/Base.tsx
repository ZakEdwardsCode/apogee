/** The shop, and the base that grows outside as you buy things for it. */
import { useState, type ReactNode } from 'react';
import { build, buy, useCareer } from '@/career/state';
import { UPGRADES } from '@/career/parts';
import { EXTRAS } from '@/career/story';
import { Icon, cx, toast, type IconName } from '@/ui/kit';
import { BaseArt } from '@/ui/career/BaseArt';
import { chapter, Group, pounds, Strip, Tile, toWorld } from './HubParts';

export function BaseTab(): ReactNode {
  const c = useCareer(), ch = chapter(c), shop = UPGRADES.filter((u) => u.chapter <= ch + 1).sort((a, b) => Number(c.owned.includes(a.id)) - Number(c.owned.includes(b.id)) || Number(a.chapter > ch) - Number(b.chapter > ch) || a.price - b.price), extra = EXTRAS.filter((e) => e.chapter <= ch + 1);
  const all = [...shop.map((u) => ({ id: u.id, name: u.name, blurb: u.blurb, price: u.price, icon: u.icon as IconName, own: c.owned.includes(u.id), shut: u.chapter > ch, get: () => buy(u), kind: 'shop' as const, note: u.group })), ...extra.map((e) => ({ id: e.id, name: e.name, blurb: e.blurb, price: e.price, icon: 'mountains' as IconName, own: c.extras.includes(e.id), shut: e.chapter > ch, get: () => build(e.id), kind: 'base' as const, note: 'For the base' }))];
  const [sel, setSel] = useState(all[0]!.id), [first] = useState(all[0]!.id), it = all.find((x) => x.id === sel) ?? all[0]!, short = it.price - c.cash;
  const pick = (x: typeof it): void => { if (x.own) { if (x.kind === 'base') toWorld(); else toast(`${x.name} is already yours`); } else if (x.shut) toast('That comes after the next big launch', { kind: 'warn' }); else if (x.price > c.cash) toast(`${pounds(x.price - c.cash)} more and it is yours`, { kind: 'warn' }); else if (x.get()) toast(x.kind === 'base' ? `${x.name}: built. Press B to go and see it.` : `${x.name} is yours`, { kind: 'good' }); };
  const tile = (x: typeof it): ReactNode => <Tile key={x.id} title={x.name} first={x.id === first} off={x.shut || (!x.own && x.price > c.cash)} tone={x.own ? 'done' : undefined} pic={<Icon name={x.shut ? 'lock' : x.icon} size={36} />} foot={x.own ? <><Icon name="check" size={20} />{x.kind === 'base' ? 'Built' : 'Yours'}</> : pounds(x.price)} onLit={() => setSel(x.id)} onPick={() => pick(x)} />;
  return <div className="xh-page"><div className="xh-split"><div className="xh-card" key={it.id}><header><i className="xh-ico"><Icon name={it.icon} size={40} /></i><span><small>{it.note}</small><h1>{it.name}</h1></span><strong>{it.own ? it.kind === 'base' ? 'Built' : 'Yours' : pounds(it.price)}</strong></header><p>{it.blurb}</p><p className="xh-note">{it.own ? it.kind === 'base' ? 'It is standing outside. Press A to go and see it.' : 'Yours for good.' : it.shut ? 'You can have this after the next big launch.' : short > 0 ? `You need ${pounds(short)} more.` : it.kind === 'base' ? 'It is built outside, where you can walk up to it. It does not change how your rockets fly.' : 'Buy it once and it is yours for good. The parts are paid for when you launch.'}</p></div>
      <aside className="xh-side is-art"><BaseArt chapter={ch} extras={c.extras} /><b className={cx('xh-artname')}>{c.company}</b></aside></div>
    <Strip label="Shop and base"><Group title="Shop">{all.filter((x) => x.kind === 'shop').map(tile)}</Group><Group title="For the base">{all.filter((x) => x.kind === 'base').map(tile)}</Group></Strip></div>;
}
