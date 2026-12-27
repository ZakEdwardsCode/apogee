import { describe, expect, it } from 'vitest';
import { share } from './shared';
describe('what every shader shares', () => {
  const head = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  it('takes out single copies and leaves the rest', () => { const s = share(`${head}uniform vec3 v, uEye; uniform float uT, k;\nvoid main(){ gl_Position = vec4(uEye * uT, k); }`); expect(s).toContain('uniform vec3 v;'); expect(s).toContain('uniform float k;'); expect(s.match(/uEye;/g)).toHaveLength(1); expect(s).toContain('uniform Moment'); });
  it('leaves a shader alone if it needs none of it', () => { const s = `${head}uniform vec3 v; void main(){}`; expect(share(s)).toBe(s); });
  it('puts the block after the precision lines', () => { const s = share(`${head}uniform vec3 uSun; void main(){ vec3 a = uSun; }`); expect(s.indexOf('Moment')).toBeGreaterThan(s.indexOf('precision highp int')); expect(s.indexOf('Moment')).toBeLessThan(s.indexOf('main')); });
  it('never touches pictures', () => { const s = share(`${head}uniform sampler2D t; uniform highp sampler2DShadow tNearS; uniform vec3 uSun; void main(){ vec3 a = uSun; }`); expect(s).toContain('uniform sampler2D t;'); expect(s).toContain('uniform highp sampler2DShadow tNearS;'); });
});
