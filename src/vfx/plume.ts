/** Raymarched exhaust plume. Local units are nozzle exit radii; +Y of the mesh is downstream. */
import * as THREE from 'three';
import type { Quality } from '../core/contracts';

let vol: THREE.Data3DTexture | null = null;
function noise3(): THREE.Data3DTexture {
  if (vol) return vol; const N = 32, d = new Uint8Array(N ** 3); let s = 9; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = new Float32Array(N ** 3);
  for (const [c, amp] of [[4, 0.5], [8, 0.3], [16, 0.2]] as const) {
    const g = new Float32Array(c ** 3).map(rnd), k = c / N, S = (t: number) => t * t * (3 - 2 * t);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = x * k, Y = y * k, Z = z * k, a = X | 0, b = Y | 0, e = Z | 0, u = S(X - a), v = S(Y - b), w = S(Z - e), A = (a + 1) % c, B = (b + 1) % c, C = (e + 1) % c, q = (i: number, j: number, l: number) => g[(l * c + j) * c + i], m = (p: number, r: number, t: number) => p + (r - p) * t;
      out[(z * N + y) * N + x] += amp * m(m(m(q(a, b, e), q(A, b, e), u), m(q(a, B, e), q(A, B, e), u), v), m(m(q(a, b, C), q(A, b, C), u), m(q(a, B, C), q(A, B, C), u), v), w);
    }
  }
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, ((out[i] - 0.5) * 1.9 + 0.5) * 255));
  vol = new THREE.Data3DTexture(d, N, N, N); vol.format = THREE.RedFormat; vol.wrapS = vol.wrapT = vol.wrapR = THREE.RepeatWrapping; vol.minFilter = vol.magFilter = THREE.LinearFilter; vol.needsUpdate = true; return vol;
}

const STEPS: Record<Quality, number> = { low: 12, medium: 20, high: 30, ultra: 44 };

export class Plume {
  readonly group = new THREE.Group(); readonly light = new THREE.PointLight('#ffb060', 0, 0, 2);
  private meshes: THREE.Mesh[] = []; private geo = new THREE.CylinderGeometry(1, 1, 1, 20, 1).translate(0, 0.5, 0); private mat: THREE.ShaderMaterial; private glow: THREE.Mesh; private glowMat: THREE.ShaderMaterial;
  readonly flame = new THREE.Color(); length = 1; private smoky = 0.5; private hot = 0; private seed = 0; private phase = 0;
  /** current flicker, 0.8..1.2 */
  flicker = 1;
  /** reduced motion: a steady flame */
  calm = false;
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tN: { value: noise3() }, uCamL: { value: new THREE.Vector3() }, uR: { value: 3 }, uL: { value: 40 }, uT: { value: 0 }, uSpread: { value: 0 }, uAir: { value: 1 }, uThr: { value: 1 }, uLf: { value: 34 }, uDia: { value: 1 }, uFlame: { value: this.flame }, uBlue: { value: 0 }, uSoot: { value: 0.5 }, uSteps: { value: 30 }, uCut: { value: 1e6 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`
        precision highp sampler3D; varying vec3 vP; uniform sampler3D tN; uniform vec3 uCamL, uFlame; uniform float uR, uL, uT, uSpread, uAir, uThr, uLf, uDia, uBlue, uSoot, uSteps, uCut;
        float N(vec3 p){ return texture(tN, p).r; }
        void main(){
          // mesh is a unit cylinder scaled by (uR, uL, uR): go to exit-radius units
          vec3 S = vec3(uR, uL, uR), ro = uCamL * S, rd = normalize(vP * S - ro);
          float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - uR * uR, D = b * b - a * c; if (D <= 0.) discard; D = sqrt(D);
          float t0 = (-b - D) / max(a, 1e-6), t1 = (-b + D) / max(a, 1e-6); float y0 = -ro.y / rd.y, y1 = (min(uL, uCut) - ro.y) / rd.y; if (y0 > y1) { float q = y0; y0 = y1; y1 = q; }
          t0 = max(max(t0, y0), 0.); t1 = min(t1, y1); if (t1 <= t0) discard;
          float n = uSteps, dt = (t1 - t0) / n, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); float t = t0 + dt * jit; vec3 L = vec3(0.); float T = 1.;
          for (float i = 0.; i < 48.; i++) {
            if (i >= n || T < .03) break; vec3 p = ro + rd * t; t += dt; float z = p.y, r = length(p.xz);
            float core = 1. + uSpread * 1.5 * (1. - exp(-z / (1.5 + 4. * uSpread))) + z * (.012 + .19 * uSpread);
            float s = z / uLf;
            // turbulence is carried downstream and grows with distance
            float amp = (.12 + .85 * smoothstep(0., .8, s)) * uAir;
            vec3 q = vec3(p.x, z * .42 - uT * 7., p.z) * .10; float n1 = N(q), n2 = N(q * 2.7 + .3) ; float nn = (n1 * .65 + n2 * .35 - .5) * 2.;
            // white-hot potential core with shock diamonds
            float Ld = 2.9 * (1. + .8 * uSpread), ph = z / Ld;
            float dm = pow(.5 + .5 * cos(6.28318 * (ph - .62)), 5.) * exp(-ph * .5) * uDia;
            float rc = r / core; float jet = exp(-rc * rc * 2.6) / (core * core);
            float inner = jet * exp(-z / (uLf * .15)) * (1. + .25 * nn);
            float dia = exp(-rc * rc * 5.) * dm * smoothstep(.2, 1., z);
            // afterburning envelope that needs air
            float w = core * (.8 + 3.4 * s * (1. - .55 * s)) * pow(max(0., 1. - s), .5);
            float env = smoothstep(1. + amp * .3, -.1, r / max(w, .02) + nn * amp) * step(0., 1. - s) * uAir;
            env *= smoothstep(-.25, .55, 1. - s + nn * .55);
            float hot = clamp(env * (1.0 - s * .8) * (.75 + .5 * nn) + inner * .45 + .25 * exp(-rc * rc) * (1. - s), 0., 1.4);
            vec3 cool = mix(vec3(1., .20, .025), vec3(.16, .22, 1.), uBlue), warm = mix(vec3(1., .50, .13), vec3(.38, .55, 1.), uBlue);
            vec3 ec = mix(cool, warm, smoothstep(.1, .55, hot)); ec = mix(ec, uFlame, smoothstep(.45, 1.05, hot));
            vec3 e = ec * env * (.75 + 2.4 * hot * hot) / sqrt(uLf * .05 + 1.);
            e += mix(uFlame, vec3(1.), .55) * (inner * 3.4 + dia * 5.) * mix(.35, 1., uAir);
            // expanding, barely visible gas in vacuum
            e += mix(vec3(.55, .66, 1.), uFlame, .5) * (1. - uAir) * jet * (.35 + .5 * exp(-z * .15)) * smoothstep(uL, uL * .3, z);
            float dens = (env * .55 * uSoot + inner * .6 + dia * .2);
            e *= uThr; L += T * e * dt * .62; T *= exp(-dens * dt * .5 * uThr);
          }
          float A = (1. - T); gl_FragColor = vec4(L, A * .8);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.glowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: this.flame }, uK: { value: 0 }, uS: { value: 1 }, uRes: { value: 720 } },
      vertexShader: 'varying vec2 u; uniform float uS, uRes; varying float k; void main(){ u = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); float m = 3.2 / uRes * -c.z / projectionMatrix[1][1] * 2.; float s = max(uS, m); k = pow(min(1., uS / m), .8); c.xy += position.xy * s; c.z += uS * .15; gl_Position = projectionMatrix * c; }',
      fragmentShader: `varying vec2 u; varying float k; uniform vec3 uC; uniform float uK; void main(){ float r = length(u); float g = exp(-r * r * 9.) * .5 + .05 * pow(max(0., 1. - r), 2.) + exp(-r * r * 60.) * 1.4; gl_FragColor = vec4(uC * g * uK * k * smoothstep(1., .8, r), 0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.glowMat); this.glow.frustumCulled = false; this.glow.renderOrder = 23;
    this.group.add(this.light, this.glow); this.hide();
  }
  configure(flame: string, smoke: number, blue: number) { this.flame.set(flame); this.smoky = smoke; this.hot = blue; this.mat.uniforms.uBlue.value = blue; this.mat.uniforms.uSoot.value = 0.35 + smoke; }
  hide() { this.meshes.forEach((m) => { m.visible = false; }); this.glow.visible = false; this.light.intensity = 0; }
  /** positions in world space; dir = unit exhaust direction */
  update(positions: THREE.Vector3[], n: number, dir: THREE.Vector3, re: number, throttle: number, pressureRatio: number, air: number, dt: number, cam: THREE.PerspectiveCamera, q: Quality, ground: number, viewH: number) {
    if (throttle < 0.004 || !n) { this.hide(); return; }
    this.phase += dt; this.seed = (Math.sin(this.phase * 47) + Math.sin(this.phase * 71.3 + 1) + Math.sin(this.phase * 23.7 + 4)) / 3; this.flicker = this.calm ? 1 : 1 + this.seed * 0.12;
    const U = this.mat.uniforms, lg = Math.max(0, Math.log10(Math.max(pressureRatio, 0.01))), spread = Math.min(2.6, lg * 0.8), a = Math.min(1, Math.pow(Math.max(air, 0), 0.4));
    const Lf = (24 + 20 * (1 - this.hot * 0.35)) * (0.35 + 0.65 * throttle) * (1 + 0.8 * spread) * (0.93 + 0.07 * this.flicker);
    const Lm = a > 0.05 ? Lf * 1.02 : 46, Rm = Math.min(60, a > 0.05 ? (1 + spread * 1.6) * 3.4 + Lf * 0.02 : (1 + spread * 1.5 + Lm * (0.012 + 0.19 * spread)) * 1.35);
    this.length = Lf * re;
    U.uL.value = Lm; U.uR.value = Rm; U.uT.value = this.phase; U.uSpread.value = spread; U.uAir.value = a; U.uThr.value = Math.pow(throttle, 0.5) * this.flicker; U.uLf.value = Lf; U.uDia.value = Math.max(0, 1 - spread * 0.7) * a * THREE.MathUtils.smoothstep(throttle, 0.15, 0.5); U.uSteps.value = STEPS[q];
    while (this.meshes.length < n) { const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; m.renderOrder = 22; m.onBeforeRender = (_r, _s, c) => { const v = U.uCamL.value as THREE.Vector3; v.setFromMatrixPosition(c.matrixWorld); m.worldToLocal(v); this.mat.uniformsNeedUpdate = true; }; this.meshes.push(m); this.group.add(m); }
    this.meshes.forEach((m, i) => { m.visible = i < n; if (i < n) { m.position.copy(positions[i]); m.quaternion.setFromUnitVectors(UPV, dir); m.scale.set(Rm * re, Lm * re, Rm * re); } });
    // the flame cannot go through the ground
    U.uCut.value = dir.y < -0.2 ? Math.max(0.5, (positions[0].y - ground) / (-dir.y * re)) : 1e6;
    const eq = re * Math.sqrt(n);
    this.glow.visible = true; this.glow.position.copy(positions[0]); for (let i = 1; i < n; i++) this.glow.position.add(positions[i]); this.glow.position.multiplyScalar(1 / n).addScaledVector(dir, re * 5);
    this.glowMat.uniforms.uK.value = throttle * this.flicker * (0.35 + 0.65 * a) * 3.2; this.glowMat.uniforms.uS.value = eq * (13 + 7 * a); this.glowMat.uniforms.uRes.value = viewH;
    this.light.color.copy(this.flame).lerp(WARM, 0.35 * (1 - this.hot)); this.light.position.copy(this.glow.position).addScaledVector(dir, re * 8 * a);
    this.light.position.y = Math.max(this.light.position.y, ground + re * 4); this.light.intensity = Math.min(3e4, 34 * Math.pow(eq / 0.015, 1.5)) * throttle * this.flicker * (0.25 + 0.75 * a);
    void this.smoky;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); this.glow.geometry.dispose(); this.glowMat.dispose(); }
}
const UPV = new THREE.Vector3(0, 1, 0), WARM = new THREE.Color('#ff8a30');
