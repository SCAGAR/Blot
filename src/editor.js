// The writing surface: CodeMirror 6 showing Markdown with light live formatting,
// highlights (==text==) and notes (%%note%%) stored the way Obsidian stores them.
import { EditorState, StateField, StateEffect, Annotation, Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, Decoration, WidgetType, keymap, placeholder, highlightActiveLine, layer, tooltips } from '@codemirror/view';
import { autocompletion } from '@codemirror/autocomplete';
import { history, historyKeymap, defaultKeymap, undo, redo } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { findMarks, matchesIn, noteParts, TC_HEX, TC_KEY, softEnd, RX_LINK, RX_PIC, picOf } from './util.js';

const external = Annotation.define();

// ---------- live formatting ----------
// a picture in the text: shown in place of ![caption](blot:id) unless the cursor is on its line
class PicWidget extends WidgetType {
  constructor(id, alt) { super(); this.id = id; this.alt = alt; }
  eq(o) { return o.id === this.id && o.alt === this.alt; }
  toDOM() {
    const f = document.createElement('figure');
    f.className = 'cm-pic';
    const pic = picOf(this.id);
    if (pic) { const i = document.createElement('img'); i.src = pic.d; i.alt = this.alt; if (pic.w) { i.width = pic.w; i.height = pic.h; } f.appendChild(i); }
    else f.classList.add('missing');
    if (this.alt || !pic) { const c = document.createElement('figcaption'); c.textContent = this.alt || 'Picture not on this device yet'; f.appendChild(c); }
    return f;
  }
  ignoreEvent() { return false; }
}

class NoteWidget extends WidgetType {
  constructor(text, color, linked) { super(); this.text = text; this.color = color || ''; this.linked = !!linked; }
  eq(o) { return o.text === this.text && o.color === this.color && o.linked === this.linked; }
  toDOM() {
    const s = document.createElement('span');
    s.className = 'cm-note' + (this.text || this.linked ? '' : ' empty') + (this.color ? ' c-' + this.color : '');
    s.title = this.text;
    s.setAttribute('role', 'button');
    s.setAttribute('aria-label', 'Note: ' + this.text);
    const tag = /#([\w-]+)/.exec(this.text);
    s.textContent = tag ? tag[1] : this.linked ? '↗' : '✎';
    return s;
  }
  ignoreEvent() { return false; }
}
const hide = Decoration.replace({});
const dim = Decoration.mark({ class: 'cm-mk' });
const lineDeco = cls => Decoration.line({ class: cls });
export const WIKI_RX = /\[\[([^\]\n|]+?)(?:\|([^\]\n]+?))?\]\]/g;
const TC_RX = /<span style="color:(#[0-9a-fA-F]{6})">(.+?)<\/span>/g;
const RX = /%%(.*?)%%|(==)(\{[rgbyp]\})?(?=\S)(.+?)(?<=\S)==|(\*\*)(?=\S)(.+?)(?<=\S)\*\*|(?<![*\w])(\*)(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\w])|(?<![_\w])(_)(?=[^\s_])(.+?)(?<=[^\s_])_(?![_\w])/g;

function scanInline(t, base, active, out, atoms, inHl = '') {
  for (const m of t.matchAll(RX)) {
    const s = base + m.index, e = s + m[0].length;
    if (m[1] !== undefined) {
      // the note's marker takes the colour of the highlight it belongs to
      const hm = /==(?:\{([rgbyp])\})?(?=\S)[^=\n]*?(?<=\S)==$/.exec(t.slice(0, m.index));
      const d = Decoration.replace({ widget: new NoteWidget(noteParts(m[1]).text, hm ? hm[1] || 'y' : inHl, noteParts(m[1]).links.length) }).range(s, e);
      out.push(d);
      atoms.push(d);
      continue;
    }
    const mk = m[2] || m[5] || m[7] || m[9];
    const inner = m[4] ?? m[6] ?? m[8] ?? m[10];
    const L = mk.length + (m[3] ? m[3].length : 0);
    const cls = mk === '==' ? 'cm-hl' + (m[3] ? ' hl-' + m[3][1] : '') : mk === '**' ? 'cm-b' : 'cm-i';
    out.push(Decoration.mark({ class: cls }).range(s + L, e - mk.length));
    const d = active ? dim : hide;
    out.push(d.range(s, s + L), d.range(e - mk.length, e));
    scanInline(inner, s + L, active, out, atoms, mk === '==' ? (m[3] ? m[3][1] : 'y') : inHl);
  }
}

function build(view) {
  const out = [], atoms = [], doc = view.state.doc;
  const act = new Set();
  if (view.hasFocus) {
    for (const r of view.state.selection.ranges) {
      const a = doc.lineAt(r.from).number, b = doc.lineAt(r.to).number;
      for (let i = a; i <= b; i++) act.add(i);
    }
  }
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = doc.lineAt(pos), t = line.text, active = act.has(line.number);
      let m, off = 0;
      if (!t.trim()) out.push(lineDeco('cm-blank').range(line.from));
      if (softEnd(t)) { out.push(lineDeco('cm-soft').range(line.from), (active ? dim : hide).range(line.to - 1, line.to)); }
      if (t.trim()) {
        if ((m = /^(#{1,3}) +/.exec(t))) {
          out.push(lineDeco('cm-h cm-h' + m[1].length).range(line.from));
          out.push((active ? dim : hide).range(line.from, line.from + m[0].length));
          off = m[0].length;
        } else if ((m = /^> ?/.exec(t))) {
          out.push(lineDeco('cm-quote').range(line.from));
          out.push((active ? dim : hide).range(line.from, line.from + m[0].length));
          off = m[0].length;
        } else if (/^\s*(\*\s?\*\s?\*|-{3,}|_{3,}|#)\s*$/.test(t)) {
          out.push(lineDeco('cm-break').range(line.from));
          off = t.length;
        }
        if (off < t.length) scanInline(t.slice(off), line.from + off, active, out, atoms);
        for (const w of t.matchAll(TC_RX)) {
          const s = line.from + w.index, e = s + w[0].length, open = w[0].indexOf('>') + 1, d = active ? dim : hide;
          out.push(Decoration.mark({ class: 'cm-tc tc-' + (TC_KEY[w[1].toLowerCase()] || 'r') }).range(s + open, e - 7), d.range(s, s + open), d.range(e - 7, e));
        }
        for (const w of t.matchAll(RX_PIC)) {
          const s = line.from + w.index, e = s + w[0].length;
          if (active) out.push(Decoration.mark({ class: 'cm-picsrc' }).range(s, e));
          else { const d = Decoration.replace({ widget: new PicWidget(w[2], w[1]) }).range(s, e); out.push(d); atoms.push(d); }
        }
        for (const w of t.matchAll(RX_LINK)) {
          if (w.index > 0 && t[w.index - 1] === '!') continue;
          const s = line.from + w.index, e = s + w[0].length, te = s + 1 + w[1].length, d = active ? dim : hide;
          out.push(d.range(s, s + 1), Decoration.mark({ class: 'cm-link', attributes: { title: w[2] + ' (Ctrl+click to open)', 'data-href': w[2] } }).range(s + 1, te), d.range(te, e));
        }
        for (const w of t.matchAll(WIKI_RX)) {
          const s = line.from + w.index, e = s + w[0].length, inner = s + 2, innerEnd = e - 2;
          const name = w[1].trim();
          const d = active ? dim : hide;
          if (w[2] !== undefined) { out.push(d.range(s, s + 2 + w[1].length + 1)); out.push(Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-wname': name } }).range(s + 3 + w[1].length, innerEnd)); }
          else out.push(Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-wname': name } }).range(inner, innerEnd), d.range(s, inner));
          out.push(d.range(innerEnd, e));
        }
      }
      pos = line.to + 1;
    }
  }
  return { deco: Decoration.set(out, true), atoms: Decoration.set(atoms, true) };
}

const markPlugin = ViewPlugin.fromClass(class {
  constructor(view) { Object.assign(this, build(view)); }
  update(u) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged) Object.assign(this, build(u.view)); }
}, { decorations: v => v.deco });
const atomic = EditorView.atomicRanges.of(view => view.plugin(markPlugin)?.atoms || Decoration.none);

// ---------- what an open note is about: a purple wash over those words ----------
const setNoteRefFx = StateEffect.define();
const noteRefMark = Decoration.mark({ class: 'cm-noteref' });
const noteRefField = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    v = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(setNoteRefFx)) v = e.value ? Decoration.set([noteRefMark.range(e.value.from, e.value.to)]) : Decoration.none;
    return v;
  },
  provide: f => EditorView.decorations.from(f),
});

// ---------- overlays: prose lens and grammar results ----------
const setLensFx = StateEffect.define();
const lensField = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    if (tr.docChanged) {
      // a mark you type into goes at once instead of stretching over the new words; it comes back once checked again
      v = v.map(tr.changes);
      const hit = [];
      tr.changes.iterChangedRanges((fa, ta, fb, tb) => hit.push([fb, tb]));
      v = v.update({ filter: (f, t, d) => /^lens-(wiki|dialogue)/.test(d.spec.class || '') || !hit.some(([a, b]) => a <= t && b >= f) });
    }
    for (const e of tr.effects) if (e.is(setLensFx)) v = e.value;
    return v;
  },
  provide: f => EditorView.decorations.from(f),
});
// what the find bar is looking for, coloured everywhere in the scene, and the match it is on
const setFindFx = StateEffect.define();
const findMark = Decoration.mark({ class: 'find-hit' }), findOn = Decoration.mark({ class: 'find-hit on' });
const findField = StateField.define({
  create: () => ({ rx: null, cur: null, set: Decoration.none }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setFindFx)) v = { ...e.value, set: null };
    if (v.set && !(tr.docChanged && v.rx)) return v;
    const hits = v.rx ? matchesIn(tr.newDoc.toString(), v.rx) : [];
    return { ...v, set: hits.length ? Decoration.set(hits.map(h => (h.from === v.cur?.from ? findOn : findMark).range(h.from, h.to))) : Decoration.none };
  },
  provide: f => EditorView.decorations.from(f, v => v.set),
});
const setGramFx = StateEffect.define();
const gramField = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    if (tr.docChanged) {
      v = v.map(tr.changes);
      const hit = [];
      tr.changes.iterChangedRanges((fa, ta, fb, tb) => hit.push([fb, tb]));
      v = v.update({ filter: (f, t) => !hit.some(([a, b]) => a <= t && b >= f) });
    }
    for (const e of tr.effects) if (e.is(setGramFx)) v = e.value;
    return v;
  },
  provide: f => EditorView.decorations.from(f),
});

// ---------- typing helpers ----------
const smartInput = prefs => (view, from, to, text) => {
  if (!prefs.smart || view.compositionStarted) return false; // the keyboard is still building this word: see smartLater
  const c = smartChange(view.state, from, to, text);
  if (!c) return false;
  view.dispatch({ changes: c, selection: { anchor: c.from + c.insert.length }, userEvent: 'input.type' });
  return true;
};
// what a typed quote, dash or dot becomes, or null
function smartChange(st, from, to, text) {
  if (text.length !== 1 || !'"\'-.'.includes(text)) return null;
  const line = st.doc.lineAt(from);
  const before = st.sliceDoc(Math.max(line.from, from - 2), from);
  const prev = before.slice(-1);
  let ins = null, start = from;
  const opens = !prev || /[\s(\[{—–“‘=*_]/.test(prev);
  if (text === '"') ins = opens ? '“' : '”';
  else if (text === "'") ins = opens ? '‘' : '’';
  else if (text === '-' && prev === '-' && !/^-+$/.test(st.sliceDoc(line.from, from))) { ins = '—'; start = from - 1; }
  else if (text === '.' && before === '..') { ins = '…'; start = from - 2; }
  return ins ? { from: start, to, insert: ins } : null;
}
// An on-screen keyboard keeps the word you are typing to itself until it is finished ("Aethur'" and then "Aethur's").
// Changing a character inside it made the keyboard lose its place and type the whole word again: Aethur’Aethur's.
// So what was typed that way is remembered, and its quotes and dashes are changed once the keyboard lets go of it.
const smartLater = prefs => ViewPlugin.fromClass(class {
  constructor(view) { this.view = view; this.at = null; this.t = 0; }
  update(u) {
    if (!u.docChanged) return;
    if (this.at) { const from = u.changes.mapPos(this.at.from, -1), to = u.changes.mapPos(this.at.to, 1); this.at = to > from ? { from, to } : null; }
    if (!prefs.smart || !u.view.compositionStarted || !u.transactions.some(t => t.isUserEvent('input'))) return;
    u.changes.iterChangedRanges((fa, ta, from, to) => { if (to > from) this.at = this.at ? { from: Math.min(this.at.from, from), to: Math.max(this.at.to, to) } : { from, to }; });
    if (this.at) this.later(250); // Chrome on Android does not tell the page when a word is finished, so look again
  }
  later(ms = 30) { clearTimeout(this.t); this.t = setTimeout(() => this.settle(), ms); }
  settle() {
    const { view, at } = this;
    if (!at) return;
    if (view.compositionStarted) return this.later(250); // still at it, or on to the next word already
    this.at = null;
    for (let i = Math.min(at.to, view.state.doc.length) - 1; i >= at.from; i--) { // from the end, so what is before stays in place
      const c = smartChange(view.state, i, i + 1, view.state.sliceDoc(i, i + 1));
      if (c) { view.dispatch({ changes: c, userEvent: 'input.type' }); i = Math.min(i, c.from); }
    }
  }
  destroy() { clearTimeout(this.t); }
}, { eventHandlers: { compositionend() { this.later(); } } });

function segments(st, sel) {
  const out = [];
  for (let pos = sel.from; pos <= sel.to;) {
    const line = st.doc.lineAt(pos);
    let a = Math.max(sel.from, line.from), b = Math.min(sel.to, line.to);
    const t = st.sliceDoc(a, b);
    a += t.length - t.trimStart().length;
    b -= t.length - t.trimEnd().length;
    if (b > a) out.push({ from: a, to: b });
    pos = line.to + 1;
  }
  return out;
}

export function toggleWrap(view, mk) {
  const st = view.state, sel = st.selection.main, L = mk.length;
  if (sel.empty) {
    if (mk === '==') {
      const m = findMarks(st.doc.toString()).find(x => x.hl !== null && x.from <= sel.head && sel.head <= x.hlTo);
      if (m) { view.dispatch({ changes: [{ from: m.from, to: m.from + 2 }, { from: m.hlTo - 2, to: m.hlTo }] }); return true; }
      const w = st.wordAt(sel.head);
      if (w) { view.dispatch({ changes: [{ from: w.from, insert: mk }, { from: w.to, insert: mk }] }); return true; }
    }
    view.dispatch({ changes: { from: sel.head, insert: mk + mk }, selection: { anchor: sel.head + L } });
    return true;
  }
  const changes = [];
  for (const s of segments(st, sel)) {
    const pre = st.sliceDoc(Math.max(0, s.from - L), s.from), post = st.sliceDoc(s.to, s.to + L);
    const lone = mk !== '*' || (st.sliceDoc(Math.max(0, s.from - 2), s.from - 1) !== '*' && st.sliceDoc(s.to + 1, s.to + 2) !== '*');
    const inner = st.sliceDoc(s.from, s.to);
    if (pre === mk && post === mk && lone) changes.push({ from: s.from - L, to: s.from }, { from: s.to, to: s.to + L });
    else if (inner.length > 2 * L && inner.startsWith(mk) && inner.endsWith(mk) && mk !== '*') changes.push({ from: s.from, to: s.from + L }, { from: s.to - L, to: s.to });
    else changes.push({ from: s.from, insert: mk }, { from: s.to, insert: mk });
  }
  if (!changes.length) return false;
  const cs = st.changes(changes);
  view.dispatch({ changes: cs, selection: { anchor: cs.mapPos(sel.from, 1), head: cs.mapPos(sel.to, -1) } });
  return true;
}


const hlTag = c => (c && c !== 'y' ? `{${c}}` : '');
// Highlight the selection in a colour (yellow by default). On an existing highlight: same colour takes it off, another colour changes it.
export function setHighlight(view, color = 'y') {
  const st = view.state, sel = st.selection.main;
  const cur = findMarks(st.doc.toString()).find(m => m.hl !== null && m.from <= sel.from && sel.to <= m.hlTo && (sel.empty ? sel.head > m.from && sel.head < m.hlTo : true));
  if (cur) {
    if (cur.color !== color) { view.dispatch({ changes: { from: cur.from + 2, to: cur.from + cur.open, insert: hlTag(color) } }); return true; }
    view.dispatch({ changes: [{ from: cur.from, to: cur.from + cur.open }, { from: cur.hlTo - 2, to: cur.hlTo }] });
    return true;
  }
  let segs = segments(st, sel);
  if (sel.empty) { const w = st.wordAt(sel.head); if (!w) return false; segs = [{ from: w.from, to: w.to }]; }
  if (!segs.length) return false;
  const changes = [];
  for (const sg of segs) changes.push({ from: sg.from, insert: '==' + hlTag(color) }, { from: sg.to, insert: '==' });
  const cs = st.changes(changes);
  view.dispatch({ changes: cs, selection: { anchor: cs.mapPos(sel.from, 1), head: cs.mapPos(sel.to, -1) } });
  return true;
}
// Colour the selected type red, yellow or green (or 'none' to take the colour off).
export function setTextColor(view, color) {
  const st = view.state, sel = st.selection.main, doc = st.doc.toString();
  const rx = /<span style="color:#[0-9a-fA-F]{6}">(.*?)<\/span>/g;
  const hit = [];
  for (const m of doc.matchAll(rx)) {
    const a = m.index, b = a + m[0].length;
    if (sel.empty ? sel.head > a && sel.head < b : sel.from < b && sel.to > a) hit.push({ a, b, inner: m[1] });
  }
  const open = c => `<span style="color:${TC_HEX[c]}">`;
  if (hit.length) {
    const changes = hit.map(h => ({ from: h.a, to: h.b, insert: color === 'none' ? h.inner : open(color) + h.inner + '</span>' }));
    view.dispatch({ changes });
    return true;
  }
  if (color === 'none') return false;
  let segs = segments(st, sel);
  if (sel.empty) { const w = st.wordAt(sel.head); if (!w) return false; segs = [{ from: w.from, to: w.to }]; }
  if (!segs.length) return false;
  const changes = [];
  for (const sg of segs) changes.push({ from: sg.from, insert: open(color) }, { from: sg.to, insert: '</span>' });
  const cs = st.changes(changes);
  view.dispatch({ changes: cs, selection: { anchor: cs.mapPos(sel.from, 1), head: cs.mapPos(sel.to, -1) } });
  return true;
}

// returns the position of the note to edit
export function addNote(view) {
  const st = view.state, sel = st.selection.main;
  const cur = findMarks(st.doc.toString()).find(m => m.from <= sel.from && sel.to <= m.to && (sel.empty ? sel.head < m.to || m.hl === null : true));
  if (cur) {
    if (cur.note !== null) return cur.noteFrom;
    view.dispatch({ changes: { from: cur.hlTo, insert: '%%%%' } });
    return cur.hlTo;
  }
  if (sel.empty) {
    view.dispatch({ changes: { from: sel.head, insert: '%%%%' }, selection: { anchor: sel.head + 4 } });
    return sel.head;
  }
  // a note on selected text goes just after it, without highlighting it (highlight first if you want both); it
  // remembers how much text it is about, so that text can be shown when the note is opened
  const segs = segments(st, sel);
  if (!segs.length) return -1;
  const first = segs[0].from, last = segs[segs.length - 1].to;
  view.dispatch({ changes: { from: last, insert: `%%{${last - first}}%%` }, selection: { anchor: last } });
  return last;
}

export function resolveMark(view, from) {
  const m = findMarks(view.state.doc.toString()).find(x => x.from === from);
  if (!m) return;
  view.dispatch({ changes: { from: m.from, to: m.to, insert: m.hl ?? '' } });
}

// Enter starts a new paragraph (every line is one). Shift+Enter breaks the line inside the paragraph, stored as
// Markdown's hard break: a backslash at the end of the line. Backspace at the start of such a line joins it back.
// The on-screen keyboard turns its own Shift on at the start of each sentence and paragraph, so its Enter can
// arrive as Shift+Enter: only a real keyboard's Shift+Enter (which names its key) makes a line break, and never on
// an empty line, where it would only leave a stray backslash.
let lastEnterReal = false;
if (typeof window !== 'undefined') window.addEventListener('keydown', e => { if (e.key === 'Enter') lastEnterReal = e.code === 'Enter' || e.code === 'NumpadEnter'; }, true);
export const realShiftEnter = () => lastEnterReal;
const softKeys = [
  {
    key: 'Shift-Enter', run: view => {
      const s = view.state.selection.main, line = view.state.doc.lineAt(s.from);
      if (!lastEnterReal || !line.text.slice(0, s.from - line.from).trim()) return false; // falls through to a new paragraph
      view.dispatch(view.state.replaceSelection('\\\n'), { scrollIntoView: true, userEvent: 'input' });
      return true;
    },
  },
  {
    key: 'Backspace', run: view => {
      const s = view.state.selection.main, doc = view.state.doc;
      if (!s.empty) return false;
      const line = doc.lineAt(s.from);
      if (s.from !== line.from || line.number < 2) return false;
      const above = doc.line(line.number - 1);
      if (!softEnd(above.text)) return false;
      view.dispatch({ changes: { from: above.to - 1, to: s.from }, userEvent: 'delete.backward' });
      return true;
    },
  },
];

// ---------- a word the on-screen keyboard had not finished when another scene was opened ----------
// While a keyboard is mid-word, CodeMirror looks for that word at the cursor place it last saw in the page. After
// another scene is opened, or once the cursor has left the editor, that place may not exist any more, and the next
// change of any kind (scrolling, underlines, pen marks) failed with "reading 'nodeType'". So the place is read
// again first, and if it is still not in this text, the word counts as finished. The word itself is already saved.
const goneFrom = (view, r) => {
  const n = r?.focusNode;
  return !n || !view.contentDOM.contains(n) || r.focusOffset > (n.nodeType === 3 ? n.nodeValue.length : n.childNodes.length);
};
function checkComposing(view, swapped = false) {
  const inp = view.inputState, obs = view.observer;
  if (!inp || !(inp.composing >= 0) || !obs) return;
  if (!swapped && !goneFrom(view, obs.selectionRange)) return;
  try { obs.readSelectionRange?.(); } catch { /* the check below decides */ }
  if (swapped || goneFrom(view, obs.selectionRange)) inp.composing = -1; // (a word still being typed sets this again with its next letter)
}

// ---------- typewriter mode: keep the line being written a little above the middle of what is visible ----------
// Scrolls the editor directly (no transactions, so the on-screen keyboard is never interrupted mid-word),
// and measures against the part of the screen the keyboard leaves visible.
export function visibleBand(scroller) {
  const r = scroller.getBoundingClientRect();
  const vv = window.visualViewport;
  const bottom = vv ? Math.min(r.bottom, vv.offsetTop + vv.height) : r.bottom;
  const top = Math.max(r.top, vv ? vv.offsetTop : r.top);
  return { top, bottom };
}
const typewriter = isOn => ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.onResize = () => this.center();
    window.visualViewport?.addEventListener('resize', this.onResize);
  }
  update(u) {
    if (!isOn() || !u.view.hasFocus) return;
    if (u.docChanged || u.selectionSet || u.focusChanged || u.geometryChanged) this.center();
  }
  center() {
    const view = this.view;
    if (!isOn() || !view.hasFocus) return;
    view.requestMeasure({
      key: this,
      read: () => {
        const c = view.coordsAtPos(view.state.selection.main.head);
        if (!c) return null;
        const band = visibleBand(view.scrollDOM);
        const target = band.top + (band.bottom - band.top) * 0.42;
        return (c.top + c.bottom) / 2 - target;
      },
      write: delta => { if (delta != null && Math.abs(delta) > 3) view.scrollDOM.scrollTop += delta; },
    });
  }
  destroy() { window.visualViewport?.removeEventListener('resize', this.onResize); }
});

// ---------- the on-screen keyboard opening (or the window shrinking) must not hide the line being written ----------
// When the visible part of the screen gets shorter while the editor has focus, the caret is scrolled back into the
// part that is left, with room to spare. Scrolls directly, like typewriter mode, so typing is never interrupted.
const caretGuard = isTypewriter => ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    this.onResize = () => {
      const h = window.visualViewport ? window.visualViewport.height : window.innerHeight, shrank = h < this.h - 40;
      this.h = h;
      if (shrank && view.hasFocus && !isTypewriter()) [60, 260].forEach(ms => setTimeout(() => this.reveal(), ms)); // the keyboard animates in
    };
    window.visualViewport?.addEventListener('resize', this.onResize);
    window.addEventListener('resize', this.onResize);
  }
  reveal() {
    const view = this.view;
    if (!view.hasFocus) return;
    view.requestMeasure({
      key: this,
      read: () => {
        const c = view.coordsAtPos(view.state.selection.main.head);
        if (!c) return null;
        const band = visibleBand(view.scrollDOM), room = Math.min(72, (band.bottom - band.top) / 4);
        if (c.bottom > band.bottom - room) return c.bottom - (band.bottom - room);
        if (c.top < band.top + 8) return c.top - (band.top + room);
        return null;
      },
      write: delta => { if (delta != null && Math.abs(delta) > 2) view.scrollDOM.scrollTop += delta; },
    });
  }
  destroy() { window.visualViewport?.removeEventListener('resize', this.onResize); window.removeEventListener('resize', this.onResize); }
});

// ---------- pen marks drawn over the text ----------
// data: { scale, items: [{ from, key, paths: [{ d, c, w, o }] }] } in markup-page units (text column starts at x=40)
const setInkFx = StateEffect.define();
const inkField = StateField.define({
  create: () => null,
  update(v, tr) { for (const e of tr.effects) if (e.is(setInkFx)) v = e.value; return v; },
});
const SVGNS = 'http://www.w3.org/2000/svg';
class InkMarker {
  constructor(left, top, scale, item) { this.left = left; this.top = top; this.scale = scale; this.item = item; }
  eq(o) { return o.item === this.item && o.left === this.left && o.top === this.top && o.scale === this.scale; }
  draw() {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'cm-ink');
    svg.style.cssText = `position:absolute;left:${this.left}px;top:${this.top}px;width:${680 * this.scale}px;height:1px;overflow:visible;pointer-events:none`;
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('transform', `scale(${this.scale})`);
    for (const p of this.item.paths) {
      const el = document.createElementNS(SVGNS, 'path');
      el.setAttribute('d', p.d); el.setAttribute('stroke', p.c); el.setAttribute('stroke-width', p.w); el.setAttribute('opacity', p.o);
      el.setAttribute('fill', 'none'); el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round');
      g.appendChild(el);
    }
    svg.appendChild(g);
    return svg;
  }
  update() { return false; }
}
const inkLayer = layer({
  above: true,
  class: 'cm-ink-layer',
  update: u => u.docChanged || u.geometryChanged || u.viewportChanged || u.transactions.some(t => t.effects.some(e => e.is(setInkFx))),
  markers(view) {
    const d = view.state.field(inkField);
    if (!d || !d.items.length) return [];
    const sr = view.scrollDOM.getBoundingClientRect();
    const baseLeft = sr.left - view.scrollDOM.scrollLeft, baseTop = sr.top - view.scrollDOM.scrollTop;
    const line = view.contentDOM.querySelector('.cm-line:not(.cm-quote)');
    const textLeft = line ? line.getBoundingClientRect().left + parseFloat(getComputedStyle(line).paddingLeft || '0')
      : view.contentDOM.getBoundingClientRect().left + parseFloat(getComputedStyle(view.contentDOM).paddingLeft || '0');
    const len = view.state.doc.length;
    return d.items.filter(it => it.from <= len).map(it => {
      const block = view.lineBlockAt(it.from);
      return new InkMarker(Math.round(textLeft - 40 * d.scale - baseLeft), Math.round(view.documentTop + block.top - baseTop), d.scale, it);
    });
  },
});

// ---------- [[ links to wiki entries ----------
const wikiSource = cb => ctx => {
  const m = ctx.matchBefore(/\[\[[^\]\n|]*$/);
  if (!m || !cb.wikiOptions) return null;
  const q = m.text.slice(2).trim().toLowerCase();
  const insert = name => (view, c, from, to) => {
    const after = view.state.sliceDoc(to, to + 2) === ']]' ? 2 : 0;
    view.dispatch({ changes: { from: m.from, to: to + after, insert: `[[${name}]]` }, selection: { anchor: m.from + name.length + 4 } });
  };
  const opts = cb.wikiOptions()
    .filter(o => !q || o.label.toLowerCase().includes(q) || (o.aka || []).some(a => a.toLowerCase().includes(q)))
    .slice(0, 30)
    .map(o => ({ label: o.label, detail: o.detail, apply: insert(o.label) }));
  const typed = m.text.slice(2).trim();
  if (typed && !opts.some(o => o.label.toLowerCase() === q)) {
    for (const kind of ['Character', 'Place', 'Term']) {
      opts.push({ label: `Create “${typed}”`, detail: `as a ${kind.toLowerCase()}`, boost: -50, apply: (view, c, from, to) => { cb.createEntry?.(typed, kind); insert(typed)(view, c, from, to); } });
    }
  }
  return { from: m.from + 2, options: opts, filter: false };
};

// ---------- the editor object the app talks to ----------
export function makeEditor(parent, cb, prefs) {
  const tw = typewriter(() => !!cb.typewriter?.());
  const extensions = [
    history(), EditorView.lineWrapping, highlightActiveLine(), findField,
    EditorView.contentAttributes.of({ spellcheck: 'true', autocapitalize: 'sentences', autocorrect: 'on', 'aria-label': 'Scene text' }),
    placeholder('Start writing…'),
    markPlugin, atomic, lensField, gramField, noteRefField, tw, caretGuard(() => !!cb.typewriter?.()), inkField, inkLayer,
    // the name suggestions live on the page itself, so side panels and narrow panes never clip them
    tooltips({ parent: document.body, position: 'fixed' }),
    autocompletion({ override: [wikiSource(cb)], icons: false, activateOnTyping: true }),
    EditorView.inputHandler.of(smartInput(prefs)), smartLater(prefs),
    keymap.of([
      { key: 'Mod-b', run: v => toggleWrap(v, '**') },
      { key: 'Mod-i', run: v => toggleWrap(v, '*') },
      { key: 'Mod-h', run: () => { cb.onHighlightCmd ? cb.onHighlightCmd() : setHighlight(view, 'y'); return true; }, preventDefault: true },
      { key: 'Mod-Shift-h', run: () => { cb.onHighlightCmd ? cb.onHighlightCmd() : setHighlight(view, 'y'); return true; }, preventDefault: true },
      { key: 'Mod-m', run: () => { cb.onNoteCmd?.(); return true; }, preventDefault: true },
      { key: 'Mod-n', run: () => { cb.onNoteCmd?.(); return true; }, preventDefault: true },
      { key: 'Mod-Shift-Enter', run: () => { cb.onSceneBreak?.(); return true; }, preventDefault: true },
      ...softKeys, ...searchKeymap.filter(k => !/^(Mod-f|F3|Mod-g|Escape)$/.test(k.key)), // the find bar (find.jsx) has those
       ...historyKeymap, ...defaultKeymap,
    ]),
    EditorView.updateListener.of(u => {
      const ext = u.transactions.some(t => t.annotation(external));
      if (u.docChanged && notePos != null) notePos = u.changes.mapPos(notePos, 1);
      if (u.docChanged && !ext) cb.onChange(u.state.doc.toString());
      if (u.selectionSet || u.docChanged) {
        cb.onCursor?.(u.state.selection.main, u.docChanged && !ext);
      }
    }),
    EditorView.domEventHandlers({
      // mousedown, not click: the chip can be redrawn once the cursor lands on its line
      mousedown(e, view) {
        const ln = e.target.closest?.('.cm-link');
        if (ln && !e.button && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(ln.dataset.href, '_blank', 'noopener'); return true; }
        const wl = e.target.closest?.('.cm-wikilink');
        if (wl && !e.button) { const r = wl.getBoundingClientRect(); setTimeout(() => cb.onWiki?.(wl.dataset.wname, r), 0); return false; }
        const chip = e.target.closest?.('.cm-note');
        if (!chip || e.button) return false;
        e.preventDefault();
        cb.onNote?.(view.posAtDOM(chip));
        return true;
      },
      pointerdown(e) { lastPtr = e.pointerType; return false; },
      // a mouse resting on a wiki name shows its preview card (touch and pen taps also send mouseover: ignore those)
      mouseover(e) {
        if (!cb.onWiki || lastPtr === 'touch' || lastPtr === 'pen') return false;
        const el = e.target.closest?.('.cm-wikilink, .lens-wiki');
        clearTimeout(hoverT);
        if (el) hoverT = setTimeout(() => { if (el.matches(':hover')) cb.onWiki(el.dataset.wname || el.dataset.wid, el.getBoundingClientRect(), !el.dataset.wname, true); }, 450);
        return false;
      },
    }),
  ];
  let hoverT = null, lastPtr = '', notePos = null; // notePos: the open note, followed while the text around it changes
  const mk = text => EditorState.create({ doc: text, extensions });
  const view = new EditorView({ state: mk(''), parent, dispatchTransactions: (trs, v) => { checkComposing(v); v.update(trs); } });
  const cache = new Map();
  let cur = null, finding = { rx: null, cur: null };

  const api = {
    view, plain: false,
    open(id, text) {
      if (cur) { cache.delete(cur); cache.set(cur, view.state); if (cache.size > 24) cache.delete(cache.keys().next().value); }
      cur = id;
      notePos = null;
      const st = cache.get(id);
      view.setState(st && st.doc.toString() === text ? st : mk(text));
      checkComposing(view, true);
      finding.cur = null;
      view.dispatch({ effects: setFindFx.of({ ...finding }) }); // a scene kept from before may still hold an old search
      view.scrollDOM.scrollTop = 0;
      const head = view.state.selection.main.head;
      if (head > 0) view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) });
    },
    setText(text) {
      // only the part that differs is replaced, so the cursor, the scroll position and an open note stay where they are
      const old = view.state.doc.toString();
      let a = 0, b = old.length, c = text.length;
      while (a < b && a < c && old[a] === text[a]) a++;
      while (b > a && c > a && old[b - 1] === text[c - 1]) { b--; c--; }
      view.dispatch({
        changes: { from: a, to: b, insert: text.slice(a, c) },
        annotations: [external.of(true), Transaction.addToHistory.of(false)],
      });
    },
    text: () => view.state.doc.toString(),
    focus: () => view.focus(),
    hasFocus: () => view.hasFocus,
    center: () => { view.focus(); view.plugin(tw)?.center(); },
    sel: () => view.state.selection.main,
    bold: () => toggleWrap(view, '**'),
    italic: () => toggleWrap(view, '*'),
    highlight: c => setHighlight(view, c),
    textColor: c => setTextColor(view, c),
    addNote: () => addNote(view),
    resolve: from => resolveMark(view, from),
    undo: () => undo(view),
    redo: () => redo(view),
    setFind(rx, at) {
      if (finding.rx === rx && finding.cur?.from === at?.from) return;
      finding = { rx, cur: at && { from: at.from } };
      view.dispatch({ effects: setFindFx.of({ ...finding }) });
    },
    goto(from, to, focus = true) {
      from = Math.min(from, view.state.doc.length);
      to = Math.min(to ?? from, view.state.doc.length);
      view.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) });
      if (focus) view.focus();
    },
    coords: pos => view.coordsAtPos(Math.min(pos, view.state.doc.length)),
    replace(from, to, insert) { view.dispatch({ changes: { from, to, insert } }); },
    trackNote: pos => { notePos = pos; },
    trackedNote: () => notePos,
    cursorTo: pos => view.dispatch({ selection: { anchor: Math.min(pos, view.state.doc.length) } }),
    noteRef(from, to) {
      const len = view.state.doc.length;
      view.dispatch({ effects: setNoteRefFx.of(from != null && to > from && to <= len ? { from, to } : null) });
    },
    setLens(ranges) {
      const set = Decoration.set(ranges.filter(r => r.to > r.from && r.to <= view.state.doc.length)
        .map(r => Decoration.mark({ class: 'lens-' + r.kind + (r.mention ? ' m' : ''), attributes: r.wid ? { 'data-wid': r.wid } : r.msg ? { title: r.msg } : undefined }).range(r.from, r.to)), true);
      view.dispatch({ effects: setLensFx.of(set) });
    },
    setGrammar(matches) {
      const set = Decoration.set(matches.filter(m => m.to > m.from && m.to <= view.state.doc.length)
        .map(m => Decoration.mark({ class: 'gram gram-' + (m.type || 'g'), m }).range(m.from, m.to)), true);
      view.dispatch({ effects: setGramFx.of(set) });
    },
    grammar() {
      const out = [];
      const it = view.state.field(gramField).iter();
      while (it.value) { out.push({ ...it.value.spec.m, from: it.from, to: it.to }); it.next(); }
      return out;
    },
    setInk: data => view.dispatch({ effects: setInkFx.of(data) }),
    // after a change of typeface or size: measure every line again (what CodeMirror does once web fonts load)
    relayout() { view.viewState.mustMeasureContent = 'refresh'; view.requestMeasure(); },
    destroy: () => { api.gone = true; view.destroy(); },
  };
  return api;
}

// Fallback for devices where the rich editor misbehaves with the on-screen keyboard: a plain text box.
export function makePlain(parent, cb) {
  const ta = document.createElement('textarea');
  ta.className = 'plain-editor';
  ta.spellcheck = true;
  ta.placeholder = 'Start writing…';
  parent.appendChild(ta);
  ta.addEventListener('input', () => cb.onChange(ta.value));
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'Enter' || e.code === 'NumpadEnter') && ta.value.slice(ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, ta.selectionStart).trim()) { e.preventDefault(); const a = ta.selectionStart; ta.setRangeText('\\\n', a, ta.selectionEnd, 'end'); cb.onChange(ta.value); } });
  const cursor = () => cb.onCursor?.({ from: ta.selectionStart, to: ta.selectionEnd, head: ta.selectionEnd, empty: ta.selectionStart === ta.selectionEnd }, false);
  ta.addEventListener('keyup', cursor);
  ta.addEventListener('pointerup', cursor);
  const wrap = (mk, end = mk) => {
    const a = ta.selectionStart, b = ta.selectionEnd;
    ta.setRangeText(mk + ta.value.slice(a, b) + end, a, b, 'select');
    cb.onChange(ta.value);
    return true;
  };
  const edit = (from, to, ins) => { ta.setRangeText(ins, from, to, 'end'); cb.onChange(ta.value); };
  let gone = false;
  return {
    view: null, plain: true, get gone() { return gone; },
    setInk() {}, relayout() {},
    open(id, text) { ta.value = text; ta.scrollTop = 0; },
    setText(text) { const p = ta.selectionStart; ta.value = text; ta.setSelectionRange(p, p); },
    text: () => ta.value,
    focus: () => ta.focus(),
    hasFocus: () => document.activeElement === ta,
    sel: () => ({ from: ta.selectionStart, to: ta.selectionEnd, head: ta.selectionEnd, empty: ta.selectionStart === ta.selectionEnd }),
    bold: () => wrap('**'), italic: () => wrap('*'), highlight: c => wrap('==' + hlTag(c), '=='), textColor: () => false,
    addNote() {
      const a = ta.selectionStart, b = ta.selectionEnd;
      if (a === b) { edit(a, a, '%%%%'); return a; }
      const end = a + ta.value.slice(a, b).trimEnd().length;
      edit(end, end, `%%{${end - a}}%%`);
      return end;
    },
    resolve(from) { const m = findMarks(ta.value).find(x => x.from === from); if (m) edit(m.from, m.to, m.hl ?? ''); },
    undo: () => document.execCommand('undo'), redo: () => document.execCommand('redo'),
    goto(from, to, focus = true) { if (focus) ta.focus(); ta.setSelectionRange(from, to ?? from); if (!focus) ta.scrollTop = ta.scrollHeight * from / (ta.value.length || 1) - ta.clientHeight / 2; },
    coords: () => { const r = ta.getBoundingClientRect(); return { left: r.left + 40, right: r.left + 40, top: r.top + 60, bottom: r.top + 80 }; },
    replace: edit,
    setLens() {}, setGrammar() {}, grammar: () => [], noteRef() {},
    destroy: () => { gone = true; ta.remove(); },
  };
}
