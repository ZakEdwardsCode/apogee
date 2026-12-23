import { makeDefaultDesign, makeStage } from '../src/core/defaults';
import type { RocketDesign } from '../src/core/types';
type M = (d: RocketDesign) => void;
const mk = (f: M) => { const d = makeDefaultDesign(); f(d); return d; };
export const designs: Record<string, RocketDesign> = {
  marmalade: makeDefaultDesign(),
  carbon: mk((d) => {
    d.nose = { shape: 'haack', length: 0.62, param: 0, material: 'carbon', wall: 0.002, ballast: 0.3, colour: '#ffc61a' };
    const s = d.stages[0]; s.body = { diameter: 0.13, length: 1.5, wall: 0.002, material: 'carbon', finish: { base: '#ffc61a', accent: '#14213d', pattern: 'spiral', gloss: 1, decal: 'HORNET' } };
    s.fins = { ...s.fins!, planform: 'swept', section: 'airfoil', count: 3, rootChord: 0.26, tipChord: 0.13, span: 0.15, sweep: 0.2, thickness: 0.006, material: 'carbon', colour: '#ffc61a' };
    s.boatTail = { length: 0.12, aftDiameter: 0.1 }; s.motor = { ...s.motor, diameter: 0.07, coreDiameter: 0.026, throat: 0.02, grain: 'star', expansion: 8 }; d.payload = { type: 'camera', mass: 0.3, length: 0.16 };
  }),
  ply: mk((d) => {
    d.nose = { shape: 'elliptical', length: 0.12, param: 0.5, material: 'plywood', wall: 0.003, ballast: 0, colour: '#e5295f' };
    const s = d.stages[0]; s.body = { diameter: 0.066, length: 0.62, wall: 0.0016, material: 'cardboard', finish: { base: '#fff4dc', accent: '#e5295f', pattern: 'checker', gloss: 0.12, decal: 'BISCUIT' } };
    s.fins = { ...s.fins!, planform: 'elliptical', section: 'rounded', count: 4, rootChord: 0.12, tipChord: 0, span: 0.075, sweep: 0, thickness: 0.0048, material: 'plywood', colour: '#e9c48f' };
    s.motor = { ...s.motor, diameter: 0.03, coreDiameter: 0.01, throat: 0.008, propellant: 'sugar', casing: 'cardboard', grainLength: 0.05, grainCount: 3 }; d.payload = { type: 'egg', mass: 0.06, length: 0.1 };
  }),
  anodised: mk((d) => {
    d.nose = { shape: 'conical', length: 0.5, param: 0.5, material: 'titanium', wall: 0.002, ballast: 0.5, colour: '#ffffff' };
    const s = d.stages[0]; s.body = { diameter: 0.2, length: 1.9, wall: 0.003, material: 'aluminium', finish: { base: '#1f8fff', accent: '#ffffff', pattern: 'split', gloss: 0.7, decal: 'BLUEBIRD' } };
    s.fins = { ...s.fins!, planform: 'grid', count: 4, rootChord: 0.24, tipChord: 0.1, span: 0.2, thickness: 0.004, material: 'titanium', colour: '#d8d2c8' };
    s.motor = { ...s.motor, diameter: 0.05, coreDiameter: 0.02, throat: 0.016, expansion: 7, grainCount: 5, grainLength: 0.1 }; s.cluster = 5; d.control.type = 'tvc'; d.payload = { type: 'cubesat', mass: 1, length: 0.24 };
  }),
  flames: mk((d) => {
    d.name = 'Two stage'; d.nose = { shape: 'ogive', length: 0.36, param: 0.5, material: 'plastic', wall: 0.002, ballast: 0.05, colour: '#17a865' };
    const a = d.stages[0], b = makeStage();
    a.body = { diameter: 0.14, length: 0.9, wall: 0.002, material: 'fibreglass', finish: { base: '#7a4dff', accent: '#ffc61a', pattern: 'flames', gloss: 1, decal: 'BOOST' } }; a.cluster = 3; a.motor = { ...a.motor, diameter: 0.044, propellant: 'apcpHot', grain: 'moonburner' };
    a.fins = { ...a.fins!, planform: 'delta', section: 'diamond', count: 6, rootChord: 0.22, span: 0.12, colour: '#ffc61a', material: 'fibreglass' }; a.adapterLength = 0.12;
    b.body = { diameter: 0.09, length: 0.8, wall: 0.002, material: 'plastic', finish: { base: '#17a865', accent: '#ffffff', pattern: 'stripes', gloss: 0.5, decal: 'SPRITE' } };
    b.fins = { ...b.fins!, section: 'square', count: 3, rootChord: 0.14, tipChord: 0.06, span: 0.08, sweep: 0.08, material: 'plywood', colour: '#f2b56b' }; d.stages = [a, b]; d.payload = { type: 'weather', mass: 0.3, length: 0.16 };
  }),
};
