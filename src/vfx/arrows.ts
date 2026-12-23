/** Force arrows with newton labels. True to scale with each other, readable from any distance. */
import * as THREE from 'three';
import type { SimSnapshot, Vec3 } from '../core/types';

const DEF = [['thrust', 'Thrust', '#ff5a1f'], ['drag', 'Drag', '#e5295f'], ['weight', 'Weight', '#7a4dff'], ['lift', 'Lift', '#17a865']] as const;
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MN` : n >= 1e4 ? `${(n / 1e3).toFixed(1)} kN` : n >= 100 ? `${n.toFixed(0)} N` : `${n.toFixed(1)} N`);

export class ForceArrows {
  readonly group = new THREE.Group(); private ref = 1; private last = 0; private dir = new THREE.Vector3(); private right = new THREE.Vector3(); private camV = new THREE.Vector3();
  private items = DEF.map(([key, name, col]) => {
    const g = new THREE.Group(), mk = (c: string, order: number, grow: number) => {
      const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false, depthTest: false, transparent: true, side: grow ? THREE.BackSide : THREE.FrontSide }), s = new THREE.Mesh(SHAFT, m), h = new THREE.Mesh(HEAD, m); s.renderOrder = h.renderOrder = order; g.add(s, h); return { s, h, grow };
    };
    const back = mk('#ffffff', 80, 1), front = mk(col, 81, 0);
    const c = document.createElement('canvas'); c.width = 384; c.height = 80; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false, sizeAttenuation: true })); lab.renderOrder = 82; g.add(lab); g.visible = false; this.group.add(g);
    return { key, name, col, g, back, front, c, t, lab, text: '', smooth: 0 };
  });
  constructor() { this.group.name = 'forces'; }
  reset(ref: number) { this.ref = Math.max(ref, 1e-3); this.items.forEach((i) => { i.smooth = 0; }); }
  update(s: SimSnapshot, bodyLen: number, cam: THREE.PerspectiveCamera, dt: number, time: number) {
    const b = s.bodies[0]; if (!b || !b.alive || s.phase === 'destroyed') { this.group.visible = false; return; } this.group.visible = true;
    const dist = Math.max(0.5, this.camV.setFromMatrixPosition(cam.matrixWorld).distanceTo(this.dir.set(b.cg[0], b.cg[1], b.cg[2]))), tan = Math.tan((cam.fov * Math.PI) / 360), unit = dist * tan;
    const full = Math.max(bodyLen * 0.9, unit * 0.62), w = unit * 0.011, redraw = time - this.last > 0.1; if (redraw) this.last = time;
    this.right.setFromMatrixColumn(cam.matrixWorld, 0);
    for (const it of this.items) {
      const f: Vec3 = s.forces[it.key], m = Math.hypot(f[0], f[1], f[2]); it.smooth += (m - it.smooth) * Math.min(1, dt * 12); const L = Math.min(1.25, it.smooth / this.ref) * full;
      if (m < this.ref * 0.004 || L < w * 1.5) { it.g.visible = false; continue; } it.g.visible = true;
      this.dir.set(f[0] / m, f[1] / m, f[2] / m); it.g.position.set(b.cg[0], b.cg[1], b.cg[2]);
      if (it.key === 'drag') { const e = b.quat, y = s.cp - s.cg; it.g.position.x += 2 * (e[0] * e[1] - e[2] * e[3]) * y; it.g.position.y += (1 - 2 * (e[0] * e[0] + e[2] * e[2])) * y; it.g.position.z += 2 * (e[1] * e[2] + e[0] * e[3]) * y; }
      const len = Math.max(L, w * 7), hl = w * 5;
      for (const p of [it.back, it.front]) { const x = p.grow * w * 0.55; p.s.quaternion.setFromUnitVectors(UPV, this.dir); p.h.quaternion.copy(p.s.quaternion); p.s.scale.set(w + x, len - hl + x * 0.6, w + x); p.h.scale.set(w * 2.5 + x * 1.7, hl + x * 2.4, w * 2.5 + x * 1.7); p.h.position.copy(this.dir).multiplyScalar(len - hl - x); }
      const text = `${it.name} ${fmt(m)}`; if (redraw && text !== it.text) { it.text = text; const g = it.c.getContext('2d')!; g.clearRect(0, 0, 384, 80); g.font = `700 40px 'Rubik Variable', system-ui, sans-serif`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 11; g.strokeStyle = '#ffffff'; g.strokeText(text, 10, 42); g.fillStyle = it.col; g.fillText(text, 10, 42); it.t.needsUpdate = true; }
      const h = unit * 0.088; it.lab.scale.set(h * 4.8, h, 1); const side = it.key === 'drag' || it.key === 'lift' ? -1 : 1; it.lab.center.set(side > 0 ? 0 : 0.62, 0.5); it.lab.position.copy(this.dir).multiplyScalar(len * (it.key === 'weight' ? 0.86 : 0.93)).addScaledVector(this.right, side * w * 4.5);
    }
  }
  dispose() { this.items.forEach((i) => { i.t.dispose(); i.lab.material.dispose(); (i.back.s.material as THREE.Material).dispose(); (i.front.s.material as THREE.Material).dispose(); }); }
}
const UPV = new THREE.Vector3(0, 1, 0), SHAFT = new THREE.CylinderGeometry(1, 1, 1, 16).translate(0, 0.5, 0), HEAD = new THREE.ConeGeometry(1, 1, 24).translate(0, 0.5, 0);
