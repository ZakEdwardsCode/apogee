/** Light, haze, sky and clouds. The haze is the sky's own colour, so far islands melt into it. */
import * as THREE from 'three';
export const SUN = new THREE.Vector3(.58, .52, .42).normalize();
export const U = { t: { value: 0 }, sun: { value: SUN }, eye: { value: new THREE.Vector3() }, hush: { value: 0 }, /** 0 day .. 1 night */ night: { value: 0 }, /** 0 clear .. 1 storm */ storm: { value: 0 } };
/** the colours of this moment, worked out once a frame by setHour() */
export const L = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, rim: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sunCol: new THREE.Color(), sunPow: 4, skyCol: new THREE.Color(), earth: new THREE.Color(), fill: 1, moon: new THREE.Vector3(-.5, .6, -.35).normalize(), flash: { value: 0 }, lit: { value: new THREE.Color(1, 1, 1) } };
const KEY: [number, string, string, string, string, string, number, string, string, number][] = [ // hour, top, low, rim, glow, sun, power, sky fill, ground fill, fill
  [0, '#020713', '#0a1c3c', '#122a4a', '#3a5f9a', '#9fc0ff', .1e1, '#4a70c0', '#1a2740', 1.15], [5, '#06102a', '#27406f', '#8a5a6a', '#ff8a5a', '#a9bfff', .7, '#6a83c5', '#28304a', 1.1], [6.2, '#1a3f8a', '#8fa8d0', '#ff9a5c', '#ff9a4a', '#ffb070', 2.6, '#8fa9e0', '#6a5540', .95], [8, '#0a3f9c', '#74afe0', '#e8d0a4', '#ffc67a', '#ffe0b4', 3.8, '#8fbdf0', '#6d6a3c', 1.05], [12, '#062a90', '#66a4dc', '#dbd0b2', '#ffc87a', '#fff0d8', 4.3, '#8fbdf0', '#6d6a3c', 1.1],
  [16.5, '#0a3390', '#74a8d8', '#efcf98', '#ffb862', '#ffdca4', 4.0, '#94b8ea', '#75683c', 1.05], [18.3, '#1b2f7c', '#a98fb4', '#ff9448', '#ff7a30', '#ff9a50', 3.5, '#9a94d0', '#7a5038', .95], [19.3, '#101c50', '#6a4f8c', '#e8603c', '#ff5a2c', '#ff7040', 1.5, '#7a74c0', '#4a3040', .85], [20.4, '#050d28', '#1c2f5c', '#3a3a64', '#6a5a8a', '#a9bfff', .75, '#5474bc', '#202a44', 1.1], [24, '#020713', '#0a1c3c', '#122a4a', '#3a5f9a', '#9fc0ff', .1e1, '#4a70c0', '#1a2740', 1.15]];
const cA = new THREE.Color(), cB = new THREE.Color();
/** 0..24. Moves the sun (and at night the moon) and mixes this hour's colours. */
export function setHour(h: number): void {
  h = ((h % 24) + 24) % 24; let i = 0; while (KEY[i + 1]![0] < h) i++; const a = KEY[i]!, b = KEY[i + 1]!, k = (h - a[0]) / (b[0] - a[0]), mix = (o: THREE.Color, n: number): THREE.Color => o.copy(cA.set(a[n] as string)).lerp(cB.set(b[n] as string), k), num = (n: number): number => (a[n] as number) + ((b[n] as number) - (a[n] as number)) * k, st = U.storm.value;
  mix(L.top.value, 1); mix(L.low.value, 2); mix(L.rim.value, 3); mix(L.glow.value, 4); mix(L.sunCol, 5); L.sunPow = num(6) * (1 - .82 * st); mix(L.skyCol, 7); mix(L.earth, 8); L.fill = num(9) * (1 - .15 * st);
  if (st > 0) { const d = 1 - .6 * U.night.value; L.top.value.lerp(cA.set('#1c2733').multiplyScalar(d), .9 * st); L.low.value.lerp(cA.set('#54626d').multiplyScalar(d * d), .9 * st); L.rim.value.lerp(cA.set('#76807f').multiplyScalar(d * d), .85 * st); L.glow.value.multiplyScalar(1 - st); L.skyCol.lerp(cA.set('#8799a8'), .7 * st); }
  const day = (h - 6) / 13 * Math.PI, up = Math.sin(day); const night = THREE.MathUtils.smoothstep(-up, -.10, .16) * (h > 19.6 || h < 5.4 ? 1 : h > 18 ? THREE.MathUtils.smoothstep(h, 18.6, 19.9) : THREE.MathUtils.smoothstep(6.3, h, 6.3 + .9)); U.night.value = Math.min(1, Math.max(0, night));
  if (h > 5.6 && h < 19.55) SUN.set(Math.cos(day) * .92, Math.max(.045, up * .78), .46).normalize(); else SUN.copy(L.moon);
  L.sunPow *= Math.min(1, Math.abs(h - 19.55) * 3.5, Math.abs(h - 5.6) * 3.5); L.lit.value.copy(L.sunCol).multiplyScalar(L.sunPow * .175 * Math.min(1, .45 + SUN.y)).add(cA.copy(L.skyCol).multiplyScalar(L.fill * .42)).addScalar(L.flash.value * .5);
}
const skyFn = /* glsl */ `uniform vec3 cTop, cLow, cRim, cGlow; uniform vec3 cLit; uniform float uFlash;
vec3 skyCol(vec3 d){ float h = max(d.y + max(uEye.y, 0.0) / 105000.0, 0.0), s = max(dot(d, uSun), 0.0);
  float a = max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0);
  vec3 c = mix(cLow, cTop, pow(h, .48)); c = mix(c, cRim, exp(-h * mix(9.0, 4.2, a * a)) * (.10 + .80 * a * a * a));
  float up = smoothstep(1500.0, 8000.0, uEye.y); c *= mix(vec3(1.0), mix(vec3(.62,.72,.88), vec3(.02,.035,.09), pow(h, .35)), up);
  return c + cGlow * (pow(s, 7.0) * .16 + pow(s, 70.0) * .22) + vec3(.55,.62,.80) * uFlash * (.35 + .65 * exp(-h * 3.0)); }`;
export const SKYU = { cTop: L.top, cLow: L.low, cRim: L.rim, cGlow: L.glow, uFlash: L.flash, cLit: L.lit };
/** every material in this world hazes the same way */
export function installHaze(): void {
  THREE.ShaderChunk.fog_pars_vertex = 'varying vec3 vHazeP;'; THREE.ShaderChunk.fog_vertex = '{ vec4 hz = inverse(viewMatrix) * mvPosition; vHazeP = hz.xyz; }';
  THREE.ShaderChunk.fog_pars_fragment = `varying vec3 vHazeP; uniform vec3 uSun; uniform vec3 uEye; ${skyFn}
    vec4 hazeOf(vec3 p){ vec3 d = p - uEye; float L = length(d); d /= max(L, .001); float lo = min(uEye.y, p.y), hi = max(uEye.y, p.y), top_ = max(hi - max(lo, 0.0), 1.0), thin = (exp(-max(lo, 0.0) / 900.0) - exp(-(max(lo, 0.0) + top_) / 900.0)) * 900.0 / top_; return vec4(skyCol(normalize(vec3(d.x, max(d.y, .015) , d.z))), 1.0 - exp(-pow(L * thin / 7600.0, 1.3))); }`;
  THREE.ShaderChunk.fog_fragment = '{ vec4 hz = hazeOf(vHazeP); gl_FragColor.rgb = mix(gl_FragColor.rgb, hz.rgb, hz.a); }';
  // haze works in the picture's own light, so it goes in before the tones are set
  for (const k of ['meshlambert_frag', 'meshphysical_frag', 'meshbasic_frag'] as const) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', '#include <fog_fragment>\n#include <tonemapping_fragment>');
}
/** gives a three.js material what the haze needs, and an optional rewrite of its own */
export function hazy<T extends THREE.Material>(m: T, edit?: (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void, key = ''): T {
  const was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.uniforms.uSun = U.sun; s.uniforms.uEye = U.eye; s.uniforms.uT = U.t; s.uniforms.uNight = U.night; Object.assign(s.uniforms, SKYU); edit?.(s); }; const k = m.customProgramCacheKey(); m.customProgramCacheKey = () => k + key; return m;
}
export function makeSky(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...SKYU, uSun: U.sun, uT: U.t, uEye: U.eye, uNight: U.night, uStorm: U.storm }, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSun, uEye; uniform float uT, uNight, uStorm; ${skyFn}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d); float s = dot(d, uSun);
        if (d.y > .03) { vec2 p = d.xz / (d.y + .12) * 1.3 + uT * .0016; float f = n2(p * vec2(1.0, 2.6)) * .55 + n2(p * vec2(2.4, 5.8) + 4.0) * .3 + n2(p * vec2(5.0, 12.0)) * .15; vec3 cc = mix(cRim * 1.1 + .12, vec3(1.0,.98,.95), smoothstep(.25, .6, uSun.y)) * (1.0 - .9 * uNight); c = mix(c, cc, (1.0 - uStorm) * smoothstep(.52, .86, f) * smoothstep(.03, .3, d.y) * .5 * smoothstep(3200.0, 1400.0, uEye.y)); }
        float st = max(uNight * (1.0 - uStorm), smoothstep(3800.0, 8000.0, uEye.y)) * smoothstep(.03, .3, d.y); if (st > .0) { vec3 q = d * 150.0, id = floor(q), f = fract(q) - .5; float r = fract(sin(dot(id, vec3(12.9, 78.2, 37.7))) * 43758.5); c += vec3(.95,.97,1.0) * step(.972, r) * smoothstep(.22, .0, length(f)) * st * (.4 + 40.0 * (r - .972)); }
        { float n = uNight * (1.0 - uStorm); if (n > 0.0) { // milky way and northern lights
            vec3 ax = normalize(vec3(.5,.35,.79)); float b = dot(d, ax); vec2 q = vec2(atan(d.z, d.x) * 3.0, d.y * 4.0); float m = exp(-b * b * 22.0) * (.35 + .65 * n2(q * 2.0) * n2(q * 5.0 + 3.0) * 2.0); c += vec3(.20,.24,.42) * m * n * .34 * smoothstep(.0, .3, d.y);
            if (d.y > .04) { float az = atan(d.x, -d.z), wave = .30 + .10 * sin(az * 2.3 + uT * .05) + .06 * sin(az * 5.1 - uT * .09), rays = .45 + .55 * n2(vec2(az * 16.0 + uT * .10, uT * .05)), hh = d.y - wave * .72; float cur = smoothstep(-.03, .015, hh) * exp(-max(hh, 0.0) * 6.5) * rays * smoothstep(1.7, .5, abs(az)); c += mix(vec3(.10,.95,.52), vec3(.50,.22,.95), smoothstep(.02, .34, hh)) * cur * n * .55; } } }
        float mo = uNight; c += mix(vec3(1.0,.93,.78) * smoothstep(.99935, .9997, s) * 9.0, vec3(.92,.95,1.0) * smoothstep(.9991, .9993, s) * 2.2, mo) * (1.0 - uStorm); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const g = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); g.frustumCulled = false; g.renderOrder = 5; return g;
}
export interface Clouds { mesh: THREE.InstancedMesh; /** 0..1: how deep in a cloud this point is */ inside(p: THREE.Vector3): number; sort(eye: THREE.Vector3): void }
/** heaps of soft round puffs you can fly through; each is lit as a ball, brighter towards the sun */
export function makeClouds(): Clouds {
  let s = 9; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647, puffs: { x: number; y: number; z: number; r: number; k: number; d: number }[] = [];
  for (let i = 0; i < 74; i++) { const cx = (r() - .5) * 9800, cz = (r() - .5) * 9800, cy = 520 + r() * 330, big = .55 + r() * 1.1, n = 7 + Math.floor(r() * 7); for (let j = 0; j < n; j++) { const a = r() * 6.28, R = Math.sqrt(r()) * 150 * big, edge = 1 - R / (175 * big), q = (46 + 62 * edge * r() + 26 * edge) * big; puffs.push({ x: cx + Math.cos(a) * R * 1.35, y: cy + q * .42 + edge * 38 * r() * big, z: cz + Math.sin(a) * R, r: q, k: Math.min(1, .25 + edge * .6 + r() * .2), d: 0 }); } }
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.clearRect(0, 0, 256, 256); // one soft lumpy ball
  for (let i = 0; i < 210; i++) { const a = r() * 6.28, R = Math.pow(r(), .55) * 78, q = 22 + (1 - R / 90) * 46, x = 128 + Math.cos(a) * R, y = 128 + Math.sin(a) * R, G = g.createRadialGradient(x, y, 0, x, y, q); G.addColorStop(0, 'rgba(255,255,255,.17)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, 256, 256); }
  const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = true;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...SKYU, map: { value: tex }, uSun: U.sun, uEye: U.eye, uNight: U.night, uStorm: U.storm }, vertexShader: `attribute vec4 aP; attribute float aK; varying vec2 vU; varying vec3 vHazeP; varying float vK, vNear; uniform vec3 uEye; varying vec3 vR, vUp, vF;
      void main(){ vec3 f = normalize(uEye - aP.xyz), r = normalize(cross(vec3(0,1,0), f)), u = cross(f, r); vR = r; vUp = u; vF = f; vec2 q = position.xy; float a = aK * 40.0; vU = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * .5 + .5; vec3 p = aP.xyz + (r * q.x * 1.25 + u * q.y) * aP.w * 1.5; vHazeP = p; vK = aK; vNear = smoothstep(aP.w * .25, aP.w * 1.9, distance(uEye, aP.xyz)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (vNear < .01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = q; }`.replace('varying float vK', 'varying vec2 vC; varying float vK'),
    fragmentShader: `varying vec2 vU, vC; varying float vK, vNear; varying vec3 vR, vUp, vF; uniform sampler2D map; uniform float uNight, uStorm; ${THREE.ShaderChunk.fog_pars_fragment}
      void main(){ float a = texture2D(map, vU).a; a = smoothstep(.10, 1.05, a) * vNear; if (a < .004) discard; vec3 n = normalize(vR * vC.x + vUp * vC.y + vF * sqrt(max(.05, 1.0 - dot(vC, vC)))); float l = dot(n, uSun) * .5 + .5; vec3 c = mix(mix(vec3(.36,.47,.66), cLow * .8 + cRim * .12, smoothstep(.55, .1, uSun.y)), mix(vec3(1.05,1.0,.93), cRim * 1.25 + vec3(.22,.13,.10), smoothstep(.5, .06, uSun.y)), smoothstep(.12, .82, l * .72 + vK * .34)) * 1.06; c = mix(c, mix(vec3(.035,.055,.115), vec3(.20,.27,.42), smoothstep(.3, .95, l)), uNight); c = mix(c, vec3(.13,.16,.19) * (.7 + .6 * l) * (1.0 - .6 * uNight), uStorm); c += vec3(.6,.7,.9) * uFlash * (.3 + l); vec3 d = normalize(vHazeP - uEye); c += cGlow * pow(max(dot(d, uSun), 0.0), 9.0) * (1.0 - a) * .7;
        vec4 hz = hazeOf(vHazeP); c = mix(c, hz.rgb, hz.a * .92); gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const G = new THREE.PlaneGeometry(2, 2) as THREE.BufferGeometry, P = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length * 4), 4), K = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length), 1); P.setUsage(THREE.DynamicDrawUsage); K.setUsage(THREE.DynamicDrawUsage); G.setAttribute('aP', P); G.setAttribute('aK', K);
  const mesh = new THREE.InstancedMesh(G, m, puffs.length); mesh.frustumCulled = false; mesh.renderOrder = 20;
  const sort = (e: THREE.Vector3): void => { for (const q of puffs) q.d = (q.x - e.x) ** 2 + (q.y - e.y) ** 2 + (q.z - e.z) ** 2; puffs.sort((a, b) => b.d - a.d); puffs.forEach((q, i) => { P.setXYZW(i, q.x, q.y, q.z, q.r); K.setX(i, q.k); }); P.needsUpdate = K.needsUpdate = true; }; sort(new THREE.Vector3());
  return { mesh, sort, inside: p => { let v = 0; for (const q of puffs) { const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / q.r; if (d < 1.1) v = Math.max(v, 1.1 - d); } return Math.min(1, v * 1.6); } };
}

setHour(9.5);
