/** Camera-facing polyline with per-node width: at least `minPx` wide on screen, `metres` wide up close. */
import * as THREE from 'three';

export class Ribbon {
  readonly mesh: THREE.Mesh; n = 0;
  readonly pos: Float32Array; readonly col: Float32Array; readonly wid: Float32Array;
  private geo = new THREE.BufferGeometry(); private A: { p: THREE.BufferAttribute; q: THREE.BufferAttribute; r: THREE.BufferAttribute; c: THREE.BufferAttribute; w: THREE.BufferAttribute };
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly cap: number, opts: { minPx: number; maxPx?: number; toneMapped: boolean; soft: boolean; depthTest?: boolean }) {
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.wid = new Float32Array(cap);
    const mk = (s: number) => { const a = new THREE.BufferAttribute(new Float32Array(cap * 2 * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.A = { p: mk(3), q: mk(3), r: mk(3), c: mk(4), w: mk(2) };
    this.geo.setAttribute('position', this.A.p); this.geo.setAttribute('aPrev', this.A.q); this.geo.setAttribute('aNext', this.A.r); this.geo.setAttribute('aCol', this.A.c); this.geo.setAttribute('aW', this.A.w);
    const idx = new Uint32Array((cap - 1) * 6); for (let i = 0; i < cap - 1; i++) idx.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1)); this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: opts.depthTest ?? true, side: THREE.DoubleSide, toneMapped: opts.toneMapped,
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uMin: { value: opts.minPx }, uMax: { value: opts.maxPx ?? 1e5 }, uSoft: { value: opts.soft ? 1 : 0 } },
      vertexShader: /* glsl */`
        attribute vec3 aPrev, aNext; attribute vec4 aCol; attribute vec2 aW; uniform vec2 uRes; uniform float uMin, uMax; varying vec4 vC; varying float vS; varying float vPx;
        void main(){
          vec4 a = modelViewMatrix * vec4(aPrev, 1.), b = modelViewMatrix * vec4(position, 1.), c = modelViewMatrix * vec4(aNext, 1.);
          a.z = min(a.z, -.02); c.z = min(c.z, -.02);
          vec4 A = projectionMatrix * a, B = projectionMatrix * b, C = projectionMatrix * c;
          vec2 d = (C.xy / C.w - A.xy / A.w) * uRes; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.);
          float w = aW.x * projectionMatrix[1][1] * uRes.y * .5 / max(-b.z, .02);
          float px = clamp(w, uMin, uMax); vPx = w;
          vC = aCol; vS = aW.y;
          B.xy += vec2(-d.y, d.x) * aW.y * (px + 1.) / uRes * B.w; gl_Position = B;
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vC; varying float vS, vPx; uniform float uSoft;
        void main(){ float e = 1. - smoothstep(uSoft > .5 ? .0 : .55, 1., abs(vS)); gl_FragColor = vec4(vC.rgb, vC.a * e);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  commit(w: number, h: number) {
    const { p, q, r, c, w: W } = this.A, n = this.n, P = this.pos; this.mesh.visible = n > 1; if (n < 2) return;
    for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) {
      const o = (i * 2 + s) * 3, a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
      for (let k = 0; k < 3; k++) { p.array[o + k] = P[i * 3 + k]; q.array[o + k] = P[a + k]; r.array[o + k] = P[b + k]; }
      for (let k = 0; k < 4; k++) c.array[(i * 2 + s) * 4 + k] = this.col[i * 4 + k];
      W.array[(i * 2 + s) * 2] = this.wid[i]; W.array[(i * 2 + s) * 2 + 1] = s ? 1 : -1;
    }
    for (const a of [p, q, r, c, W]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 2 * a.itemSize); a.needsUpdate = true; }
    this.geo.setDrawRange(0, (n - 1) * 6); (this.mat.uniforms.uRes.value as THREE.Vector2).set(w, h);
  }
  /** make room by dropping every other node */
  thin(extra?: Float64Array[], stride: number[] = []) {
    let j = 0; for (let i = 0; i < this.n; i += 2, j++) {
      for (let k = 0; k < 3; k++) this.pos[j * 3 + k] = this.pos[i * 3 + k]; for (let k = 0; k < 4; k++) this.col[j * 4 + k] = this.col[i * 4 + k]; this.wid[j] = this.wid[i];
      extra?.forEach((e, q) => { for (let k = 0; k < stride[q]; k++) e[j * stride[q] + k] = e[i * stride[q] + k]; });
    }
    this.n = j;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
