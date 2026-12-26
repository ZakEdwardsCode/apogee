/** The ground and the sea. The ground is one 32 x 32 patch drawn many times: small patches near you, big ones far away, one draw call for all of it. */
import * as THREE from 'three';
import { BLOCK, CELL, COVER, DETAIL, DN, DS, CRAG, LUMP, H, HALF, HEIGHT, HI, LO, N, NB, NORMAL, ROCK, SIZE } from './land';
import { hazy, SKYU, U } from './air';
import { MEADOW } from './plants';
const G = 32, MIN = 20, MAX = 1400;
export interface Land { group: THREE.Group; update(cam: THREE.PerspectiveCamera): number; tex: { h: THREE.DataTexture; d: THREE.DataTexture } }
/** what the ground can be made of, in the order the picture holds them, and how many metres one picture covers */
const GRASS = 0, FOREST = 1, SAND = 2, CLIFF = 3, CRAGS = 4, RED = 5, STRATA = 6, SNOW = 7, DARK = 8, CINDER = 9, GRAVEL = 10, GREY = 11, ACROSS = [8, 4.5, 6, 13, 34, 6, 17, 9, 11, 3.4, 5, 15];
export async function stack(url: string, srgb: boolean, aniso: number): Promise<THREE.DataArrayTexture> {
  const im = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), W = im.width, n = im.height / W, c = document.createElement('canvas'); c.width = W; c.height = W; const g = c.getContext('2d', { willReadFrequently: true })!, d = new Uint8Array(W * W * 4 * n);
  for (let i = 0; i < n; i++) { g.drawImage(im, 0, -i * W); d.set(g.getImageData(0, 0, W, W).data, i * W * W * 4); } im.close();
  const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, W, W, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { (t.image as { data: unknown }).data = null; t.onUpdate = null; }; return t; }
export async function makeLand(aniso: number): Promise<Land> {
  const two = new Float32Array(N * N * 2); for (let k = 0; k < N * N; k++) { two[k * 2] = H[k]!; two[k * 2 + 1] = ROCK[k]!; } const exact = (d: Float32Array, w: number): THREE.DataTexture => { const t = new THREE.DataTexture(d as Float32Array<ArrayBuffer>, w, w, THREE.RGFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }, th = exact(two, N), td = exact(DETAIL, DN);
  const rgba = (d: Uint8Array): THREE.DataTexture => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, N, N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }, tn = rgba(NORMAL), tc = rgba(COVER);
  // which way the crags and lumps lean, so light finds them at any distance
  const lean = new Uint8Array(DN * DN * 4), st = 2 * DS / DN; for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) { const at = (a: number, b: number, c: number): number => DETAIL[((b & (DN - 1)) * DN + (a & (DN - 1))) * 2 + c]!, k = (j * DN + i) * 4; for (let c = 0; c < 2; c++) { lean[k + c * 2] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(i + 1, j, c) - at(i - 1, j, c)) / st)); lean[k + c * 2 + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(i, j + 1, c) - at(i, j - 1, c)) / st)); } }
  const tl = new THREE.DataTexture(lean, DN, DN, THREE.RGBAFormat); tl.wrapS = tl.wrapT = THREE.RepeatWrapping; tl.magFilter = THREE.LinearFilter; tl.minFilter = THREE.LinearMipmapLinearFilter; tl.generateMipmaps = true; tl.anisotropy = 4; tl.needsUpdate = true;
  const [col, nor] = await Promise.all([stack('/assets/sky/ground_c.webp', true, aniso), stack('/assets/sky/ground_n.webp', false, Math.min(4, aniso))]);
  const uni = { tH: { value: th }, tD: { value: td }, tN: { value: tn }, tC: { value: tc }, tL: { value: tl }, tCol: { value: col }, tNor: { value: nor } }, high = HEIGHT;
  // a flat patch with a skirt round it, so two sizes side by side never show a crack
  const pos: number[] = [], idx: number[] = [], W = G + 3; for (let j = -1; j <= G + 1; j++) for (let i = -1; i <= G + 1; i++) pos.push(Math.min(G, Math.max(0, i)) / G, i < 0 || j < 0 || i > G || j > G ? 1 : 0, Math.min(G, Math.max(0, j)) / G);
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; if ((i + j) & 1) idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); else idx.push(a, a + W, a + W + 1, a, a + W + 1, a + 1); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(idx); const inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); inst.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aQ', inst); geo.instanceCount = 0;
  const mat = hazy(new THREE.MeshLambertMaterial({ fog: true }), s => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aQ; varying vec3 vW; varying float vR; uniform vec3 uEye; ${high}`)
      .replace('#include <begin_vertex>', `vec2 q = position.xz * ${G}.0; vec2 w = aQ.xy + position.xz * aQ.z; float d = max(distance(uEye.xz, w), abs(uEye.y - 60.0) * .7), m = smoothstep(aQ.z * 1.25, aQ.z * 1.62, d); vec2 odd = fract(q * .5) * 2.0; w -= odd * m * aQ.z / ${G}.0; vR = hRaw(w).y; vec3 transformed = vec3(w.x, hAt(w, smoothstep(520.0, 240.0, d)) - position.y * aQ.z * .06, w.y); vW = transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vR; uniform sampler2D tN, tC, tL; uniform highp sampler2DArray tCol, tNor; vec3 gN; uniform float uT;
      ${MEADOW}
      // every material is a photograph with its own bumps. They meet where one stands higher than the other, as stones do in grass.
      const float ACROSS[12] = float[12](${ACROSS.map(v => v.toFixed(1)).join(',')}); vec3 sC, sB; float sW, sH, near, far; vec3 dX, dY;
      float hs(vec2 i){ return fract(sin(dot(i, vec2(41.3, 289.1))) * 4375.85); } float slow(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0,0.0)), f.x), mix(hs(i + vec2(0.0,1.0)), hs(i + 1.0), f.x), f.y); }
      vec3 bump(vec3 t, vec3 a, vec3 b){ vec2 n = t.xy * 2.0 - 1.0; return a * n.x + b * n.y; }
      void lay(int k, float w, vec2 p, vec2 px, vec2 py, vec3 a, vec3 b, float deep){ if (w < .012) return; float s = 1.0 / ACROSS[k], f = s * .137; vec2 r = mat2(.8, .6, -.6, .8) * p; vec3 c = vec3(0.0), n = vec3(0.0); float h = 0.0;
        // two shifted copies, swapped in slow patches, so no picture is ever seen twice side by side
        if (near > .01) { float v = slow(p * s * .42) * 7.0, fl = floor(v), m = smoothstep(.30, .70, v - fl); vec2 u = p * s, X = px * s, Y = py * s, o1 = fract(vec2(fl * .754, fl * .569)), o2 = fract(vec2((fl + 1.0) * .754, (fl + 1.0) * .569)); vec3 t = vec3(0.0), q = vec3(0.0); if (m < .99) { t += textureGrad(tNor, vec3(u + o1, k), X, Y).rgb * (1.0 - m); q += textureGrad(tCol, vec3(u + o1, k), X, Y).rgb * (1.0 - m); } if (m > .01) { t += textureGrad(tNor, vec3(u + o2, k), X, Y).rgb * m; q += textureGrad(tCol, vec3(u + o2, k), X, Y).rgb * m; } c += q * near; n += bump(t, a, b) * near; h += t.b * near; }
        if (near < .99) { mat2 R = mat2(.8, .6, -.6, .8); vec3 t = textureGrad(tNor, vec3(r * f, k), R * px * f, R * py * f).rgb; c += textureGrad(tCol, vec3(r * f, k), R * px * f, R * py * f).rgb * (1.0 - near); vec2 m = (t.xy * 2.0 - 1.0); m = m * mat2(.8, -.6, .6, .8); n += (a * m.x + b * m.y) * (1.0 - near); h += t.b * (1.0 - near); }
        float W = w * exp2(h * mix(2.0, 7.0, near) * (1.0 - abs(w * 2.0 - 1.0))); sC += c * W; sB += n * W * deep; sH += h * W; sW += W; }
      void flat_(int k, float w, float deep){ lay(k, w, vW.xz, dX.xz, dY.xz, vec3(1.0,0.0,0.0), vec3(0.0,0.0,-1.0), deep); }
      vec3 axis; float lid; void wall(int k, float w, float deep){ if (w < .012) return; flat_(k, w * lid, deep); w *= 1.0 - lid; vec3 q = abs(axis); float x = smoothstep(.46, .54, q.x / (q.x + q.z + 1e-4)); lay(k, w * (1.0 - x), vec2(vW.x, -vW.y), vec2(dX.x, -dX.y), vec2(dY.x, -dY.y), vec3(1.0,0.0,0.0), vec3(0.0,1.0,0.0), deep); lay(k, w * x, vec2(vW.z, -vW.y), vec2(dX.z, -dX.y), vec2(dY.z, -dY.y), vec3(0.0,0.0,1.0), vec3(0.0,1.0,0.0), deep); }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <map_fragment>', `
        // the sea is solid colour from thirteen metres down: nothing below that can be seen from above it. Close by only: far off, the two surfaces are too near each other to tell apart, and it would show as a dark line
        if (vW.y < -13.6 && uEye.y > 0.0 && distance(uEye, vW) < 700.0) { gl_FragColor = vec4(0.0, .05, .1, 1.0); return; }
        vec2 uv = (vW.xz + ${(HALF + CELL / 2).toFixed(2)}) / ${SIZE.toFixed(1)}; vec4 nw = texture2D(tN, uv), cv = texture2D(tC, uv); vec3 n0 = normalize(nw.xyz * 2.0 - 1.0); float h = vW.y, dist = distance(uEye, vW); dX = dFdx(vW); dY = dFdy(vW); near = exp(-dist / 95.0); near = smoothstep(.06, .62, near);
        { vec4 l = texture2D(tL, vW.xz / ${DS.toFixed(1)}) * 2.0 - 1.0; vec2 g = -n0.xz / max(n0.y, .08) + l.xy * vR * ${CRAG.toFixed(2)} + l.zw * min(1.0, vR * 16.0) * ${LUMP.toFixed(2)}; gN = normalize(vec3(-g.x, 1.0, -g.y)); } vec3 face = normalize(cross(dX, dY)); face *= sign(face.y + 1e-5); vec3 most = abs(face.y) < gN.y ? face : gN;
        float big = .35 + 1.3 * texture(tNor, vec3(vW.xz / 710.0, ${GRASS}.0)).b, mid = .5 + texture(tNor, vec3(vW.zx / 97.0, ${GRAVEL}.0)).b; bool vol = distance(vW.xz, vec2(-260.0, -2700.0)) < 1500.0, jun = distance(vW.xz, vec2(-1750.0, 1250.0)) < 1100.0, peak = distance(vW.xz, vec2(-2950.0, -1250.0)) < 1700.0;
        float up = mix(gN.y, most.y, .8) + (mid - 1.0) * .12, steep = smoothstep(.80, .66, up), sheer = smoothstep(.70, .50, up), wash = nw.a, sand = smoothstep(5.6, 2.8, h + (big - 1.0) * 2.4 + (mid - 1.0) * 1.6), red = cv.r, hi = cv.g * (1.0 - red);
        if (!vol) hi *= smoothstep(.30, .56, gN.y + (mid - 1.0) * .3); else hi = max(hi, .0);
        float green = (1.0 - red) * (1.0 - hi), wood = cv.b * green, low = 1.0 - sand; axis = normalize(mix(n0, face, smoothstep(.80, .50, abs(face.y)))); lid = smoothstep(.70, .82, abs(face.y)); sC = sB = vec3(0.0); sW = sH = 0.0;
        float rk = steep * mix(1.0, .25, sand * step(h, 2.4)), soft = 1.0 - rk, gr = smoothstep(.45, 1.15, wash + (mid - 1.0) * .5 + (big - 1.0) * .25) * soft * low * .7;
        flat_(${GRASS}, soft * low * green * (1.0 - wood) * (1.0 - gr), .8); flat_(${FOREST}, soft * low * wood * (1.0 - gr), 1.0); flat_(${SAND}, soft * sand, .55); flat_(${RED}, soft * low * red * (1.0 - gr * .6), .9);
        flat_(vol ? ${CINDER} : ${SNOW}, soft * low * hi, vol ? 1.1 : .7); flat_(vol ? ${CINDER} : ${GRAVEL}, gr * mix(1.0, .5, red) * (1.0 - hi), 1.0);
        float tuft = rk * (1.0 - sheer) * green * low; flat_(${CRAGS}, tuft * .9, 1.2); float bare = rk - tuft * .9; if (red > .5) wall(${STRATA}, bare, 1.35); else if (vol) wall(${DARK}, bare, 1.3); else if (peak) wall(${GREY}, bare, 1.3); else wall(${CLIFF}, bare, 1.35);
        vec3 g = sC / max(sW, 1e-4); sB /= max(sW, 1e-4); gN = normalize(gN + sB * mix(.75, 1.0, near));
        // big slow changes of colour, so no two hillsides match
        g *= mix(.80, 1.20, clamp(big * .5, 0.0, 1.0)) * mix(.90, 1.10, mid - .5); g = mix(g, g * vec3(1.32,1.05,.72), green * low * soft * smoothstep(1.02, 1.45, big) * .75); if (jun) g *= mix(vec3(1.0), vec3(.72,.92,.70), green * .8);
        { float mw = meadow(vW.xz) * smoothstep(.90, .96, gN.y) * soft * low * green * (1.0 - cv.b * .8); vec3 pc = petal(vW.xz, .5); float sp2 = texture(tNor, vec3(vW.xz / 1.7, ${GRASS}.0)).b * 2.0; g = mix(g, pc * pc * .55 + g * .4, mw * mix(.55, .16 * smoothstep(.6, 1.4, sp2), near)); }
        g = mix(g, mix(g * .7, vec3(.050,.115,.024), .55), wood * low * soft * smoothstep(140.0, 700.0, dist));
        { float moss = green * bare * smoothstep(.10, .55, gN.y + (mid - 1.0) * .5) * smoothstep(3.0, 9.0, h) * (peak ? .35 : jun ? .85 : .6); g = mix(g, vec3(.085,.135,.030) * (.5 + 1.1 * sH / max(sW, 1e-4)), moss); }
        if (red > .5) g *= mix(vec3(1.0), mix(vec3(.80,.66,.62), vec3(1.16,1.10,.98), smoothstep(-.5, .8, sin(h * .19 + mid * 1.7) + .45 * sin(h * .71 + big))), .75 * mix(.4, 1.0, rk));
        g *= mix(vec3(.50,.52,.50), vec3(1.0), smoothstep(.15, 2.1, h + (mid - 1.0) * .8)); g = mix(g, g * vec3(.55,.80,.78), smoothstep(.3, -5.0, h)); g *= mix(1.0, .62 + .6 * sH / max(sW, 1e-4), .55);
        if (vol) { float L = smoothstep(150.0, 95.0, distance(vW.xz, vec2(-260.0, -2700.0))) * smoothstep(312.0, 296.0, h + (mid - 1.0) * 14.0); float v = texture(tNor, vec3(vW.xz / 70.0 + uT * .003, ${CLIFF}.0)).b * 1.0 + texture(tNor, vec3(vW.zx / 31.0 - uT * .005, ${CLIFF}.0)).b * .45; totalEmissiveRadiance += L * mix(vec3(.10,.012,.0), mix(vec3(.85,.10,.004), vec3(2.3,.62,.05), smoothstep(.55, .2, v)), smoothstep(1.0, .55, v)); g *= 1.0 - .85 * L; }
        diffuseColor.rgb = max(g, vec3(0.0)) * mix(.45, 1.0, cv.a);`)
      .replace('vec3 totalEmissiveRadiance = emissive;', '').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); vec3 totalEmissiveRadiance = emissive;'); }, 'land');
  const land = new THREE.Mesh(geo, mat); land.frustumCulled = false; land.receiveShadow = true; land.renderOrder = 2; // after everything that stands on it, so ground nobody can see is never painted

  // the sea: rings of water that travel with you
  const sp: number[] = [], si: number[] = [], RINGS = 64, SEG = 96; for (let j = 0; j <= RINGS; j++) { const R = j === 0 ? 0 : 3 * Math.pow(110000 / 3, (j - 1) / (RINGS - 1)); for (let i = 0; i < SEG; i++) sp.push(Math.cos(i / SEG * 6.28318) * R, 0, Math.sin(i / SEG * 6.28318) * R); } for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + (i + 1) % SEG; si.push(a, b, a + SEG, b, b + SEG, a + SEG); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si);
  const sm = new THREE.ShaderMaterial({ transparent: true, uniforms: { ...SKYU, ...uni, uNight: U.night, uStorm: U.storm, uSun: U.sun, uEye: U.eye, uT: U.t }, vertexShader: `varying vec3 vHazeP; uniform vec3 uEye; void main(){ vec3 p = position + vec3(uEye.x, 0.0, uEye.z); vHazeP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${high} ${THREE.ShaderChunk.fog_pars_fragment} uniform float uT, uNight, uStorm;
      float h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      vec3 nd(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f); float a = h2(i), b = h2(i+vec2(1,0)), c = h2(i+vec2(0,1)), d = h2(i+vec2(1,1)); return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
      void main(){ vec2 p = vHazeP.xz; vec3 V = uEye - vHazeP; float L = length(V); V /= L; bool in_ = max(abs(p.x), abs(p.y)) < ${(HALF - 20).toFixed(1)}; float depth = in_ ? -hRaw(p).x : 34.0;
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
    if (n < MAX) { const g = got[n] ?? (got[n] = [0, 0, 0, 0]); g[0] = x; g[1] = z; g[2] = s; g[3] = Math.hypot(dx, dz); n++; } };
  /** nearest first: a hill hides what is behind it before that is painted */ const got: [number, number, number, number][] = [], near1 = (a: [number, number, number, number], b: [number, number, number, number]): number => a[3] - b[3];
  const group = new THREE.Group(); group.add(land, sea);
  return { group, tex: { h: th, d: td }, update(cam) { pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); n = 0; const e = cam.position; walk(-HALF, -HALF, SIZE, e.x, e.y, e.z, 0); got.length = n; got.sort(near1); for (let i = 0; i < n; i++) { const g = got[i]!; inst.setXYZ(i, g[0], g[1], g[2]); } geo.instanceCount = n; inst.needsUpdate = true; return n; } };
}
