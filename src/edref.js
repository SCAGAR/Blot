// The live editor and the few actions other panels need to run against it.
import { S, N, select, emit, setText, setPref, noteEvent, addNode, toast, rootOf, purgeNode, setMeta } from './store.js';
import { findMarks, debounce } from './util.js';
import { analyze } from './lens.js';
import { mentionsIn, castOf } from './story.js';
import { misspellings, spellReady, loadSpell, inDictionary } from './spell.js';
import { on, touch } from './store.js';
import { addWords } from './spell.js';

export const ed = { api: null, id: null, pending: null };

export function gotoDoc(id, from, to) {
  if (S.view === 'markup') S.view = 'edit';
  if (ed.id === id && ed.api && S.sel === id) { ed.api.goto(from, to); return; }
  ed.pending = { id, from, to };
  select(id);
}

// notes open from the main editor, or from the second scene or the manuscript view (api and docId say which)
export function openNote(pos, isNew = false, api = ed.api, docId = ed.id) {
  if (!api) return;
  const m = findMarks(api.text()).find(x => x.noteFrom === pos);
  if (!m) return;
  const c = api.coords(pos) || { left: innerWidth / 2, bottom: innerHeight / 3 };
  document.activeElement?.blur?.(); // typing goes to the note from here on, never into the scene
  try { api.noteRef?.(m.refFrom, m.refTo); } catch {} // what the note is about, washed in purple while it is open
  S.ui.note = { pos, text: m.note || '', isNew, x: c.left, y: c.bottom, api: api === ed.api ? null : api, id: docId };
  emit();
}
export function newNote(api = ed.api, docId = ed.id) {
  if (!api) return;
  const pos = api.addNote();
  if (pos < 0) return;
  noteEvent('add');
  openNote(pos, true, api, docId);
}
export function closeNote(text) {
  const n = S.ui.note;
  S.ui.note = null;
  const api = n?.api || ed.api;
  try { api?.noteRef?.(null); } catch {}
  if (n && api && (text !== undefined || n.isNew)) api.setNote(n.pos, text ?? '');
  emit();
  api?.focus();
}
// spelling and wiki underlines for the second scene and the manuscript view's editor
export function markExtra(api, docId) {
  if (!api || !docId || api.plain) return;
  const ranges = [];
  if (S.prefs.wikiMarks !== false) { const cm = castOf(docId); for (const h of mentionsIn(docId)) ranges.push({ kind: 'wiki', from: h.from, to: h.to, wid: h.id, mention: cm.get(h.id) === 'm' }); }
  if (S.prefs.spell !== false) { loadSpell(); if (spellReady()) for (const m of misspellings(api.text())) ranges.push({ kind: 'spell', from: m.from, to: m.to, msg: 'Not in the dictionary' }); }
  api.setLens(ranges);
}
// remove a highlight and its note, keeping the text
export function clearMark(id, m, api) {
  if (api) api.resolve(m.from);
  else if (ed.id === id && ed.api) ed.api.resolve(m.from);
  else { const t = S.texts[id] || ''; setText(id, t.slice(0, m.from) + (m.hl ?? '') + t.slice(m.to), 'tool'); }
  noteEvent('done');
  emit();
}

export const lensInfo = { counts: null, top: [], spell: [], ranges: [] };
// Lens flags you chose to keep. Each is remembered by its kind, its words and the sentence around it, so it stays
// hidden while that sentence is unchanged and comes back if you rewrite it.
export function sentenceAt(text, at) {
  let a = at, b = at;
  while (a > 0 && !/[.!?…\n]/.test(text[a - 1])) a--;
  while (b < text.length && !/[.!?…\n]/.test(text[b])) b++;
  return text.slice(a, Math.min(text.length, b + 1)).trim().slice(0, 200);
}
export const LENS_NAMES = { filter: 'Filter word', adverb: 'Adverb', repeat: 'Close repeat', long: 'Long sentence', mech: 'Slip' };
const ignoreKey = (text, r) => ({ k: r.kind, w: text.slice(r.from, r.to).slice(0, 80), s: sentenceAt(text, r.from) });
const sameKey = (a, b) => a.k === b.k && a.w === b.w && a.s === b.s;
export function lensIgnore(id, r) {
  const n = N(id), text = S.texts[id] ?? '';
  if (!n) return;
  const key = ignoreKey(text, r);
  if (!(n.lensIgnore || []).some(x => sameKey(x, key))) setMeta(id, { lensIgnore: [...(n.lensIgnore || []), key] });
  runLens();
}
export function lensUnignore(id, key) {
  const n = N(id);
  if (!n) return;
  setMeta(id, { lensIgnore: (n.lensIgnore || []).filter(x => !sameKey(x, key)) });
  runLens();
}
on('spell-ready', () => runLens());
// The online grammar checker knows nothing about your book: drop its spelling complaints about words in your
// dictionary, wiki names, and names Blot's own spell check already recognises (capitalised mid-sentence).
export function keepGrammar(text, list) {
  const flagged = spellReady() ? new Set(misspellings(text).map(m => m.from)) : null;
  return list.filter(g => {
    if (g.type !== 'spell') return true;
    const w = text.slice(g.from, g.to).trim();
    if (!w || /\s/.test(w)) return true;
    if (inDictionary(w)) return false;
    if (flagged && /^\p{Lu}/u.test(w) && !flagged.has(g.from)) return false;
    return true;
  });
}
export function refilterGrammar() {
  const api = ed.api;
  if (!api || !api.grammar) return;
  const g = api.grammar();
  if (!g.length) return;
  const keep = keepGrammar(api.text(), g);
  if (keep.length !== g.length) { api.setGrammar(keep); emit(); }
}
export function addToDictionary(word) { addWords([word]); touch(); runLens(); refilterGrammar(); }
// While you type, the sentence you are in is left alone: no red spelling, slips or lens marks there until you
// pause for a moment (Settings, Writing, "Wait before marking") or move to another sentence.
let settleT = 0;
export function noteTyping() { ed.lastEdit = Date.now(); }
function sentenceSpan(text, at) {
  let a = at, b = at;
  while (a > 0 && !/[.!?…\n]/.test(text[a - 1])) a--;
  while (b < text.length && !/[.!?…\n]/.test(text[b])) b++;
  return [a, Math.min(text.length, b + 1)];
}
function holdBack(api, ranges) {
  const wait = (S.prefs.markWait ?? 1.5) * 1000, since = Date.now() - (ed.lastEdit || 0);
  if (!wait || since >= wait) return ranges;
  const text = api.text(), sel = api.sel();
  const [a, b] = sentenceSpan(text, sel.head);
  clearTimeout(settleT);
  settleT = setTimeout(runLens, wait - since + 30);
  return ranges.filter(r => r.kind === 'wiki' || r.kind === 'dialogue' || r.to < a || r.from > b);
}
export function runLens() {
  const api = ed.api;
  if (!api) return;
  if (api.view?.composing) { lensSoon(); return; } // never redraw marks while the keyboard is mid-word
  const cm = ed.id ? castOf(ed.id) : null;
  const wiki = S.prefs.wikiMarks !== false && ed.id ? mentionsIn(ed.id).map(h => ({ kind: 'wiki', from: h.from, to: h.to, wid: h.id, mention: cm.get(h.id) === 'm' })) : [];
  if (S.prefs.spell !== false) { loadSpell(); if (spellReady()) { lensInfo.spell = misspellings(api.text()); for (const m of lensInfo.spell) wiki.push({ kind: 'spell', from: m.from, to: m.to, msg: 'Not in the dictionary' }); } } else lensInfo.spell = [];
  if (!S.prefs.lensOn) {
    lensInfo.ranges = [];
    api.setLens(holdBack(api, wiki));
    emit();
    if (lensInfo.counts) { lensInfo.counts = null; emit(); }
    return;
  }
  const text = api.text(), r = analyze(text, S.prefs.lens), ign = N(ed.id)?.lensIgnore || [];
  if (ign.length) {
    r.ranges = r.ranges.filter(x => x.kind === 'dialogue' || !ign.some(k => sameKey(k, ignoreKey(text, x))));
    for (const k of Object.keys(r.counts)) r.counts[k] = r.ranges.filter(x => x.kind === k).length;
  }
  lensInfo.ranges = r.ranges.filter(x => x.kind !== 'dialogue');
  api.setLens(holdBack(api, [...r.ranges, ...wiki]));
  lensInfo.counts = r.counts;
  lensInfo.top = r.top;
  emit();
}
export const lensSoon = debounce(runLens, 500);
// a new wiki page or other name changes what is underlined and what spell check accepts
on('struct', () => { lensSoon(); setTimeout(refilterGrammar, 600); });
export function toggleLens(on = !S.prefs.lensOn) {
  setPref('lensOn', on);
  if (on) { S.ui.tab = 'check'; S.ui.insp = true; }
  runLens();
}

// Scene break: everything after the cursor moves into a new scene right after this one in the same chapter.
// With the cursor at the end it simply starts the next, empty scene. A "* * *" line just before the cursor is dropped.
export function splitScene() {
  const api = ed.api, id = ed.id, n = id && N(id);
  if (!api || !n || n.type !== 'doc' || rootOf(id) === 'trash') return;
  const t = api.text(), pos = api.sel().head;
  const before = t.slice(0, pos).replace(/(^|\n)[ \t]*(?:\*\s?\*\s?\*|-{3,}|_{3,}|#)[ \t]*$/, '$1').replace(/\s+$/, '');
  const after = t.slice(pos).replace(/^\s+/, '');
  const at = N(n.parent).children.indexOf(id) + 1;
  const nid = addNode(n.parent, 'doc', { text: after }, at);
  if (!nid) return;
  if (before !== t) setText(id, before, 'tool');
  ed.pending = { id: nid, from: 0, to: 0 };
  select(nid);
  toast(`Started “${N(nid).title}”. The text after your cursor moved into it.`, { ms: 12000, action: { label: 'Undo', fn: () => unsplit(id, nid, t, before, after, pos) } });
}
// Put a split scene back together. Anything typed in either half since the split is kept.
function unsplit(id, nid, whole, before, after, pos) {
  if (!N(id) || !N(nid) || rootOf(nid) === 'trash') return toast('That split cannot be undone any more: the new scene was moved or deleted.');
  const a = S.texts[id] ?? '', b = S.texts[nid] ?? '';
  const text = a === before && b === after ? whole : [a.replace(/\s+$/, ''), b.replace(/^\s+/, '')].filter(Boolean).join('\n\n');
  setText(id, text, 'tool');
  purgeNode(nid);
  ed.pending = { id, from: Math.min(pos, text.length), to: Math.min(pos, text.length) };
  select(id);
  toast('The two scenes are one again.');
}
