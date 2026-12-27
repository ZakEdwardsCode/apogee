// Lists the big files with a fingerprint each, so the Xbox knows which of its own copies are current. Usage: node tools/files.mjs <built folder>
// files.json: what the app package carries. big.json: the console's full-quality map and models, with sizes, which the game installs on the console itself.
import { createHash } from 'node:crypto'; import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const out = process.argv[2], list = {}, big = {};
for (const d of ['game', 'world', 'big']) for (const f of readdirSync(join(out, 'assets', d), { recursive: true, withFileTypes: true })) if (f.isFile()) { const p = join(f.parentPath, f.name), b = readFileSync(p), u = '/' + p.slice(out.replace(/\/$/, '').length + 1), h = createHash('sha256').update(b).digest('hex').slice(0, 16); if (d === 'big') big[u] = [h, b.length]; else list[u] = h; }
writeFileSync(join(out, 'assets', 'files.json'), JSON.stringify(list)); writeFileSync(join(out, 'assets', 'big.json'), JSON.stringify(big)); console.log(Object.keys(list).length, 'files listed,', Object.keys(big).length, 'big ones,', Object.values(big).reduce((s, b) => s + b[1], 0) >> 20, 'MB');
