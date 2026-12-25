// Lists the big files with a fingerprint each, so the Xbox app knows which of its own copies are current. Usage: node tools/files.mjs <built folder>
import { createHash } from 'node:crypto'; import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const out = process.argv[2], list = {};
for (const d of ['game', 'render', 'vfx', 'workshop', 'world', 'xbox']) for (const f of readdirSync(join(out, 'assets', d), { recursive: true, withFileTypes: true })) if (f.isFile()) { const p = join(f.parentPath, f.name); list['/' + p.slice(out.replace(/\/$/, '').length + 1)] = createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16); }
writeFileSync(join(out, 'assets', 'files.json'), JSON.stringify(list)); console.log(Object.keys(list).length, 'files listed');
