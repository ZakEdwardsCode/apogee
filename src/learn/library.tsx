import katex from 'katex';
import type { ReactNode } from 'react';
import { openEquation } from '@/ui/kit/eqbus';
import { symbolic } from './card';
import { EQUATION_IDS, type EquationId } from './ids';
import { EQUATIONS } from './registry';
const GROUPS: [string, EquationId[]][] = [
  ['Pushing', ['newton2', 'thrust', 'twr', 'impulse', 'isp', 'tsiolkovsky', 'gravityLoss', 'gLoad']], ['Inside the motor', ['burnRate', 'chamberPressure', 'nozzle', 'hoopStress']],
  ['Moving through air', ['drag', 'dragCoefficient', 'dynamicPressure', 'reynolds', 'mach', 'soundSpeed', 'density', 'flutter']], ['Staying straight', ['cg', 'cp', 'stability', 'inertia', 'angularAcceleration', 'railExit', 'pid']],
  ['Up, down and away', ['weight', 'coastHeight', 'kineticEnergy', 'potentialEnergy', 'terminalVelocity', 'windDrift', 'moonFall', 'escapeVelocity']],
];
export const Library = (): ReactNode => <div className="eq-lib">{GROUPS.map(([g, ids]) => <section key={g}><h3>{g}</h3><div>{ids.map((id) => <button key={id} type="button" onClick={(e) => openEquation(id, { anchor: e.currentTarget })}><b>{EQUATIONS[id].title}</b><span dangerouslySetInnerHTML={{ __html: katex.renderToString(symbolic(EQUATIONS[id]), { trust: true, strict: false, throwOnError: false }) }} /><i>ƒ{String(EQUATION_IDS.indexOf(id) + 1).padStart(2, '0')}</i></button>)}</div></section>)}</div>;
