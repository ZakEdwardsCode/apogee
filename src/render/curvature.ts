import type { SiteId } from '@/core/types';
import { SITES } from '@/core/sites';

/**
 * How far the ground falls away below the flat tangent plane at `distance` metres from the site origin.
 * Terrain does `y -= curvatureDrop(Math.hypot(x, z), site)`.
 */
export function curvatureDrop(distance: number, site: SiteId = 'coast'): number {
  return (distance * distance) / (2 * SITES[site].radius);
}
/** Same thing for vertex shaders: `y -= curvatureDrop(length(worldXZ), uPlanetRadius)`. */
export const curvatureGLSL = /* glsl */ `float curvatureDrop(float d, float R) { return d * d / (2.0 * R); }`;
/** Distance to the visible horizon from a height above the surface. */
export function horizonDistance(height: number, site: SiteId = 'coast'): number {
  const h = Math.max(height, 0);
  return Math.sqrt(h * (2 * SITES[site].radius + h));
}
