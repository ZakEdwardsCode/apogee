import { describe, expect, it } from 'vitest';
import { local, same } from './local';
describe('files on the console', () => {
  it('uses only the ones that match the website', () => expect(same({ '/a': '1', '/b': '2', '/gone': '3' }, { '/a': '1', '/b': 'new', '/c': '4' })).toEqual(['/a']));
  it('leaves everything else alone', () => expect(local('/assets/x.webp')).toBe('/assets/x.webp'));
});
