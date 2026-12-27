// Tidy: take out empty lines left between paragraphs, and spaces typed twice. Each run keeps a copy in the
// scene's History first and has an Undo on its message.
import { S, N, setText, addSnap, toast, docsUnder, chapterOf, rootOf } from './store.js';

// empty lines (and lines holding only a stray line-break backslash) between paragraphs go; a paragraph that ended in
// a stray backslash before them becomes a normal paragraph again
export function tidyBlank(t) {
  const lines = t.split('\n'), out = [];
  let dropped = 0;
  for (const l of lines) {
    if (/^[ \t]*\\?[ \t]*$/.test(l)) {
      dropped++;
      if (out.length) out[out.length - 1] = out[out.length - 1].replace(/(^|[^\\])\\$/, '$1');
      continue;
    }
    out.push(l);
  }
  return { text: out.join('\n'), n: dropped };
}
// two or more spaces between words become one; spaces at the end of a line go
export function tidySpaces(t) {
  let n = 0;
  const text = t
    .replace(/(\S)[  ]{2,}(?=\S)/g, (_, a) => { n++; return a + ' '; })
    .replace(/[ \t]+(\\?)$/gm, (m, b) => { if (m.length > b.length) n++; return b; })
    .replace(/^[ \t]+(?=\S)/gm, () => { n++; return ''; });
  return { text, n };
}
export const TIDY = {
  blank: { fn: tidyBlank, label: 'Removed empty lines', what: 'empty line' },
  spaces: { fn: tidySpaces, label: 'Fixed spacing', what: 'double space' },
};
export const scopeIds = (scope, id) => {
  if (scope === 'scene') return [id];
  if (scope === 'chapter') { const ch = chapterOf(id) || id; return N(ch)?.type === 'doc' ? [ch] : docsUnder(ch); }
  return docsUnder('manuscript');
};
export function tidyCount(kind, ids) {
  return ids.reduce((s, id) => s + TIDY[kind].fn(S.texts[id] || '').n, 0);
}
export async function runTidy(kind, ids) {
  const k = TIDY[kind], before = [];
  let n = 0;
  for (const id of ids) {
    const t = S.texts[id] || '';
    const r = k.fn(t);
    if (!r.n) continue;
    await addSnap(id, t, 'Before tidying');
    before.push([id, t]);
    n += r.n;
    setText(id, r.text, 'tool');
  }
  if (!n) { toast('Nothing to tidy there.'); return 0; }
  toast(`${k.label}: ${n} fixed in ${before.length} scene${before.length === 1 ? '' : 's'}.`, {
    ms: 12000,
    action: { label: 'Undo', fn: () => { for (const [id, t] of before) if (N(id) && rootOf(id) !== 'trash') setText(id, t, 'tool'); toast('Put back as it was.'); } },
  });
  return n;
}
