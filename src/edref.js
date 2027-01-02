// The live editor and the few actions other panels need to run against it.
import { S, N, select, emit, setText, setPref, noteEvent, addNode, toast, rootOf, purgeNode, setMeta, docsUnder } from './store.js';
import { findMarks, debounce, noteChange, noteColour } from './util.js';
import { analyze } from './lens.js';
import { mentionsIn, castOf } from './story.js';
import { misspellings, spellReady, loadSpell, inDictionary } from './spell.js';
import { on, touch } from './store.js';
import { addWords, ignoreWord } from './spell.js';

export const ed = { api: null, id: null, pending: null, side: null, sidePending: null };

export function gotoDoc(id, from, to, focus = true) {
  if (S.view === 'markup') S.view = 'edit';
  if (ed.id === id && ed.api && S.sel === id) { ed.api.goto(from, to, focus); return; }
  ed.pending = { id, from, to, focus };
  select(id);
}

// ---------- the note box ----------
// Notes open from the main editor, or from the second scene or the manuscript view (api and docId say which). The box
// floats: you can move it, scroll and go on typing in the text while it is open, so the note is followed as the text
// around it changes (trackNote), and looked up again by its words if that place no longer holds it.

// a scene that is only being read (the manuscript view), or has just been closed, seen as an editor
export const sceneApi = id => ({
  id, plain: true, text: () => S.texts[id] || '', focus() {}, hasFocus: () => false, coords: () => null,
  replace: (a, b, ins) => { const t = S.texts[id] || ''; setText(id, t.slice(0, a) + ins + t.slice(b), 'tool'); },
});
const noteApi = n => { const a = n.api || ed.api; return a && !a.gone && (n.api ? a.id : ed.id) === n.id ? a : sceneApi(n.id); };
// the open note as it stands in the text now
export function noteMark(n = S.ui.note) {
  if (!n || !N(n.id)) return null;
  const a = noteApi(n), list = findMarks(a.text()).filter(m => m.note !== null), t = a.trackedNote?.();
  const m = list.find(x => x.noteFrom === (t ?? n.pos) && (x.note === n.text || t != null))
    || list.filter(x => x.note === n.text).sort((x, y) => Math.abs(x.noteFrom - n.pos) - Math.abs(y.noteFrom - n.pos))[0];
  return m ? { ...m, api: a } : null;
}
// after the note itself was rewritten: where it is now, and the purple wash on its words
function settle(n, pos) {
  n.pos = pos;
  const a = noteApi(n), m = findMarks(a.text()).find(x => x.noteFrom === pos);
  a.trackNote?.(m ? pos : null);
  a.noteRef?.(m?.refFrom, m?.refTo);
  if (m) { n.text = m.note; n.links = m.links; if (m.note || m.links.length) n.isNew = false; }
}
function putNote(n, note, links) {
  const m = noteMark(n);
  if (!m) {
    // deleted meanwhile, here or on another device: new words typed in the box are kept in the scratchpad
    if ((note || '').trim() && note !== n.text) { S.p.scratch = [S.p.scratch, `Note from “${N(n.id)?.title || 'a removed scene'}”: ${note.trim()}`].filter(Boolean).join('\n\n'); touch('light'); toast('That note is no longer in the text, so what you typed was put in the project scratchpad.'); n.text = note; }
    return;
  }
  const c = noteChange(m.api.text(), m.noteFrom, note, links);
  if (c) m.api.replace(c.from, c.to, c.insert);
  settle(n, m.noteFrom);
}
export function openNote(pos, isNew = false, api = ed.api, docId = ed.id, at = null) {
  if (!api) return;
  const was = S.ui.note;
  if (was) {
    const len = api.text().length, before = was.id === docId && was.pos < pos;
    closeNote(undefined, false);
    if (before) pos += api.text().length - len; // the note just saved is longer or shorter now
  }
  const m = findMarks(api.text()).find(x => x.noteFrom === pos);
  if (!m) return;
  const c = at || api.coords(pos) || { left: innerWidth / 2, bottom: innerHeight / 3 };
  const focus = api.hasFocus?.();
  document.activeElement?.blur?.(); // typing goes to the note from here on, never into the scene
  // the cursor goes to the note, so coming back to the text never jumps to wherever the cursor was before
  api.cursorTo?.(pos);
  S.ui.note = { pos, text: m.note || '', draft: m.note || '', links: m.links, isNew, focus: focus || isNew, x: c.left, y: c.bottom, api: api === ed.api ? null : api, id: docId, sel: S.sel };
  settle(S.ui.note, pos);
  emit();
}
export function newNote(api = ed.api, docId = ed.id, more) {
  if (!api) return;
  if (S.ui.note) closeNote(undefined, false);
  const pos = api.addNote();
  if (pos < 0) return;
  noteEvent('add');
  openNote(pos, true, api, docId);
  if (more && S.ui.note) { Object.assign(S.ui.note, more); emit(); }
}
// closing keeps what is typed in the box, unless other words are given
export function closeNote(text, refocus = true) {
  const n = S.ui.note;
  if (!n) return;
  S.ui.note = null;
  putNote(n, text ?? n.draft);
  const a = noteApi(n);
  a.trackNote?.(null);
  a.noteRef?.(null);
  emit();
  if (refocus && n.focus) a.focus();
}
export function saveNote() { const n = S.ui.note; if (n && n.draft.trim() && n.draft !== n.text) { putNote(n, n.draft); emit(); } }
export function linkNote(links) { const n = S.ui.note; if (n) { putNote(n, n.draft, links); emit(); } }
export function colourNote(colour) {
  const n = S.ui.note;
  if (!n) return;
  saveNote();
  const m = noteMark(n), c = m && noteColour(m.api.text(), m.noteFrom, colour);
  if (!c) return;
  m.api.replace(c.from, c.to, c.insert);
  settle(n, c.pos);
  emit();
}
export function deleteNote() {
  const n = S.ui.note, m = noteMark(n);
  if (!n) return;
  S.ui.note = null;
  if (m) {
    const gone = m.api.text().slice(m.noteFrom, m.to);
    m.api.trackNote?.(null); m.api.noteRef?.(null);
    m.api.replace(m.noteFrom, m.to, '');
    noteEvent('done');
    const after = m.api.text();
    if (m.note || m.links.length) toast('Note deleted. The words it was about stay.', { ms: 10000, action: { label: 'Undo', fn: () => {
      const a = noteApi(n);
      if (a.text() === after) a.replace(m.noteFrom, m.noteFrom, gone);
      else { S.p.scratch = [S.p.scratch, `Note from “${N(n.id)?.title || 'a removed scene'}”: ${m.note}`].filter(Boolean).join('\n\n'); touch('light'); toast('The scene has changed since, so the note was put in the project scratchpad.'); }
    } } });
  }
  emit();
  if (n.focus) noteApi(n).focus();
}
on('hide', () => saveNote());
on('project-close', () => { S.ui.note = null; });
// notes anywhere in the book that link to this scene, chapter or page
export function notesLinkingTo(id) {
  const out = [];
  for (const d of [...docsUnder('manuscript'), ...docsUnder('notes')]) {
    const t = S.texts[d] || '';
    if (t.includes('{>')) for (const m of findMarks(t)) if (m.links?.includes(id)) out.push({ id: d, m });
  }
  return out;
}
// spelling and wiki underlines for the second scene and the manuscript view's editor
export function markExtra(api, docId) {
  if (!api || !docId || api.plain) return;
  const ranges = [];
  if (S.prefs.wikiMarks !== false) { const cm = castOf(docId); for (const h of mentionsIn(docId)) ranges.push({ kind: 'wiki', from: h.from, to: h.to, wid: h.id, mention: cm.get(h.id) === 'm' }); }
  if (S.prefs.spell !== false) { loadSpell(); if (spellReady()) for (const m of misspellings(api.text(), N(docId)?.spellIgnore)) ranges.push({ kind: 'spell', from: m.from, to: m.to, msg: 'Not in the dictionary' }); }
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
    if (inDictionary(w) || N(ed.id)?.spellIgnore?.includes(ignoreWord(w))) return false;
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
// stop flagging a word in one scene only; the dictionary is left alone
export function spellIgnore(id, word) {
  const n = N(id), w = ignoreWord(word);
  if (!n || (n.spellIgnore || []).includes(w)) return;
  setMeta(id, { spellIgnore: [...(n.spellIgnore || []), w] });
  runLens(); refilterGrammar();
  toast(`“${word}” is ignored in this scene.`, { action: { label: 'Undo', fn: () => spellUnignore(id, w) } });
}
export function spellUnignore(id, w) {
  const n = N(id);
  if (!n) return;
  setMeta(id, { spellIgnore: (n.spellIgnore || []).filter(x => x !== w) });
  runLens();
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
// A keyboard's unfinished word is never redrawn over. (Android can hold a word "unfinished" for as long as the
// cursor rests in it, so everything else must still be marked.)
function holdBack(api, all) {
  let ranges = all;
  if (api.view?.composing && api.view.hasFocus) {
    const text = api.text(), at = api.sel().head;
    let a = at, b = at;
    while (a > 0 && !/\s/.test(text[a - 1])) a--;
    while (b < text.length && !/\s/.test(text[b])) b++;
    ranges = all.filter(r => r.to < a || r.from > b);
  }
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
  const cm = ed.id ? castOf(ed.id) : null;
  const wiki = S.prefs.wikiMarks !== false && ed.id ? mentionsIn(ed.id).map(h => ({ kind: 'wiki', from: h.from, to: h.to, wid: h.id, mention: cm.get(h.id) === 'm' })) : [];
  if (S.prefs.spell !== false) { loadSpell(); if (spellReady()) { lensInfo.spell = misspellings(api.text(), N(ed.id)?.spellIgnore); for (const m of lensInfo.spell) wiki.push({ kind: 'spell', from: m.from, to: m.to, msg: 'Not in the dictionary' }); } } else lensInfo.spell = [];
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
  const nid = addNode(n.parent, 'doc', { text: after, ...(n.spellIgnore?.length ? { meta: { spellIgnore: [...n.spellIgnore] } } : {}) }, at);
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
  const text = a === before && b === after ? whole : [a.replace(/\s+$/, ''), b.replace(/^\s+/, '')].filter(Boolean).join('\n');
  setText(id, text, 'tool');
  purgeNode(nid);
  ed.pending = { id, from: Math.min(pos, text.length), to: Math.min(pos, text.length) };
  select(id);
  toast('The two scenes are one again.');
}
