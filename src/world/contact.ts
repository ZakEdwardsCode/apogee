/**
 * Console only: the soft dark that sits where a thing meets the ground. Worked out once, when a place is loaded or its buildings change, by looking
 * straight down at everything that stands there; the ground and the grass then read it with a single look-up. One picture holds two maps side by side:
 * the garden finely, and the wider place coarsely.
 */
import * as THREE from 'three';
import { FAR, HEIGHT_GLSL, NEAR, type Shared } from './shared';

const S = 1024, TALL = 1.1;
const SKIP = new Set(['terrain', 'cover', 'scatter', 'lake']);
const QUAD = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** two widths of blur at once: r close and dark, g wide and faint */
const BLUR = (dir: string, src: string): string => /* glsl */ `uniform sampler2D tSrc;
void main() { ivec2 at = ivec2(gl_FragCoord.xy); int left = at.x < ${S} ? 0 : ${S}; bool fine = left == 0; vec2 sig = fine ? vec2(1.5, 5.5) : vec2(0.6, 1.5), sum = vec2(0.0), all = vec2(0.0);
  for (int i = -14; i <= 14; i++) { ivec2 q = at + ivec2(${dir}) * i; if (q.x < left || q.x >= left + ${S} || q.y < 0 || q.y >= ${S}) continue; vec2 w = exp(-float(i * i) / (2.0 * sig * sig)); sum += texelFetch(tSrc, q, 0).${src} * w; all += w; }
  gl_FragColor = vec4(sum / all, 0.0, 1.0); }`;

export class Contact {
  private rt: THREE.WebGLRenderTarget;
  private mark: THREE.ShaderMaterial; private passes: THREE.ShaderMaterial[];
  constructor(private r: THREE.WebGLRenderer, private sh: Shared) {
    this.rt = this.target(true);
    this.mark = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { ...sh.u, uMap: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */ `uniform vec3 uMap; varying highp vec3 vW; void main() { mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vW = (m * vec4(position, 1.0)).xyz; gl_Position = vec4((vW.xz - uMap.xy) / uMap.z, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `precision highp sampler2DArray; ${HEIGHT_GLSL} varying highp vec3 vW; void main() { float up = vW.y - wBase(vW.xz); if (up > ${TALL.toFixed(1)}) discard; float k = 1.0 - smoothstep(0.03, ${TALL.toFixed(1)}, up); gl_FragColor = vec4(k * k, 0.0, 0.0, 1.0); }` });
    this.passes = ['1, 0', '0, 1'].map((d, i) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, uniforms: { tSrc: { value: null } }, vertexShader: QUAD, fragmentShader: BLUR(d, i ? 'rg' : 'rr') }));
  }
  private target(mips: boolean): THREE.WebGLRenderTarget { return new THREE.WebGLRenderTarget(S * 2, S, { format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: mips ? THREE.LinearFilter : THREE.NearestFilter }); }
  /** `more` = things kept as lists rather than as meshes */
  bake(root: THREE.Object3D, more: THREE.InstancedMesh[]): void {
    const r = this.r, scene = new THREE.Scene(), cam = new THREE.Camera(), box = new THREE.Box3(); root.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false;
    const add = (g: THREE.BufferGeometry, from: THREE.Object3D, inst?: THREE.InstancedMesh) => { const m = inst ? new THREE.InstancedMesh(g, this.mark, 0) : new THREE.Mesh(g, this.mark); if (inst) { (m as THREE.InstancedMesh).instanceMatrix = inst.instanceMatrix; (m as THREE.InstancedMesh).count = inst.count; } m.matrixAutoUpdate = false; m.matrixWorld.copy(from.matrixWorld); m.frustumCulled = false; scene.add(m); };
    const walk = (o: THREE.Object3D): void => {
      if (!o.visible || SKIP.has(o.name)) return; const m = o as THREE.Mesh, i = o as THREE.InstancedMesh;
      if (m.isMesh && !(Array.isArray(m.material) ? m.material : [m.material]).every(x => x.transparent)) { if (i.isInstancedMesh) add(m.geometry, m, i); else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld); if (box.min.x < FAR && box.max.x > -FAR && box.min.z < FAR && box.max.z > -FAR) add(m.geometry, m); } }
      for (const c of o.children) walk(c);
    };
    walk(root); for (const m of more) add(m.geometry, m, m);
    const was = { rt: r.getRenderTarget(), auto: r.autoClear, sh: r.shadowMap.autoUpdate, a: r.getClearAlpha(), c: r.getClearColor(new THREE.Color()) }, a = this.target(false), b = this.target(false);
    r.shadowMap.autoUpdate = false; r.setClearColor(0, 0); r.autoClear = false; a.scissorTest = true; r.setRenderTarget(a); a.scissor.set(0, 0, S * 2, S); r.setRenderTarget(a); r.clear();
    for (const [i, [x, z, h]] of ([[NEAR.x, NEAR.z, NEAR.h], [0, 0, FAR]] as const).entries()) { a.viewport.set(i * S, 0, S, S); a.scissor.set(i * S, 0, S, S); (this.mark.uniforms.uMap!.value as THREE.Vector3).set(x, z, h); this.mark.uniformsNeedUpdate = true; r.setRenderTarget(a); r.render(scene, cam); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new THREE.Mesh(g), page = new THREE.Scene(); q.frustumCulled = false; page.add(q);
    for (const [i, src, dst] of [[0, a, b], [1, b, this.rt]] as const) { q.material = this.passes[i]!; this.passes[i]!.uniforms.tSrc!.value = src.texture; r.setRenderTarget(dst); r.render(page, cam); }
    r.setRenderTarget(was.rt); r.autoClear = was.auto; r.shadowMap.autoUpdate = was.sh; r.setClearColor(was.c, was.a);
    a.dispose(); b.dispose(); g.dispose(); this.sh.u.wTouch!.value = this.rt.texture; this.sh.u.wTouchOn!.value = (this.sh.u.wTouchOn!.value as number) + 1;
  }
  dispose(): void { this.rt.dispose(); this.mark.dispose(); this.passes.forEach(p => p.dispose()); }
}
