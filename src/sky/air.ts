/** Light, haze, sky and clouds. The haze is the sky's own colour, so far islands melt into it. */
import * as THREE from 'three';
export const SUN = new THREE.Vector3(.58, .52, .42).normalize();
export const U = { t: { value: 0 }, sun: { value: SUN }, eye: { value: new THREE.Vector3() }, hush: { value: 0 }, /** 0 day .. 1 night */ night: { value: 0 }, /** 0 clear .. 1 storm */ storm: { value: 0 } };
const skyFn = /* glsl */ `
vec3 skyCol(vec3 d){ float h = max(d.y + max(uEye.y, 0.0) / 105000.0, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(vec3(.40,.64,.86), vec3(.035,.17,.56), pow(h, .50)); c = mix(c, vec3(.86,.80,.68), exp(-h * 9.0) * (.10 + .55 * s * s));
  float up = smoothstep(1500.0, 8000.0, uEye.y); c *= mix(vec3(1.0), mix(vec3(.62,.72,.88), vec3(.02,.035,.09), pow(h, .35)), up);
  return c + vec3(1.0,.78,.48) * (pow(s, 7.0) * .11 + pow(s, 70.0) * .16); }`;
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
  const was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.uniforms.uSun = U.sun; s.uniforms.uEye = U.eye; s.uniforms.uT = U.t; s.uniforms.uNight = U.night; edit?.(s); }; const k = m.customProgramCacheKey(); m.customProgramCacheKey = () => k + key; return m;
}
export function makeSky(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { uSun: U.sun, uT: U.t, uEye: U.eye }, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSun, uEye; uniform float uT; ${skyFn}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d); float s = dot(d, uSun);
        if (d.y > .03) { vec2 p = d.xz / (d.y + .12) * 1.3 + uT * .0016; float f = n2(p * vec2(1.0, 2.6)) * .55 + n2(p * vec2(2.4, 5.8) + 4.0) * .3 + n2(p * vec2(5.0, 12.0)) * .15; c = mix(c, vec3(1.0,.98,.95), smoothstep(.52, .86, f) * smoothstep(.03, .3, d.y) * .5 * smoothstep(3200.0, 1400.0, uEye.y)); }
        float st = smoothstep(3800.0, 8000.0, uEye.y) * smoothstep(.05, .4, d.y); if (st > .0) { vec3 q = d * 150.0, id = floor(q), f = fract(q) - .5; float r = fract(sin(dot(id, vec3(12.9, 78.2, 37.7))) * 43758.5); c += vec3(.95,.97,1.0) * step(.972, r) * smoothstep(.22, .0, length(f)) * st * (.4 + 40.0 * (r - .972)); }
        c += vec3(1.0,.93,.78) * smoothstep(.99935, .9997, s) * 9.0; gl_FragColor = vec4(c, 1.0);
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
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: tex }, uSun: U.sun, uEye: U.eye }, vertexShader: `attribute vec4 aP; attribute float aK; varying vec2 vU; varying vec3 vHazeP; varying float vK, vNear; uniform vec3 uEye; varying vec3 vR, vUp, vF;
      void main(){ vec3 f = normalize(uEye - aP.xyz), r = normalize(cross(vec3(0,1,0), f)), u = cross(f, r); vR = r; vUp = u; vF = f; vec2 q = position.xy; float a = aK * 40.0; vU = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * .5 + .5; vec3 p = aP.xyz + (r * q.x * 1.25 + u * q.y) * aP.w * 1.5; vHazeP = p; vK = aK; vNear = smoothstep(aP.w * .25, aP.w * 1.9, distance(uEye, aP.xyz)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (vNear < .01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = q; }`.replace('varying float vK', 'varying vec2 vC; varying float vK'),
    fragmentShader: `varying vec2 vU, vC; varying float vK, vNear; varying vec3 vR, vUp, vF; uniform sampler2D map; ${THREE.ShaderChunk.fog_pars_fragment}
      void main(){ float a = texture2D(map, vU).a; a = smoothstep(.10, 1.05, a) * vNear; if (a < .004) discard; vec3 n = normalize(vR * vC.x + vUp * vC.y + vF * sqrt(max(.05, 1.0 - dot(vC, vC)))); float l = dot(n, uSun) * .5 + .5; vec3 c = mix(vec3(.36,.47,.66), vec3(1.05,1.0,.93), smoothstep(.12, .82, l * .72 + vK * .34)) * 1.06; vec3 d = normalize(vHazeP - uEye); c += vec3(1.0,.8,.55) * pow(max(dot(d, uSun), 0.0), 9.0) * (1.0 - a) * .6;
        vec4 hz = hazeOf(vHazeP); c = mix(c, hz.rgb, hz.a * .92); gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const G = new THREE.PlaneGeometry(2, 2) as THREE.BufferGeometry, P = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length * 4), 4), K = new THREE.InstancedBufferAttribute(new Float32Array(puffs.length), 1); P.setUsage(THREE.DynamicDrawUsage); K.setUsage(THREE.DynamicDrawUsage); G.setAttribute('aP', P); G.setAttribute('aK', K);
  const mesh = new THREE.InstancedMesh(G, m, puffs.length); mesh.frustumCulled = false; mesh.renderOrder = 20;
  const sort = (e: THREE.Vector3): void => { for (const q of puffs) q.d = (q.x - e.x) ** 2 + (q.y - e.y) ** 2 + (q.z - e.z) ** 2; puffs.sort((a, b) => b.d - a.d); puffs.forEach((q, i) => { P.setXYZW(i, q.x, q.y, q.z, q.r); K.setX(i, q.k); }); P.needsUpdate = K.needsUpdate = true; }; sort(new THREE.Vector3());
  return { mesh, sort, inside: p => { let v = 0; for (const q of puffs) { const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / q.r; if (d < 1.1) v = Math.max(v, 1.1 - d); } return Math.min(1, v * 1.6); } };
}
