import { describe, expect, it } from 'vitest';
import { baseLook, fresh, type Career } from '@/career/state';
import { big, CHAPTERS } from '@/career/jobs';
import { goodCode, pack, showCode, tidyCode, unpack } from './cloud';

describe('save codes', () => {
  it('reads a code however it is typed', () => { expect(tidyCode(' abcd-2345 ')).toBe('ABCD2345'); expect(showCode('ABCD2345')).toBe('ABCD-2345'); expect(goodCode('ABCD2345')).toBe(true); });
  it('turns away letters that are never handed out', () => { for (const x of ['ABCD234', 'ABCDO345', 'ABCDI345', 'ABCD0345']) expect(goodCode(x)).toBe(false); });
  it('packs a big game small and brings it back whole', async () => { const g = { name: 'Café £ 🚀', n: Array.from({ length: 5000 }, (_, i) => i % 7) }, s = await pack(g); expect(s.length).toBeLessThan(4000); expect(await unpack(s)).toEqual(g); });
});

describe('the base in the world', () => {
  const at = (chapter: number, more: Partial<Career> = {}): Career => ({ ...fresh(), on: true, company: 'Test', jobs: Object.fromEntries(CHAPTERS.slice(0, chapter - 1).map((c) => [big(c.no).id, { stars: 1, tries: 1 }])), ...more } as Career);
  it('is only there in the career', () => { expect(baseLook('coast', { ...at(1), on: false })).toBeNull(); expect(baseLook('coast', at(1))).toMatchObject({ company: 'Test', chapter: 1 }); });
  it('grows with every chapter', () => { for (let n = 1; n <= CHAPTERS.length; n++) expect(baseLook('coast', at(n))!.chapter).toBe(n); });
  it('has what was bought', () => { expect(baseLook('coast', at(1, { extras: ['kettle'] }))!.extras).toEqual(['kettle']); });
  it('finishes a site once its big launch is done', () => { const c = CHAPTERS[1]!; expect(baseLook(c.site, at(2))!.level).toBe(0); expect(baseLook(c.site, at(3))!.level).toBe(3); });
});
