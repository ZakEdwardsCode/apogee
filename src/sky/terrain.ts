/** The ground and the sea. The ground is one 32 x 32 patch drawn many times: small patches near you, big ones far away, one draw call for all of it. */
import * as THREE from 'three';
import { BLOCK, CELL, COVER, H, HALF, HI, LO, N, NB, NORMAL, SIZE } from './land';
import { hazy, SKYU, U } from './air';
import { MEADOW } from './plants';
const G = 32, MIN = 80, MAX = 900;
export interface Land { group: THREE.Group; update(cam: THREE.PerspectiveCamera): number; tex: { h: THREE.DataTexture } }
export async function makeLand(pics: (n: string) => Promise<THREE.Texture>, aniso: number): Promise<Land> {
  const th = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); th.magFilter = th.minFilter = THREE.NearestFilter; th.needsUpdate = true;
  const rgba = (d: Uint8Array): THREE.DataTexture => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, N, N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }, tn = rgba(NORMAL), tc = rgba(COVER);
  const [grass, sand, cliff, red] = await Promise.all(['leafy_grass', 'coast_sand_01', 'cliff_side', 'red_laterite_soil_stones'].map(async n => { const t = await pics(`/assets/world/tex/${n}_c.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; }));
  const uni = { tH: { value: th }, tN: { value: tn }, tC: { value: tc }, tGrass: { value: grass }, tSand: { value: sand }, tCliff: { value: cliff }, tRed: { value: red } };
  const high = /* glsl */ `uniform highp sampler2D tH; float hAt(vec2 p){ vec2 u = clamp((p + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)}, vec2(0.0), vec2(${N - 2}.0)); ivec2 i = ivec2(floor(u)); vec2 f = u - vec2(i); return mix(mix(texelFetch(tH, i, 0).r, texelFetch(tH, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(tH, i + ivec2(0,1), 0).r, texelFetch(tH, i + ivec2(1,1), 0).r, f.x), f.y); }`;
  // a flat patch with a skirt round it, so two sizes side by side never show a crack
  const pos: number[] = [], idx: number[] = [], W = G + 3; for (let j = -1; j <= G + 1; j++) for (let i = -1; i <= G + 1; i++) pos.push(Math.min(G, Math.max(0, i)) / G, i < 0 || j < 0 || i > G || j > G ? 1 : 0, Math.min(G, Math.max(0, j)) / G);
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; if ((i + j) & 1) idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); else idx.push(a, a + W, a + W + 1, a, a + W + 1, a + 1); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(idx); const inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); inst.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aQ', inst); geo.instanceCount = 0;
  const mat = hazy(new THREE.MeshLambertMaterial({ fog: true }), s => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aQ; varying vec3 vW; uniform vec3 uEye; ${high}`)
      .replace('#include <begin_vertex>', `vec2 q = position.xz * ${G}.0; vec2 w = aQ.xy + position.xz * aQ.z; float d = distance(uEye.xz, w), m = smoothstep(aQ.z * 1.25, aQ.z * 1.62, max(d, abs(uEye.y - 60.0) * .7)); vec2 odd = fract(q * .5) * 2.0; w -= odd * m * aQ.z / ${G}.0; vec3 transformed = vec3(w.x, hAt(w) - position.y * aQ.z * .06, w.y); vW = transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D tN, tC, tGrass, tSand, tCliff, tRed; vec3 gN; uniform float uT;
      ${MEADOW}
      vec3 tone(sampler2D t, vec2 u, vec3 avg){ return texture2D(t, u).rgb / avg; }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <map_fragment>', `
        vec2 uv = (vW.xz + ${(HALF + CELL / 2).toFixed(2)}) / ${SIZE.toFixed(1)}; gN = normalize(texture2D(tN, uv).xyz * 2.0 - 1.0); vec4 cv = texture2D(tC, uv); float h = vW.y, dist = distance(uEye, vW), nr = exp(-dist / 260.0);
        float big = texture2D(tGrass, vW.xz / 610.0).g * 2.2, mid = texture2D(tSand, vW.zx / 93.0).g * 1.3; big = clamp(big, .45, 1.7); mid = clamp(mid, .6, 1.4);
        vec3 gD = mix(vec3(1.0), tone(tGrass, vW.xz / 3.1, vec3(.115,.135,.045)), .42 * nr + .10); gD = clamp(gD, .35, 1.9);
        vec3 g = mix(vec3(.125,.245,.035), vec3(.255,.335,.060), smoothstep(.55, 1.35, big)) * mix(.88, 1.12, mid - .5) * gD;
        { float mw = meadow(vW.xz) * smoothstep(.93, .97, gN.y) * (1.0 - cv.b * .8); vec3 pc = petal(vW.xz, .5); float sp2 = texture2D(tGrass, vW.xz / 1.7).g * 8.0; g = mix(g, pc * pc * .62 + g * .35, mw * mix(.62, .16 * smoothstep(.6, 1.4, sp2), nr)); }
        vec3 wd = mix(vec3(.040,.110,.022), vec3(.085,.175,.032), smoothstep(.6, 1.3, texture2D(tGrass, vW.xz / 47.0).g * 6.0)); g = mix(g, mix(g * .62, wd, smoothstep(120.0, 700.0, dist)), cv.b);
        vec3 sd = vec3(.66,.52,.31) * mix(vec3(1.0), clamp(tone(tSand, vW.xz / 4.2, vec3(.49,.40,.28)), .5, 1.6), .5 * nr + .12);
        vec3 rk = vec3(.205,.185,.155) * clamp(mix(tone(tCliff, vW.xy / vec2(19.0, 15.0), vec3(.22,.17,.13)), tone(tCliff, vW.zy / vec2(19.0, 15.0), vec3(.20,.18,.15)), smoothstep(.35, .65, abs(gN.x) / (abs(gN.x) + abs(gN.z) + .001))), .35, 2.0);
        { vec3 fr1 = texture2D(tCliff, vec2(vW.x + vW.z, vW.y * 1.3 + vW.x * .4) / 340.0).rgb, fr2 = texture2D(tSand, vec2(vW.x - vW.z, vW.y * .6) / 120.0).rgb; vec3 far = vec3(.215,.180,.150) * clamp(fr1 / vec3(.21,.175,.14), .55, 1.5) * mix(.82, 1.18, clamp(fr2.g * 1.3, 0.0, 1.0)); rk = mix(rk, far, smoothstep(60.0, 420.0, dist) * .9); }
        { float lum = dot(rk, vec3(.35,.45,.2)); rk = mix(rk, vec3(1.06,1.0,.90) * lum, .85); float band = sin(h * .34 + mid * 3.0 + big * 2.0) * .5 + .5; rk *= mix(1.0, mix(.86, 1.16, band * band), exp(-dist / 700.0) * .8 + .2); vec3 moss = mix(vec3(.075,.135,.028), vec3(.13,.19,.04), mid - .4); rk = mix(rk, moss, smoothstep(.34, .62, gN.y + (mid - 1.0) * .22) * .75 * (1.0 - cv.g) * smoothstep(3.0, 9.0, h)); rk *= mix(vec3(.55,.60,.58), vec3(1.0), smoothstep(.4, 3.2, h)); }
        vec3 rd = mix(vec3(.62,.235,.095), vec3(.74,.36,.17), smoothstep(-.4, .7, sin(h * .21 + mid * 2.6) + .4 * sin(h * .73))) * mix(vec3(1.0), clamp(tone(tRed, vW.xz / 5.0, vec3(.28,.15,.09)), .5, 1.6), .55 * nr + .1);
        float steep = smoothstep(.76, .60, gN.y + (mid - 1.0) * .10); g = mix(g, rd * mix(.88, 1.0, gN.y), cv.r); rk = mix(rk, rd * .80, cv.r);
        vec3 ash = vec3(.105,.092,.088) * mix(.8, 1.35, mid - .3), snow = vec3(.86,.90,.96); bool vol = distance(vW.xz, vec2(-260.0, -2700.0)) < 1500.0; vec3 hi = vol ? ash : snow; g = mix(g, hi, cv.g); steep *= vol ? 1.0 - .7 * cv.g : 1.0 - cv.g * smoothstep(.22, .52, gN.y);
        g = mix(g, rk, steep); g = mix(sd, g, smoothstep(2.6, 5.4, h + (big - 1.0) * 1.8)); g = mix(g, sd * vec3(.55,.62,.55), smoothstep(.7, -.4, h)); g *= mix(vec3(1.0), vec3(.35,.72,.70), smoothstep(0.0, -7.0, h));
        if (vol) { float L = smoothstep(150.0, 95.0, distance(vW.xz, vec2(-260.0, -2700.0))) * smoothstep(312.0, 296.0, h + (mid - 1.0) * 14.0); float v = texture2D(tCliff, vW.xz / 70.0 + uT * .003).g * 4.6 + texture2D(tCliff, vW.zx / 31.0 - uT * .005).g * 2.0; totalEmissiveRadiance += L * mix(vec3(.10,.012,.0), mix(vec3(.85,.10,.004), vec3(2.3,.62,.05), smoothstep(.95, .45, v)), smoothstep(1.55, .95, v)); g *= 1.0 - .85 * L; }
        diffuseColor.rgb = g * mix(.66, 1.0, cv.a);`)
      .replace('vec3 totalEmissiveRadiance = emissive;', '').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); vec3 totalEmissiveRadiance = emissive;')
      .replace('uniform float uT;', 'uniform float uT;'); }, 'land');
  const land = new THREE.Mesh(geo, mat); land.frustumCulled = false; land.receiveShadow = true;

  // the sea: rings of water that travel with you
  const sp: number[] = [], si: number[] = [], RINGS = 64, SEG = 96; for (let j = 0; j <= RINGS; j++) { const R = j === 0 ? 0 : 3 * Math.pow(110000 / 3, (j - 1) / (RINGS - 1)); for (let i = 0; i < SEG; i++) sp.push(Math.cos(i / SEG * 6.28318) * R, 0, Math.sin(i / SEG * 6.28318) * R); } for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + (i + 1) % SEG; si.push(a, b, a + SEG, b, b + SEG, a + SEG); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si);
  const waves = await pics('/assets/world/tex/seaside_rock_c.webp'); waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  const sm = new THREE.ShaderMaterial({ transparent: true, uniforms: { ...SKYU, ...uni, uNight: U.night, uStorm: U.storm, uSun: U.sun, uEye: U.eye, uT: U.t }, vertexShader: `varying vec3 vHazeP; uniform vec3 uEye; void main(){ vec3 p = position + vec3(uEye.x, 0.0, uEye.z); vHazeP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${high} ${THREE.ShaderChunk.fog_pars_fragment} uniform float uT, uNight, uStorm;
      float h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      vec3 nd(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f); float a = h2(i), b = h2(i+vec2(1,0)), c = h2(i+vec2(0,1)), d = h2(i+vec2(1,1)); return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
      void main(){ vec2 p = vHazeP.xz; vec3 V = uEye - vHazeP; float L = length(V); V /= L; bool in_ = max(abs(p.x), abs(p.y)) < ${(HALF - 20).toFixed(1)}; float depth = in_ ? -hAt(p) : 34.0;
        float k1 = exp(-L / 5200.0), k2 = exp(-L / 900.0), k3 = exp(-L / 130.0); vec2 g = nd(p * .021 + uT * vec2(.05, .03)).yz * .05 * k1 + nd(p * .083 - uT * vec2(.12, .05)).yz * .085 * k2 + nd(p * .33 + uT * vec2(-.3, .35)).yz * .09 * k3 + nd(p.yx * 1.1 + uT * vec2(.8, .5)).yz * .06 * k3; vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        float F = .02 + .98 * pow(1.0 - max(dot(n, V), 0.0), 5.0); vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 deep = vec3(.004,.072,.155), shal = vec3(.045,.46,.47); float dd = max(depth, 0.0); vec3 c = mix(shal, deep, 1.0 - exp(-dd * .115)); c += vec3(.0,.05,.05) * nd(p * .004).x; c = mix(c, vec3(dot(c, vec3(.33))) * vec3(.8,.95,1.0), uStorm * .5) * cLit;
        c = mix(c, skyCol(R) * .92, F); float sp = pow(max(dot(normalize(V + uSun), n), 0.0), mix(900.0, 260.0, k2)); c += mix(vec3(1.0,.88,.66), cRim * 1.3, .6) * sp * 1.7 * (1.0 - uStorm) * mix(1.0, .16, uNight);
        float w = nd(p * .16 + uT * .12).x, edge = dd + (w - .5) * 1.5, line = sin(dd * 2.2 - uT * .85 + w * 3.0); float foam = smoothstep(.95, .15, edge) * .85 + smoothstep(.72, 1.0, line) * smoothstep(3.6, .8, dd) * smoothstep(.35, .65, nd(p * .7).x) * .65; c = mix(c, vec3(.93,.97,.97) * min(cLit * 1.05, vec3(1.1)), clamp(foam, 0.0, 1.0) * mix(.25, 1.0, k2)); c += vec3(.03,.55,.75) * uNight * (1.0 - uStorm) * clamp(foam, 0.0, 1.0) * (.35 + .9 * smoothstep(.55, .85, nd(p * .9 + uT * .2).x)) * k2;
        float a = mix(smoothstep(-.12, 6.5, dd) * .55 + .40, 1.0, F); a = max(a * smoothstep(-.35, .25, depth), foam * smoothstep(-.4, .1, depth)); a = mix(a, 1.0, smoothstep(5.0, 13.0, dd)); vec4 hz = hazeOf(vHazeP); c = mix(c, hz.rgb, hz.a); gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const sea = new THREE.Mesh(sg, sm); sea.frustumCulled = false; sea.renderOrder = 3;

  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), box = new THREE.Box3(), bw = BLOCK * CELL;
  const range = (x: number, z: number, s: number): [number, number] => { const n = Math.max(1, Math.round(s / bw)), a = Math.floor((x + HALF) / bw + .01), b = Math.floor((z + HALF) / bw + .01); let lo = 1e9, hi = -1e9; const st = 1; for (let j = 0; j < n; j += st) for (let i = 0; i < n; i += st) { const k = Math.min(NB - 1, b + j) * NB + Math.min(NB - 1, a + i); if (LO[k]! < lo) lo = LO[k]!; if (HI[k]! > hi) hi = HI[k]!; } return [lo, hi]; }, memo = new Map<number, [number, number]>();
  let n = 0; const walk = (x: number, z: number, s: number, ex: number, ey: number, ez: number, key: number): void => {
    let q = memo.get(key); if (!q) memo.set(key, q = range(x, z, s)); if (q[1] < -14) return; box.min.set(x, q[0], z); box.max.set(x + s, q[1], z + s); if (!fr.intersectsBox(box)) return;
    const dx = Math.max(x - ex, 0, ex - x - s), dz = Math.max(z - ez, 0, ez - z - s), dy = Math.max(0, Math.abs(ey - 60) * .7), d = Math.max(Math.hypot(dx, dz), dy);
    if (s > MIN && d < s * 1.62 / 2 + s * .2) { const h = s / 2; walk(x, z, h, ex, ey, ez, key * 4 + 1); walk(x + h, z, h, ex, ey, ez, key * 4 + 2); walk(x, z + h, h, ex, ey, ez, key * 4 + 3); walk(x + h, z + h, h, ex, ey, ez, key * 4 + 4); return; }
    if (n < MAX) { inst.setXYZ(n++, x, z, s); } };
  const group = new THREE.Group(); group.add(land, sea);
  return { group, tex: { h: th }, update(cam) { pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); n = 0; const e = cam.position; walk(-HALF, -HALF, SIZE, e.x, e.y, e.z, 0); geo.instanceCount = n; inst.needsUpdate = true; return n; } };
}
