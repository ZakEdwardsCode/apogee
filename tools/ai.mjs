// Puts the game's code on the website as plain text, so any AI that can open a link can read it. Usage: node tools/ai.mjs <built folder>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
const out = join(process.argv[2], 'ai'), BASE = 'https://apogee-rocket.vercel.app', walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]);
const ok = (f) => /\.(ts|tsx|css|json|glsl)$/.test(f) && !f.startsWith('src/update/') && !f.includes('.fixture.'), all = ['index.html', ...walk('src').filter(ok).sort()], game = all.filter((f) => f === 'index.html' || f.startsWith('src/sky/')), rest = all.filter((f) => !game.includes(f));
const row = (f) => `${Math.ceil(readFileSync(f).length / 1024)} KB  ${BASE}/ai/${f}.txt`;
for (const f of ['AGENTS.md', ...all]) { const p = join(out, f + '.txt'); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, readFileSync(f)); }
const guide = readFileSync('tools/ai-guide.txt', 'utf8').replaceAll('{{BASE}}', BASE);
writeFileSync(join(out, 'index.txt'), `${guide}\nThe game people play:\n${game.map(row).join('\n')}\n\nShared parts (flight physics, character, land, saves) and the older workshop game:\n${rest.map(row).join('\n')}\n`);
writeFileSync(join(out, 'game.txt'), [guide.replace(/THE FILES\s*$/, 'THE FILES (all of src/sky/ follows)\n'), ...['AGENTS.md', ...game].map((f) => `=== FILE ${f}\n${readFileSync(f, 'utf8')}\n=== END`)].join('\n\n'));
console.log(all.length, 'files for other AIs to read');
