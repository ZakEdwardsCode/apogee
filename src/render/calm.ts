/**
 * Console only: keeps all the detail in every material but takes the harsh edge off it, in one place, by editing three.js's own shader pieces before anything is built.
 *  - pictures: a share of their finest light and dark is swapped for the next size down, the opposite of a sharpening filter
 *  - bumps: a little shallower, and wherever bumps are too small to see they become roughness, so nothing glitters
 *  - curved edges: the same, so thin metal and plastic do not sparkle as the view moves
 */
import { ShaderChunk } from 'three';
import { CONSOLE } from './console';

/** 0 = pictures as supplied, 1 = as soft as a quarter-size copy */
const SOFTEN = 0.3;
const BUMPS = 0.8;

export function calm(): void {
  const C = ShaderChunk as Record<string, string>;
  const swap = (chunk: string, from: string, to: string): void => { const s = C[chunk]!; if (!s.includes(from)) { console.warn('calm: three.js has changed', chunk); return; } C[chunk] = s.replace(from, to); };
  swap('map_fragment', 'vec4 sampledDiffuseColor = texture2D( map, vMapUv );', `vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifndef USE_ALPHATEST
	sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, texture2D( map, vMapUv, 2.0 ).rgb, ${SOFTEN.toFixed(2)} );
	#endif`);
  C.normal_fragment_maps = `float bumpLen = 1.0;\n${C.normal_fragment_maps!}`;
  swap('normal_fragment_maps', 'mapN.xy *= normalScale;', `bumpLen = clamp( length( mapN ), 0.2, 1.0 );\n	mapN.xy *= normalScale * ${BUMPS.toFixed(2)};`);
  // averaged bumps come out short: how short says how rough the surface looks from here (Toksvig); the screen's own change of angle does the same for shape (Tokuyoshi and Kaplanyan)
  swap('lights_physical_fragment', 'material.roughness += geometryRoughness;', `#ifdef USE_NORMALMAP_TANGENTSPACE
	float bumpVar = max( 0.0, 1.0 - bumpLen - 0.02 ) / bumpLen * min( 1.0, normalScale.x * normalScale.x );
	#else
	float bumpVar = 0.0;
	#endif
	{ vec3 nx = dFdx( normal ), ny = dFdy( normal ); float v = min( 0.5 * ( dot( nx, nx ) + dot( ny, ny ) ), 0.18 ) + min( 2.0 * bumpVar, 0.3 ), a = material.roughness * material.roughness; material.roughness = sqrt( sqrt( min( a * a + v, 1.0 ) ) ); }
	material.roughness += geometryRoughness * 0.5;`);
}
if (CONSOLE) calm();
