// Tests, builds and publishes the game to https://apogee-rocket.vercel.app. Usage: npm run ship   (first time on a computer: npx vercel login)
// npm run ship -- --check   does everything except publish.
import { execSync } from 'node:child_process'; import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const run = (c, cwd = '.') => execSync(c, { stdio: 'inherit', cwd }), out = process.env.OUT ?? 'dist', vercel = process.env.VERCEL_BIN ?? 'npx --yes vercel@latest';
if (!existsSync('node_modules')) run('npm ci');
run('npx vitest run'); rmSync(out, { recursive: true, force: true }); run('npm run build'); // the build checks types too
cpSync('server/api', `${out}/api`, { recursive: true }); for (const f of ['package.json', 'vercel.json']) cpSync(`server/${f}`, `${out}/${f}`);
const mine = 'server/project.json', check = process.argv.includes('--check'); if (!existsSync(mine) && !check) { run(`${vercel} link --project apogee-rocket --yes`, 'server'); cpSync('server/.vercel/project.json', mine); }
if (existsSync(mine)) { mkdirSync(`${out}/.vercel`, { recursive: true }); writeFileSync(`${out}/.vercel/project.json`, readFileSync(mine)); }
if (check) { console.log(`\nBuilt in ${out}. Not published.`); process.exit(0); }
run(`${vercel} deploy --prod --yes`, out);
const name = (h) => h.match(/assets\/index-[\w-]+\.js/)?.[0], live = name(await (await fetch('https://apogee-rocket.vercel.app/', { cache: 'no-store' })).text());
if (live !== name(readFileSync(`${out}/index.html`, 'utf8'))) { console.error('The website is still showing the old version. Run this again.'); process.exit(1); }
console.log('\nLive: https://apogee-rocket.vercel.app   On the Xbox, close APOGEE and open it again.');
