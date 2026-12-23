/**
 * Shared sky/haze chunk. One texture (`hzLut`) carries everything:
 *   rows   0..191  light scattered in along every view direction from the camera, as far as the ground or space
 *   rows 192..383  how much gets through along that same ray
 *   rows 384..639  cloud shadow map (256 x 256)
 * A point part-way along the ray gets the matching fraction, so terrain, sea, smoke and planet all fade into the same sky.
 */
export const HZ_W = 256, HZ_ROWS = 192, HZ_SH = 256, HZ_HEIGHT = HZ_ROWS * 2 + HZ_SH;

export const HAZE_GLSL = /* glsl */ `
#ifndef HZ_CHUNK
#define HZ_CHUNK
uniform highp sampler2D hzLut;
uniform highp float hzR, hzAlt, hzOn, hzY0;
uniform highp vec3 hzUp, hzSun, hzBetaR, hzBetaM, hzFogCol;
uniform highp vec2 hzH, hzRes, hzProj;
uniform highp vec4 hzShadow;   // centre x, centre z, half size, strength
uniform highp vec4 hzShadow2;  // height where shadows start to fade, height where gone, mean light, density of cloud around the camera
vec2 hzSkyUv(highp vec3 dir) {
  highp float h = max(hzAlt, 1.0);
  highp float dip = atan(sqrt(h * (2.0 * hzR + h)), hzR);
  highp float sinEl = clamp(dot(dir, hzUp), -1.0, 1.0);
  highp float x = asin(sinEl) + dip;
  float s = x >= 0.0 ? sqrt(clamp(x / (1.5707963 + dip), 0.0, 1.0)) : sqrt(clamp(-x / max(1.5707963 - dip, 1e-4), 0.0, 1.0));
  float row = x >= 0.0 ? 96.5 + s * 95.0 : 95.5 - s * 95.0;
  highp vec3 a = dir - hzUp * sinEl, b = hzSun - hzUp * dot(hzSun, hzUp);
  float c = dot(a, b) / sqrt(max(dot(a, a) * dot(b, b), 1e-12));
  float u = sqrt(clamp(0.5 - 0.5 * c, 0.0, 1.0));
  return vec2((0.5 + u * 255.0) / 256.0, row / 640.0);
}
vec3 hzSkyLight(vec3 dir) { return textureLod(hzLut, hzSkyUv(dir), 0.0).rgb; }
vec3 hzSkyThrough(vec3 dir) { return textureLod(hzLut, hzSkyUv(dir) + vec2(0.0, 192.0 / 640.0), 0.0).rgb; }
highp float hzDepth(highp float h0, highp float h1, highp float d, highp float H) {
  highp float a = exp(-max(h0, -3000.0) / H), b = exp(-max(h1, -3000.0) / H), x = (h1 - h0) / H;
  return abs(x) < 2e-3 ? d * 0.5 * (a + b) : d * (a - b) / x;
}
// rel = world position minus camera position. Returns light added in .add and light kept in the return value.
vec3 hzSegment(highp vec3 rel, out vec3 add) {
  highp float d = length(rel);
  add = vec3(0.0);
  if (hzOn < 0.5 || d < 1e-3) return vec3(1.0);
  highp vec3 dir = rel / d;
  highp float up = dot(rel, hzUp);
  highp float h1 = hzAlt + up + (d * d - up * up) / (2.0 * hzR);
  highp vec3 od = hzBetaR * hzDepth(hzAlt, h1, d, hzH.x) + hzBetaM * hzDepth(hzAlt, h1, d, hzH.y);
  vec3 T = exp(-od);
  vec2 uv = hzSkyUv(dir);
  vec3 Lall = textureLod(hzLut, uv, 0.0).rgb, Tall = textureLod(hzLut, uv + vec2(0.0, 192.0 / 640.0), 0.0).rgb;
  add = Lall * clamp((1.0 - T) / max(1.0 - Tall, vec3(1e-4)), 0.0, 1.0);
  float fog = exp(-min(d, 420.0) * hzShadow2.w);
  add = add * fog + hzFogCol * (1.0 - fog);
  return T * fog;
}
vec3 applyHaze(vec3 col, highp vec3 worldPos, highp vec3 camPos) {
  vec3 add; vec3 T = hzSegment(worldPos - camPos, add);
  return col * T + add;
}
// 1 = full sun, less under a cloud
float hzCloudShadow(highp vec3 wp) {
  if (hzShadow.w <= 0.0) return 1.0;
  highp vec2 p = wp.xz - hzSun.xz / max(hzSun.y, 0.06) * (wp.y - hzY0);
  highp vec2 q = (p - hzShadow.xy) / hzShadow.z;
  float edge = smoothstep(0.8, 1.0, max(abs(q.x), abs(q.y)));
  vec2 uv = (clamp(q, -0.99, 0.99) * 0.5 + 0.5);
  float s = textureLod(hzLut, vec2(uv.x, (384.0 + 0.5 + uv.y * 255.0) / 640.0), 0.0).r;
  s = mix(s, hzShadow2.z, edge);
  s = mix(s, 1.0, smoothstep(hzShadow2.x, hzShadow2.y, wp.y));
  return mix(1.0, s, hzShadow.w);
}
#endif
`;

/** Atmosphere density + helpers in KILOMETRES for the table builders. */
export const AIR_GLSL = /* glsl */ `
uniform highp float aRb, aRt, aElev;
uniform highp vec3 aBr, aBms, aBme, aBo, aG;
uniform highp vec2 aH;
const float PI_ = 3.14159265;
void air(highp float h, out vec3 sR, out vec3 sM, out vec3 ext) {
  highp float z = max(h, 0.0) + aElev;
  sR = aBr * exp(-z / aH.x);
  float m = exp(-z / aH.y);
  sM = aBms * m;
  ext = sR + aBme * m + aBo * max(0.0, 1.0 - abs(z - 25.0) / 15.0);
}
highp float toSphere(highp float h, highp float mu, highp float R2h) { // distance to a sphere whose surface is R2h km above us (outward)
  highp float r = aRb + h, c = -R2h * (2.0 * r + R2h);
  highp float b = r * mu, disc = max(b * b - c, 0.0);
  return b > 0.0 ? -c / (b + sqrt(disc)) : -b + sqrt(disc);
}
highp float toGround(highp float h, highp float mu) { // -1 when the ray misses
  highp float b = (aRb + h) * mu, c = h * (2.0 * aRb + h), disc = b * b - c;
  if (mu >= 0.0 || disc <= 0.0) return -1.0;
  return c / (-b + sqrt(disc));
}
vec2 transUv(highp float h, highp float mu) {
  highp float H = sqrt(aRt * aRt - aRb * aRb), rho = sqrt(max(h * (2.0 * aRb + h), 0.0));
  highp float d = toSphere(h, mu, aRt - aRb - h), dmin = aRt - aRb - h, dmax = rho + H;
  return vec2(clamp((d - dmin) / max(dmax - dmin, 1e-6), 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, clamp(rho / H, 0.0, 1.0) * (63.0 / 64.0) + 0.5 / 64.0);
}
`;
