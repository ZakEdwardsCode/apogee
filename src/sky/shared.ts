/**
 * What every shader needs to know about this moment (the sun, the eye, the hour's colours, where the shadows lie), sent to the graphics chip once a picture, in one piece.
 * Before this, each of some forty shaders was handed its own copy, one number at a time: about 300 messages a picture, and on the console every message costs.
 * Shaders go on writing `uniform vec3 uSun;` as they always did. As each one is handed to the chip, those lines are taken out and this block is put in.
 */
import * as THREE from 'three';
import { L, U } from './air';
/** in the order they sit in the block: a colour or place, then a single number in the room left beside it */
const ROWS: [string, THREE.Vector3 | THREE.Color, string, () => number][] = [['uSun', U.sun.value, 'uT', () => U.t.value], ['uEye', U.eye.value, 'uNight', () => U.night.value], ['uMe', U.me.value, 'uStorm', () => U.storm.value], ['cTop', L.top.value, 'uFlash', () => L.flash.value], ['cLow', L.low.value, 'sPad0', () => 0], ['cRim', L.rim.value, 'sPad1', () => 0], ['cGlow', L.glow.value, 'sPad2', () => 0], ['cLit', L.lit.value, 'sPad3', () => 0]];
/** from the eye back to the world; from the world to the near and the far shadow picture */
export const mats = { mCam: new THREE.Matrix4(), mNear: new THREE.Matrix4(), mFar: new THREE.Matrix4() };
const NAMES = new Set([...ROWS.flatMap(r => [r[0], r[2]]), ...Object.keys(mats)]), USED = new RegExp(`\\b(${[...NAMES].join('|')})\\b`);
const BLOCK = `layout(std140) uniform Moment { ${ROWS.map(r => `highp vec3 ${r[0]}; highp float ${r[2]};`).join(' ')} ${Object.keys(mats).map(k => `highp mat4 ${k};`).join(' ')} };\n`;
/** pure, so it can be tested: takes out the single copies and puts the block in */
export function share(src: string): string {
  if (!USED.test(src)) return src;
  const s = src.replace(/\buniform\s+(?:highp\s+|mediump\s+)?(vec3|float|mat4)\s+([^;{}()]+);/g, (all, type: string, list: string) => { const names = list.split(',').map(n => n.trim()), left = names.filter(n => !NAMES.has(n)); return left.length === names.length ? all : left.length ? `uniform ${type} ${left.join(', ')};` : ''; });
  const at = s.search(/precision\s+(highp|mediump)\s+int\s*;/), end = at < 0 ? s.indexOf('\n') + 1 : s.indexOf(';', at) + 1; return `${s.slice(0, end)}\n${BLOCK}${s.slice(end)}`;
}
let gl: WebGL2RenderingContext | null = null, buf: WebGLBuffer | null = null; const data = new Float32Array(ROWS.length * 4 + 48);
export function installShared(R: THREE.WebGLRenderer): void {
  const g = gl = R.getContext() as WebGL2RenderingContext, source = g.shaderSource.bind(g), active = g.getActiveUniform.bind(g), where = g.getUniformLocation.bind(g);
  g.shaderSource = (s, t) => source(s, share(t));
  // three.js lists what a shader asks for; what comes from the block is not its business
  g.getActiveUniform = (p, i) => { const a = active(p, i); return a && NAMES.has(a.name) ? { name: `shared_${a.name}`, size: a.size, type: a.type } as WebGLActiveInfo : a; };
  g.getUniformLocation = (p, n) => n.startsWith('shared_') ? null : where(p, n);
  buf = g.createBuffer(); g.bindBuffer(g.UNIFORM_BUFFER, buf); g.bufferData(g.UNIFORM_BUFFER, data.byteLength, g.DYNAMIC_DRAW); g.bindBufferBase(g.UNIFORM_BUFFER, 0, buf); // every block uses place 0 unless told otherwise, and nobody tells it otherwise
}
/** once a picture, just before anything is drawn */
export function sendShared(cam?: THREE.Camera): void {
  if (!gl) return; if (cam) mats.mCam.copy(cam.matrixWorld); let o = 0;
  for (const [, v, , n] of ROWS) { v.toArray(data, o); data[o + 3] = n(); o += 4; } for (const m of Object.values(mats)) { m.toArray(data, o); o += 16; }
  gl.bindBuffer(gl.UNIFORM_BUFFER, buf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
}
