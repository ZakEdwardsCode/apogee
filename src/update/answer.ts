/** Reads an AI's answer and works out the new files. The format is explained to the AI in tools/ai-guide.txt. */
export type Op = { kind: 'FILE'; path: string; text: string } | { kind: 'DELETE'; path: string } | { kind: 'EDIT'; path: string; pairs: { find: string; put: string }[] };
const HEAD = /^\s*={3,}\s*(EDIT|FILE|DELETE)\s*:?\s*`?([^\s`]+)`?\s*$/i, END = /^\s*={3,}\s*END\s*$/i;
const unfence = (b: string[]): string[] => { const a = [...b]; while (a.length && !a[0]!.trim()) a.shift(); while (a.length && !a[a.length - 1]!.trim()) a.pop(); return a.length > 1 && /^\s*```/.test(a[0]!) && /^\s*```\s*$/.test(a[a.length - 1]!) ? a.slice(1, -1) : a; };

export function readAnswer(text: string): Op[] {
  const L = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n'), out: Op[] = [];
  for (let i = 0; i < L.length;) {
    const m = HEAD.exec(L[i]!); i++; if (!m) continue;
    const kind = m[1]!.toUpperCase(), path = m[2]!.replace(/^\.?\//, ''), body: string[] = [];
    if (kind === 'DELETE') { out.push({ kind, path }); continue; }
    while (i < L.length && !END.test(L[i]!) && !HEAD.test(L[i]!)) body.push(L[i++]!);
    if (i >= L.length || !END.test(L[i]!)) throw new Error(`The answer stops in the middle of ${path}. Copy all of it, or ask the AI to carry on.`);
    if (kind === 'FILE') { out.push({ kind, path, text: unfence(body).join('\n').replace(/\n*$/, '\n') }); continue; }
    const pairs: { find: string; put: string }[] = [];
    for (let j = 0; j < body.length;) {
      if (!/^\s*<{5,}\s*FIND\s*$/i.test(body[j]!)) { j++; continue; }
      const find: string[] = [], put: string[] = []; j++;
      while (j < body.length && !/^\s*={5,}\s*$/.test(body[j]!)) find.push(body[j++]!); j++;
      while (j < body.length && !/^\s*>{5,}\s*REPLACE\s*$/i.test(body[j]!)) put.push(body[j++]!);
      if (j >= body.length) throw new Error(`${path}: one of the changes is not finished. Ask the AI to send it again.`); j++;
      pairs.push({ find: find.join('\n'), put: put.join('\n') });
    }
    if (!pairs.length) throw new Error(`${path}: there is no FIND and REPLACE inside it.`);
    out.push({ kind: 'EDIT', path, pairs });
  }
  return out;
}

/** What an answer may touch. This page, the publishing set-up and the tests' tools stay as they are. */
export const allowed = (p: string): boolean => !p.split('/').some(s => s === '..' || s === '.' || s === '') && !p.startsWith('src/update/') && (/^src\/[\w./-]+\.(ts|tsx|css|json|glsl)$/.test(p) || /^(index|classic)\.html$/.test(p) || /^public\/[\w./-]+\.(svg|json|webmanifest)$/.test(p) || /^(AGENTS|README|BRIEF)\.md$/.test(p));

export function applyPairs(path: string, text: string, pairs: { find: string; put: string }[]): string {
  let out = text; pairs.forEach(({ find, put }, n) => {
    const at = `${path}, change ${n + 1}`; if (!find.trim()) throw new Error(`${at}: the FIND part is empty.`);
    const c = out.split(find).length - 1; if (c === 1) { out = out.replace(find, () => put); return; }
    if (c > 1) throw new Error(`${at}: the FIND text is in the file ${c} times. Use a longer piece so it is unique.`);
    const flat = (s: string): string => s.trim().replace(/\s+/g, ' '), O = out.split('\n'), F = find.trim().split('\n'), want = F.map(flat).join('\n'), hit: number[] = [];
    for (let s = 0; s + F.length <= O.length; s++) if (O.slice(s, s + F.length).map(flat).join('\n') === want) hit.push(s);
    if (hit.length === 1) { O.splice(hit[0]!, F.length, ...put.split('\n')); out = O.join('\n'); return; }
    throw new Error(`${at}: the FIND text is not in the file. Open the file again and copy it exactly.`);
  }); return out;
}
