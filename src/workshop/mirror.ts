import * as THREE from 'three';
import type { FloorUniforms } from './materials';

/** Reflection of the room and rocket in the polished floor. Drawn once per frame at reduced size, then blurred through its mip chain. */
export class FloorMirror {
  private readonly rt: THREE.WebGLRenderTarget; private readonly cam = new THREE.PerspectiveCamera(); private busy = false; private last = -1;
  private readonly plane = new THREE.Plane(); private readonly clip = new THREE.Vector4(); private readonly q = new THREE.Vector4(); private readonly size = new THREE.Vector2(); private readonly v = new THREE.Vector3(); private readonly look = new THREE.Vector3(); private readonly up = new THREE.Vector3();
  enabled = true; scale = .5; hide: THREE.Object3D[] = [];

  constructor(private readonly floor: THREE.Mesh, private readonly u: FloorUniforms) {
    this.rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.u.uMirror.value = this.rt.texture;
    floor.onBeforeRender = (r, s, c) => this.draw(r, s as THREE.Scene, c);
  }

  private draw(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.busy || !(camera instanceof THREE.PerspectiveCamera)) return;
    if (!this.enabled || camera.position.y < .02) { this.u.uMirrorOn.value = 0; return; }
    // once per frame, however many passes ask
    const f = r.info.render.frame; if (f === this.last) return; this.last = f;
    this.busy = true;
    const m = this.cam; m.copy(camera, false); m.matrixAutoUpdate = false;
    // reflect the camera in y = 0
    this.v.setFromMatrixPosition(camera.matrixWorld); this.look.set(0, 0, -1).transformDirection(camera.matrixWorld); this.up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    this.v.y *= -1; this.look.y *= -1; this.up.y *= -1; this.up.negate();
    m.position.copy(this.v); m.up.copy(this.up); m.lookAt(this.look.add(this.v)); m.updateMatrix(); m.updateMatrixWorld(true); m.projectionMatrix.copy(camera.projectionMatrix);
    const tm = this.u.uMirrorMatrix.value; tm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // cut away everything under the floor
    this.plane.setComponents(0, 1, 0, -.004).applyMatrix4(m.matrixWorldInverse); this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = m.projectionMatrix, e = p.elements; this.q.set((Math.sign(this.clip.x) + e[8]!) / e[0]!, (Math.sign(this.clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x; e[6] = this.clip.y; e[10] = this.clip.z + 1; e[14] = this.clip.w; m.projectionMatrixInverse.copy(p).invert();
    r.getDrawingBufferSize(this.size); const w = Math.max(64, Math.min(1280, Math.round(this.size.x * this.scale))), h = Math.max(64, Math.round(w * this.size.y / this.size.x)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const rt = r.getRenderTarget(), tone = r.toneMapping, auto = r.shadowMap.autoUpdate, clear = r.autoClear; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.autoClear = true;
    this.floor.visible = false; for (const o of this.hide) o.visible = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, m);
    this.floor.visible = true; for (const o of this.hide) o.visible = true;
    r.setRenderTarget(rt); r.toneMapping = tone; r.shadowMap.autoUpdate = auto; r.autoClear = clear;
    this.last = r.info.render.frame; this.u.uMirrorOn.value = 1; this.busy = false;
  }
  dispose(): void { this.rt.dispose(); }
}
