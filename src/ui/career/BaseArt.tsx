/** Your place, drawn. It grows with every chapter and with everything you build. */
import type { ReactNode } from 'react';
import type { Who } from '@/career/jobs';

const INK = '#14213d', L = { stroke: INK, strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const Shed = (): ReactNode => <g {...L}><path d="M352 196v-52l34-22 34 22v52z" fill="#c98a52" /><path d="M344 148l42-28 42 28-5 6-37-24-37 24z" fill="#ff5a1f" /><path d="M374 196v-32h22v32z" fill="#6b4426" /><path d="M402 160h12v12h-12z" fill="#ffe9a8" /><path d="M360 152v40M366 150v44" strokeWidth="1.200" opacity=".5" /></g>;
const Garage = (): ReactNode => <g {...L}><path d="M430 196v-50h72v50z" fill="#eef3fb" /><path d="M424 146l8-14h68l8 14z" fill="#1f8fff" /><path d="M442 196v-34h48v34z" fill="#c9d6ea" /><path d="M442 170h48M442 179h48M442 188h48" strokeWidth="1.500" /><path d="M300 198v-12h48v12M308 186v12M318 186v12M328 186v12M338 186v12" fill="none" strokeWidth="2" /></g>;
const Hangar = (): ReactNode => <g {...L}><path d="M510 196v-34c0-40 100-40 100 0v34z" fill="#dfe8f5" /><path d="M526 196v-28c0-24 68-24 68 0v28z" fill="#4a5878" /><path d="M560 192v-24c0-8 6-16 6-16s6 8 6 16v24z" fill="#ff5a1f" /><path d="M510 162c0-40 100-40 100 0" fill="none" stroke="#1f8fff" strokeWidth="5" /></g>;
const Complex = (): ReactNode => <g {...L}><path d="M622 196V92h58v104z" fill="#fff" /><path d="M622 92l29-14 29 14z" fill="#ff5a1f" /><path d="M632 196V112h38v84z" fill="#d5deec" /><path d="M651 112v84" /><path d="M638 104h26" strokeWidth="4" stroke="#1f8fff" /></g>;
const Star = (): ReactNode => <g {...L}><path d="M250 196v-30h92v30z" fill="#eaf2ff" /><path d="M250 166c12-28 80-28 92 0z" fill="#8fd0ff" /><path d="M264 164c6-14 18-20 32-20M296 146v20" fill="none" strokeWidth="1.500" /><text x="296" y="187" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ff5a1f" stroke="none" letterSpacing="1.500">STARBASE</text></g>;
const EXTRA: Record<string, ReactNode> = {
  bunting: <g><path d="M428 142C400 128 340 128 300 160" fill="none" stroke={INK} strokeWidth="1.500" />{[[412, 137], [394, 133], [376, 133], [358, 136], [340, 142], [322, 150]].map(([x, y], i) => <path key={i} d={`M${x! - 6} ${y}h12l-6 11z`} fill={['#ff5a1f', '#ffc61a', '#1f8fff', '#17a865'][i % 4]} />)}</g>,
  kettle: <g className="hb-steam"><path d="M410 118c-5-6 5-9 0-16M418 116c-5-6 5-9 0-16" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></g>,
  duck: <g><ellipse cx="180" cy="222" rx="52" ry="10" fill="#6cc4f5" stroke={INK} strokeWidth="2" /><g className="hb-duck"><path d="M166 219c0-9 16-9 20-5l4-8c5-5 11 0 8 5-2 8-6 11-14 11-10 0-18 2-18-3z" fill="#ffc61a" stroke={INK} strokeWidth="2" /><path d="M199 208l7 2-7 2z" fill="#ff5a1f" /></g></g>,
  sock: <g {...L}><path d="M224 204v-66" fill="none" /><path className="hb-sock" d="M224 138l34 5v9l-34 6z" fill="#ff5a1f" /></g>,
  telescope: <g {...L}><path d="M92 190v-24h44v24z" fill="#fff" /><path d="M88 166c0-32 52-32 52 0z" fill="#d5deec" /><path d="M112 146l22-20 9 9-20 20z" fill="#4a5878" /></g>,
  garden: <g {...L}><path d="M452 232v-22c0-6 5-12 5-12s5 6 5 12v22z" fill="#fff" /><path d="M474 232v-32c0-7 6-14 6-14s6 7 6 14v32z" fill="#17a865" /><path d="M498 232v-20c0-6 5-12 5-12s5 6 5 12v20z" fill="#ffc61a" /><path d="M444 233h72" stroke="#4a5878" /></g>,
  dish: <g {...L}><path d="M40 196l10-22h8l10 22z" fill="#4a5878" /><path d="M32 150c0 26 22 34 40 26z" fill="#fff" transform="rotate(-8 50 160)" /><path d="M46 164l22-24" /><circle cx="68" cy="140" r="3" fill="#ff5a1f" /></g>,
  heli: <g><ellipse cx="560" cy="222" rx="34" ry="8" fill="#4a5878" stroke={INK} strokeWidth="2" /><text x="560" y="227" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">H</text></g>,
  tank: <g {...L}>{[140, 170].map((x) => <g key={x}><path d={`M${x - 8} 196v-10M${x + 8} 196v-10`} /><circle cx={x} cy="174" r="14" fill="#fff" /><path d={`M${x - 14} 174h28`} strokeWidth="1.500" stroke="#1f8fff" /></g>)}</g>,
  tower: <g stroke={INK} strokeWidth="2.500" fill="none"><path d="M752 196V36M768 196V36M752 36h16M752 60l16 20M768 60l-16 20M752 90l16 20M768 90l-16 20M752 120l16 20M768 120l-16 20M752 150l16 20M768 150l-16 20" /><path d="M752 78h-26M752 88h-26" stroke="#ff5a1f" strokeWidth="4" /><path className="hb-lamp" d="M760 36v-8" stroke="#e5295f" strokeWidth="5" strokeLinecap="round" /></g>,
  ship: <g {...L}><path d="M700 196V84c0-22 13-38 13-38s13 16 13 38v112z" fill="#cfd9e6" /><path d="M700 104l-9 14v10l9-4zM726 104l9 14v10l-9-4zM700 176l-12 14v8h12zM726 176l12 14v8h-12z" fill="#8b98b3" /><path d="M706 90v100" stroke="#fff" strokeWidth="4" /></g>,
  nan: <g {...L}><path d="M334 236v-10h26v10z" fill="#d5deec" /><path d="M338 226c0-18 4-22 9-22s9 4 9 22z" fill="#b87a33" /><circle cx="347" cy="198" r="6.500" fill="#b87a33" /><circle cx="347" cy="190" r="4" fill="#b87a33" /><path d="M355 212l9-12" stroke="#b87a33" strokeWidth="4" /></g>,
};
export function BaseArt({ chapter, extras }: { chapter: number; extras: string[] }): ReactNode {
  const dusk = chapter >= 4; return <svg className="hb-art" viewBox={chapter === 1 ? '80 40 520 200' : '0 0 800 260'} preserveAspectRatio="xMidYMax slice" role="img" aria-label="Your base">
    <defs><linearGradient id="hb-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={dusk ? '#2b3f8f' : '#6fc3ff'} /><stop offset="1" stopColor={dusk ? '#ffb18a' : '#e4f5ff'} /></linearGradient></defs><path d="M0 0h800v260H0z" fill="url(#hb-sky)" />
    {dusk && <g fill="#fff">{[[60, 30], [150, 58], [240, 24], [330, 50], [470, 28], [540, 60], [610, 22]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.800" />)}</g>}
    <circle cx={dusk ? 110 : 690} cy={dusk ? 66 : 46} r={dusk ? 20 : 24} fill={dusk ? '#fff6dc' : '#ffd84a'} />{chapter >= 5 && <circle cx="205" cy="82" r="6" fill="#ff7a45" />}
    <g fill="#fff" opacity=".9" className="hb-cloud"><ellipse cx="210" cy="56" rx="40" ry="11" /><ellipse cx="234" cy="47" rx="24" ry="12" /><ellipse cx="520" cy="80" rx="34" ry="9" /></g>
    <path d="M0 178h800v82H0z" fill={dusk ? '#3a68b8' : '#3fa9ea'} /><path d="M0 196C60 172 150 178 260 190s360 0 540-6v76H0z" fill="#58c47b" /><path d="M0 232c160-22 330-8 470 2s230 0 330-8v34H0z" fill="#3fae66" />
    {extras.includes('dish') && EXTRA.dish}{extras.includes('telescope') && EXTRA.telescope}{extras.includes('tank') && EXTRA.tank}{chapter >= 5 && <Star />}{chapter >= 2 && <Garage />}<Shed />{chapter >= 3 && <Hangar />}{chapter >= 4 && <Complex />}{extras.includes('tower') && EXTRA.tower}{extras.includes('ship') && EXTRA.ship}
    {['sock', 'duck', 'garden', 'heli', 'nan', 'bunting', 'kettle'].filter((e) => extras.includes(e)).map((e) => <g key={e}>{EXTRA[e]}</g>)}
  </svg>;
}

const FACE: Record<Who, { skin: string; bg: string; hair: ReactNode; more?: ReactNode }> = {
  nan: { skin: '#f3c9a5', bg: '#ffd9c9', hair: <><circle cx="24" cy="9" r="6" fill="#e8ebf2" /><path d="M11 23c0-18 26-18 26 0-3-7-8-8-13-8s-10 1-13 8z" fill="#e8ebf2" /></>, more: <g fill="none" stroke={INK} strokeWidth="1.800"><circle cx="19" cy="25" r="4" /><circle cx="29" cy="25" r="4" /><path d="M23 25h2" /></g> },
  rex: { skin: '#f0bf95', bg: '#ffe9a8', hair: <path d="M12 21c-2-14 26-17 25-1-4-5-9-6-14-5s-9 2-11 6z" fill="#e8b83a" /> },
  bea: { skin: '#8a5a3c', bg: '#ffd1e0', hair: <path d="M9 27C7 7 41 7 39 27c-3-8-6-11-15-11S12 19 9 27z" fill="#2b1a12" /> }, moss: { skin: '#f3c9a5', bg: '#cdeed8', hair: <path d="M9 19c2-13 28-13 30 0l3 2H6z" fill="#5d7a3a" /> },
  colonel: { skin: '#c98f66', bg: '#e6dcc3', hair: <path d="M9 17c3-10 27-10 30 0v4H9z" fill="#6f7a4b" />, more: <path d="M18 32c3-3 5-2 6-1 1-1 3-2 6 1-3 1-9 1-12 0z" fill="#5b4a3a" /> }, sefa: { skin: '#a8714a', bg: '#cfe6ff', hair: <path d="M9 23C8 6 40 6 39 23c-6-6-24-6-30 0z" fill="#e5295f" /> }, dr: { skin: '#6e452e', bg: '#e1d8ff', hair: <circle cx="24" cy="14" r="12" fill="#1a1310" /> },
};
export function Face({ who, size = 52 }: { who: Who; size?: number }): ReactNode {
  const f = FACE[who]; return <svg className="hq-face" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true"><circle cx="24" cy="24" r="24" fill={f.bg} />{who === 'dr' && f.hair}<path d="M10 48c0-9 6-12 14-12s14 3 14 12z" fill={who === 'rex' ? INK : who === 'dr' ? '#fff' : who === 'nan' ? '#7a4dff' : '#1f8fff'} /><circle cx="24" cy="26" r="11.500" fill={f.skin} /><g fill={INK}><circle cx="19.500" cy="25" r="1.600" /><circle cx="28.500" cy="25" r="1.600" /></g><path d="M20 31c2 2.500 6 2.500 8 0" fill="none" stroke={INK} strokeWidth="1.800" strokeLinecap="round" />{who !== 'dr' && f.hair}{f.more}</svg>;
}
