/**
 * Grass. Where each tuft stands, how tall it is there and whether the sun reaches it are worked out once a tuft, into a small picture. The blades then only read it.
 * Before this every corner of every blade worked all of that out again for itself, twelve times a tuft, which is why there could never be enough of it.
 * Two sorts: fine curved blades close to you, thickly set, and simpler ones out to 36 m.
 */
import * as THREE from 'three';
import { SKYU, U } from './air';
import { CELL, HALF, HEIGHT } from './land';
import { LIE, BAREU } from './plants';
import { rnd } from './shape';
import { STILL, STILLS } from './still';
const FINE = 30000, FAR = 46000, RF = 14, RB = 36, W = 256, ALL = FINE + FAR, ROWS = Math.ceil(ALL / W);
export interface Lawn { group: THREE.Group; /** where the blades stand and how lit they are: call once a picture, before it is drawn */ update(R: THREE.WebGLRenderer): void; /** the shadows of what moves, as they were last drawn */ moving(map: THREE.Texture, m: THREE.Matrix4): void }
export function makeLawn(tex: { h: THREE.DataTexture; d: THREE.DataTexture; n: THREE.DataTexture; l: THREE.DataTexture }, cover: THREE.IUniform<THREE.Texture>): Lawn {
  const r = rnd(5), seed = new Float32Array(W * ROWS * 4); for (let i = 0; i < ALL; i++) { const S = i < FINE ? RF * 2 : RB * 2; seed[i * 4] = r() * S; seed[i * 4 + 1] = r() * S; seed[i * 4 + 2] = r() * 6.28; seed[i * 4 + 3] = r(); }
  const ts = new THREE.DataTexture(seed, W, ROWS, THREE.RGBAFormat, THREE.FloatType); ts.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(W, ROWS, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const place = `vec2 stand(vec4 o, float R){ return mod(o.xy - uEye.xz, R * 2.0) - R + uEye.xz; }`;
  const sum = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...SKYU, ...STILL, tO: { value: ts }, tH: { value: tex.h }, tD: { value: tex.d }, tN: { value: tex.n }, tL: { value: tex.l }, tC: cover, tS: { value: null }, uSM: { value: new THREE.Matrix4() }, uSh: { value: 0 }, uBare: BAREU }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform highp sampler2D tO; uniform vec3 uEye; uniform vec3 uBare[8]; uniform highp sampler2DShadow tS; uniform mat4 uSM; uniform float uSh; uniform sampler2D tC; ${STILLS} ${HEIGHT} ${LIE} ${place}
      void main(){ ivec2 id = ivec2(gl_FragCoord.xy); float R = id.y * ${W} + id.x < ${FINE} ? ${RF.toFixed(1)} : ${RB.toFixed(1)}; vec4 o = texelFetch(tO, id, 0); vec2 w = stand(o, R); if (distance(w, uEye.xz) > R) { gl_FragColor = vec4(0.0); return; }
        vec2 hr = hRaw(w); float h = hAt(w, 1.0); vec4 cv = texelFetch(tC, ivec2((w + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)}), 0); float ok = smoothstep(4.6, 6.2, h) * step(cv.r, .3) * step(cv.g, .3); for (int i = 0; i < 8; i++) ok *= step(uBare[i].z * uBare[i].z, dot(w - uBare[i].xy, w - uBare[i].xy)); if (ok > 0.0) ok *= smoothstep(.70, .82, lie(w, hr.y)); if (ok < .02) { gl_FragColor = vec4(0.0); return; }
        float cl = sin(w.x * .7) * sin(w.y * .8 + w.x * .2) * .5 + .5, H = (.10 + .16 * o.w * o.w + .13 * cl * cl) * ok; vec3 p = vec3(w.x, h + .15, w.y); float lit = stillOf(p); if (uSh > .5 && lit > 0.0) { vec3 s = (uSM * vec4(p, 1.0)).xyz; if (all(greaterThan(s, vec3(.01))) && all(lessThan(s, vec3(.99)))) lit *= texture(tS, vec3(s.xy, s.z - .001)); }
        gl_FragColor = vec4(h, H, lit, cl); }` });
  const room = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sum); quad.frustumCulled = false; room.add(quad);
  const layer = (from: number, n: number, R: number, blades: number, steps: number, wide: number, spread: number): THREE.Mesh => {
    const g = new THREE.InstancedBufferGeometry(), v: number[] = [], ix: number[] = []; for (let b = 0; b < blades; b++) { const k = v.length / 3; for (let s = 0; s < steps; s++) for (const e of [-1, 1]) v.push(b, s / steps, wide * e * (1 - s / steps * .45)); v.push(b, 1, 0); for (let s = 0; s < steps - 1; s++) { const q = k + s * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } const q = k + (steps - 1) * 2; ix.push(q, q + 1, q + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...SKYU, tO: { value: ts }, tI: { value: rt.texture }, uSun: U.sun, uEye: U.eye, uT: U.t }, vertexShader: `uniform highp sampler2D tO, tI; uniform vec3 uEye, uSun; uniform vec3 cLit; uniform float uT; varying vec3 vHazeP, vC; flat varying float vF; ${place}
      void main(){ int i = gl_InstanceID + ${from}; ivec2 id = ivec2(i % ${W}, i / ${W}); vec4 q = texelFetch(tI, id, 0); if (q.y <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec4 o = texelFetch(tO, id, 0); vec2 w = stand(o, ${R.toFixed(1)});
        vec3 root = vec3(w.x, q.x, w.y); vec4 c0 = projectionMatrix * viewMatrix * vec4(root, 1.0); if (c0.w < -.6 || abs(c0.x) > c0.w * 1.05 + 1.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float away = distance(w, uEye.xz), edge = ${R.toFixed(1)} * (.62 + .36 * fract(o.w * 57.0)); vF = clamp((edge - away) / ${(R * .1).toFixed(1)}, 0.0, 1.0);
        float b = floor(position.x + .01), t = position.y, one = fract(o.w * 91.7 + b * .381), a = o.z + b * 2.4, H = q.y * (.72 + .5 * one), lean = .30 + .75 * fract(one * 7.3); vec2 out_ = vec2(cos(a), sin(a)), side = vec2(-out_.y, out_.x); float d = b < .5 ? 0.0 : ${spread.toFixed(3)} * (.45 + .55 * fract(b * .618 + o.w));
        float gust = sin(uT * 1.9 + w.x * .23 + w.y * .17) * .5 + sin(uT * 3.7 + w.x * .9) * .16; vec2 at = w + out_ * d + side * position.z + out_ * lean * H * t * t + vec2(gust, gust * .4) * .34 * t * t * H; vec3 p = vec3(at.x, q.x - .02 + H * t * (1.0 - .18 * lean * t), at.y); vHazeP = p;
        // the foot is the colour of the ground it grows from, the tip is lighter and lets the sun through
        vec3 foot = vec3(.135,.190,.045), tip = mix(vec3(.235,.345,.070), vec3(.345,.400,.115), fract(one * 3.1)); float through = pow(max(dot(normalize(p - uEye), uSun), 0.0), 3.0) * t; vC = mix(foot, tip, t) * (.86 + .28 * q.w); vC = vC * mix(vec3(.40,.48,.58), vec3(1.12), q.z) + vec3(.16,.20,.02) * through * q.z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec3 vC; flat varying float vF; ${THREE.ShaderChunk.fog_pars_fragment} void main(){ if (vF < 1.0 && fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vF) discard; vec4 hz = hazeOf(vHazeP); gl_FragColor = vec4(mix(vC * 1.2 * cLit, hz.rgb, hz.a), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }), mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.userData.grass = 1; return mesh; };
  const group = new THREE.Group(); group.add(layer(0, FINE, RF, 5, 3, .0052, .075), layer(FINE, FAR, RB, 4, 1, .013, .15));
  return { group, moving(map, m) { sum.uniforms.tS!.value = map; (sum.uniforms.uSM!.value as THREE.Matrix4).copy(m); sum.uniforms.uSh!.value = 1; }, update(R) { if (!group.visible) return; const old = R.getRenderTarget(), auto = R.autoClear; R.autoClear = false; R.setRenderTarget(rt); R.render(room, eye); R.setRenderTarget(old); R.autoClear = auto; } };
}
