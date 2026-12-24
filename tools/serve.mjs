// The built game plus the save-code function, with files kept in memory: node tools/serve.mjs <dir> [port]
import { createServer } from 'node:http'; import { readFile, writeFile, mkdtemp } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { extname, join, normalize } from 'node:path'; import { pathToFileURL } from 'node:url';
const [dir, port = '5311'] = process.argv.slice(2), here = new URL('.', import.meta.url).pathname;
const stub = `const m = new Map(); export async function put(p, b) { m.set(p, b); } export async function get(p) { return m.has(p) ? { statusCode: 200, stream: new Response(m.get(p)).body } : null; }`;
const t = await mkdtemp(join(tmpdir(), 'save-')); await writeFile(join(t, 'blob.mjs'), stub); await writeFile(join(t, 'save.mjs'), (await readFile(join(here, '../server/api/save.js'), 'utf8')).replace("'@vercel/blob'", "'./blob.mjs'")); const { POST } = await import(pathToFileURL(join(t, 'save.mjs')).href);
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/api/save') { const b = []; for await (const c of q) b.push(c); const a = await POST(new Request('http://x/api/save', { method: 'POST', headers: { 'sec-fetch-site': q.headers['sec-fetch-site'] ?? 'same-origin' }, body: Buffer.concat(b) })); r.writeHead(a.status, { 'content-type': 'application/json' }); r.end(await a.text()); return; }
  if (u.pathname === '/api/report') { const b = []; for await (const c of q) b.push(c); console.log('REPORT', Buffer.concat(b).toString()); r.writeHead(204); r.end(); return; }
  const f = normalize(u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname)); try { const b = await readFile(join(dir, f)); r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(+port, () => console.log('up', port));
