// Story tools: the wiki (who and what appears where), the outline, version compare, project-wide replace.
import { S, N, addNode, docsUnder, chapterOf, addSnap, setText, touch, rootOf, on, structHooks, moved, chaptersIn, isChapter, chapterName, partsAbove, isPartFolder } from './store.js';
import { uid } from './util.js';

// ---------- wiki: any note with a "kind" is an entry; its text is the article ----------
export const KINDS = ['Character', 'Place', 'Faction', 'Item', 'Creature', 'Magic', 'Term', 'Event'];
export function wikiEntries() {
  return docsUnder('notes').map(N).filter(n => n.kind);
}
// A character's part in the book, shown by colour on the cast map
export const ROLES = [['main', 'Main character', '#e7a92a'], ['side', 'Side character', '#4f86ee'], ['recur', 'Recurring background', '#3aa873'], ['bg', 'Background', '#8b94a8']];
export const PLACE_COLOR = '#19a6a0', UNSET_COLOR = '#b48cff';
// Both lists can be changed per project (Settings keeps them, so they travel with the project folder).
// Character and Place drive the cast tracker, so those two keep their names.
export const FIXED_KINDS = ['Character', 'Place'];
export function kindsList() { const k = S.p?.settings?.wikiKinds; return Array.isArray(k) && k.length ? k : KINDS; }
export function rolesList() { const r = S.p?.settings?.roles; return Array.isArray(r) && r.length ? r : ROLES; }
export const roleColor = e => (e.kind === 'Character' ? (rolesList().find(r => r[0] === e.role) || [0, 0, UNSET_COLOR])[2] : PLACE_COLOR);
export function setKinds(list) {
  const clean = [...new Set(list.map(x => String(x).trim()).filter(Boolean))];
  for (const k of FIXED_KINDS) if (!clean.includes(k)) clean.unshift(k);
  S.p.settings.wikiKinds = clean;
  touch();
}
// renaming a kind moves every entry of that kind, and its quick-fact fields, to the new name
export function renameKind(from, to) {
  to = to.trim();
  if (!to || to === from || FIXED_KINDS.includes(from)) return false;
  const list = kindsList().slice();
  if (list.includes(to)) return false;
  const i = list.indexOf(from);
  if (i >= 0) list[i] = to; else list.push(to);
  for (const e of Object.values(S.p.nodes)) if (e.kind === from) { e.kind = to; e.mod = Date.now(); }
  const wf = { ...(S.p.settings.wikiFields || {}) }, f = wf[from] || DEFAULT_FIELDS[from];
  delete wf[from];
  if (f) wf[to] = f;
  S.p.settings.wikiFields = wf;
  setKinds(list);
  return true;
}
export function setRoles(list) { S.p.settings.roles = list.filter(r => r && r[1] && r[1].trim()).map(r => [r[0] || uid(), r[1].trim(), r[2] || '#8b94a8']); touch(); }
// Who is in a scene: Map of wiki id -> 'p' (there) or 'm' (only talked about). A name in the text counts as there
// unless the scene marks it as mentioned only; someone who is there without being named can be added by hand.
export function castOf(docId) {
  const out = new Map(), n = N(docId), mine = (n && n.cast) || {};
  for (const h of mentionsIn(docId)) if (!out.has(h.id)) out.set(h.id, 'p');
  for (const [id, v] of Object.entries(mine)) {
    const e = N(id);
    if (!e || !e.kind) continue;
    if (v === 'p' || v === 'm') out.set(id, v);
  }
  return out;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Work shared by everything that happens in one go (one redraw asks these hundreds of times): kept until that is over.
let shared = null;
function once(key, make) {
  if (!shared) { shared = new Map(); queueMicrotask(() => { shared = null; }); }
  if (!shared.has(key)) shared.set(key, make());
  return shared.get(key);
}
const forget = () => { shared = null; };
structHooks.push(forget);
for (const ev of ['text', 'text-external', 'project-loaded', 'adopted']) on(ev, forget);
let rxCache = { sig: '', rx: null, map: null };
const matcher = () => once('matcher', () => {
  const names = [];
  for (const e of wikiEntries()) for (const nm of [e.title, ...(e.aliases || [])]) if (nm && nm.trim().length > 1) names.push([nm.trim(), e.id]);
  const sig = names.map(x => x.join('=')).join('|');
  if (sig !== rxCache.sig) {
    names.sort((a, b) => b[0].length - a[0].length);
    rxCache = {
      sig, map: new Map(names.map(([nm, id]) => [nm, id]).reverse()),
      // names match exactly as written (so "Trim" the character is not "trim" the verb)
      rx: names.length ? new RegExp('(?<![\\p{L}\\p{N}])(' + names.map(x => esc(x[0])).join('|') + ')(?![\\p{L}\\p{N}])', 'gu') : null,
    };
  }
  return rxCache;
});
const docCache = new Map();
// mentions in one scene: [{ id, from, to }]
export function mentionsIn(docId) {
  const { rx, map, sig } = matcher();
  const text = S.texts[docId] || '';
  const c = docCache.get(docId);
  if (c && c.text === text && c.sig === sig) return c.hits;
  const hits = [];
  if (rx) { rx.lastIndex = 0; let m; while ((m = rx.exec(text))) hits.push({ id: map.get(m[1]), from: m.index, to: m.index + m[1].length }); }
  docCache.set(docId, { text, sig, hits });
  return hits;
}
// the wiki entries named in a line of the plan: Set of ids
const lineNames = new Map();
export function textEntries(text) {
  const { rx, map, sig } = matcher();
  if (!rx || !text) return new Set();
  if (lineNames.sig !== sig || lineNames.size > 5000) { lineNames.clear(); lineNames.sig = sig; }
  let out = lineNames.get(text);
  if (!out) lineNames.set(text, (out = new Set([...text.matchAll(rx)].map(m => map.get(m[1])))));
  return out;
}
// entries in a scene with counts: [{ entry, n, from, to }]
export function entriesIn(docId) {
  const by = new Map();
  for (const h of mentionsIn(docId)) { const x = by.get(h.id); if (x) x.n++; else by.set(h.id, { entry: N(h.id), n: 1, from: h.from, to: h.to }); }
  return [...by.values()].filter(x => x.entry).sort((a, b) => b.n - a.n);
}
// where an entry appears: { total, chapters: [{ id, title, n, scenes: [{ id, title, n, from, to }] }] }
export function appearances(entryId) { return appearIndex().get(entryId) || { total: 0, chapters: [] }; }
// every entry at once, in one walk through the book
const appearIndex = () => once('appear', () => {
  const by = new Map();
  for (const d of docsUnder('manuscript')) {
    const hits = mentionsIn(d);
    if (!hits.length) continue;
    const ch = chapterOf(d) || d, here = new Map();
    for (const h of hits) { const x = here.get(h.id); if (x) x.n++; else here.set(h.id, { id: d, title: N(d).title, n: 1, from: h.from, to: h.to }); }
    for (const [id, sc] of here) {
      let o = by.get(id);
      if (!o) by.set(id, (o = { total: 0, chapters: [] }));
      o.total += sc.n;
      let c = o.chapters[o.chapters.length - 1];
      if (!c || c.id !== ch) o.chapters.push((c = { id: ch, title: N(ch).title, n: 0, scenes: [] }));
      c.n += sc.n;
      c.scenes.push(sc);
    }
  }
  return by;
});
export function createEntry(name, kind, aliases = []) {
  const kids = id => N(id).children.map(N);
  let wiki = kids('notes').find(n => n.type === 'folder' && n.title === 'Wiki');
  const wid = wiki ? wiki.id : addNode('notes', 'folder', { title: 'Wiki', quiet: true });
  const folder = kids(wid).find(n => n.type === 'folder' && n.title === kind);
  const fid = folder ? folder.id : addNode(wid, 'folder', { title: kind, quiet: true });
  return addNode(fid, 'doc', { title: name, meta: { kind, aliases } });
}

// find an entry by name or other name (any capitals)
export function findEntry(name) {
  const k = (name || '').trim().toLowerCase();
  if (!k) return null;
  const all = wikiEntries();
  return all.find(e => e.title.toLowerCase() === k) || all.find(e => (e.aliases || []).some(a => a.toLowerCase() === k)) || null;
}
// the fields each kind of entry starts with; the project can change them
export const DEFAULT_FIELDS = {
  Character: ['Role', 'Age', 'Home', 'Wants', 'Fears'],
  Place: ['Region', 'Ruled by', 'Known for'],
  Faction: ['Leader', 'Base', 'Goal'],
  Item: ['Owner', 'Power', 'Origin'],
  Creature: ['Habitat', 'Danger', 'Weakness'],
  Magic: ['Source', 'Cost', 'Limits'],
  Term: ['Meaning'],
  Event: ['When', 'Where', 'Outcome'],
};
export const fieldsFor = kind => (S.p.settings.wikiFields || {})[kind] || DEFAULT_FIELDS[kind] || [];
// every scene or note that links to an entry with [[Name]]
const LINK_RX = /\[\[([^\]\n|]+?)(?:\|[^\]\n]+?)?\]\]/g;
export function linkedFrom(entryId) {
  const e = N(entryId);
  if (!e) return [];
  const names = new Set([e.title, ...(e.aliases || [])].map(x => x.trim().toLowerCase()));
  const out = [];
  for (const root of ['manuscript', 'notes']) for (const d of docsUnder(root)) {
    if (d === entryId) continue;
    const t = S.texts[d] || '';
    if (!t.includes('[[')) continue;
    let n = 0;
    for (const m of t.matchAll(LINK_RX)) if (names.has(m[1].trim().toLowerCase())) n++;
    if (n) out.push({ id: d, n });
  }
  return out;
}
// a picture, shrunk to a size that keeps the project file small
export function shrinkImage(file, max = 420) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not a picture Blot can read.')); };
    img.src = url;
  });
}

// ---------- outline ----------
export const PART_COLORS = ['#3d7bd9', '#c98a2b', '#cf5a45', '#2f9e6e', '#7b5bd6', '#19a6a0', '#b8508f', '#8b94a8'];
export const TEMPLATES = {
  'Three acts': [['Act one: setup', 'The ordinary world, the hook, and the event that forces a choice.'], ['Act two: confrontation', 'Rising trouble, a midpoint that changes the goal, the lowest point.'], ['Act three: resolution', 'The final push, the climax, and what has changed.']],
  'Seven points': [['Hook', 'Where the hero starts, opposite of where they end.'], ['First plot turn', 'The call that sets the story moving.'], ['First pinch', 'Pressure: the opposition shows its strength.'], ['Midpoint', 'From reacting to acting.'], ['Second pinch', 'Everything goes wrong; allies are lost.'], ['Second plot turn', 'The last piece needed to win is found.'], ['Resolution', 'The climax and its aftermath.']],
  'Progression arc': [['Baseline', 'Show the starting power level and what it costs to be weak.'], ['Breakthrough', 'A new ability, technique or rank is earned.'], ['Test', 'A fight or trial that the new strength barely passes.'], ['Wall', 'A stronger opponent or a limit of the system.'], ['Training', 'Deliberate work, a mentor, a price paid.'], ['Payoff', 'The wall falls, and the next tier comes into view.']],
};

// ---------- the outline: one ordered list of rows ----------
// level 1 = an act or part, level 2 = a chapter (linked to a chapter of the manuscript, or not written yet),
// level 3 = a scene or beat (optionally linked to a scene). The hierarchy comes from order and level, like any outliner.
const R = () => S.p.rows;
export const newRow = (level, text = '', extra = {}) => ({ id: uid(), level, text, notes: '', color: '', link: '', done: false, ...extra });
export const isChapterNode = id => isChapter(id);
export const written = r => !!(r.link && N(r.link) && rootOf(r.link) === 'manuscript');
// index just past a row's children
export function subtreeEnd(i, rows = R()) {
  const lv = rows[i].level;
  let j = i + 1;
  while (j < rows.length && rows[j].level > lv) j++;
  return j;
}
// Folding (fold.jsx): an arc's fold holds its sub-arcs as well, though they are rows of the same level.
export const rankOf = r => (r.level === 1 && r.tier === 'sub' ? 1.5 : r.level);
export function foldEnd(i, rows = R()) {
  const k = rankOf(rows[i]);
  let j = i + 1;
  while (j < rows.length && rankOf(rows[j]) > k) j++;
  return j;
}
// the rows out of sight inside folded ones
export function hiddenRows(rows = R()) {
  const out = new Set();
  for (let i = 0; i < rows.length; i++) if (rows[i].collapsed) { const e = foldEnd(i, rows); for (let j = i + 1; j < e; j++) out.add(rows[j]); i = e - 1; }
  return out;
}
// open whatever a row is folded inside (self: the row's own fold too)
export function revealRow(id, self = false) {
  const rows = R(), at = rows.findIndex(r => r.id === id);
  if (at < 0) return;
  for (let i = 0; i < at; i++) if (rows[i].collapsed && foldEnd(i, rows) > at) delete rows[i].collapsed;
  if (self) delete rows[at].collapsed;
}
export function parentRow(i, rows = R()) {
  for (let j = i - 1; j >= 0; j--) if (rows[j].level < rows[i].level) return rows[j];
  return null;
}
export const children = (i, rows = R()) => rows.slice(i + 1, subtreeEnd(i, rows)).filter(r => r.level === rows[i].level + 1);
export const acts = () => R().filter(r => r.level === 1);
export const actColor = act => (act ? act.color || PART_COLORS[acts().indexOf(act) % PART_COLORS.length] : '');
export const actOfIndex = i => { const rows = R(); for (let j = i; j >= 0; j--) if (rows[j].level === 1) return rows[j]; return null; };
export const rowFor = id => R().find(r => r.link === id);
// One synopsis, wherever it is shown. A row keeps it as `sum` (Story, outline, Wall, the copied plan); the chapter, scene
// or arc folder it stands for keeps it as `synopsis` (inspector, corkboard, exports). `agreed` remembers what both last
// said, so whichever differs from that is the one just changed, however it was changed: typed, undone, pasted, synced.
const agreed = { pid: null, map: new Map() };
export function oneSynopsis() {
  const p = S.p;
  if (!p?.rows) return;
  if (agreed.pid !== p.id) Object.assign(agreed, { pid: p.id, map: new Map() });
  for (const r of p.rows) {
    const id = r.link || r.folder, n = id && N(id);
    if (!n) continue;
    const k = r.id + ' ' + id, a = r.sum || '', b = n.synopsis || '', was = agreed.map.get(k);
    let v = a;
    if (a !== b) {
      if (was !== undefined && (a === was || b === was)) v = a === was ? b : a;
      else if (was !== undefined) v = b;
      else if (!a.trim() || b.includes(a.trim())) v = b;
      else if (b.trim() && !a.includes(b.trim())) v = b.trim() + '\n' + a.trim(); // written separately before they were one: keep both
      if (a !== v) r.sum = v;
      if (b !== v) { n.synopsis = v; if (was !== undefined) n.mod = Date.now(); }
    }
    agreed.map.set(k, v);
  }
}
for (const ev of ['project-loaded', 'adopted']) on(ev, oneSynopsis);
export const rowColor = r => { const i = R().indexOf(r); return r.color || actColor(actOfIndex(i)) || ''; };

// the act a chapter (or anything inside it) belongs to
export function chapterPart(chId) {
  const rows = R(), ch = chapterOf(chId) || chId;
  let i = rows.findIndex(r => r.level === 2 && r.link === ch);
  if (i < 0) { const inside = new Set(docsUnder(ch)); i = rows.findIndex(r => r.link && inside.has(r.link)); }
  return i < 0 ? '' : actOfIndex(i)?.id || '';
}
export const partOf = id => chapterPart(id);
export const partById = id => R().find(r => r.id === id && r.level === 1);
export function addPart(title, note = '') {
  const r = newRow(1, title, { notes: note });
  R().push(r);
  touch();
  return r.id;
}
// rows that tell you what a chapter or scene is for
export function beatsFor(id) {
  const rows = R(), n = N(id);
  if (!n || !rows.length) return [];
  const ch = chapterOf(id) || id;
  const out = [];
  const ci = rows.findIndex(r => r.level === 2 && r.link === ch);
  if (ci >= 0) {
    out.push(rows[ci]);
    for (const r of rows.slice(ci + 1, subtreeEnd(ci))) if (n.type === 'folder' || !r.link || r.link === id) out.push(r);
  }
  for (const r of rows) if (r.link === id && !out.includes(r)) out.push(r);
  return out;
}

// move a row and everything under it to just before (or after) another row, taking that row's level
// ids: rows moved in the outline. sync: the rows were put back or replaced as a whole (undo, a pasted plan), so the
// arc and sub-arc folders in the binder take the rows' order.
export const outlineMoved = { ids: [], sync: false };
// an arc that is folded, or that is a folder in the binder, is one piece: its sub-arcs belong to it
export const onePiece = r => rankOf(r) === 1 && !!(r.collapsed || (r.folder && S.p.followOutline));
export function moveBlock(fromId, targetId, pos, internal = false) {
  const rows = R(), i = rows.findIndex(r => r.id === fromId);
  if (i < 0) return;
  if (!internal) outlineMoved.ids.push(fromId);
  const arc = !internal && rankOf(rows[i]) === 1, to = rows.find(r => r.id === targetId), whole = arc && onePiece(rows[i]) && (!to || (to.level === 1 && pos !== 'in' && pos !== 'start'));
  const block = rows.slice(i, whole ? foldEnd(i) : subtreeEnd(i));
  if (block.some(r => r.id === targetId)) return;
  rows.splice(i, block.length);
  let at, level = block[0].level;
  if (targetId == null) at = rows.length;
  else {
    const t = rows.findIndex(r => r.id === targetId);
    const tl = rows[t].level;
    if (pos === 'in') { at = subtreeEnd(t, rows); level = Math.min(3, tl + 1); }
    else if (pos === 'start') { at = t + 1; level = Math.min(3, tl + 1); }
    else { at = pos === 'before' ? t : arc && onePiece(rows[t]) ? foldEnd(t, rows) : subtreeEnd(t, rows); level = tl; }
  }
  // linked rows keep their level: a chapter stays a chapter
  if (block[0].link && isChapterNode(block[0].link)) level = 2;
  if (block[0].folder) level = 1; // and an arc that is a folder stays an arc
  const d = level - block[0].level;
  for (const r of block) r.level = Math.max(1, Math.min(3, r.level + d));
  rows.splice(at, 0, ...block);
}

// ---------- the manuscript follows the outline ----------
// Every chapter has a chapter row; the chapters' order is the rows' order. Runs on every structural change.
export function reconcile() {
  const p = S.p;
  if (!p || !p.rows || !p.followOutline) { moved.id = null; return; }
  const rows = p.rows, ms = p.nodes.manuscript;
  // an arc or sub-arc that is a folder was moved in the outline: the folder itself moves in the binder, with all it holds
  const { ids: om, sync } = outlineMoved;
  Object.assign(outlineMoved, { ids: [], sync: false });
  const arcs = om.map(id => rows.find(r => r.id === id)).filter(r => r && r.level === 1 && r.folder && N(r.folder));
  if (!moved.id) for (const r of sync ? rows.filter(r => r.level === 1 && r.folder && N(r.folder)) : arcs) placeFolder(rows, r);
  const chapters = chaptersIn();
  const top = new Set(chapters);
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.link) continue;
    const gone = !N(r.link) || rootOf(r.link) !== 'manuscript';
    if (r.level !== 2) { if (gone) r.link = ''; continue; }
    // a chapter moved inside another one, deleted, or linked twice: the row becomes a plan again (or goes, if it holds nothing)
    if (gone || seen.has(r.link) || !top.has(r.link)) {
      r.link = '';
      if (!r.text.trim() && !r.notes && !(rows[i + 1] && rows[i + 1].level > 2)) { rows.splice(i, 1); i--; }
      continue;
    }
    seen.add(r.link);
  }
  const rowOf = cid => rows.findIndex(r => r.level === 2 && r.link === cid);
  const place = (cid, k) => {
    for (let j = k - 1; j >= 0; j--) { const pr = rowOf(chapters[j]); if (pr >= 0) return subtreeEnd(pr); }
    for (let j = k + 1; j < chapters.length; j++) { const nr = rowOf(chapters[j]); if (nr >= 0) return nr; }
    return rows.length;
  };
  chapters.forEach((cid, k) => {
    if (seen.has(cid)) return;
    rows.splice(place(cid, k), 0, newRow(2, '', { link: cid }));
    seen.add(cid);
  });
  // something was dragged in the binder or on the corkboard (a chapter, or a whole part): the rows follow the binder
  const mv = moved.id || (!sync && arcs.length > 0);
  moved.id = null;
  if (mv) {
    for (let k = 0; k < chapters.length; k++) {
      const ri = rowOf(chapters[k]);
      if (k === 0) {
        const firstLinked = rows.findIndex(r => r.level === 2 && top.has(r.link));
        if (firstLinked >= 0 && firstLinked < ri) moveBlock(rows[ri].id, rows[firstLinked].id, 'before', true);
      } else {
        const pi = rowOf(chapters[k - 1]);
        if (ri < pi) moveBlock(rows[ri].id, rows[pi].id, 'after', true);
      }
    }
  }
  // a chapter moved in the outline under an arc or sub-arc that is a binder folder goes into that folder
  if (!mv) for (const id of om) intoFolders(rows, id, top);
  if (!mv && sync) for (const r of rows.filter(r => r.level === 2 && top.has(r.link))) { const F = actOfIndex(rows.indexOf(r))?.folder; if (F && !under(r.link, F)) intoFolders(rows, r.id, top); }
  applyOrder(rows.filter(r => r.level === 2 && top.has(r.link)).map(r => r.link));
  syncParts(rows);
}
const under = (id, F) => { for (let x = S.p.nodes[id]?.parent; x; x = S.p.nodes[x]?.parent) if (x === F) return true; return false; };
// put an arc's or sub-arc's folder where its row is: after whatever comes before it there, inside the same folder
function placeFolder(rows, r) {
  const nodes = S.p.nodes, F = r.folder, at = rows.indexOf(r);
  let P = nodes[F].parent;
  if (rankOf(r) === 1.5) {
    // a sub-arc moved to another arc goes into that arc's folder
    const arc = rows.slice(0, at).reverse().find(x => rankOf(x) === 1);
    if (arc?.folder && nodes[arc.folder] && arc.folder !== F && !under(arc.folder, F)) P = arc.folder;
  }
  const inP = x => { let id = x.level === 1 ? x.folder : x.level === 2 ? x.link : ''; while (id && nodes[id] && nodes[id].parent !== P) id = nodes[id].parent; return id && nodes[id] && id !== F ? id : ''; };
  const before = rows.slice(0, at).map(inP).filter(Boolean).pop() || '', known = new Set(rows.map(inP).filter(Boolean));
  const kids = nodes[P].children, now = kids.indexOf(F);
  if (now >= 0 && (kids.slice(0, now).filter(x => known.has(x)).pop() || '') === before) return; // already there
  const from = nodes[nodes[F].parent].children;
  from.splice(from.indexOf(F), 1);
  const first = kids.findIndex(x => known.has(x));
  kids.splice(before ? kids.indexOf(before) + 1 : Math.max(0, first), 0, F);
  nodes[F].parent = P;
}
function intoFolders(rows, rowId, top) {
  const nodes = S.p.nodes, i = rows.findIndex(r => r.id === rowId);
  if (i < 0) return;
  const block = rows.slice(i, subtreeEnd(i, rows)).filter(r => r.level === 2 && top.has(r.link));
  for (const r of block) {
    const j = rows.indexOf(r);
    let arc = null;
    for (let k = j; k >= 0; k--) if (rows[k].level === 1) { arc = rows[k]; break; }
    const F = arc?.folder;
    const ch = r.link, n = nodes[ch];
    if (!F || !nodes[F] || !n || n.parent === F) continue;
    // after the chapter before it, if that one is in the same folder; otherwise at the folder's start
    let at = 0;
    for (let k = j - 1; k >= 0 && rows[k] !== arc; k--) {
      const q = rows[k];
      if (q.level !== 2 || !top.has(q.link)) continue;
      let x = q.link;
      while (x && nodes[x] && nodes[x].parent !== F) x = nodes[x].parent;
      if (x && nodes[x]) { at = nodes[F].children.indexOf(x) + 1; break; }
    }
    const from = nodes[n.parent].children;
    from.splice(from.indexOf(ch), 1);
    if (n.parent === F) at = Math.min(at, nodes[F].children.length);
    nodes[F].children.splice(at, 0, ch);
    n.parent = F;
  }
}
// Folders labelled Arc or Sub-arc in the binder have a row of their own in the outline, placed just before their first chapter.
function syncParts(rows) {
  const nodes = S.p.nodes;
  const tagged = id => nodes[id] && (nodes[id].tier === 'arc' || nodes[id].tier === 'subarc') && isPartFolder(id);
  const byFolder = new Map();
  for (const r of rows) if (r.level === 1 && r.folder) { if (tagged(r.folder) && !byFolder.has(r.folder)) byFolder.set(r.folder, r); else r.folder = ''; }
  const rest = rows.filter(r => !(r.level === 1 && r.folder));
  const out = [], emitted = new Set();
  const mk = id => {
    let r = byFolder.get(id);
    if (!r) {
      const ups = partsAbove(id + '').concat(id).map(x => nodes[x].title).join(' › ');
      r = rest.find(x => x.level === 1 && !x.folder && !emitted.has(x) && [nodes[id].title, ups].some(t => x.text.trim().toLowerCase() === t.trim().toLowerCase()));
      if (r) rest.splice(rest.indexOf(r), 1); else r = newRow(1, '');
      r.folder = id;
    }
    r.text = nodes[id].title;
    r.tier = nodes[id].tier === 'subarc' ? 'sub' : '';
    return r;
  };
  for (const r of rest) {
    if (r.level === 2 && r.link && nodes[r.link]) {
      for (const f of partsAbove(r.link)) if (tagged(f) && !emitted.has(f)) {
        emitted.add(f);
        const row = mk(f), was = rows.indexOf(row);
        // chapters planned at the start of this arc, not written yet, stay under it
        let at = out.length;
        while (was >= 0 && at > 0 && out[at - 1].level > 1 && !(out[at - 1].level === 2 && out[at - 1].link) && rows.indexOf(out[at - 1]) > was) at--;
        out.splice(at, 0, row);
      }
    }
    out.push(r);
  }
  // a labelled folder with no chapters yet goes where it sits in the binder: after whatever comes before it there
  const order = [];
  const walk = id => { for (const c of nodes[id]?.children || []) { if (tagged(c)) { order.push(c); walk(c); } else if (isPartFolder(c)) walk(c); else order.push(c); } };
  walk('manuscript');
  for (const f of order) {
    if (!tagged(f) || emitted.has(f)) continue;
    emitted.add(f);
    const r = mk(f);
    let at = out.length;
    for (let k = order.indexOf(f) - 1; k >= 0; k--) {
      const prev = order[k];
      const pi = out.findIndex(x => (x.level === 1 && x.folder === prev) || (x.level === 2 && x.link === prev));
      if (pi < 0) continue;
      at = out[pi].level === 1 ? pi + 1 : subtreeEnd(pi, out);
      break;
    }
    if (at === out.length) { const fi = out.findIndex(x => x.level <= 2 && (x.link || x.folder)); if (order.indexOf(f) === 0 && fi >= 0) at = fi; }
    out.splice(at, 0, r);
  }
  for (const [id] of byFolder) if (!emitted.has(id)) { emitted.add(id); out.push(mk(id)); }
  if (out.length === rows.length && out.every((r, i) => r === rows[i])) return;
  rows.splice(0, rows.length, ...out);
}
// an alternate version whose beat is gone becomes an ordinary scene again
function cleanAlts() {
  const p = S.p;
  if (!p) return;
  const live = new Set();
  for (const r of p.rows || []) if (r.alts) { r.alts = r.alts.filter(id => p.nodes[id] && p.nodes[id].alt === r.id); for (const id of r.alts) live.add(id); }
  for (const n of Object.values(p.nodes)) if (n.alt && !live.has(n.id)) delete n.alt;
}
// put the chapters in the binder in the outline's order. In a book with parts (arcs, sections), a chapter moved in the
// outline lands in the part of the chapter it now follows.
function applyOrder(order) {
  const nodes = S.p.nodes;
  let cur = chaptersIn();
  if (cur.length === order.length && cur.every((c, i) => c === order[i])) return;
  if (cur.every(c => nodes[c].parent === 'manuscript')) {
    const ms = nodes.manuscript, set = new Set(order);
    ms.children = [...order, ...ms.children.filter(c => !set.has(c))];
    return;
  }
  const place = (id, ref, after) => {
    const n = nodes[id], from = nodes[n.parent].children;
    from.splice(from.indexOf(id), 1);
    const par = nodes[ref].parent, kids = nodes[par].children;
    kids.splice(kids.indexOf(ref) + (after ? 1 : 0), 0, id);
    n.parent = par;
  };
  for (let k = 0; k < order.length; k++) {
    if (cur[k] === order[k]) continue;
    const c = order[k];
    if (k === 0) place(c, cur[0], false);
    else {
      // at the edge of a part, a chapter that already lives in the next part stays in it (at its start)
      const prev = order[k - 1], nxt = cur[k];
      if (nxt && nxt !== c && nodes[nxt].parent !== nodes[prev].parent && nodes[c].parent === nodes[nxt].parent) place(c, nxt, false);
      else place(c, prev, true);
    }
    cur = chaptersIn();
  }
}
export function moveChapterRow(chId, target, pos) {
  reconcile();
  const r = rowFor(chId);
  if (!r) return false;
  if (target && target.rowId) moveBlock(r.id, target.rowId, pos);
  else if (target && target.chapterId) { const t = rowFor(target.chapterId); if (!t) return false; moveBlock(r.id, t.id, pos); }
  else moveBlock(r.id, null);
  touch();
  return true;
}

// create the chapter (or scene) a planned row describes
export function startWriting(rowId) {
  const rows = R(), i = rows.findIndex(r => r.id === rowId);
  if (i < 0) return null;
  const r = rows[i];
  const name = r.text.trim().split(/\n/)[0].slice(0, 80);
  if (r.level === 2) {
    const n = rows.slice(0, i).filter(x => x.level === 2).length + 1;
    const ch = addNode('manuscript', 'folder', { title: name || `Chapter ${n}`, quiet: true });
    const sc = addNode(ch, 'doc', { title: 'Scene 1', quiet: true });
    r.link = ch;
    touch();
    return sc;
  }
  if (r.level === 3) {
    const par = parentRow(i);
    if (!par || par.level !== 2) return null;
    if (!written(par)) startWriting(par.id);
    const ch = par.link;
    const target = N(ch).type === 'folder' ? ch : N(ch).parent;
    const sc = addNode(target, 'doc', { title: name || undefined, quiet: true });
    r.link = sc;
    touch();
    return sc;
  }
  return null;
}

// one-time move from the earlier outline (parts + beats) to rows, without changing the manuscript's order
export function migrateOutline(p) {
  if (p.rows) return;
  const rows = [];
  const parts = p.outline || [], beats = p.beats || [];
  const known = new Set(parts.map(x => x.id));
  const top = chaptersIn(p);
  const under = id => { const out = []; const w = x => { const n = p.nodes[x]; if (!n) return; out.push(x); (n.children || []).forEach(w); }; w(id); return new Set(out); };
  const partOfCh = cid => {
    const scope = under(cid);
    const b = [...beats.filter(x => !known.has(x.part)), ...parts.flatMap(pt => beats.filter(x => x.part === pt.id))].find(x => known.has(x.part) && x.links.some(l => scope.has(l)));
    return b ? b.part : known.has(p.nodes[cid].part) ? p.nodes[cid].part : '';
  };
  let cur = -1;
  const openAct = k => { while (cur < k) { cur++; const pt = parts[cur]; rows.push({ id: pt.id, level: 1, text: pt.title, notes: pt.note || '', color: pt.color || '', link: '', done: false }); } };
  const placed = new Set();
  for (const cid of top) {
    const k = parts.findIndex(pt => pt.id === partOfCh(cid));
    if (k > cur) openAct(k);
    rows.push({ id: uid(), level: 2, text: '', notes: '', color: '', link: cid, done: false });
    const scope = under(cid);
    for (const b of beats) if (!placed.has(b) && b.links.some(l => scope.has(l))) {
      placed.add(b);
      const sceneLink = b.links.find(l => scope.has(l) && l !== cid && p.nodes[l]?.type === 'doc') || '';
      rows.push({ id: b.id, level: 3, text: b.text, notes: '', color: '', link: sceneLink, done: !!b.done });
    }
  }
  openAct(parts.length - 1);
  // beats that pointed at nothing become planned chapters in their part
  for (const b of beats) if (!placed.has(b) && b.text.trim()) {
    const k = parts.findIndex(pt => pt.id === b.part);
    const at = k < 0 ? 0 : (() => { const ai = rows.findIndex(r => r.id === parts[k].id); return subtreeEnd(ai, rows); })();
    rows.splice(at, 0, { id: b.id, level: 2, text: b.text, notes: '', color: '', link: '', done: !!b.done });
  }
  p.rows = rows;
}
on('project-loaded', p => { migrateOutline(p); });

export const linkLabel = id => {
  const n = N(id), ch = chapterOf(id);
  return !n ? '' : ch && ch !== id ? `${chapterName(ch)} / ${n.title}` : chapterName(id);
};

// ---------- compare two versions: paragraphs first, then words inside changed ones ----------
function lcs(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 6e6) return null;
  const w = m + 1, t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push(['same', a[i]]); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push(['del', a[i++]]);
    else out.push(['add', b[j++]]);
  }
  while (i < n) out.push(['del', a[i++]]);
  while (j < m) out.push(['add', b[j++]]);
  return out;
}
export function diffText(oldT, newT) {
  const paras = lcs(oldT.split('\n'), newT.split('\n'));
  if (!paras) return [['del', oldT], ['add', newT]];
  const out = [];
  for (let k = 0; k < paras.length;) {
    if (paras[k][0] === 'same') { out.push(['same', paras[k][1] + '\n']); k++; continue; }
    const del = [], add = [];
    while (k < paras.length && paras[k][0] !== 'same') { (paras[k][0] === 'del' ? del : add).push(paras[k][1]); k++; }
    const words = del.length && add.length ? lcs(del.join('\n').split(/(\s+)/), add.join('\n').split(/(\s+)/)) : null;
    if (words) { for (const [t, s] of words) { const last = out[out.length - 1]; if (last && last[0] === t) last[1] += s; else out.push([t, s]); } out.push(['same', '\n']); }
    else { if (del.length) out.push(['del', del.join('\n') + '\n']); if (add.length) out.push(['add', add.join('\n') + '\n']); }
  }
  return out;
}

// ---------- find and replace across the project ----------
export function findAll(q, { matchCase, whole, everywhere }) {
  if (!q) return { rx: null, hits: [], total: 0 };
  const rx = new RegExp((whole ? '(?<![\\p{L}\\p{N}])' : '') + esc(q) + (whole ? '(?![\\p{L}\\p{N}])' : ''), 'gu' + (matchCase ? '' : 'i'));
  const hits = [];
  let total = 0;
  for (const id of [...docsUnder('manuscript'), ...(everywhere ? docsUnder('notes') : [])]) {
    const t = S.texts[id] || '';
    const ms = [...t.matchAll(rx)];
    if (!ms.length) continue;
    total += ms.length;
    const at = ms[0].index, a = Math.max(0, at - 30);
    hits.push({ id, n: ms.length, from: at, to: at + ms[0][0].length, snip: (a ? '…' : '') + t.slice(a, at + ms[0][0].length + 50).replace(/\n/g, ' ') });
  }
  return { rx, hits, total };
}
export async function replaceAll(found, withText) {
  for (const h of found.hits) {
    const t = S.texts[h.id] || '';
    await addSnap(h.id, t, 'Before replace all');
    setText(h.id, t.replace(found.rx, () => withText), 'tool');
  }
}
structHooks.push(reconcile, cleanAlts, oneSynopsis);
