declare module 'n8ao' {
  import type { Pass } from 'postprocessing';
  import type { Scene, Camera, Color, ShaderMaterial } from 'three';
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: {
      aoSamples: number; aoRadius: number; denoiseSamples: number; denoiseRadius: number; distanceFalloff: number;
      intensity: number; denoiseIterations: number; halfRes: boolean; screenSpaceRadius: boolean; color: Color;
      gammaCorrection: boolean; transparencyAware: boolean; accumulate: boolean; colorMultiply: boolean; renderMode: number;
    };
    autoDetectTransparency: boolean; autosetGamma: boolean;
    effectShaderQuad: { material: ShaderMaterial };
    configureAOPass(depth: number, ortho: boolean): void;
    effectCompositerQuad: { material: ShaderMaterial };
    configureEffectCompositer(depth: number, ortho: boolean): void;
    setSize(w: number, h: number): void;
  }
}
