/** Smoke, dust and fire. CPU-simulated, depth-sorted, drawn as one instanced mesh with six-way baked lighting. */
import * as THREE from 'three';

export interface Lighting {
  sunDir: THREE.Vector3; sun: THREE.Color; sky: THREE.Color; bounce: THREE.Color;
  /** flame light in world space, set by the plume */
  firePos: THREE.Vector3; fire: THREE.Color; fireR: number;
  haze: { uniforms: Record<string, THREE.IUniform>; glsl: string } | null;
}
export type Ground = (x: number, z: number) => number;

const F = 26;   // floats per particle
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, S0 = 6, S1 = 7, TAU = 8, GROW = 9, AGE = 10, LIFE = 11, AL = 12, R = 13, G = 14, B = 15, HEAT = 16, COOL = 17,
  AX = 18, AY = 19, AZ = 20, GAP = 21, DRAG = 22, BUOY = 23, MODE = 24, SEED = 25;

export class PuffTemplate {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  /** radius at birth, radius it settles at, how fast, and slow diffusion in m/sqrt(s) */
  s0 = 0.1; s1 = 1; tau = 0.6; grow = 0.1;
  life = 5; alpha = 1; r = 1; g = 1; b = 1;
  /** 0..1.5 incandescence and seconds to cool by e */
  heat = 0; cool = 0.3; age = 0;
  /** elongation axis (unit) and half-length kept covered along it */
  ax = 0; ay = 1; az = 0; gap = 0;
  drag = 1.5; buoy = 0;
  /** 0 = carried by air, 1 = ballistic (no air) */
  mode: 0 | 1 = 0;
}

/** the slow swirl every puff shares; the far-away ribbon follows it too, so the two never drift apart */
export const eddyGain = (age: number, wind: readonly number[]): number => Math.min(1, age * 0.35) * (0.22 + 0.10 * Math.hypot(wind[0], wind[2]));
export const eddyX = (y: number, z: number, t: number): number => Math.sin(y * 0.11 + t * 2 + z * 0.07) + 0.6 * Math.sin(y * 0.037 - t);
export const eddyZ = (y: number, x: number, t: number): number => Math.cos(y * 0.093 - t * 1.7 + x * 0.06) + 0.6 * Math.sin(y * 0.043 + t + 2);

export class Puffs {
  readonly mesh: THREE.Mesh; readonly t = new PuffTemplate();
  private d: Float64Array; private gy: Float32Array; private head = 0; private hi = 0;
  private cap: number; private budget: number;
  private buf: Float32Array[]; private attr: THREE.InstancedBufferAttribute[]; private geo: THREE.InstancedBufferGeometry; private mat!: THREE.ShaderMaterial;
  private key: Uint16Array; private ia: Uint32Array; private ib: Uint32Array; private hist = new Uint32Array(256); private frame = 0;
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(cap: number, private L: Lighting, a: THREE.Texture, b: THREE.Texture) {
    this.cap = this.budget = cap; this.d = new Float64Array(cap * F); this.gy = new Float32Array(cap); this.key = new Uint16Array(cap); this.ia = new Uint32Array(cap); this.ib = new Uint32Array(cap);
    this.d.fill(0); for (let i = 0; i < cap; i++) this.d[i * F + AGE] = 1e9;
    this.buf = [0, 1, 2, 3].map(() => new Float32Array(cap * 4)); this.attr = this.buf.map((q) => { const t = new THREE.InstancedBufferAttribute(q, 4); t.setUsage(THREE.DynamicDrawUsage); return t; });
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attr.forEach((q, i) => g.setAttribute(`i${i}`, q)); g.instanceCount = 0;
    this.uniforms = {
      tA: { value: a }, tB: { value: b }, uSunV: { value: new THREE.Vector3() }, uUpV: { value: new THREE.Vector3() }, uSun: { value: L.sun }, uSky: { value: L.sky }, uBounce: { value: L.bounce },
      uFireP: { value: new THREE.Vector3() }, uFireC: { value: L.fire }, uFireR: { value: 1 }, uCam: { value: new THREE.Vector3() },
    };
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.name = 'puffs'; this.buildMaterial();
  }
  setBudget(n: number) { this.budget = Math.min(n, this.cap); if (this.head >= this.budget) this.head = 0; }
  get size() { return this.budget; }
  /** call again after haze changes */
  buildMaterial() {
    const hz = this.L.haze; (this.mat as THREE.ShaderMaterial | undefined)?.dispose();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, ...(hz?.uniforms ?? {}) }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`
        attribute vec4 i0, i1, i2, i3; // pos,size | axis*stretch,rot | rgb,a | frame,heat,ground,erode
        varying vec2 vU; varying vec4 vC; varying vec4 vM; varying vec3 vSunL, vUpL, vW; varying float vNear, vFire, vS;
        uniform vec3 uSunV, uUpV, uFireP; uniform float uFireR;
        void main(){
          vec3 c = (viewMatrix * vec4(i0.xyz, 0.)).xyz; float s = i0.w;
          float cr = cos(i1.w), sr = sin(i1.w); vec2 e1 = vec2(cr, sr), e2 = vec2(-sr, cr);
          vec2 o = (e1 * position.x + e2 * position.y) * s;
          vec3 ax = (viewMatrix * vec4(i1.xyz, 0.)).xyz; float k = length(ax), pl = length(ax.xy) / max(k, 1e-5);
          if (k > 1.001 && pl > .02) { vec2 dir = normalize(ax.xy); o += dir * dot(o, dir) * (k - 1.) * pl; }
          vec3 p = c + vec3(o, 0.);
          gl_Position = projectionMatrix * vec4(p, 1.);
          float fr = floor(i3.x + .5); vec2 cell = vec2(mod(fr, 4.), 3. - floor(fr / 4.));
          vU = (cell + (position.xy * .5 + .5) * .984 + .008) * .25;
          // light directions seen from the sprite's own rotated frame
          vSunL = vec3(dot(uSunV.xy, e1), dot(uSunV.xy, e2), uSunV.z); vUpL = vec3(dot(uUpV.xy, e1), dot(uUpV.xy, e2), uUpV.z);
          vC = i2; vM = i3; vW = i0.xyz + (vec4(o, 0., 0.) * viewMatrix).xyz;
          vNear = smoothstep(.15, 1.1, -c.z / max(s, .001)); vS = s;
          vec3 fd = i0.xyz - uFireP; vFire = 1. / (1. + dot(fd, fd) / (uFireR * uFireR));
          if (vNear * i2.a < .002) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tA, tB; uniform vec3 uSun, uSky, uBounce, uFireC, uCam, uSunV, uUpV;
        varying vec2 vU; varying vec4 vC; varying vec4 vM; varying vec3 vSunL, vUpL, vW; varying float vNear, vFire, vS;
        ${hz?.glsl ?? ''}
        float six(vec3 l, vec3 a, vec3 b, float back){ vec3 q = l * l; return (l.x > 0. ? a.x : b.x) * q.x + (l.y > 0. ? a.y : b.y) * q.y + (l.z > 0. ? a.z : back) * q.z; }
        void main(){
          vec3 A = texture2D(tA, vU).rgb, B = texture2D(tB, vU).rgb; float a0 = B.b;
          float e = vM.w; float al = smoothstep(e * .7, e * .7 + mix(.95, 1.1, e), a0); al *= 2. - al;
          float soft = smoothstep(-.04, .3, (vW.y - vM.z) / max(vS, .001));
          al *= vC.a * vNear * soft; if (al < .003) discard;
          float back = mix(1.15, .16, smoothstep(.0, .95, a0)); // thin edges glow when the sun is behind
          float s = six(vSunL, A, B, back); float hg = pow(max(0., -vSunL.z), 5.) * (1. - a0) * .7;
          float ao = (A.x + A.y + A.z + B.x + B.y) * .2;
          float up = six(vUpL, A, B, .5), dn = six(-vUpL, A, B, .5);
          vec3 lit = uSun * (s * s * .35 + s * .55 + hg) + (uSky * up + uBounce * dn) * (.55 + .45 * ao);
          lit += uFireC * vFire * (.35 + .65 * ao);
          vec3 col = vC.rgb * lit;
          #ifdef HAZE
            col = applyHaze(col, vW + uCam, uCam);
          #endif
          // incandescence: bright where the puff is thick and unshadowed
          float h = vM.y * (.35 + .95 * a0) * (.55 + .7 * ao);
          vec3 em = vec3(1., .23 + .42 * smoothstep(.3, 1.1, h), .03 + .38 * smoothstep(.7, 1.4, h)) * pow(max(h, 0.), 2.6) * 13.;
          gl_FragColor = vec4(col * al + em * al, al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      defines: hz ? { HAZE: 1 } : {},
    });
    this.mesh.material = this.mat;
  }
  emit() {
    const t = this.t, i = this.head, d = this.d, k = i * F; this.head = (i + 1) % this.budget; this.hi = Math.max(this.hi, i + 1);
    d[k] = t.x; d[k + 1] = t.y; d[k + 2] = t.z; d[k + 3] = t.vx; d[k + 4] = t.vy; d[k + 5] = t.vz; d[k + S0] = t.s0; d[k + S1] = t.s1; d[k + TAU] = t.tau; d[k + GROW] = t.grow; d[k + AGE] = t.age; d[k + LIFE] = t.life;
    d[k + AL] = t.alpha; d[k + R] = t.r; d[k + G] = t.g; d[k + B] = t.b; d[k + HEAT] = t.heat; d[k + COOL] = t.cool; d[k + AX] = t.ax; d[k + AY] = t.ay; d[k + AZ] = t.az; d[k + GAP] = t.gap; d[k + DRAG] = t.drag; d[k + BUOY] = t.buoy; d[k + MODE] = t.mode; d[k + SEED] = Math.random();
    this.gy[i] = NaN;
  }
  clear() { for (let i = 0; i < this.cap; i++) this.d[i * F + AGE] = 1e9; this.head = this.hi = 0; this.geo.instanceCount = 0; }

  step(dt: number, wind: readonly number[], g: number, ground: Ground, y0: number) {
    const d = this.d, n = this.hi; this.frame++;
    for (let i = 0; i < n; i++) {
      const k = i * F, life = d[k + LIFE]; if (d[k + AGE] >= life) continue;
      const age = (d[k + AGE] += dt); if (age >= life) continue;
      const near = !(d[k + Y] - this.gy[i] > 40);
      if (this.gy[i] !== this.gy[i] || (near && ((i + this.frame) & 7) === 0)) this.gy[i] = ground(d[k], d[k + Z]);
      const gy = this.gy[i];
      if (d[k + MODE] > 0.5) {
        d[k + VY] -= g * dt; d[k] += d[k + VX] * dt; d[k + Y] += d[k + VY] * dt; d[k + Z] += d[k + VZ] * dt;
        if (d[k + Y] < gy) { d[k + Y] = gy; d[k + VX] = d[k + VZ] = d[k + VY] = 0; d[k + AGE] = Math.max(age, life - 0.25); }
        continue;
      }
      const h = d[k + Y] - y0, sh = Math.min(2.2, Math.pow(Math.max(h, 0.6) / 10, 0.16)), q = Math.exp(-d[k + DRAG] * dt), se = d[k + SEED] * 6.283;
      // eddies: neighbouring puffs feel nearly the same push, so the trail bends into curls instead of fraying
      const T = eddyGain(age, wind), t = age * 0.12, hy = d[k + Y];
      const ex = eddyX(hy, d[k + Z], t) + 0.35 * Math.sin(hy * 0.6 + se), ez = eddyZ(hy, d[k], t) + 0.35 * Math.cos(hy * 0.55 + se);
      const tx = wind[0] * sh + ex * T, tz = wind[2] * sh + ez * T, ty = d[k + BUOY] * Math.exp(-age * 0.22) + 0.3 * T * Math.sin(se + age * 0.5);
      d[k + VX] = tx + (d[k + VX] - tx) * q; d[k + VZ] = tz + (d[k + VZ] - tz) * q; d[k + VY] = ty + (d[k + VY] - ty) * q;
      d[k] += d[k + VX] * dt; d[k + Y] += d[k + VY] * dt; d[k + Z] += d[k + VZ] * dt;
      const s = this.radius(k), floor = gy + s * 0.22;
      if (d[k + Y] < floor) { // splash outwards along the ground
        const sp = -Math.min(0, d[k + VY]); if (sp > 0.5) { const hv = Math.hypot(d[k + VX], d[k + VZ]) || 1; const a = hv > 0.3 ? 0 : se; d[k + VX] += (a ? Math.cos(a) : d[k + VX] / hv) * sp * 0.7; d[k + VZ] += (a ? Math.sin(a) : d[k + VZ] / hv) * sp * 0.7; }
        d[k + VY] = Math.max(0, d[k + VY]); d[k + Y] += (floor - d[k + Y]) * Math.min(1, dt * 8 + 0.05);
      }
    }
  }
  private radius(k: number): number { const d = this.d, a = d[k + AGE]; return d[k + S0] + (d[k + S1] - d[k + S0]) * (1 - Math.exp(-a / d[k + TAU])) + d[k + GROW] * Math.sqrt(a); }

  /** writes the visible puffs back-to-front, camera-relative */
  write(cam: THREE.PerspectiveCamera, L: Lighting, viewH: number) {
    const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], d = this.d;
    const pxk = viewH / (2 * Math.tan((cam.fov * Math.PI) / 360)), tanH = Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, cam.aspect) * 1.25;
    let n = 0; const K = 65535 / Math.log(2e5 / 0.05);
    for (let i = 0; i < this.hi; i++) {
      const k = i * F; if (d[k + AGE] >= d[k + LIFE]) continue;
      const dx = d[k] - cx, dy = d[k + Y] - cy, dz = d[k + Z] - cz, z = dx * fx + dy * fy + dz * fz, s = Math.max(this.radius(k), d[k + GAP]);
      if (z < 0.05) continue; const lat = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - z * z)); if (lat > z * tanH + s * 2) continue;
      if ((this.radius(k) * pxk) / z < 0.9) continue;
      this.key[i] = 65535 - Math.min(65535, Math.max(0, Math.log(z / 0.05) * K)); this.ia[n++] = i;
    }
    for (let pass = 0; pass < 2; pass++) {
      const h = this.hist, sh = pass * 8, src = pass ? this.ib : this.ia, dst = pass ? this.ia : this.ib; h.fill(0);
      for (let j = 0; j < n; j++) h[(this.key[src[j]] >> sh) & 255]++;
      let sum = 0; for (let j = 0; j < 256; j++) { const c = h[j]; h[j] = sum; sum += c; }
      for (let j = 0; j < n; j++) dst[h[(this.key[src[j]] >> sh) & 255]++] = src[j];
    }
    const [b0, b1, b2, b3] = this.buf;
    for (let j = 0; j < n; j++) {
      const i = this.ia[j], k = i * F, o = j * 4, age = d[k + AGE], u = age / d[k + LIFE], s = this.radius(k), se = d[k + SEED], x = d[k] - cx, y = d[k + Y] - cy, z = d[k + Z] - cz;
      const px = (s * pxk) / Math.max(0.05, x * fx + y * fy + z * fz);
      b0[o] = x; b0[o + 1] = y; b0[o + 2] = z; b0[o + 3] = s * 1.62;                   // the baked puff fills ~62% of its tile
      const st = d[k + GAP] > 0 ? Math.max(1, d[k + GAP] / s) : 1; b1[o] = d[k + AX] * st; b1[o + 1] = d[k + AY] * st; b1[o + 2] = d[k + AZ] * st; b1[o + 3] = se * 6.283 + (se - 0.5) * age * 0.09;
      b2[o] = d[k + R]; b2[o + 1] = d[k + G]; b2[o + 2] = d[k + B];
      b2[o + 3] = d[k + AL] * Math.min(1, age / 0.09 + 0.12) * Math.pow(1 - u, 1.15) * Math.min(1, Math.max(0, (px - 0.9) / 2.2));
      b3[o] = Math.floor(se * 97.3) % 16; b3[o + 1] = d[k + HEAT] > 0 ? d[k + HEAT] * Math.exp(-age / d[k + COOL]) : 0; b3[o + 2] = (this.gy[i] === this.gy[i] ? this.gy[i] : -1e6) - cy; b3[o + 3] = Math.min(0.9, 0.05 + u * 0.85);
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    for (const a of this.attr) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.mesh.position.set(cx, cy, cz);
    const U = this.uniforms; (U.uCam.value as THREE.Vector3).set(cx, cy, cz);
    (U.uSunV.value as THREE.Vector3).copy(L.sunDir).transformDirection(cam.matrixWorldInverse); (U.uUpV.value as THREE.Vector3).set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    (U.uFireP.value as THREE.Vector3).set(L.firePos.x - cx, L.firePos.y - cy, L.firePos.z - cz); U.uFireR.value = L.fireR;
  }
  get count() { return this.geo.instanceCount; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
