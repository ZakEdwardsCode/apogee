/**
 * Console only: works out once, on the graphics chip, everything about a ground plant that never changes (where the ground is, how thick the growth,
 * its tint) and keeps it in a picture, one row per square of ground. The plants then read two values each instead of about sixty at every corner of every blade.
 */
import * as THREE from 'three';
import { HEIGHT_GLSL, TONE_GLSL, type Shared } from './shared';

const W = 1024, ROWS = 512;
export interface Seeds { tex: THREE.DataTexture; n: number }
interface Row { key: string; used: number }

export class Planted {
  readonly rt = new THREE.WebGLRenderTarget(W, ROWS, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false });
  private at = new Map<string, number>(); private rows: Row[] = Array.from({ length: ROWS }, () => ({ key: '', used: -1 })); private frame = 0; private touch = 0; private hand = 0; private slabs = new Float32Array(64);
  private scene = new THREE.Scene(); private cam = new THREE.Camera(); private quad: THREE.Mesh; private open: { rt: THREE.WebGLRenderTarget | null; auto: boolean; sh: boolean } | null = null;
  constructor(private r: THREE.WebGLRenderer, private sh: Shared) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad); this.rt.scissorTest = true;
  }
  /** the scattered positions of one kind of plant: x, z, two random numbers */
  static seeds(a: Float32Array, n: number): Seeds { const d = new Float32Array(W * 4); d.set(a.subarray(0, W * 4)); const tex = new THREE.DataTexture(d, W, 1, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true; return { tex, n: Math.min(n, W) }; }
  static readonly most = W;
  material(u: Record<string, THREE.IUniform>, where: string, tall: string): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      uniforms: { ...u, tSeed: { value: null }, uCell: { value: new THREE.Vector4() } }, vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `precision highp sampler2DArray; ${HEIGHT_GLSL}
${TONE_GLSL(this.sh.site)}
uniform highp sampler2DArray tSplat, tMacro; uniform float uClump; uniform highp sampler2D tSeed; uniform highp vec4 uCell; // x, z, cos, sin
layout(location = 0) out highp vec4 o0; layout(location = 1) out highp vec4 o1;
void main() { vec4 aOff = texelFetch(tSeed, ivec2(int(gl_FragCoord.x), 0), 0); highp vec2 p = uCell.xy + vec2(uCell.z * aOff.x + uCell.w * aOff.y, uCell.z * aOff.y - uCell.w * aOff.x); float rnd = aOff.z;
  ${where} vec2 g = vec2(wBase(p + vec2(1.0, 0.0)) - wBase(p - vec2(1.0, 0.0)), wBase(p + vec2(0.0, 1.0)) - wBase(p - vec2(0.0, 1.0))) * 0.5;
  for (int i = 0; i < 16; i++) { vec2 e = abs(p - wSlab[i].xy) - wSlab[i].zw; if (max(e.x, e.y) < 0.0) dens = -1.0; }
  o0 = vec4(up, dens, g); o1 = vec4(textureLod(tMacro, q, 0.0).rgb * wLawn(p, -g / sqrt(1.0 + dot(g, g)), W, 0.0) * wTouched(p, 0.0), ${tall}); }`,
    });
  }
  /** once a frame, before any row(): forgets everything when buildings or their shade have moved */
  begin(): void {
    this.frame++; const s = this.sh.u.wSlab!.value as THREE.Vector4[]; let same = true; s.forEach((v, i) => { for (let k = 0; k < 4; k++) { const n = Math.fround(v.getComponent(k)); if (this.slabs[i * 4 + k] !== n) { this.slabs[i * 4 + k] = n; same = false; } } });
    const t = this.sh.u.wTouchOn!.value as number; if (!same || t !== this.touch) this.clear(); this.touch = t;
  }
  clear(): void { this.at.clear(); for (const r of this.rows) { r.key = ''; r.used = -1; } }
  has(key: string): boolean { return this.at.has(key); }
  /** the row that holds this square, worked out now if it is not there yet */
  row(key: string, m: THREE.ShaderMaterial, seeds: Seeds, x: number, z: number, turn: number): number {
    const old = this.at.get(key); if (old !== undefined) { this.rows[old]!.used = this.frame; return old; }
    let pick = -1; for (let i = 0; i < ROWS; i++) { this.hand = (this.hand + 1) % ROWS; if (this.rows[this.hand]!.used < this.frame - 240) { pick = this.hand; break; } }
    if (pick < 0) { let low = Infinity; this.rows.forEach((r, i) => { if (r.used < low) { low = r.used; pick = i; } }); }
    const e = this.rows[pick]!; if (e.key) this.at.delete(e.key); e.key = key; e.used = this.frame; this.at.set(key, pick);
    const r = this.r; if (!this.open) { this.open = { rt: r.getRenderTarget(), auto: r.autoClear, sh: r.shadowMap.autoUpdate }; r.autoClear = false; r.shadowMap.autoUpdate = false; }
    m.uniforms.tSeed!.value = seeds.tex; (m.uniforms.uCell!.value as THREE.Vector4).set(x, z, Math.cos(turn), Math.sin(turn)); this.quad.material = m;
    this.rt.viewport.set(0, 0, W, ROWS); this.rt.scissor.set(0, pick, seeds.n, 1); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); return pick;
  }
  end(): void { if (!this.open) return; const r = this.r, o = this.open; this.open = null; r.setRenderTarget(o.rt); r.autoClear = o.auto; r.shadowMap.autoUpdate = o.sh; }
  dispose(): void { this.rt.dispose(); this.quad.geometry.dispose(); }
}
