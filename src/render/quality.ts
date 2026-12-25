import type * as THREE from 'three';
import type { Quality } from '@/core/contracts';
import { cramped, guard, isXbox, isXboxApp } from './guard';

/** Name the browser gives the graphics chip, or '' when it will not say. */
export function gpuName(gl: WebGL2RenderingContext | WebGLRenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? '');
}
/** Picks a starting tier from the GPU name; dynamic resolution then absorbs the error. */
export const autoQuality = (source?: THREE.WebGLRenderer | string): Quality => guard.cap(pick(source));
function pick(source?: THREE.WebGLRenderer | string): Quality {
  let n = '';
  if (typeof source === 'string') n = source;
  else if (source) n = gpuName(source.getContext());
  else {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'low';
    n = gpuName(gl); gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (isXboxApp()) return cramped() ? 'low' : 'high';
  if (isXbox()) return 'low'; // its browser is given little room: start light, Game.climb() turns it up
  if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low';
  if (/RTX\s*(30[78]0|40[6-9]0|50[6-9]0)|RX\s*(6[89]\d0|7[789]\d0|90\d0)|M[1-9]\s*(Max|Ultra)/i.test(n)) return 'ultra';
  if (/RTX|GTX\s*(9[78]0|10[678]0|16\d0)|RX\s*(5[78]\d|[5-7]\d00|90)|Arc\b.*[AB]\d{3}|M[1-9]\b(\s*Pro)?|Quadro|A\d000/i.test(n)) return mobile ? 'medium' : 'high';
  if (/Mali|Adreno|PowerVR|Apple GPU/i.test(n)) return mobile ? (/Adreno.*(7[3-9]\d|8\d\d)|Apple/i.test(n) ? 'medium' : 'low') : 'high';
  if (/Iris|Xe|Radeon|Vega|Arc|GTX|MX\d/i.test(n)) return 'medium';
  if (/Intel|HD Graphics|UHD/i.test(n)) return 'low';
  return 'medium';
}
