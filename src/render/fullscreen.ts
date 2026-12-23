import * as THREE from 'three';

export const triangle = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return g;
})();
export const FS_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Draws one material over a whole render target without disturbing renderer state. */
export class FullscreenPass {
  readonly mesh: THREE.Mesh;
  constructor(readonly material: THREE.ShaderMaterial) {
    material.depthTest = false; material.depthWrite = false; material.toneMapped = false;
    this.mesh = new THREE.Mesh(triangle, material);
    this.mesh.frustumCulled = false;
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0): void {
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const auto = r.autoClear, sh = r.shadowMap.autoUpdate, shNeed = r.shadowMap.needsUpdate;
    r.autoClear = false; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(target, layer);
    r.render(this.mesh, cam);
    r.setRenderTarget(prev, face, mip);
    r.autoClear = auto; r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = shNeed;
  }
  dispose(): void { this.material.dispose(); }
}
