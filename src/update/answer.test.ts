import { describe, expect, it } from 'vitest'; import { allowed, applyPairs, readAnswer } from './answer';
const A = ['Sure!', '```', '=== EDIT ./src/sky/hero.ts', '<<<<<<< FIND', 'const a = 1;', '=======', 'const a = 2;', '>>>>>>> REPLACE', '=== END', '=== FILE src/sky/new.ts', '```ts', 'export const x = 1;', '```', '=== END', '```', 'Enjoy'].join('\n');
describe('an answer from an AI', () => {
  it('is read, however it is wrapped', () => { const o = readAnswer(A); expect(o).toEqual([{ kind: 'EDIT', path: 'src/sky/hero.ts', pairs: [{ find: 'const a = 1;', put: 'const a = 2;' }] }, { kind: 'FILE', path: 'src/sky/new.ts', text: 'export const x = 1;\n' }]); expect(readAnswer('no change')).toEqual([]); });
  it('is refused when it was cut short', () => { expect(() => readAnswer(A.slice(0, A.indexOf('>>>>>>>')))).toThrow(/stops in the middle/); expect(() => readAnswer('=== FILE src/a.ts\nhello')).toThrow(/stops/); });
  it('changes exactly one place', () => { expect(applyPairs('f', 'a; b; c;\n', [{ find: 'b;', put: '$& B;' }])).toBe('a; $& B; c;\n'); expect(() => applyPairs('f', 'a a', [{ find: 'a', put: 'b' }])).toThrow(/2 times/); expect(() => applyPairs('f', 'a', [{ find: 'z', put: 'b' }])).toThrow(/not in the file/); });
  it('forgives spacing', () => { expect(applyPairs('f', '  a();  \n    b();\nend', [{ find: 'a();\nb();', put: 'x();' }])).toBe('x();\nend'); });
  it('cannot touch the publishing set-up or this page', () => { for (const p of ['src/sky/hero.ts', 'src/sky/sky.css', 'index.html', 'AGENTS.md']) expect(allowed(p), p).toBe(true); for (const p of ['vercel.json', 'package.json', 'api/save.js', '.github/workflows/check.yml', 'src/../vercel.json', 'src/update/main.ts', 'update.html', 'tools/ship.mjs', '/src/a.ts']) expect(allowed(p), p).toBe(false); });
});
