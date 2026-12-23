/** Motion-stretched points: glowing sparks/embers (additive) or lit grains of sand and grit. */
import * as THREE from 'three';
import type { Ground, Lighting } from './puffs';

const F = 14;
export class Sparks {
  readonly mesh: THREE.Mesh; private d: Float64Array; private head = 0; private hi = 0; private geo = new THREE.InstancedBufferGeometry(); private A: THREE.InstancedBufferAttribute[]; private mat: THREE.ShaderMaterial;
  constructor(readonly cap: number, readonly glow: boolean) {
    this.d = new Float64Array(cap * F); for (let i = 0; i < cap; i++) this.d[i * F + 6] = 1e9;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = [0, 1, 2].map((i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(`i${i}`, a); return a; }); this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uRes: { value: 720 } },
      vertexShader: /* glsl */`
        attribute vec4 i0, i1, i2; varying vec4 vC; varying vec2 vU; uniform float uRes;
        void main(){ vec3 a = (viewMatrix * vec4(i0.xyz, 0.)).xyz, b = (viewMatrix * vec4(i0.xyz - i1.xyz, 0.)).xyz; b.z = min(b.z, -.01);
          vec4 A = projectionMatrix * vec4(a, 1.), B = projectionMatrix * vec4(b, 1.); vec2 asp = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.);
          vec2 d = (A.xy / A.w - B.xy / B.w) * asp; float l = length(d); d = l > 1e-5 ? d / l : vec2(0., 1.);
          float w = i0.w * projectionMatrix[1][1] / max(-a.z, .01), m = 1.3 / uRes; float k = min(1., w / m); w = max(w, m);
          vec4 P = position.y > .5 ? A : B; P.xy += (vec2(-d.y, d.x) * position.x + d * (position.y * 2. - 1.)) * w / asp * P.w; gl_Position = a.z > -.02 ? vec4(2., 2., 2., 1.) : P;
          vC = vec4(i2.rgb, i2.a * k); vU = vec2(position.x, position.y * 2. - 1.); }`,
      fragmentShader: /* glsl */`varying vec4 vC; varying vec2 vU; void main(){ float y2 = vU.y * vU.y; float e = 1. - vU.x * vU.x - y2 * y2; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0., .5, e));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = glow ? 24 : 19; this.mesh.visible = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, drag: number, float = 0) {
    const k = this.head * F, d = this.d; this.hi = Math.max(this.hi, this.head + 1); this.head = (this.head + 1) % this.cap;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = vx; d[k + 4] = vy; d[k + 5] = vz; d[k + 6] = 0; d[k + 7] = life; d[k + 8] = size; d[k + 9] = r; d[k + 10] = g; d[k + 11] = b; d[k + 12] = drag; d[k + 13] = float;
  }
  clear() { for (let i = 0; i < this.cap; i++) this.d[i * F + 6] = 1e9; this.head = this.hi = 0; this.geo.instanceCount = 0; }
  step(dt: number, wind: readonly number[], g: number, ground: Ground) {
    const d = this.d; for (let i = 0; i < this.hi; i++) {
      const k = i * F; if (d[k + 6] >= d[k + 7]) continue; d[k + 6] += dt; const q = Math.exp(-d[k + 12] * dt), gg = g * (1 - d[k + 13]);
      d[k + 3] = wind[0] * (1 - q) + d[k + 3] * q; d[k + 5] = wind[2] * (1 - q) + d[k + 5] * q; d[k + 4] = d[k + 4] * q - gg * dt;
      d[k] += d[k + 3] * dt; d[k + 1] += d[k + 4] * dt; d[k + 2] += d[k + 5] * dt;
      if (d[k + 4] < 0) { const y = ground(d[k], d[k + 2]); if (d[k + 1] < y) { d[k + 1] = y + 0.002; if (d[k + 4] < -1.2) { d[k + 4] *= -0.28; d[k + 3] *= 0.5; d[k + 5] *= 0.5; } else d[k + 3] = d[k + 4] = d[k + 5] = 0; } }
    }
  }
  private cx = 0; private cy = 0; private cz = 0; private cv = [0, 0, 0];
  /** dt = simulated seconds since the last call: streaks are drawn relative to a moving camera */
  write(cam: THREE.PerspectiveCamera, L: Lighting, shutter: number, h: number, dt: number) {
    const m = cam.matrixWorld.elements; let [vx, vy, vz] = this.cv; if (dt > 0) { vx = (m[12] - this.cx) / dt; vy = (m[13] - this.cy) / dt; vz = (m[14] - this.cz) / dt; if (vx * vx + vy * vy + vz * vz > 9e6) vx = vy = vz = 0; this.cv[0] = vx; this.cv[1] = vy; this.cv[2] = vz; } this.cx = m[12]; this.cy = m[13]; this.cz = m[14];
    const c = cam.matrixWorld.elements, d = this.d, [a0, a1, a2] = this.A.map((a) => a.array as Float32Array); let n = 0; const cap = this.glow ? 1e9 : (5 * 2 * Math.tan((cam.fov * Math.PI) / 360)) / h;   // grains never look like bricks up close
    const lr = L.sun.r * 0.55 + L.sky.r * 0.6, lg = L.sun.g * 0.55 + L.sky.g * 0.6, lb = L.sun.b * 0.55 + L.sky.b * 0.6;
    for (let i = 0; i < this.hi; i++) {
      const k = i * F, u = d[k + 6] / d[k + 7]; if (u >= 1) continue; const o = n++ * 4;
      a0[o] = d[k] - c[12]; a0[o + 1] = d[k + 1] - c[13]; a0[o + 2] = d[k + 2] - c[14]; a0[o + 3] = this.glow ? d[k + 8] * (1 - u * 0.6) : Math.min(d[k + 8], cap * Math.sqrt(a0[o] * a0[o] + a0[o + 1] * a0[o + 1] + a0[o + 2] * a0[o + 2]));
      a1[o] = (d[k + 3] - vx) * shutter; a1[o + 1] = (d[k + 4] - vy) * shutter; a1[o + 2] = (d[k + 5] - vz) * shutter;
      const f = this.glow ? Math.pow(1 - u, 1.4) : 1; a2[o] = d[k + 9] * (this.glow ? f : lr); a2[o + 1] = d[k + 10] * (this.glow ? f * f : lg); a2[o + 2] = d[k + 11] * (this.glow ? f * f * f : lb); a2[o + 3] = Math.min(1, (1 - u) * 4);
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; this.mesh.position.set(c[12], c[13], c[14]); this.mat.uniforms.uRes.value = h;
    if (n) for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
