import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// On the Xbox a flat varying makes every triangle that uses it go through a whole extra stage. It once cost the trees half the frame rate, and no computer here shows it.
it('no shader uses a flat varying', () => { const dir = new URL('.', import.meta.url).pathname; for (const f of readdirSync(dir)) if (f.endsWith('.ts') && !f.endsWith('.test.ts')) expect(/\bflat\s+(varying|out|in)\b/.test(readFileSync(dir + f, 'utf8')), f).toBe(false); });
