/** The shadow pictures of things that stand still (made in shade.ts), and how every shader reads them. */
import * as THREE from 'three';
import { HALF, SIZE } from './land';
export const STILL: Record<'tNearS' | 'tFarS' | 'tHill', { value: THREE.Texture | null }> = { tNearS: { value: null }, tFarS: { value: null }, tHill: { value: null } };
/** hillOf: 1 where the land lets the sun through. stillOf: the same for trees and buildings too, sharp near you and soft beyond */
export const STILLS = /* glsl */ `uniform highp sampler2DShadow tNearS, tFarS; uniform highp sampler2D tHill; uniform mat4 mNear, mFar; uniform vec3 uSun;
  float hillOf(vec3 p){ vec2 h = textureLod(tHill, (p.xz + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}, 0.0).rg; /* a low sun lights the whole sky, so a hill never takes all the warmth away */ return mix(mix(.50, .16, smoothstep(.10, .45, uSun.y)), 1.0, smoothstep(-1.2 - h.y * .03, -.2, p.y - h.x)); }
  float nearOf(vec3 a){ const float e = .85 / 3072.0; return (texture(tNearS, a + vec3(-e, -e * .4, 0.0)) + texture(tNearS, a + vec3(e * .4, -e, 0.0)) + texture(tNearS, a + vec3(e, e * .4, 0.0)) + texture(tNearS, a + vec3(-e * .4, e, 0.0))) * .25; }
  float farOf(vec3 a){ const float e = .9 / 2048.0; return (texture(tFarS, a + vec3(-e, -e * .4, 0.0)) + texture(tFarS, a + vec3(e * .4, -e, 0.0)) + texture(tFarS, a + vec3(e, e * .4, 0.0)) + texture(tFarS, a + vec3(-e * .4, e, 0.0))) * .25; }
  float stillOf(vec3 p){ float s = hillOf(p); vec3 a = (mNear * vec4(p + uSun * .07, 1.0)).xyz; vec2 q = abs(a.xy * 2.0 - 1.0); float k = smoothstep(.84, .98, max(q.x, q.y)), n = 1.0, f = 1.0; if (k < 1.0) n = nearOf(a);
    if (k > 0.0) { vec3 b = (mFar * vec4(p + uSun * 1.1, 1.0)).xyz; q = abs(b.xy * 2.0 - 1.0); float o = smoothstep(.86, .98, max(q.x, q.y)); if (o < 1.0) f = mix(mix(.12, 1.0, farOf(b)), 1.0, o); } return s * mix(n, f, k); }`;
