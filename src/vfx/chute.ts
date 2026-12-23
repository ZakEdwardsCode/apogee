/** Gored parachute. Shape, inflation, breathing and collapse are all evaluated in the vertex shader. */
import * as THREE from 'three';
import type { ChuteDesign } from '../core/types';
import type { Lighting } from './puffs';

const SHAPE = /* glsl */`
uniform float uD, uInf, uT, uFall, uShape, uGores, uLen, uWindA;
// s 0 (vent) .. 1 (skirt), th angle. Local frame: +Y away from the payload, origin at the line confluence.
vec3 canopy(float s, float th){
  float R = uD * .5 / 1.35; float g = th * uGores / 6.28318; float cell = abs(fract(g) - .5) * 2.;   // 1 at the seams, 0 mid-gore
  float breathe = 1. + .035 * sin(uT * 5.2) * uInf; float open = pow(uInf, .8);
  float puffed = (1. - cell * cell) * .085 * s * open;
  float r, y; float vent = uShape > 1.5 ? .16 : .055;
  float a = mix(vent, 1., s) * 1.5;                                  // polar angle from the crown
  if (uShape > 1.5) { float q = s; r = R * (.10 + .98 * sin(q * 1.95) / sin(1.7)); r = R * mix(.08, 1., pow(q, .7)); y = R * (.62 * sin(q * 2.75) * 1. - .12 + .3 * (1. - q)) - R * .0; }
  else { r = R * sin(a) * 1.0; y = R * (cos(a) * .92); }
  if (uShape > .5 && uShape < 1.5) {                                 // cruciform: two crossed panels
    float c4 = abs(cos(2. * th)); float arm = smoothstep(.36, .52, c4);
    r = R * sin(a) * 1.02; y = R * cos(a) * .8;
    y -= (1. - arm) * 0.; r *= 1.;
  }
  r *= (1. + puffed) * mix(.07 + .05 * sin(s * 9. + th * 3.), breathe, open); y += puffed * R * .55 * (1. - s);
  y -= (1. - cell) * (1. - cell) * R * .05 * smoothstep(.82, 1., s) * -1. * open;                   // scalloped skirt
  float stream = R * 1.5 * (1. - s) ;
  vec3 p = vec3(cos(th) * r, mix(uLen + stream, uLen + y, open), sin(th) * r);
  float flap = (1. - open) * .10 + .012 + uWindA * .01;
  p.xz += vec2(sin(uT * 9. + p.y * 5. / R + th), cos(uT * 8. + p.y * 4. / R + th * 2.)) * flap * R * s;
  // on the ground: a crumpled sheet
  float cr = sin(th * 5. + s * 7.) * .5 + sin(th * 3. - s * 11. + 1.) * .5 + sin(s * 17. + th * 9.) * .3;
  vec3 flat_ = vec3(cos(th) * R * (.25 + 1.05 * s) + R * .7 + R * .12 * cr, R * (.035 + .07 * max(cr, -.4) * (1.15 - s)), sin(th) * R * (.2 + .82 * s) + R * .1 * sin(th * 4. + s * 5.));
  return mix(p, flat_, uFall);
}`;

export class Chute {
  readonly group = new THREE.Group(); private cloth: THREE.Mesh; private lines: THREE.Mesh; private riser: THREE.Mesh;
  private U = { uD: { value: 1 }, uInf: { value: 0 }, uT: { value: 0 }, uFall: { value: 0 }, uShape: { value: 0 }, uGores: { value: 12 }, uLen: { value: 1 }, uWindA: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uSunW: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() } };
  private q = new THREE.Quaternion(); private sway = Math.random() * 6; fall = 0; private diameter: number; readonly lineLen: number;
  private tq = new THREE.Quaternion(); private v = new THREE.Vector3(); private ax = new THREE.Vector3(); private started = false;
  constructor(c: ChuteDesign) {
    this.diameter = c.diameter; const g = Math.max(8, Math.min(24, Math.round(8 + c.diameter * 2.5) & ~1)), gores = c.shape === 'cruciform' ? 16 : g; this.lineLen = c.diameter * 1.15;
    this.U.uD.value = c.diameter; this.U.uShape.value = c.shape === 'cruciform' ? 1 : c.shape === 'toroidal' ? 2 : 0; this.U.uGores.value = gores; this.U.uLen.value = this.lineLen; this.U.uA.value.set(c.colourA); this.U.uB.value.set(c.colourB);
    const per = 6, W = gores * per, H = 22, pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) pos.push(j / H, (i / W) * Math.PI * 2, 0);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + 1, d = a + W + 1; idx.push(a, b, d, b, d + 1, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SHAPE}\nvarying vec2 vC; varying vec3 vWN;`)
        .replace('#include <beginnormal_vertex>', `vC = position.xy; vec3 P0 = canopy(position.x, position.y); float es = position.x > .5 ? -.02 : .02; vec3 Ps = (canopy(position.x + es, position.y) - P0) * sign(es), Pt = canopy(position.x, position.y + .02) - P0; vec3 objectNormal = normalize(cross(Pt, Ps) + vec3(0., 1e-6, 0.)); vWN = normalize(mat3(modelMatrix) * objectNormal);`)
        .replace('#include <begin_vertex>', 'vec3 transformed = P0;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vC; varying vec3 vWN; uniform vec3 uA, uB, uSunW, uSunC; uniform float uGores, uShape, uD;`)
        .replace('#include <color_fragment>', /* glsl */`
          float g = vC.y * uGores / 6.28318, f = fract(g), sd = min(f, 1. - f); float r = max(vC.x, .05) * uD * .37; float mpg = 6.28318 * r / uGores;
          if (uShape > .5 && uShape < 1.5) { float c4 = abs(cos(2. * vC.y)); vec2 pq = vec2(cos(vC.y), sin(vC.y)) * vC.x; float hw = .36; if (min(abs(pq.x), abs(pq.y)) > hw) discard; diffuseColor.rgb = max(abs(pq.x), abs(pq.y)) > .62 ? uB : uA; float ed = hw - min(abs(pq.x), abs(pq.y)); diffuseColor.rgb *= mix(.72, 1., smoothstep(.012, .02, ed)); }
          else {
            float w = fwidth(g) * .7; float k = mod(floor(g + .001), 2.); vec3 a = k < .5 ? uA : uB, b = k < .5 ? uB : uA;
            diffuseColor.rgb = mix(mix(a, b, .5), a, smoothstep(0., w, sd));
            if (uShape < .5) { float ring = smoothstep(.0, .01, vC.x - .80) * (1. - smoothstep(.0, .01, vC.x - .87)); diffuseColor.rgb = mix(diffuseColor.rgb, b, ring); }
            float sw = max(.008, w * mpg); diffuseColor.rgb *= 1. - .35 * (1. - smoothstep(sw, sw * 1.8, sd * mpg)) * step(.03, vC.x);
          }
          diffuseColor.rgb *= 1. - .4 * smoothstep(.972, .985, vC.x);
          vec2 rs = vec2(f * mpg, vC.x * uD * .55) / .012; float rf = 1. - smoothstep(.2, .6, max(fwidth(rs.x), fwidth(rs.y))); vec2 rl = abs(fract(rs) - .5); diffuseColor.rgb *= 1. - .12 * rf * smoothstep(.42, .5, max(rl.x, rl.y));
          float ck = sin(vC.x * 26. + sin(vC.y * 13.) * 1.5) * .5 + .5; diffuseColor.rgb *= .95 + .05 * ck;`)
        .replace('#include <emissivemap_fragment>', /* glsl */`
          vec3 wn = normalize(vWN) * (gl_FrontFacing ? 1. : -1.); float thru = max(0., -dot(wn, uSunW)); totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.), diffuseColor.rgb, .5) * uSunC * (thru * .34 + .03);`);
    };
    mat.customProgramCacheKey = () => 'apogee-chute';
    this.cloth = new THREE.Mesh(geo, mat); this.cloth.frustumCulled = false; this.cloth.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SHAPE}`).replace('#include <begin_vertex>', 'vec3 transformed = canopy(position.x, position.y);'); }; depth.customProgramCacheKey = () => 'apogee-chute-d'; this.cloth.customDepthMaterial = depth;
    // suspension lines: thin camera-facing strips from the confluence to every seam
    const lp: number[] = [], li: number[] = [], NL = gores, SEG = 6; for (let i = 0; i < NL; i++) { const th = (i / NL) * Math.PI * 2; for (let j = 0; j <= SEG; j++) for (const s of [-1, 1]) lp.push(j / SEG, th, s); const b = i * (SEG + 1) * 2; for (let j = 0; j < SEG; j++) li.push(b + j * 2, b + j * 2 + 1, b + j * 2 + 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li);
    const lm = new THREE.ShaderMaterial({ uniforms: { ...this.U, uW: { value: Math.max(0.0012, c.diameter * 0.0011) } }, side: THREE.DoubleSide,
      vertexShader: `${SHAPE}\nuniform float uW; vec3 ln(float t, float th){ float th2 = th; if (uShape > .5 && uShape < 1.5) { float q = floor(th / 1.5708 + .5) * 1.5708; th2 = q + clamp(th - q, -.35, .35); } vec3 e = canopy(1., th2); vec3 p = e * t; p.y -= sin(t * 3.14159) * uD * .02; p.xz += sin(uT * 7. + th * 5. + t * 6.) * uD * .004 * sin(t * 3.14159); if (uFall > 0.) p.y = mix(p.y, .02 + .01 * sin(th * 9. + t * 20.), uFall); return p; }
        void main(){ vec4 a = modelViewMatrix * vec4(ln(position.x, position.y), 1.), b = modelViewMatrix * vec4(ln(position.x + .02, position.y), 1.); vec2 d = normalize((b.xy - a.xy) + 1e-6); float w = max(uW, -a.z * .0007); a.xy += vec2(-d.y, d.x) * position.z * w; gl_Position = projectionMatrix * a; }`,
      fragmentShader: 'uniform vec3 uSunC; void main(){ gl_FragColor = vec4(vec3(.62, .60, .55) * (uSunC * .2 + .12), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    this.lines = new THREE.Mesh(lg, lm); this.lines.frustumCulled = false;
    this.riser = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffb000', roughness: 0.8 })); this.riser.castShadow = true;
    this.group.add(this.cloth, this.lines); this.group.name = 'chute';
  }
  get cord() { return this.riser; }
  /** confluence sits `riser` metres from the attachment point along dir */
  update(attach: THREE.Vector3, dir: readonly number[], inflation: number, landed: boolean, riserLen: number, dt: number, time: number, wind: readonly number[], L: Lighting, groundY: number) {
    this.sway += dt; const U = this.U; U.uT.value = time; U.uInf.value = inflation; U.uWindA.value = Math.min(10, Math.hypot(wind[0], wind[2])); U.uSunW.value.copy(L.sunDir); U.uSunC.value.copy(L.sun);
    this.fall = landed ? Math.min(1, this.fall + dt * 0.45) : 0; const e = this.fall * this.fall * (3 - 2 * this.fall); U.uFall.value = e;
    const amp = (0.05 + 0.03 * Math.min(1, inflation)) * (1 - e), sx = Math.sin(this.sway * 1.45) * amp, sz = Math.cos(this.sway * 1.13 + 1) * amp;
    this.v.set(dir[0] + sx, dir[1], dir[2] + sz).normalize();
    if (landed) { const w = Math.hypot(wind[0], wind[2]); if (w > 0.2) this.ax.set(wind[0] / w, 0, wind[2] / w); else this.ax.set(1, 0, 0); this.tq.setFromUnitVectors(XAXIS, this.ax); } else this.tq.setFromUnitVectors(UPV, this.v);
    if (!this.started) { this.q.copy(this.tq); this.started = true; } else this.q.slerp(this.tq, 1 - Math.exp(-dt * (landed ? 1.6 : 3)));
    this.group.quaternion.copy(this.q); const c = this.group.position.copy(attach).addScaledVector(landed ? this.ax : this.v, riserLen); if (landed) c.y += (groundY + 0.02 - c.y) * e;
    this.riser.position.copy(attach); this.v.subVectors(c, attach); const l = this.v.length(); this.riser.quaternion.setFromUnitVectors(UPV, this.v.normalize()); const rw = Math.max(0.0022, this.diameter * 0.002); this.riser.scale.set(rw, Math.max(l, 0.001), rw);
  }
  dispose() { for (const m of [this.cloth, this.lines, this.riser]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.removeFromParent(); } this.group.removeFromParent(); }
}
const UPV = new THREE.Vector3(0, 1, 0), XAXIS = new THREE.Vector3(1, 0, 0);
