/** Quiet signposts: light shafts on suggested spots, a bobbing pin over the next thing to do, the safe-distance ring. */
import * as THREE from 'three';

const shaftFrag = /* glsl */ `varying vec2 vUv; uniform vec3 c; uniform float t, k; varying float vF; void main() { float y = clamp(vUv.y, 0.0, 1.0); float a = pow(1.0 - y, 2.2) * smoothstep(0.0, 0.04, y) * pow(clamp(vF, 0.0, 1.0), 1.6); a *= 0.8 + 0.2 * sin(y * 22.0 - t * 2.0); gl_FragColor = vec4(c * 1.6, a * 0.42 * k); }`;
const shaftVert = /* glsl */ `varying vec2 vUv; varying float vF; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }`;
const ringFrag = /* glsl */ `varying vec2 vUv; uniform vec3 c; uniform float t, k; void main() { vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x); float ring = smoothstep(0.86, 0.9, r) * smoothstep(1.0, 0.96, r); ring *= smoothstep(-0.1, 0.1, sin(a * 12.0 + t * 0.6)); float in1 = smoothstep(0.55, 0.57, r) * smoothstep(0.62, 0.6, r) * 0.5; float glow = (1.0 - r) * 0.16; gl_FragColor = vec4(c * 1.3, clamp(ring + in1 + glow, 0.0, 1.0) * 0.85 * k * step(r, 1.0)); }`;
const plain = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Beacon {
  readonly group = new THREE.Group(); private shaft: THREE.ShaderMaterial; private ring: THREE.ShaderMaterial;
  constructor(colour: THREE.ColorRepresentation, radius = 1.3, height = 26) {
    const u = (): Record<string, THREE.IUniform> => ({ c: { value: new THREE.Color(colour) }, t: { value: 0 }, k: { value: 1 } });
    this.shaft = new THREE.ShaderMaterial({ vertexShader: shaftVert, fragmentShader: shaftFrag, uniforms: u(), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.ring = new THREE.ShaderMaterial({ vertexShader: plain, fragmentShader: ringFrag, uniforms: u(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const s = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.72, height, 32, 1, true).translate(0, height / 2, 0), this.shaft), r = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), this.ring);
    r.position.y = 0.05; s.renderOrder = 40; r.renderOrder = 39; this.group.add(s, r);
  }
  set(pos: THREE.Vector3, normal?: THREE.Vector3): void { this.group.position.copy(pos); if (normal) this.group.children[1].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal); }
  update(t: number, camera: THREE.Camera, strength = 1): void { const d = this.group.position.distanceTo(camera.position), k = strength * THREE.MathUtils.smoothstep(d, 2, 8); for (const m of [this.shaft, this.ring]) { m.uniforms.t.value = t; m.uniforms.k.value = m === this.ring ? strength : k; } this.group.visible = strength > 0.01; }
  dispose(): void { this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.shaft.dispose(); this.ring.dispose(); this.group.removeFromParent(); }
}

/** a map-pin arrow that floats over the current goal and keeps a steady size on screen */
export class Pin {
  readonly mesh: THREE.Group; private mat: THREE.MeshPhysicalMaterial; private target = new THREE.Vector3(); private on = 0; private want = 0;
  constructor() {
    this.mat = new THREE.MeshPhysicalMaterial({ color: '#ff5a1f', emissive: '#ff4a10', emissiveIntensity: 0.55, roughness: 0.35, clearcoat: 1, transparent: true });
    const s = new THREE.Shape(); s.moveTo(0, -0.5); s.lineTo(0.42, 0.02); s.lineTo(0.16, 0.02); s.lineTo(0.16, 0.5); s.lineTo(-0.16, 0.5); s.lineTo(-0.16, 0.02); s.lineTo(-0.42, 0.02); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4 }).translate(0, 0, -0.07); this.mesh = new THREE.Group(); this.mesh.add(new THREE.Mesh(g, this.mat)); this.mesh.visible = false;
  }
  point(p: THREE.Vector3 | null, height = 0): void { this.want = p ? 1 : 0; if (p) { this.target.copy(p); this.target.y += height; } }
  update(t: number, dt: number, cam: THREE.PerspectiveCamera): void {
    this.on = THREE.MathUtils.damp(this.on, this.want, 8, dt); this.mesh.visible = this.on > 0.02; if (!this.mesh.visible) return;
    const d = cam.position.distanceTo(this.target), s = THREE.MathUtils.clamp(d * 0.045 * Math.tan(cam.fov * Math.PI / 360) * 2, 0.16, 6); this.mesh.scale.setScalar(s * this.on); this.mesh.position.copy(this.target); this.mesh.position.y += s * (0.75 + 0.16 * Math.sin(t * 3.2)); this.mesh.rotation.y = t * 1.1; this.mat.opacity = THREE.MathUtils.smoothstep(d, 1.2, 2.6);
  }
  dispose(): void { (this.mesh.children[0] as THREE.Mesh).geometry.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

/** dashed circle draped over the ground */
export class SafeRing {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private want = 0; private k = 0;
  constructor() { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); this.mesh.visible = false; this.mesh.renderOrder = 38; }
  set(c: THREE.Vector3, r: number, h: (x: number, z: number) => number): void {
    const n = Math.max(48, Math.round(r * 1.4)), pos: number[] = [], idx: number[] = [], w = 0.13 + r * 0.0025;
    for (let i = 0; i < n; i++) { const steps = 5, b = pos.length / 3; for (let j = 0; j <= steps; j++) { const a = ((i + (j / steps) * 0.56) / n) * Math.PI * 2, s = Math.sin(a), k = Math.cos(a); for (const q of [r - w, r + w]) { const x = c.x + s * q, z = c.z + k * q; pos.push(s * q, h(x, z) + 0.06 - c.y, k * q); } if (j) { const o = b + j * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); } } }
    this.mesh.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); this.mesh.geometry = g; this.mesh.position.copy(c);
  }
  show(on: boolean, ok = false): void { this.want = on ? 0.8 : 0; this.mesh.material.color.set(ok ? '#7dffb8' : '#ffffff'); }
  update(dt: number): void { this.k = THREE.MathUtils.damp(this.k, this.want, 5, dt); this.mesh.material.opacity = this.k; this.mesh.visible = this.k > 0.01; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}
