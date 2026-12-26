/** /update: change the game with any AI. The AI's answer is pasted here; this page puts it on GitHub, Vercel tests and builds it, and it goes live when you say.
 *  It talks straight to GitHub with a key that is kept only in this browser and can only touch this one repository. */
import '@fontsource-variable/rubik'; import './style.css'; import { allowed, applyPairs, readAnswer } from './answer';
const REPO = 'ZakEdwardsCode/apogee', LIVE = 'https://apogee-rocket.vercel.app', BIG = 'sky', KEY = 'apogee.update.key', DRAFT = 'apogee.update.ask';
const AIS: [string, string][] = [['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/app'], ['Kimi', 'https://www.kimi.com/'], ['Claude', 'https://claude.ai/new'], ['Freebuff', 'https://freebuff.com/app'], ['DeepSeek', 'https://chat.deepseek.com/'], ['Grok', 'https://grok.com/'], ['Copilot', 'https://copilot.microsoft.com/'], ['Another AI', '']];
const NEWKEY = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Apogee updates', description: 'Lets the Apogee update page change the game', expires_in: 'none', contents: 'write', pull_requests: 'write', statuses: 'read' }).toString();
type J = any; // eslint-disable-line -- GitHub's replies
const store = { get: (k: string): string => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k: string, v: string): void => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private browsing */ } } };
let key = store.get(KEY), timer = 0;

class Oops extends Error { constructor(public status: number, m: string) { super(m); } }
async function gh(path: string, method = 'GET', body?: unknown): Promise<J> {
  let r: Response; try { r = await fetch(`https://api.github.com/repos/${REPO}${path}`, { method, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { throw new Oops(0, 'No connection. Try again in a moment.'); }
  const t = await r.text(), j: J = t ? JSON.parse(t) : null; if (r.ok) return j;
  if (r.status === 401) throw new Oops(401, 'GitHub does not accept the key any more. Make a new one below.');
  throw new Oops(r.status, r.status === 403 || r.status === 404 ? `The key is not allowed to do that. Check it was made for the apogee repository. (${j?.message ?? r.status})` : `GitHub said: ${j?.message ?? r.status}`);
}
const enc = (p: string): string => p.split('/').map(encodeURIComponent).join('/'), utf8 = (b64: string): string => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
const testLink = (branch: string): string => `https://apogee-rocket-git-${branch.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-zaks-projects-2bbb02ee.vercel.app/`;

/** Puts an answer on its own branch and opens a pull request. The live game is not touched. */
async function send(answer: string, ask: string): Promise<void> {
  const ops = readAnswer(answer); if (!ops.length) throw new Error('There is no change in that. Copy the whole answer, including the lines that start with ===.');
  for (const o of ops) if (!allowed(o.path)) throw new Error(`${o.path}: the AI is not allowed to change this file. Ask it to do it another way.`);
  const base: string = (await gh('/git/ref/heads/main')).object.sha, was: string = (await gh('/git/commits/' + base)).tree.sha, now = new Map<string, string | null>();
  for (const o of ops) {
    if (o.kind === 'DELETE') { now.set(o.path, null); continue; } if (o.kind === 'FILE') { now.set(o.path, o.text); continue; }
    let old = now.get(o.path); if (old === undefined) { try { old = utf8((await gh(`/contents/${enc(o.path)}?ref=${base}`)).content); } catch (e) { throw e instanceof Oops && e.status === 404 ? new Error(`${o.path}: there is no file with that name.`) : e; } }
    if (old === null) throw new Error(`${o.path}: the answer deletes this file and changes it too.`); now.set(o.path, applyPairs(o.path, old, o.pairs));
  }
  const tree = (await gh('/git/trees', 'POST', { base_tree: was, tree: [...now].map(([path, content]) => content === null ? { path, mode: '100644', type: 'blob', sha: null } : { path, mode: '100644', type: 'blob', content }) })).sha; if (tree === was) throw new Error('That answer does not change anything.');
  const title = (ask.trim().split('\n')[0] || 'A change from the update page').slice(0, 70), branch = 'ai-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const c = await gh('/git/commits', 'POST', { message: title, tree, parents: [base] }); await gh('/git/refs', 'POST', { ref: 'refs/heads/' + branch, sha: c.sha });
  await gh('/pulls', 'POST', { title, head: branch, base: 'main', body: `Asked for on the update page:\n\n> ${(ask.trim() || title).slice(0, 2000).replace(/\n/g, '\n> ')}` });
}
type State = 'wait' | 'good' | 'bad';
async function built(sha: string): Promise<State> { const s = await gh(`/commits/${sha}/status`); return !s.statuses.length ? 'wait' : s.state === 'success' ? 'good' : s.state === 'pending' ? 'wait' : 'bad'; }
async function why(n: number): Promise<string> { const c: J[] = await gh(`/issues/${n}/comments?per_page=50`); const m = c.filter(x => x.user?.login === 'github-actions[bot]' && x.body?.startsWith('APOGEE-CHECK-FAILED')).pop(); return m ? m.body.replace(/^APOGEE-CHECK-FAILED\s*/, '').replace(/^```$/gm, '').trim() : ''; }

/** iPhones only let a page copy during the tap, so the text is promised first and fetched after */
async function copy(text: string | Promise<string>): Promise<void> { if (typeof text === 'string') return navigator.clipboard.writeText(text); if ('ClipboardItem' in window) return navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]); return navigator.clipboard.writeText(await text); }
const prompt = (ask: string): string => `I want to change my rocket game, Apogee. This is what I want:\n\n${ask}\n\nHow to do it:\n1. First open ${LIVE}/ai/index.txt and follow it exactly. It has the rules, the list of the game's files and a link to each one. Open the files you need.\n2. If you can't open links, tell me which files you need and I'll paste them in. Don't guess.\n3. Reply with the change in the exact === EDIT / === FILE format described there, so I can paste it straight into my update page.`;
const forCoders = (ask: string): string => `In the GitHub repo ${REPO} (my rocket game, Apogee), make this change:\n\n${ask}\n\nRead AGENTS.md first and follow it. Make the change on a new branch and open a pull request into main. Don't merge it. I'll try the test link and put it live myself.`;
const text = async (f: string): Promise<string> => { const r = await fetch(`/ai/${f}.txt`, { cache: 'no-store' }); if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw new Error(`There is no file called ${f}. Check the name the AI gave you.`); return r.text(); };

// ---- the page
const app = document.getElementById('app')!, el = <K extends keyof HTMLElementTagNameMap>(tag: K, o: Partial<Record<string, any>> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
const link = (t: string, href: string): HTMLAnchorElement => el('a', { className: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, t), say = (n: HTMLElement, t: string, c = ''): void => { n.className = 'note ' + c; n.textContent = t; };
/** a button that shows it is busy, and says so in plain words if it goes wrong */
function press(t: string, note: HTMLElement, fn: () => Promise<string | void>, cls = '', sure = ''): HTMLButtonElement { const b = el('button', { className: cls, type: 'button' }, t); let armed = !sure; b.onclick = async () => { if (!armed) { armed = true; b.textContent = sure; setTimeout(() => { armed = false; b.textContent = t; }, 5000); return; } b.disabled = true; say(note, 'Working…'); try { say(note, (await fn()) ?? '', 'good'); } catch (e) { say(note, (e as Error).message, 'bad'); if (e instanceof Oops && e.status === 401) { key = ''; store.set(KEY, ''); setTimeout(draw, 2500); } } b.disabled = false; }; return b; }

function askBox(): HTMLElement {
  const n = el('p', { className: 'note', role: 'status' }), ask = el('textarea', { id: 'ask', value: store.get(DRAFT), placeholder: 'For example: make the sky whale bigger, and add a second hoop run over the volcano' }); ask.oninput = () => store.set(DRAFT, ask.value);
  const need = (): string => { if (!ask.value.trim()) { ask.focus(); throw new Error('Type what you want first.'); } return ask.value.trim(); };
  const row = el('div', { className: 'row' }, ...AIS.map(([name, url]) => { const b = el('button', { type: 'button' }, name); b.onclick = () => { try { const t = prompt(need()); void copy(t).then(() => say(n, url ? `Copied. Paste it into ${name}.` : 'Copied. Paste it into any AI.', 'good'), () => say(n, 'Your browser would not copy it. Try again.', 'bad')); if (url) window.open(url, '_blank', 'noopener'); } catch (e) { say(n, (e as Error).message, 'bad'); } }; return b; }));
  const files = el('input', { placeholder: 'src/sky/hero.ts, src/sky/life.ts', autocapitalize: 'off', autocomplete: 'off', spellcheck: false, ariaLabel: 'File names' }), n2 = el('p', { className: 'note', role: 'status' });
  const more = el('details', {}, el('summary', {}, 'The AI cannot open links?'), el('p', { className: 'soft' }, 'Paste this in first. It has the rules and the list of files.'), press('Copy the rules and file list', n2, async () => { await copy(Promise.all([text('index'), text('AGENTS.md')]).then(([a, b]) => `${a}\n\n=== FILE AGENTS.md\n${b}\n=== END\n\nWhat I want: ${ask.value.trim()}\n\nTell me which files you need.`)); return 'Copied. Paste it into the AI.'; }), el('p', { className: 'soft', style: 'margin-top:14px' }, 'Then type the file names it asks for.'), files, press('Copy those files', n2, async () => { const f = files.value.split(/[\s,`]+/).filter(Boolean); if (!f.length) throw new Error('Type the file names first.'); await copy(Promise.all(f.map(async x => `=== FILE ${x}\n${await text(x)}\n=== END`)).then(p => 'Here are the files, as they are now:\n\n' + p.join('\n\n'))); return 'Copied. Paste it into the AI.'; }), n2, el('p', { className: 'soft', style: 'margin-top:14px' }, 'Or, if it takes files, attach the whole game: ', el('a', { href: '/ai/game.txt', download: 'apogee-game.txt' }, 'save it as one file'), '.'));
  const n3 = el('p', { className: 'note', role: 'status' }), coder = el('details', {}, el('summary', {}, 'Using an AI that is connected to GitHub?'), el('p', { className: 'soft' }, 'It makes the change itself. Skip step 2 and look under Changes.'), press('Copy the message for it', n3, async () => { await copy(forCoders(need())); return 'Copied.'; }), n3);
  return el('section', {}, el('h2', {}, '1. Say what you want'), el('label', { htmlFor: 'ask', className: 'soft' }, 'Then pick an AI. Your message is copied with everything it needs, so just paste it in.'), ask, row, n, more, coder);
}
function answerBox(): HTMLElement {
  const n = el('p', { className: 'note', role: 'status' }), a = el('textarea', { id: 'answer', placeholder: '=== EDIT src/sky/…', autocapitalize: 'off', spellcheck: false });
  return el('section', {}, el('h2', {}, '2. Paste its answer'), el('label', { htmlFor: 'answer', className: 'soft' }, 'Copy the whole answer. Nothing goes live yet.'), a, press('Test this change', n, async () => { await send(a.value, store.get(DRAFT)); a.value = ''; void changes(); return 'Sent. It is being tested now, which takes about three minutes. Look under Changes.'; }, 'main'), n);
}
const list = el('div'), undo = el('div');
async function changes(): Promise<void> {
  clearTimeout(timer); let waiting = false; try {
    const all: J[] = await gh('/pulls?state=open&base=main&sort=created&direction=desc&per_page=20'), mine = all.filter(p => p.head.repo?.full_name === REPO), cards: HTMLElement[] = [];
    if (!mine.some(p => p.head.ref === BIG)) { const d: J = await gh(`/compare/main...${BIG}`).catch(() => null); if (d?.ahead_by) { const n = el('p', { className: 'note', role: 'status' }); cards.push(el('div', { className: 'change' }, el('b', {}, 'The big upgrade'), el('span', { className: 'soft' }, 'Gathering, building by hand, the new launch, parachutes and Number 21. Ready to go live.'), el('div', { className: 'two' }, link('Try it', testLink(BIG)), press('Make it live', n, async () => { await merge(BIG, 'The big upgrade'); return done(); }, '', 'Tap again to be sure')), n)); } }
    for (const p of mine) { const s = await built(p.head.sha), n = el('p', { className: 'note', role: 'status' }), box = el('div', { className: 'two' }), c = el('div', { className: 'change' }, el('b', {}, p.title)); waiting ||= s === 'wait';
      const bin = press('Throw away', n, async () => { await gh(`/pulls/${p.number}`, 'PATCH', { state: 'closed' }); if (/^ai-\d+$/.test(p.head.ref)) await gh(`/git/refs/heads/${enc(p.head.ref)}`, 'DELETE').catch(() => null); void changes(); }, '', 'Tap again to be sure');
      if (s === 'wait') c.append(el('span', { className: 'soft' }, 'Being tested. This takes about three minutes.')), box.append(bin);
      if (s === 'good') c.append(el('span', { className: 'good' }, 'It works. Try it, then make it live.')), box.append(link('Try it', testLink(p.head.ref)), press('Make it live', n, async () => { if (await built(p.head.sha) !== 'good') throw new Error('It has to pass the tests first.'); await gh(`/pulls/${p.number}/merge`, 'PUT', { merge_method: 'squash', sha: p.head.sha }).catch(e => { throw e instanceof Oops && (e.status === 405 || e.status === 409) ? new Error('This clashes with something newer. Ask the AI to make it again from the current files.') : e; }); return done(); }, '', 'Tap again to be sure'), bin);
      if (s === 'bad') { const w = await why(p.number).catch(() => ''); c.append(el('span', { className: 'bad' }, 'It did not pass, so your live game is unchanged. Send the problem back to the AI.')); if (w) c.append(el('details', {}, el('summary', {}, 'See the problem'), el('pre', {}, w))); else waiting = true;
        box.append(press('Copy the problem', n, async () => { await copy(`That change did not pass, so it was not used. Please fix it and send the whole change again in the same === EDIT / === FILE format, made against the original files.\n\n${w || 'The tests or the strict TypeScript build failed. The details are not in yet.'}`); return 'Copied. Paste it into the same AI chat, then put its new answer in step 2.'; }), bin); }
      c.append(box, n); cards.push(c); }
    list.replaceChildren(...(cards.length ? cards : [el('p', { className: 'soft' }, 'Nothing waiting.')])); await last();
  } catch (e) { list.replaceChildren(el('p', { className: 'bad' }, (e as Error).message)); if (e instanceof Oops && e.status === 401) { key = ''; store.set(KEY, ''); setTimeout(draw, 2500); return; } }
  timer = window.setTimeout(() => { if (!document.hidden && !document.querySelector('#changes button:disabled, #changes details[open]')) void changes(); else timer = window.setTimeout(() => void changes(), 20000); }, waiting ? 20000 : 90000);
}
const done = (): string => { setTimeout(() => void changes(), 4000); return 'Done. It goes live in about three minutes. On the Xbox, close Apogee and open it again.'; };
async function merge(head: string, title: string): Promise<void> { const sha: string = (await gh(`/git/ref/heads/${head}`)).object.sha; if (await built(sha) !== 'good') throw new Error('It has not passed the tests.'); try { await gh('/merges', 'POST', { base: 'main', head: sha, commit_message: title }); } catch (e) { throw e instanceof Oops && e.status === 409 ? new Error('This clashes with something newer. An AI that is connected to GitHub needs to join them together.') : e; } }
async function last(): Promise<void> {
  const [c]: J[] = await gh('/commits?sha=main&per_page=1'), n = el('p', { className: 'note', role: 'status' }), s = await built(c.sha), up = c.parents[0]?.sha as string | undefined;
  undo.replaceChildren(el('p', {}, el('b', {}, 'Newest: '), String(c.commit.message).split('\n')[0]!), el('p', { className: s === 'bad' ? 'bad' : 'soft' }, s === 'good' ? 'This is live now.' : s === 'wait' ? 'Going live now.' : 'This one did not build, so the version before it is still live.'));
  if (up) undo.append(press('Undo it', n, async () => { const ref = (await gh('/git/ref/heads/main')).object.sha; if (ref !== c.sha) throw new Error('Something newer just went in. Look again in a moment.'); const tree = (await gh('/git/commits/' + up)).tree.sha, k = await gh('/git/commits', 'POST', { message: `Undo: ${String(c.commit.message).split('\n')[0]}`.slice(0, 90), tree, parents: [c.sha] }); await gh('/git/refs/heads/main', 'PATCH', { sha: k.sha, force: false }); return done(); }, '', 'Tap again to be sure'), n);
}
function setUp(): HTMLElement {
  const n = el('p', { className: 'note', role: 'status' }), k = el('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, ariaLabel: 'GitHub key' });
  return el('section', {}, el('h2', {}, 'Set up, once'), el('p', {}, 'This page needs a key so it can save changes to your GitHub.'), el('ol', {}, el('li', {}, 'Tap Get the key. Most of the form is filled in for you.'), el('li', {}, 'Under Repository access, choose Only select repositories, then pick apogee.'), el('li', {}, 'Tap Generate token at the bottom, and copy it.'), el('li', {}, 'Come back here and paste it.')), el('div', { className: 'two', style: 'margin-bottom:12px' }, link('Get the key', NEWKEY)), k,
    press('Save the key', n, async () => { const v = k.value.trim(); if (!/^(github_pat_|ghp_)\w{20,}$/.test(v)) throw new Error('That does not look like a key. It starts with github_pat_'); key = v; try { const r = await gh(''); if (!r.permissions?.push) throw new Error('That key cannot change the game. Make it again and pick the apogee repository.'); } catch (e) { key = ''; throw e; } store.set(KEY, v); draw(); }, 'main'), n, el('p', { className: 'soft', style: 'margin:14px 0 0' }, 'The key stays in this browser and only works on this one project. Never paste it into an AI.'));
}
function draw(): void {
  clearTimeout(timer); app.replaceChildren(el('h1', {}, 'Update Apogee'), el('p', { className: 'soft' }, 'Change your game with any AI.'), ...(key ? [askBox(), answerBox(), el('section', { id: 'changes' }, el('h2', {}, '3. Changes'), list, el('details', {}, el('summary', {}, 'Go back a version'), undo)), el('p', { className: 'soft' }, press('Forget the key on this device', el('span'), async () => { key = ''; store.set(KEY, ''); draw(); }, '', 'Tap again to be sure'))] : [setUp()]));
  if (key) { list.replaceChildren(el('p', { className: 'soft' }, 'Looking…')); void changes(); }
}
draw(); document.addEventListener('visibilitychange', () => { if (!document.hidden && key) void changes(); });
