/**
 * Shadows of things that never move. They are drawn once, a slice at a time, into a spare picture, and shown when that is finished: only when you have walked on or the sun has turned enough to see.
 * Three pictures: near (everything standing, sharp, about 75 m each way), far (every tree and building for 700 m, soft) and hills (the shadow of the land itself, over the whole map).
 * What does move (you, your rocket, people, the ferry) keeps its own shadow picture in main.ts, drawn every time, and is now nearly the only thing in it.
 */
import * as THREE from 'three';
import { SUN } from './air';
import { H, HALF, N, SIZE } from './land';
import { mats } from './shared';
import { STILL } from './still';
/** things that stand still, as the plants know them */
export interface Casters { /** real shapes, for close by */ near: THREE.InstancedMesh[]; /** rough shapes, for far off */ far: THREE.InstancedMesh[]; fillNear(x: number, z: number): void; /** a few squares at a time; true once all are in */ fillFar(x: number, z: number, from: boolean): boolean }
const NEAR = 74, FAR = 720, HP = 1024, ROWS = 64, BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
const picture = (S: number): THREE.WebGLRenderTarget => { const d = new THREE.DepthTexture(S, S, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(S, S, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d }); };
class Still {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(); private m = new THREE.Matrix4(); private at = new THREE.Vector3(1e9, 0, 0); private sun = new THREE.Vector3(); private next = new THREE.Vector3(); private nextSun = new THREE.Vector3(); private step = -1; private filled = true;
  readonly scene = new THREE.Scene(); private s = new THREE.Vector3(); private t = new THREE.Vector3();
  constructor(private S: number, private half: number, private back: number, private move: number, private turn: number, private slices: number, private use: { value: THREE.Texture | null }, private mat: THREE.Matrix4, private fill: (x: number, z: number, first: boolean) => boolean) { this.a = picture(S); this.b = picture(S); const c = this.cam; c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = back * 2; c.updateProjectionMatrix(); this.scene.matrixWorldAutoUpdate = false; }
  get busy(): boolean { return this.step >= 0; }
  /** how badly a new one is wanted: over 1 means now */
  need(p: THREE.Vector3): number { return this.busy ? 9 : Math.max(Math.hypot(p.x - this.at.x, p.z - this.at.z) / this.move, Math.acos(Math.min(1, this.sun.dot(SUN))) / this.turn); }
  begin(p: THREE.Vector3): void { this.next.copy(p); this.nextSun.copy(SUN); this.filled = false; this.step = 0; }
  /** one slice of the work; true when the new picture is up */
  work(R: THREE.WebGLRenderer): boolean {
    if (!this.filled) { this.filled = this.fill(this.next.x, this.next.z, this.step === 0); this.step = 1; return false; }
    const k = this.scene.children, i = this.step - 1; if (i === 0) { const c = this.cam, d = this.nextSun, px = 2 * this.half / this.S, s = this.s.set(d.z, 0, -d.x).normalize(), t = this.t.crossVectors(d, s), a = Math.round(this.next.dot(s) / px) * px, b = Math.round(this.next.dot(t) / px) * px, e = Math.round(this.next.dot(d) / 8) * 8; c.position.copy(s).multiplyScalar(a).addScaledVector(t, b).addScaledVector(d, e + this.back); c.up.copy(t); c.lookAt(this.s.copy(c.position).sub(d)); c.updateMatrixWorld(); this.m.multiplyMatrices(BIAS, c.projectionMatrix).multiply(c.matrixWorldInverse); }
    k.forEach((o, j) => { o.visible = j % this.slices === i && (o as THREE.InstancedMesh).count !== 0; }); const old = R.getRenderTarget(), auto = R.autoClear; R.setRenderTarget(this.b); R.autoClear = i === 0; R.render(this.scene, this.cam); R.autoClear = auto; R.setRenderTarget(old);
    if (++this.step <= this.slices) return false; [this.a, this.b] = [this.b, this.a]; this.use.value = this.a.depthTexture; this.mat.copy(this.m); this.at.copy(this.next); this.sun.copy(this.nextSun); this.step = -1; return true; }
}
/** plain shapes need nothing but their place. Drawn a little further back than they are, so nothing shades itself */
export const solidShade = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 4, vertexShader: 'void main(){ vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }' });
export class Shade {
  private near: Still; private far: Still; private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private room = new THREE.Scene(); private eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private hill: THREE.ShaderMaterial; private row = 0; private last = new THREE.Vector3(1e9, 0, 0); private want = new THREE.Vector3();
  constructor(private R: THREE.WebGLRenderer, plants: Casters, stills: THREE.Mesh[]) {
    this.near = new Still(3072, NEAR, 230, 9, .0032, 5, STILL.tNearS, mats.mNear, (x, z) => { plants.fillNear(x, z); return true; }); this.far = new Still(2048, FAR, 900, 90, .008, 3, STILL.tFarS, mats.mFar, (x, z, first) => plants.fillFar(x, z, first));
    this.near.scene.add(...plants.near); this.far.scene.add(...plants.far); const m = solidShade(); for (const s of stills) { s.updateMatrixWorld(true); for (const to of [this.near.scene, this.far.scene]) { const q = new THREE.Mesh(s.geometry, m); q.matrixAutoUpdate = false; q.matrix.copy(s.matrixWorld); q.matrixWorld.copy(s.matrixWorld); to.add(q); } s.castShadow = false; }
    // the land at half its detail, the higher of each four, for following the sun's line across it
    const d = new Uint16Array(HP * HP), k = N / HP; for (let j = 0; j < HP; j++) for (let i = 0; i < HP; i++) { let h = -50; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) h = Math.max(h, H[(j * k + v) * N + i * k + u]!); d[j * HP + i] = THREE.DataUtils.toHalfFloat(h); } const low = new THREE.DataTexture(d, HP, HP, THREE.RedFormat, THREE.HalfFloatType); low.minFilter = low.magFilter = THREE.LinearFilter; low.needsUpdate = true;
    const o = { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const; this.a = new THREE.WebGLRenderTarget(HP, HP, o); this.b = new THREE.WebGLRenderTarget(HP, HP, o); for (const t of [this.a, this.b]) t.scissorTest = true;
    // for each spot: how high you would have to stand to be in the sun, and how far off the hill is that hides it (a far hill has a softer edge)
    this.hill = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tLow: { value: low }, dir: { value: new THREE.Vector3() } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D tLow; uniform vec3 dir; void main(){ vec2 p = gl_FragCoord.xy / ${HP}.0; float best = -999.0, at = 0.0, t = 15.0; for (int i = 0; i < 92; i++) { vec2 q = p + dir.xy * t; float h = texture2D(tLow, q).r - t * dir.z; if (h > best) { best = h; at = t; } t *= 1.07; } gl_FragColor = vec4(best, at, 0.0, 1.0); }` });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.hill); quad.frustumCulled = false; this.room.add(quad); }
  private hills(rows: number): void { const R = this.R; if (this.row === 0) { const l = Math.hypot(SUN.x, SUN.z) || 1e-3; (this.hill.uniforms.dir!.value as THREE.Vector3).set(SUN.x / l / SIZE, SUN.z / l / SIZE, SUN.y / l); } const old = R.getRenderTarget(), auto = R.autoClear; this.b.scissor.set(0, this.row, HP, rows); R.setRenderTarget(this.b); R.autoClear = false; R.render(this.room, this.eye); R.autoClear = auto; R.setRenderTarget(old); if ((this.row += rows) >= HP) { this.row = 0; [this.a, this.b] = [this.b, this.a]; STILL.tHill.value = this.a.texture; } }
  /** `p`: what is being looked at. Never more than one slice of one picture at a time, unless you have been moved somewhere else in one go */
  update(p: THREE.Vector3, ahead: THREE.Vector3): void {
    this.want.copy(p).addScaledVector(ahead, 16); const jump = this.last.distanceTo(p) > 50; this.last.copy(p); if (jump) { this.row = 0; this.hills(HP); for (const s of [this.near, this.far]) { s.begin(this.want); while (!s.work(this.R)); } return; }
    if (this.near.busy) this.near.work(this.R); else if (this.far.busy && this.near.need(this.want) < 1.3) this.far.work(this.R); else if (this.near.need(this.want) > 1) this.near.begin(this.want); else if (this.far.busy) this.far.work(this.R); else if (this.far.need(p) > 1) this.far.begin(p); else this.hills(ROWS); }
}
void HALF;
