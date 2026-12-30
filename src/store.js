// App state, project model and everything that changes it. One project is open at a time.
import { db } from './db.js';
import { uid, countWords, dayKey, addDays, debounce, throttle, hash, setPicSource } from './util.js';

export const S = {
  images: {},
  ready: false, ver: 0,
  prefs: null, projects: [], p: null, texts: {},
  sel: null, view: 'edit', mode: 'write',
  ui: { binder: true, insp: true, focus: false, tab: 'info', dialog: null, modal: null, toasts: [], palette: false, summary: null },
  session: null, parked: null,
  sync: { linked: false, state: 'off', msg: '', last: 0, name: '' },
  bak: { name: '', last: 0 },
};

// ---------- change notification ----------
const subs = new Set();
let queued = false;
export function emit() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; S.ver++; subs.forEach(f => f()); });
}
export const emitSoon = throttle(emit, 250);
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
const bus = {};
export function on(ev, f) { (bus[ev] ||= new Set()).add(f); return () => bus[ev].delete(f); }
export function fire(ev, data) { bus[ev]?.forEach(f => f(data)); }

export function toast(msg, opts = {}) {
  const t = { id: uid(), msg, ...opts };
  S.ui.toasts = [...S.ui.toasts, t];
  emit();
  if (opts.ms !== 0) setTimeout(() => dismissToast(t.id), opts.ms || 4500);
  return t.id;
}
export function dismissToast(id) { S.ui.toasts = S.ui.toasts.filter(t => t.id !== id); emit(); }
export function ask(opts) { return new Promise(resolve => { S.ui.modal = { ...opts, resolve, id: uid() }; emit(); }); }
export function closeModal(val) { const m = S.ui.modal; S.ui.modal = null; emit(); m?.resolve(val); }
export function openDialog(name, props = {}) {
  S.ui.dialog = { name, ...props };
  if (name === 'settings') S.ui.toasts = S.ui.toasts.filter(t => !t.welcome); // the welcome message has done its job
  emit();
}
export function closeDialog() { S.ui.dialog = null; emit(); }
// a floating window moves into the right-hand side of the screen, beside whatever is open
export function dockPop() {
  const id = S.ui.pop;
  if (!id) return;
  S.ui.side = id === 'scratch' ? '@scratch' : id;
  S.ui.pop = null;
  if (S.view === 'markup') S.ui.focus = false;
  S.view = 'side';
  S.ui.half = 'main';
  if (innerWidth < 1700) S.ui.insp = false;
  if (innerWidth < 1100) S.ui.binder = false;
  emit();
}


// ---------- preferences (per device) ----------
const DEFAULT_PREFS = {
  theme: '', font: 'serif', size: 19, lh: 1.75, gap: 0.85, width: 680,
  typewriter: false, dim: false, smart: true, para: true, plain: false,
  ltUrl: 'https://api.languagetool.org/v2', ltLang: 'en-US', ltOk: false,
  lens: { filter: true, adverb: true, repeat: true, long: true, dialogue: false, mech: true },
  lensOn: false, wikiMarks: true, inkFinger: false, deviceId: '', last: '',
};
const savePrefsD = debounce(() => db.put('kv', S.prefs, 'prefs').catch(console.error), 300);
export function setPref(k, v) { S.prefs[k] = v; applyPrefs(); savePrefsD(); emit(); }
// themes that were taken out, and the kept one closest to each. '' (a new device) and the old "Match device" become the
// one that suits the device right now.
const OLD_THEMES = { sakura: 'paper', forest: 'matcha', espresso: 'sepia', noir: 'synth', ember: 'eclipse', library: 'eclipse' };
function tidyThemes(p) {
  if (!p.theme || p.theme === 'auto') p.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'ink' : 'paper';
  p.theme = OLD_THEMES[p.theme] || p.theme;
  for (const k of ['themeFav', 'themeAway']) if (p[k]) p[k] = [...new Set(p[k].filter(t => t !== 'auto').map(t => OLD_THEMES[t] || t))];
  if (p.themeAway) p.themeAway = p.themeAway.filter(t => t !== p.theme);
}
export function applyPrefs() {
  const r = document.documentElement, p = S.prefs, th = p.theme;
  r.dataset.theme = th;
  r.style.setProperty('--tw-shade', ((p.twShade ?? 55) / 100 * 0.8).toFixed(3));
  r.classList.toggle('caps', p.labels !== false);
  r.classList.toggle('still', p.themeMove === false);
  r.style.setProperty('--ed-size', p.size + 'px');
  r.style.setProperty('--ed-lh', p.lh);
  r.style.setProperty('--ed-gap', (p.gap ?? 0.85) + 'em');
  r.style.setProperty('--ed-width', p.fill ? '6000px' : p.width + 'px');
  r.style.setProperty('--ed-side', (p.side ?? 28) + 'px');
  // focus mode's own margins, line spacing and width (kept per device, so a phone can use more of its screen)
  r.style.setProperty('--fm-side', (p.fmSide ?? 28) + 'px');
  r.style.setProperty('--fm-lh', p.fmLh ?? p.lh);
  r.style.setProperty('--fm-width', (p.fmFill ? 6000 : p.fmWidth || (p.fill ? 6000 : p.width)) + 'px');
  r.style.setProperty('--ed-font', p.font === 'serif' ? 'var(--serif)' : p.font === 'mono' ? 'var(--mono)' : 'var(--sans)');
  const cu = p.custom || { bg: '#1b1026', ink: '#f1e8ff', acc: '#ff5fa2' };
  for (const k of ['bg', 'ink', 'acc']) r.style.setProperty('--u-' + k, cu[k]);
  if (th === 'custom') { const h = cu.bg.replace('#', ''); const lum = (parseInt(h.slice(0, 2), 16) * 299 + parseInt(h.slice(2, 4), 16) * 587 + parseInt(h.slice(4, 6), 16) * 114) / 1000; r.style.colorScheme = lum < 128 ? 'dark' : 'light'; } else r.style.colorScheme = '';
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = getComputedStyle(r).getPropertyValue('--side').trim() || '#fff';
}

// ---------- project defaults ----------
// Statuses say how finished a scene is, in order; labels say what kind of scene it is. No name is in both.
const CLEAN_STATUSES = [
  { name: 'To do', color: '#8b94a8' }, { name: 'Outlined', color: '#a8916b' }, { name: 'First draft', color: '#c98a2b' },
  { name: 'Needs revision', color: '#cf5a45' }, { name: 'Revised', color: '#3d7bd9' }, { name: 'Edited', color: '#2a9bb0' },
  { name: 'Final', color: '#2f9e6e' }, { name: 'Posted', color: '#7b5bd6' },
];
const CLEAN_LABELS = [
  { name: 'Plot turn', color: '#cf5a45' }, { name: 'Fight', color: '#c98a2b' }, { name: 'Training', color: '#3d7bd9' },
  { name: 'Character', color: '#d4699b' }, { name: 'Downtime', color: '#2f9e6e' }, { name: 'Lore', color: '#7b5bd6' }, { name: 'Mystery', color: '#5b6b7f' },
];
// older names, and labels that were really statuses, and where each goes
const STATUS_MAP = { 'to do': 'To do', todo: 'To do', bones: 'Outlined', outline: 'Outlined', outlined: 'Outlined', 'in progress': 'First draft', draft: 'First draft', 'first draft': 'First draft',
  'needs revision': 'Needs revision', 'draft 2': 'Revised', 'second draft': 'Revised', 'revised draft': 'Revised', revised: 'Revised', edited: 'Edited', '1 pass edited': 'Edited',
  polished: 'Final', final: 'Final', 'final draft': 'Final', done: 'Final', posted: 'Posted' };
const LABEL_AS_STATUS = new Set(['edited', '1 pass edited', 'bones', 'polished', 'first draft', 'draft 2', 'revised draft']);
// Puts a project on the clean lists: every scene keeps its meaning, a label that was really a status becomes the
// status (unless the scene's status is already further along), and any name the lists do not know is kept at the end.
export function cleanLists(p) {
  const s = p.settings, before = { statuses: s.statuses, labels: s.labels, launch: s.launch.status, nodes: {} };
  const rank = name => CLEAN_STATUSES.findIndex(x => x.name === name);
  const stat = CLEAN_STATUSES.map(x => ({ ...x })), lab = CLEAN_LABELS.map(x => ({ ...x }));
  const keep = (list, name, from) => { if (name && !list.some(x => x.name.toLowerCase() === name.toLowerCase())) list.push({ name, color: from.find(x => x.name === name)?.color || '#8b94a8' }); };
  for (const n of Object.values(p.nodes)) {
    if (!n.status && !n.label) continue;
    before.nodes[n.id] = { status: n.status, label: n.label };
    let st = n.status ? STATUS_MAP[n.status.trim().toLowerCase()] || n.status : '';
    let lb = n.label || '';
    if (lb && LABEL_AS_STATUS.has(lb.trim().toLowerCase())) {
      const as = STATUS_MAP[lb.trim().toLowerCase()];
      if (as && (!st || rank(as) > rank(st))) st = as;
      lb = '';
    }
    lb = lb ? CLEAN_LABELS.find(x => x.name.toLowerCase() === lb.trim().toLowerCase())?.name || lb : '';
    keep(stat, st, s.statuses);
    keep(lab, lb, s.labels);
    n.status = st;
    n.label = lb;
  }
  s.statuses = stat;
  s.labels = lab;
  s.launch.status = STATUS_MAP[(s.launch.status || '').toLowerCase()] || s.launch.status || 'Final';
  return before;
}
export function uncleanLists(p, before) {
  const s = p.settings;
  s.statuses = before.statuses; s.labels = before.labels; s.launch.status = before.launch;
  for (const [id, v] of Object.entries(before.nodes)) if (p.nodes[id]) Object.assign(p.nodes[id], v);
}

const DEFAULT_SETTINGS = () => ({
  dailyGoal: 1000, dailyEdit: 60, chapterTarget: 2000,
  statuses: CLEAN_STATUSES.map(s => ({ ...s })),
  labels: CLEAN_LABELS.map(s => ({ ...s })),
  tags: ['Pacing', 'Tension', 'White room', 'Typo', 'Cut', 'Expand', 'Check'],
  launch: { target: 25, status: 'Final' },
  sched: { start: '', daily: 14, days: [1, 3, 5], ahead: 0 },
  compile: { heading: 'title', sep: '* * *', sceneTitles: false, keepMarks: false, format: 'md', manuscript: true },
});
const folder = (id, title, t) => ({ id, type: 'folder', title, children: [], parent: null, created: t, mod: t });

function blankProject(name) {
  const t = Date.now();
  return {
    id: uid(), name, author: '', created: t, mod: t, structMod: t,
    nodes: { manuscript: folder('manuscript', 'Manuscript', t), notes: folder('notes', 'Notes', t), trash: folder('trash', 'Trash', t) },
    settings: DEFAULT_SETTINGS(),
    pass: { name: 'Edit pass 1', started: t, scenes: {} },
    sessions: [], scratch: '', outline: [], beats: [],
    local: { open: { manuscript: true, notes: true }, sel: '', sync: { files: {}, stamp: '', structAt: 0, last: 0, backup: '', ink: {} } },
  };
}
function migrate(p) {
  const d = DEFAULT_SETTINGS();
  p.settings = { ...d, ...p.settings };
  for (const k of ['launch', 'sched', 'compile']) p.settings[k] = { ...d[k], ...(p.settings[k] || {}) };
  if (!Array.isArray(p.settings.goals) || !p.settings.goals.length) p.settings.goals = [{ id: 'launch', kind: 'ready', target: p.settings.launch.target || 25 }];
  p.pass ||= { name: 'Edit pass 1', started: Date.now(), scenes: {} };
  p.sessions ||= [];
  p.scratch ||= '';
  p.outline ||= [];
  p.beats ||= [];
  if (p.followOutline === undefined) p.followOutline = true;
  p.local ||= {};
  p.local.open ||= { manuscript: true, notes: true };
  p.local.sync = { files: {}, stamp: '', structAt: 0, last: 0, backup: '', ink: {}, ...(p.local.sync || {}) };
  normalizeTree(p.nodes);
  return p;
}

// children arrays are the truth for order; parents are derived. Orphans go to Trash, never away.
export function normalizeTree(nodes) {
  const t = Date.now();
  for (const [id, title] of [['manuscript', 'Manuscript'], ['notes', 'Notes'], ['trash', 'Trash']]) nodes[id] ||= folder(id, title, t);
  const seen = new Set(['manuscript', 'notes', 'trash']);
  const visit = id => {
    const n = nodes[id];
    if (n.type !== 'folder') return;
    n.children = (n.children || []).filter(c => nodes[c] && !seen.has(c) && (seen.add(c), true));
    for (const c of n.children) { nodes[c].parent = id; visit(c); }
  };
  for (const r of ['manuscript', 'notes', 'trash']) { nodes[r].parent = null; nodes[r].type = 'folder'; visit(r); }
  for (const id of Object.keys(nodes)) {
    if (seen.has(id)) continue;
    seen.add(id);
    nodes.trash.children.push(id);
    nodes[id].parent = 'trash';
    visit(id);
  }
}

const GUIDE = `# Welcome to Blot

This note lives in Notes, so it never counts toward your manuscript. Delete it whenever you like.

**Getting around.** Tap a scene in the binder to write. Press and hold a row, then drag, to move it (with a mouse, just drag). Tap a chapter folder to see its index cards.

**Marking things up.** Select some text and tap the highlighter, or tap the note button to pin a comment to it. Everything you mark collects in the Marks tab on the right, where you can step through the list and clear each one as you fix it.

**Writing and editing.** Blot counts your words while you write. Switch to Editing at the top when you start revising: it times the session and tracks how far through the draft you got.

**Your files.** Open Settings and choose a project folder. Blot then keeps every scene there as a plain Markdown file that Obsidian can read and Syncthing can sync, and saves a dated backup each day you write.`;

async function persistNew(p, texts) {
  await db.put('projects', p);
  await db.putMany('texts', Object.entries(texts).map(([nid, text]) => ({ k: p.id + '/' + nid, pid: p.id, nid, text })));
  S.projects = [{ id: p.id, name: p.name, mod: p.mod }, ...S.projects.filter(x => x.id !== p.id)];
}

export async function createProject(name, sample = true) {
  const p = blankProject(name || 'Untitled novel');
  const texts = {};
  const add = (parent, type, title, text) => {
    const id = uid(), t = Date.now();
    const n = { id, type, title, parent, created: t, mod: t, synopsis: '', status: '', label: '', pov: '', notes: '', include: true };
    if (type === 'folder') n.children = []; else { texts[id] = text || ''; n.wc = countWords(texts[id]); n.tmod = t; }
    p.nodes[id] = n;
    p.nodes[parent].children.push(id);
    p.local.open[parent] = true;
    return id;
  };
  if (sample) {
    const ch = add('manuscript', 'folder', 'Chapter 1');
    p.local.sel = add(ch, 'doc', 'Scene 1', '');
    add('notes', 'doc', 'Start here', GUIDE);
    add('notes', 'folder', 'Characters');
    add('notes', 'folder', 'World');
    add('notes', 'doc', 'Ideas', '');
  }
  await persistNew(p, texts);
  return p.id;
}

// a project rebuilt from a folder manifest or a backup
export async function adoptProject(manifest, texts = {}) {
  const p = blankProject(manifest.name);
  Object.assign(p, {
    id: manifest.id, name: manifest.name, author: manifest.author || '', created: manifest.created || Date.now(),
    nodes: manifest.nodes, settings: manifest.settings, pass: manifest.pass, scratch: manifest.scratch || '', outline: manifest.outline || [], beats: manifest.beats || [], rows: manifest.rows, plan: manifest.plan, followOutline: manifest.followOutline,
    sessions: manifest.sessions || [], structMod: manifest.structMod || Date.now(),
  });
  migrate(p);
  for (const n of Object.values(p.nodes)) if (n.type === 'doc') { const t = texts[n.id] ?? ''; texts[n.id] = t; n.wc = countWords(t); }
  await persistNew(p, texts);
  return p.id;
}

// ---------- startup, open, save ----------
export async function init() {
  const mark = m => { if (typeof window !== 'undefined') window.__stage = m; };
  mark('prefs');
  S.prefs = { ...DEFAULT_PREFS, ...((await db.get('kv', 'prefs')) || {}) };
  S.prefs.lens = { ...DEFAULT_PREFS.lens, ...(S.prefs.lens || {}) };
  if (!S.prefs.deviceId) { S.prefs.deviceId = uid(); savePrefsD(); }
  tidyThemes(S.prefs);
  savePrefsD();
  applyPrefs();
  mark('projects');
  const all = await db.all('projects');
  mark('open');
  S.projects = all.map(p => ({ id: p.id, name: p.name, mod: p.mod })).sort((a, b) => b.mod - a.mod);
  let id = S.projects.find(p => p.id === S.prefs.last)?.id || S.projects[0]?.id;
  if (!id) id = await createProject('Untitled novel');
  await openProject(id);
  S.ready = true;
  emit();
  navigator.storage?.persist?.().catch(() => {});
}

export async function openProject(id) {
  if (S.p) fire('hide'); // boxes still waiting to save put their text in this project, not the next one
  if (S.p) { if (S.session?.type === 'edit') parkEdit(); else endSession(); flush(); fire('project-close', S.p.id); }
  let p = await db.get('projects', id);
  if (!p) return false;
  const rescue = readRescue(p);
  if (rescue && rescue.p) p = rescue.p;
  migrate(p);
  const rows = await db.byIndex('texts', 'pid', id);
  const texts = {};
  for (const r of rows) texts[r.nid] = r.text;
  if (rescue) await applyRescue(p, rescue, texts);
  for (const n of Object.values(p.nodes)) if (n.type === 'doc' && texts[n.id] == null) texts[n.id] = '';
  // Until 2026.11.25 empty lines never showed or compiled, and scenes read back from a project folder carried one
  // between every paragraph. Empty lines now mean space you left on purpose, so the old ones are taken out once.
  if (!p.listsClean) {
    p.listsClean = true;
    const was = p.settings.statuses.map(x => x.name).join() + '|' + p.settings.labels.map(x => x.name).join();
    const before = cleanLists(p);
    if (was !== p.settings.statuses.map(x => x.name).join() + '|' + p.settings.labels.map(x => x.name).join())
      setTimeout(() => toast('Statuses and labels are now in order, with no overlap. Scenes keep their meaning: labels like Edited became statuses.', { ms: 15000, action: { label: 'Undo', fn: () => { uncleanLists(p, before); touch(); toast('Your old lists are back.'); } } }), 2500);
    await db.put('projects', p);
  }
  if (!p.blanksKept) {
    const st = p.local?.sync?.files || {}, fixed = [];
    for (const [nid, t] of Object.entries(texts)) {
      if (typeof t !== 'string' || !/\n[ \t]*\n/.test(t)) continue;
      const clean = t.replace(/([^\\\n])[ \t]*\n(?:[ \t]*\n)+/g, '$1\n');
      if (clean === t) continue;
      if (st[nid] && st[nid].b === hash(t)) st[nid].b = hash(clean); // the folder copy is not a change made here
      texts[nid] = clean;
      fixed.push(nid);
    }
    p.blanksKept = true;
    if (fixed.length) await db.putMany('texts', fixed.map(nid => ({ k: id + '/' + nid, pid: id, nid, text: texts[nid] })));
    await db.put('projects', p);
  }
  const images = (await db.get('kv', 'img:' + id)) || {};
  // pictures used to live inside the project file; they now have their own record, so saving stays quick
  let movedPics = false;
  for (const n of Object.values(p.nodes)) if (typeof n.image === 'string' && n.image.startsWith('data:')) { const v = Date.now(); images[n.id] = { v, d: n.image }; n.image = 'v' + v; movedPics = true; }
  if (movedPics) { await db.put('kv', images, 'img:' + id); await db.put('projects', p); }
  S.texts = texts;
  S.images = images;
  S.p = p;
  passWc.clear();
  fire('project-loaded', p);
  S.session = null;
  S.mode = 'write';
  // an editing session is paused, not ended, when Blot closes: Editing carries on with it next time
  S.parked = p.parked && p.parked.type === 'edit' ? p.parked : null;
  if (p.live) {
    if (p.live.type === 'edit' && !S.parked) { S.parked = { ...p.live, paused: true }; p.parked = S.parked; delete p.live; }
    else { S.session = p.live; endSession(); }
  }
  staleParked();
  S.sel = p.nodes[p.local.sel] ? p.local.sel : (docsUnder('manuscript')[0] || 'manuscript');
  S.view = 'edit';
  S.prefs.last = id;
  savePrefsD();
  emit();
  fire('project-open', id);
  return true;
}

// a project file that fails to save is tried again too (the tree of scenes lives in it)
let projWarned = 0;
const saveProj = debounce(() => {
  const p = S.p;
  if (!p) return;
  db.put('projects', p).catch(e => {
    if (S.p === p) setTimeout(() => { if (S.p === p) saveProj(); }, 10000);
    if (Date.now() - projWarned > 60000) { projWarned = Date.now(); toast('Could not save to this device: ' + e.message + '. Blot keeps trying.', { kind: 'err', ms: 15000 }); }
  });
}, 400);
const dirty = new Set();
// A save that fails (storage full, the browser busy) is tried again: the scenes stay marked as unsaved until one works.
let saveWarned = 0;
const saveTexts = debounce(() => {
  const p = S.p;
  if (!p) return;
  const ids = [...dirty].filter(id => p.nodes[id]);
  const rows = ids.map(id => ({ k: p.id + '/' + id, pid: p.id, nid: id, text: S.texts[id] ?? '' }));
  dirty.clear();
  dirtySince = 0;
  db.putMany('texts', rows).catch(e => {
    if (S.p === p) { for (const id of ids) dirty.add(id); setTimeout(() => saveTexts(), 10000); }
    if (Date.now() - saveWarned > 60000) { saveWarned = Date.now(); toast('Could not save to this device: ' + e.message + '. Blot keeps trying. Your text is still open here; a backup now keeps a copy safe.', { kind: 'err', ms: 15000 }); }
  });
}, 500);
export function flush() { saveTexts.flush(); saveProj.flush(); savePrefsD.flush(); }
export function saveSoon() { saveProj(); }

// ---------- the last moment before Blot closes ----------
// A browser cancels storage writes that are still running while a page closes, so a change made in the last moment
// before the window shut (or Blot reloaded) could be lost. As the page hides, anything not saved yet is also put in
// localStorage, which is written at once, and taken back the next time that project opens.
const RESCUE = 'blot-rescue';
function writeRescue() {
  try {
    const p = S.p;
    // (nothing unsaved: leave any copy alone; a page that closes fires this twice, and the first call may have made it)
    if (!p || (!dirty.size && !saveProj.pending())) return;
    const texts = {};
    for (const id of dirty) if (p.nodes[id]) texts[id] = S.texts[id] ?? '';
    localStorage.setItem(RESCUE, JSON.stringify({ pid: p.id, ts: Date.now(), p, texts }));
  } catch (e) { console.warn('Could not keep a rescue copy:', e); }
}
function readRescue(p) {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RESCUE) || 'null'); } catch {}
  if (!r || r.pid !== p.id) return null;
  // the device already has everything the rescue copy holds (or newer)
  if (!(r.ts > (p.mod || 0))) { try { localStorage.removeItem(RESCUE); } catch {} return null; }
  return { p: r.p && r.p.id === p.id && (r.p.mod || 0) >= (p.mod || 0) ? r.p : null, texts: r.texts || {} };
}
async function applyRescue(p, r, texts) {
  const rows = [];
  for (const [nid, t] of Object.entries(r.texts)) {
    const n = p.nodes[nid];
    if (!n || n.type !== 'doc' || typeof t !== 'string') continue;
    texts[nid] = t;
    n.wc = countWords(t);
    rows.push({ k: p.id + '/' + nid, pid: p.id, nid, text: t });
  }
  try {
    await db.putMany('texts', rows);
    await db.put('projects', p);
    localStorage.removeItem(RESCUE);
  } catch (e) { console.error(e); }
}
// before a reload Blot starts itself (a new version): keep a rescue copy, then save
export function saveForReload() { writeRescue(); flush(); }
let dirtySince = 0;

// struct = anything that belongs in the shared project file (tree, titles, settings, progress).
// 'light' = only the project file changed (progress, scratchpad), so no scene files need checking.
// things that must stay in step with the binder (the outline) register here and run on every structural change
export const structHooks = [() => markParts()];
export function touch(struct = true) {
  const p = S.p;
  p.mod = Date.now();
  if (struct) structHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  if (struct) { p.structMod = p.mod; fire(struct === 'light' ? 'light' : 'struct'); }
  const row = S.projects.find(x => x.id === p.id);
  if (row) { row.name = p.name; row.mod = p.mod; }
  saveProj();
  emit();
}

export async function renameProject(name) { S.p.name = name; touch(); }
export async function deleteProject(id) {
  if (S.p?.id === id) { endSession(); S.parked = null; saveTexts.cancel(); saveProj.cancel(); fire('project-close', id); S.p = null; }
  await db.del('projects', id);
  await db.delByIndex('texts', 'pid', id);
  await db.delByIndex('snaps', 'pid', id);
  await db.delByIndex('ink', 'pid', id);
  await db.del('kv', 'dir:' + id);
  await db.del('kv', 'img:' + id); // its wiki pictures
  await db.del('kv', 'base:' + id);
  await db.del('kv', 'base:' + id + ':common');
  S.projects = S.projects.filter(p => p.id !== id);
  if (!S.p) await openProject(S.projects[0]?.id || (await createProject('Untitled novel')));
  emit();
}

// ---------- tree helpers ----------
export const N = id => S.p?.nodes[id];
export function rootOf(id) {
  let n = N(id);
  while (n && n.parent) n = N(n.parent);
  return n ? n.id : null;
}
export function docsUnder(id, out = []) {
  const n = N(id);
  if (!n) return out;
  if (n.type === 'doc') { if (!n.alt) out.push(id); } // an alternate version of a scene is kept, but is not part of the book
  else if (n.children) for (const c of n.children) docsUnder(c, out);
  return out;
}
export function wcOf(id) {
  const n = N(id);
  if (!n) return 0;
  if (n.type === 'doc') return n.alt ? 0 : n.wc || 0;
  let s = 0;
  for (const c of n.children || []) s += wcOf(c);
  return s;
}
// ---------- chapters and parts ----------
// A part is a folder in the Manuscript that holds other folders: an arc, or a section of one.
// A chapter is a folder that holds scenes, or a scene sitting directly in the Manuscript or in a part.
const nodesOf = p => (p || S.p).nodes;
function inManuscript(id, nodes) { let n = nodes[id]; while (n && n.parent) { if (n.parent === 'manuscript') return true; n = nodes[n.parent]; } return false; }
// (A part stays a part while it is empty, say after its chapters were moved out, so it does not turn into a chapter.)
export function isPartFolder(id, p) {
  const nodes = nodesOf(p), n = nodes[id];
  if (!n || n.type !== 'folder' || id === 'manuscript' || !inManuscript(id, nodes)) return false;
  if (n.tier === 'arc' || n.tier === 'subarc') return true; // labelled by hand: an arc or a sub-arc
  if (n.tier === 'chapter') return false;
  return n.children.some(c => nodes[c]?.type === 'folder') || (!!n.part && !n.children.some(c => nodes[c]?.type === 'doc'));
}
function markParts() {
  const nodes = S.p?.nodes;
  if (!nodes) return;
  const walk = id => { for (const c of nodes[id]?.children || []) { const n = nodes[c]; if (n?.type !== 'folder') continue; if (n.children.some(k => nodes[k]?.type === 'folder')) n.part = true; walk(c); } };
  walk('manuscript');
}
// every chapter in reading order, however deep the parts go
export function chaptersIn(p, from = 'manuscript') {
  const nodes = nodesOf(p), out = [];
  const walk = id => {
    for (const c of nodes[id]?.children || []) {
      const n = nodes[c];
      if (!n || (n.type !== 'folder' && n.type !== 'doc') || n.alt) continue;
      if (isPartFolder(c, p)) walk(c); else out.push(c);
    }
  };
  walk(from);
  return out;
}
// ---------- wiki pictures ----------
export const imageOf = id => S.images?.[id]?.d || (typeof N(id)?.image === 'string' && N(id).image.startsWith('data:') ? N(id).image : '');
export async function setImage(id, dataURL) {
  const n = N(id), v = Date.now();
  if (!n) return;
  S.images[id] = { v, d: dataURL || '' };
  n.image = dataURL ? 'v' + v : '';
  await db.put('kv', S.images, 'img:' + S.p.id);
  fire('images');
  touch();
}
// ---------- pictures inside scenes ----------
// Kept with the project's other pictures (so the folder, backups and Quick Share carry them), under "pic:<id>", and
// written into the text as ![caption](blot:<id>). Big photos are scaled down to 1600 pixels across.
setPicSource(id => S.images?.['pic:' + id] || null);
export async function addPicture(file) {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a picture Blot can show.')); i.src = url; });
  let w = img.naturalWidth, h = img.naturalHeight, d = url;
  const scale = Math.min(1, 1600 / Math.max(w, h));
  if (scale < 1 || file.size > 600000) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    const g = c.getContext('2d');
    if (!/png|gif|webp/i.test(file.type)) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    d = /png|gif|webp/i.test(file.type) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
    if (d.length > url.length && scale === 1) d = url;
    w = c.width; h = c.height;
  }
  return putPicture(d, w, h);
}
// pictures that came in with an import, all saved at once
export async function putPictures(list) {
  if (!list.length) return;
  for (const q of list) S.images['pic:' + q.id] = { v: Date.now(), d: q.d, w: q.w, h: q.h };
  await db.put('kv', S.images, 'img:' + S.p.id);
  fire('images');
}
export async function putPicture(d, w, h) {
  const id = uid();
  S.images['pic:' + id] = { v: Date.now(), d, w, h };
  await db.put('kv', S.images, 'img:' + S.p.id);
  fire('images');
  touch(false);
  return id;
}

// a picture that arrived from the project folder or a backup
export async function takeImages(map, pid = S.p?.id) {
  if (!pid) return;
  if (pid === S.p?.id) { S.images = map; for (const [id, e] of Object.entries(map)) if (S.p.nodes[id]) S.p.nodes[id].image = e.d ? 'v' + e.v : ''; }
  await db.put('kv', map, 'img:' + pid);
  emit();
}
export function chapterOf(id) {
  const nodes = S.p.nodes;
  let n = nodes[id];
  if (!n || id === 'manuscript' || !inManuscript(id, nodes) || isPartFolder(id)) return null;
  while (n.parent !== 'manuscript' && !isPartFolder(n.parent)) n = nodes[n.parent];
  return n.id;
}
export const isChapter = id => { const n = N(id); return !!n && (n.type === 'folder' || n.type === 'doc') && chapterOf(id) === id; };
export function partsAbove(id) {
  const out = [];
  let n = N(id);
  while (n && n.parent && n.parent !== 'manuscript') { if (isPartFolder(n.parent)) out.unshift(n.parent); n = N(n.parent); }
  return out;
}
export const hasParts = () => S.p.nodes.manuscript.children.some(c => isPartFolder(c));
// a chapter called just "4" reads as "Chapter 4"
export const chapterName = id => { const n = N(id); if (!n) return ''; const t = (n.title || '').trim(); return /^\d+$/.test(t) ? 'Chapter ' + t : t; };
export function pathTitles(id) {
  const out = [];
  let n = N(id);
  while (n) { out.unshift(n.title); n = N(n.parent); }
  return out;
}
export const isRoot = id => id === 'manuscript' || id === 'notes' || id === 'trash';
export function isInside(id, anc) {
  let n = N(id);
  while (n) { if (n.id === anc) return true; n = N(n.parent); }
  return false;
}
export function statusIndex(name) { return S.p.settings.statuses.findIndex(s => s.name === name); }
export function chapterStatus(id) {
  const docs = docsUnder(id);
  if (!docs.length) return -1;
  return Math.min(...docs.map(d => statusIndex(N(d).status)));
}

// ---------- tree changes ----------
export function addNode(parentId, type, props = {}, index) {
  const p = S.p, t = Date.now(), id = props.id || uid();
  const par = p.nodes[parentId];
  if (!par || par.type !== 'folder') return null;
  const n = {
    id, type, title: props.title || defaultTitle(parentId, type), parent: parentId,
    created: t, mod: t, synopsis: '', status: '', label: '', pov: '', notes: '', include: true, ...(props.meta || {}),
  };
  if (type === 'folder') n.children = [];
  else if (type === 'doc') { S.texts[id] = props.text || ''; n.wc = countWords(S.texts[id]); n.tmod = t; dirty.add(id); saveTexts(); }
  p.nodes[id] = n;
  if (index == null || index > par.children.length) par.children.push(id); else par.children.splice(index, 0, id);
  p.local.open[parentId] = true;
  if (!props.quiet) touch();
  return id;
}

function defaultTitle(parentId, type) {
  const n = N(parentId).children.map(N).filter(x => x && x.type === type).length + 1;
  if (type === 'folder') return parentId === 'manuscript' ? `Chapter ${n}` : 'New folder';
  return rootOf(parentId) === 'manuscript' ? `Scene ${n}` : 'Untitled note';
}
// add a sibling after the current selection, or a child when a folder is selected
export function addNear(type, title) {
  const sel = N(S.sel) || N('manuscript');
  let parent, index;
  if (rootOf(sel.id) === 'trash') { parent = 'manuscript'; }
  else if (sel.type === 'folder' && (type === 'doc' || isRoot(sel.id))) { parent = sel.id; }
  else if (sel.type === 'doc' && type === 'folder') { const ch = N(sel.parent); parent = isRoot(ch.id) ? ch.id : ch.parent; index = isRoot(ch.id) ? undefined : N(parent).children.indexOf(ch.id) + 1; }
  else { parent = sel.parent; index = N(parent).children.indexOf(sel.id) + 1; }
  if (!title) {
    const sibs = N(parent).children.map(N).filter(x => x.type === type).length;
    title = type === 'doc' ? (rootOf(parent) === 'manuscript' ? `Scene ${sibs + 1}` : 'Untitled note') : parent === 'manuscript' ? `Chapter ${sibs + 1}` : undefined;
  }
  const id = addNode(parent, type, { title }, index);
  select(id);
  return id;
}

export const moved = { id: null };
export function moveNode(id, parentId, index) {
  const n = N(id), np = N(parentId);
  if (!n || !np || np.type !== 'folder' || isRoot(id) || isInside(parentId, id)) return false;
  const op = N(n.parent);
  const oi = op.children.indexOf(id);
  op.children.splice(oi, 1);
  if (index == null) index = np.children.length;
  if (op === np && oi < index) index--;
  np.children.splice(Math.max(0, Math.min(index, np.children.length)), 0, id);
  if (parentId !== 'trash' && rootOf(parentId) !== 'trash') delete n.from;
  n.parent = parentId;
  n.mod = Date.now();
  S.p.local.open[parentId] = true;
  if (parentId === 'manuscript' || inManuscript(parentId, S.p.nodes)) moved.id = id;
  touch();
  return true;
}

// ---------- undo for moves in the binder ----------
// Before a move (or several), where each item sat is remembered; Undo puts every one back in its old place.
let lastMove = null;
export function rememberPlaces(ids) {
  lastMove = { pid: S.p.id, at: ids.filter(id => N(id) && !isRoot(id)).map(id => { const n = N(id); return { id, parent: n.parent, index: N(n.parent).children.indexOf(id), from: n.from }; }) };
}
export const canUndoMove = () => !!lastMove && lastMove.pid === S.p?.id;
export function undoMove() {
  if (!canUndoMove()) return false;
  const at = lastMove.at.filter(x => N(x.id) && N(x.parent));
  for (const x of at) { const n = N(x.id), cur = N(n.parent); cur.children.splice(cur.children.indexOf(x.id), 1); }
  for (const x of [...at].sort((a, b) => a.index - b.index)) {
    const n = N(x.id), np = N(x.parent);
    np.children.splice(Math.min(x.index, np.children.length), 0, x.id);
    n.parent = x.parent;
    if (x.from) n.from = x.from; else delete n.from;
    n.mod = Date.now();
    S.p.local.open[x.parent] = true;
  }
  lastMove = null;
  touch();
  return true;
}
// a toast after a binder move or trash, with Undo
export function movedToast(msg) { toast(msg, { ms: 8000, action: { label: 'Undo', fn: () => { if (undoMove()) toast('Moved back.'); } } }); }

export function trashNode(id) {
  const n = N(id);
  if (!n || isRoot(id)) return;
  if (rootOf(id) === 'trash') return purgeNode(id);
  const sib = N(n.parent).children;
  const i = sib.indexOf(id);
  const next = sib[i + 1] || sib[i - 1] || n.parent;
  const from = n.parent;
  moveNode(id, 'trash');
  n.from = from;
  if (S.sel === id || isInside(S.sel, id)) select(next);
}
export function restoreNode(id) {
  const n = N(id);
  const to = n.from && N(n.from) && rootOf(n.from) !== 'trash' ? n.from : 'manuscript';
  moveNode(id, to);
  select(id);
}
export function purgeNode(id) {
  const p = S.p, n = N(id);
  if (!n || isRoot(id)) return;
  const all = [];
  const walk = x => { all.push(x); (N(x).children || []).forEach(walk); };
  walk(id);
  const par = N(n.parent);
  par.children = par.children.filter(c => c !== id);
  for (const x of all) {
    const k = p.id + '/' + x;
    if (p.nodes[x].type === 'doc') { delete S.texts[x]; db.del('texts', k); db.delByIndex('snaps', 'doc', k); db.del('ink', k); }
    delete p.nodes[x];
    delete p.pass.scenes[x];
  }
  if (!N(S.sel)) select('trash');
  touch();
}
export function emptyTrash() { [...N('trash').children].forEach(purgeNode); }

export function duplicateNode(id) {
  const n = N(id);
  if (!n || n.type !== 'doc') return;
  const par = N(n.parent);
  const nid = addNode(n.parent, 'doc', { title: n.title + ' copy', text: S.texts[id], meta: { synopsis: n.synopsis, status: n.status, label: n.label, pov: n.pov, notes: n.notes, ...(n.spellIgnore?.length ? { spellIgnore: [...n.spellIgnore] } : {}) } }, par.children.indexOf(id) + 1);
  select(nid);
}

export function setMeta(id, patch) {
  const n = N(id);
  if (!n) return;
  Object.assign(n, patch);
  n.mod = Date.now();
  touch();
}
export function toggleOpen(id) { const o = S.p.local.open; o[id] = !o[id]; saveProj(); emit(); }
export function select(id) {
  if (!N(id)) return;
  S.sel = id;
  S.p.local.sel = id;
  let par = N(id).parent;
  while (par) { S.p.local.open[par] = true; par = N(par).parent; }
  saveProj();
  emit();
}

// ---------- text ----------
const snapAt = {};
export function setText(id, text, src = 'user') {
  const n = N(id);
  if (!n || n.type !== 'doc') return;
  const old = S.texts[id] ?? '';
  if (old === text) return;
  if (src !== 'sync') autoSnap(id, old);
  S.texts[id] = text;
  const wc = countWords(text), delta = wc - (n.wc || 0);
  n.wc = wc;
  n.tmod = Date.now();
  S.p.mod = n.tmod;
  dirty.add(id);
  saveTexts();
  saveProj();
  // saving waits for a pause in typing; without one, it still happens every few seconds
  if (!dirtySince) dirtySince = Date.now();
  else if (Date.now() - dirtySince > 3000) { saveTexts.flush(); saveProj.flush(); }
  if (src === 'user' && rootOf(id) === 'manuscript') act(delta, id);
  if (src !== 'sync') fire('text', id);
  if (src !== 'user') fire('text-external', id); // the open editor must show what a tool, restore or sync changed
  emitSoon();
}

function autoSnap(id, old) {
  if (!old || !old.trim()) return;
  const t = Date.now();
  if (t - (snapAt[id] || 0) < 2 * 3600e3) return;
  snapAt[id] = t;
  addSnap(id, old, 'Automatic');
}
export async function addSnap(id, text, reason, ts = Date.now()) {
  const p = S.p, doc = p.id + '/' + id;
  try {
    await db.put('snaps', { doc, pid: p.id, nid: id, ts, text, reason, wc: countWords(text) });
    const all = await db.byIndex('snaps', 'doc', doc);
    if (all.length > 40) {
      const autos = all.filter(s => s.reason === 'Automatic').sort((a, b) => a.ts - b.ts);
      for (const s of autos.slice(0, all.length - 40)) await db.del('snaps', s.id);
    }
    fire('snaps', id);
  } catch (e) { console.error(e); }
}
export const listSnaps = id => db.byIndex('snaps', 'doc', S.p.id + '/' + id).then(a => a.sort((x, y) => y.ts - x.ts));
export async function restoreSnap(snap) {
  await addSnap(snap.nid, S.texts[snap.nid] || '', 'Before restore');
  setText(snap.nid, snap.text, 'restore');
  fire('text-external', snap.nid);
}

// ---------- sessions: writing is tracked automatically, editing is a mode you switch on ----------
const IDLE = 120000;
function startSession(type) {
  const t = Date.now();
  S.session = { id: uid(), type, start: t, last: t, active: 0, added: 0, cut: 0, scenes: {}, cover: {}, notesAdded: 0, notesDone: 0, device: S.prefs.deviceId };
  return S.session;
}
export function act(delta = 0, id) {
  if (!S.p) return;
  const t = Date.now();
  let s = S.session;
  if (s && s.type === 'write' && t - s.last > 20 * 60000) { endSession(); s = null; }
  if (!s) {
    if (S.mode === 'edit') s = startSession('edit');
    else if (delta) s = startSession('write');
    else return;
  }
  const gap = t - s.last;
  if (gap < IDLE && !s.paused) s.active += gap;
  s.last = t;
  if (delta > 0) s.added += delta; else if (delta < 0) s.cut -= delta;
  if (id) s.scenes[id] = 1;
  S.p.live = s;
  saveProj();
}
export function sessionActive() {
  const s = S.session;
  if (!s) return 0;
  const gap = Date.now() - s.last;
  return Math.max(0, s.active + (gap < IDLE && !s.paused ? gap : 0) + othersSum(s, 'active'));
}

// ---------- one editing session on several devices ----------
// Each device counts only its own part of an editing session and leaves it in the project folder (_blot/timers/, see
// sync.js). The others add those parts to their own, so the timer and the stats show the whole session everywhere, and
// a session paused on one device can be carried on, or finished, on another. A finished session keeps the parts it was
// made of (by), one per device, so a part that arrives late replaces that device's older one and is never added twice.
const othersSum = (s, k) => Object.values(s.others || {}).reduce((n, x) => n + (x[k] || 0), 0);
const covered = s => { let n = 0; for (const [id, c] of Object.entries(s.cover || {})) { const t = S.texts[id]; if (t && c.b > c.a) n += countWords(t.slice(c.a, c.b)); } return n; };
const partOf = s => ({ sid: s.id, start: s.start, at: s.last, active: s.active, added: s.added, cut: s.cut, covered: covered(s), scenes: Object.keys(s.scenes).length, notesAdded: s.notesAdded, notesDone: s.notesDone });
const hasPart = s => s.active !== 0 || s.added + s.cut > 0;
// the totals of a finished session, from its parts (in a fixed order, so every device writes the same file)
export function sumParts(rec) {
  const by = {}, sum = k => Object.values(rec.by).reduce((n, x) => n + (x[k] || 0), 0);
  for (const d of Object.keys(rec.by).sort()) by[d] = rec.by[d];
  const all = Object.values(by), added = sum('added'), cut = sum('cut');
  return Object.assign(rec, { start: Math.min(...all.map(x => x.start)), end: Math.max(...all.map(x => x.at)), active: Math.max(0, sum('active')), added, cut, words: added - cut,
    scenes: Math.max(...all.map(x => x.scenes || 0)), device: Object.keys(by)[0], covered: sum('covered'), notesAdded: sum('notesAdded'), notesDone: sum('notesDone'), by });
}
const editRec = (id, by) => sumParts({ id, type: 'edit', start: 0, end: 0, active: 0, added: 0, cut: 0, words: 0, scenes: 0, device: '', covered: 0, notesAdded: 0, notesDone: 0, by });
const myEdit = () => (S.session?.type === 'edit' ? S.session : S.parked);
// what this device leaves for the others: its own part of the session in progress, or nothing
export function myShare() { const s = myEdit(); return s && hasPart(s) ? partOf(s) : null; }
// what the other devices left: { deviceId: their part }
export function takeShares(shares) {
  const p = S.p, me = S.prefs.deviceId, today = dayKey(), gone = new Set(p.sessionsGone || []);
  const before = JSON.stringify([myEdit()?.id, myEdit()?.others, p.sessions.length]);
  let saved = false;
  const recOf = (sid, dev) => p.sessions.find(r => r.type === 'edit' && (r.id === sid || r.by?.[dev]?.sid === sid));
  // a part of a session that is already finished goes into it, unless you changed that session's time yourself
  const add = (rec, dev, part) => { if (rec.by && !rec.mod && part.at > (rec.by[dev]?.at || 0)) { rec.by[dev] = part; sumParts(rec); saved = true; } };
  let cur = myEdit();
  if (cur) {
    const rec = recOf(cur.id, me), out = gone.has(cur.id);
    if (rec && hasPart(cur)) add(rec, me, partOf(cur));
    if (rec || out) { // finished or thrown away on another device: this one starts again from zero
      if (cur === S.parked) { S.parked = null; delete p.parked; cur = null; }
      else { const paused = cur.paused; cur = startSession('edit'); cur.paused = paused; p.live = cur; }
    }
  }
  const live = {};
  for (const [dev, x] of Object.entries(shares)) {
    if (!x || !x.sid || dev === me || gone.has(x.sid)) continue;
    const rec = recOf(x.sid, dev);
    if (rec) add(rec, dev, x);
    else if (dayKey(x.at) === today || (cur && cur.id === x.sid)) live[dev] = x;
    else { // left from an earlier day by a device that has not been opened since: it belongs in the stats of that day
      const same = p.sessions.find(r => r.id === x.sid);
      if (!same) { p.sessions.push(editRec(x.sid, { [dev]: x })); saved = true; }
    }
  }
  const list = Object.values(live).sort((a, b) => a.start - b.start || (a.sid < b.sid ? -1 : 1)), first = list[0];
  if (first && !cur) {
    cur = { id: first.sid, type: 'edit', start: first.start, last: first.at, active: 0, added: 0, cut: 0, scenes: {}, cover: {}, notesAdded: 0, notesDone: 0, device: me, paused: true };
    S.parked = p.parked = cur;
  } else if (first && (first.start < cur.start || (first.start === cur.start && first.sid < cur.id))) { cur.id = first.sid; cur.start = first.start; } // started on both: one session from here on
  if (cur) {
    cur.others = live;
    if (cur === S.parked) { if (!first && !hasPart(cur)) { S.parked = null; delete p.parked; } else if (first) cur.last = Math.max(cur.last, ...list.map(x => x.at)); }
  }
  if (saved) { p.sessions.sort((a, b) => a.start - b.start); p.mod = Date.now(); fire('sessions'); }
  if (saved || before !== JSON.stringify([myEdit()?.id, myEdit()?.others, p.sessions.length])) { saveProj(); emit(); }
}
export const parkedTime = () => (S.parked ? Math.max(0, S.parked.active + othersSum(S.parked, 'active')) : 0);
// set the whole session's time by hand
export function trimSession(ms) { const s = S.session || S.parked; if (!s) return; s.active = ms - othersSum(s, 'active'); s.last = Date.now(); saveProj(); fire('timer'); emit(); }
export function discardSession() {
  const s = S.session || S.parked, p = S.p;
  if (!s) return;
  if (s.type === 'edit') p.sessionsGone = [...(p.sessionsGone || []), s.id]; // so the other devices drop their part too
  if (s === S.parked) { S.parked = null; delete p.parked; } else { S.session = null; delete p.live; }
  saveProj();
  fire('sessions'); fire('timer');
  emit();
}
export function endSession() {
  const s = S.session, p = S.p;
  S.session = null;
  if (!s || !p) return null;
  delete p.live;
  const rec = {
    id: s.id, type: s.type, start: s.start, end: s.last, active: s.active, added: s.added, cut: s.cut,
    words: s.added - s.cut, scenes: Object.keys(s.scenes).length, device: s.device,
  };
  if (s.type === 'edit') {
    const by = { ...(s.others || {}) };
    if (hasPart(s) || !Object.keys(by).length) by[S.prefs.deviceId] = partOf(s);
    Object.assign(rec, editRec(s.id, by));
    fire('timer');
  }
  const keep = rec.type === 'write' ? s.added + s.cut > 0 : rec.active > 20000 || rec.added + rec.cut > 0;
  if (keep) { p.sessions.push(rec); p.mod = Date.now(); fire('sessions'); }
  saveProj();
  emit();
  return keep ? rec : null;
}
// ---------- an editing session waits, paused, while you switch to Writing ----------
function parkEdit() {
  const s = S.session;
  if (!s || s.type !== 'edit') return null;
  const t = Date.now(), gap = t - s.last;
  if (gap < IDLE && !s.paused) s.active += gap;
  s.last = t;
  s.paused = true;
  S.session = null;
  S.parked = s;
  if (S.p) { S.p.parked = s; delete S.p.live; saveProj(); }
  fire('timer');
  return s;
}
// a session left paused since an earlier day is put in the stats for that day, and the next one starts fresh
function staleParked() {
  const s = S.parked;
  if (!s || dayKey(s.last) === dayKey()) return;
  const live = S.session;
  S.session = s; S.parked = null; if (S.p) delete S.p.parked;
  endSession();
  S.session = live;
}
export const parkedSession = () => S.parked || null;
// end the editing session, running or paused, and show what it came to
export function finishEditing() {
  if (S.mode === 'edit') parkEdit();
  const s = S.parked;
  if (!s) { if (S.mode === 'edit') { S.mode = 'write'; emit(); } return null; }
  if (S.session) endSession();
  S.parked = null;
  if (S.p) delete S.p.parked;
  S.session = s;
  S.mode = 'write';
  const done = endSession();
  if (done) S.ui.summary = done;
  emit();
  return done;
}
export function togglePause() {
  const s = S.session;
  if (!s) return;
  if (!s.paused) act(0);
  s.paused = !s.paused;
  s.last = Date.now();
  fire('timer');
  emit();
}
export function setMode(mode) {
  if (S.mode === mode) return;
  if (mode === 'write') {
    // Writing pauses the editing timer instead of stopping it; Finish ends the session
    const s = parkEdit();
    if (S.session) endSession();
    S.mode = 'write';
    if (s && !S.prefs.parkTip) { S.prefs.parkTip = 1; savePrefsD(); toast('The editing timer is paused while you write. Switch back to Editing to carry on, or tap the tick next to the timer to finish the session.', { ms: 9000 }); }
    emit();
    return;
  }
  endSession();
  S.mode = 'edit';
  staleParked();
  if (S.parked) {
    const s = S.parked;
    S.parked = null;
    if (S.p) delete S.p.parked;
    s.paused = false;
    s.last = Date.now();
    S.session = s;
    S.p.live = s;
    saveProj();
  } else startSession('edit');
  act(0);
  emit();
}
export function noteEvent(kind) { const s = S.session; if (s) { if (kind === 'add') s.notesAdded++; else s.notesDone++; } }

export function dayStats() {
  const map = {};
  const add = s => {
    const d = (map[dayKey(s.start)] ||= { written: 0, writeMs: 0, editMs: 0, covered: 0, n: 0 });
    d.n++;
    if (s.type === 'write') { d.written += s.words; d.writeMs += s.active; }
    else { d.editMs += s.active; d.covered += s.covered || 0; }
  };
  S.p.sessions.forEach(add);
  const s = S.session;
  if (s) add({ ...s, words: s.added - s.cut, active: sessionActive() });
  if (S.parked) add({ ...S.parked, active: parkedTime() });
  return map;
}
// The day's goal: words written or minutes edited, whichever is further along. lead says which that is.
export function dayGoal(d = dayStats()[dayKey()]) {
  const words = Math.max(0, d?.written || 0), ms = d?.editMs || 0, goal = S.p.settings.dailyGoal || 0, goalMs = (S.p.settings.dailyEdit ?? 60) * 60000;
  const w = goal ? words / goal : 0, e = goalMs ? ms / goalMs : 0;
  const lead = w === e ? (goalMs && S.mode === 'edit' && !words ? 'edit' : 'words') : e > w ? 'edit' : 'words';
  return { words, ms, goal, goalMs, fill: Math.max(w, e), lead };
}
export function streak(map) {
  const ok = d => d && (d.written > 0 || d.editMs >= 5 * 60000);
  let k = dayKey(), n = 0;
  if (!ok(map[k])) k = addDays(k, -1);
  while (ok(map[k])) { n++; k = addDays(k, -1); }
  return n;
}

// ---------- edit pass: how far through the draft this round of editing has reached ----------
const passSave = throttle(() => { if (S.p) touch('light'); }, 4000);
function passEntry(id) { return (S.p.pass.scenes[id] ||= { pos: 0, done: false }); }
export function passTouch(id, pos) {
  if (S.mode !== 'edit' || !N(id) || rootOf(id) !== 'manuscript') return;
  const e = passEntry(id), s = S.session;
  if (s && !s.cover[id]) s.cover[id] = { a: e.pos, b: e.pos };
  if (pos > e.pos) { e.pos = pos; if (s) s.cover[id].b = pos; passSave(); emitSoon(); }
}
export function passDone(id, done) {
  const e = passEntry(id);
  const len = (S.texts[id] || '').length;
  if (done) { const s = S.session; if (s) { (s.cover[id] ||= { a: e.pos, b: e.pos }).b = len; } e.pos = len; }
  e.done = done;
  touch();
}
// Words before the point the pass reached in a scene. The status bar asks for this on every refresh, so each
// scene's count is kept until its text or that point changes: only the scene being edited is counted again.
const passWc = new Map();
function wordsBefore(id, pos) {
  const t = S.texts[id] || '', c = passWc.get(id);
  if (c && c.pos === pos && c.t === t) return c.n;
  const n = countWords(t.slice(0, pos));
  passWc.set(id, { t, pos, n });
  return n;
}
export function passProgress() {
  let total = 0, got = 0;
  for (const id of docsUnder('manuscript')) {
    const wc = N(id).wc || 0;
    total += wc;
    const e = S.p.pass.scenes[id];
    if (!e) continue;
    if (e.done) got += wc; else if (e.pos > 0) got += Math.min(wc, wordsBefore(id, e.pos));
  }
  return { total, got };
}
export function sceneProgress(id) {
  const e = S.p.pass.scenes[id];
  if (!e) return 0;
  if (e.done) return 1;
  const len = (S.texts[id] || '').length;
  return len ? Math.min(1, e.pos / len) : 0;
}
export function newPass(name) { S.p.pass = { name, started: Date.now(), scenes: {} }; touch(); }

// keep sessions alive while the person is reading or moving around, not only typing
const ping = throttle(() => { if (S.session) { act(0); emitSoon(); } }, 5000);
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove']) window.addEventListener(ev, ping, { passive: true, capture: true });
  // going to the background: text boxes still being typed in save first, then everything is written out
  const away = () => { fire('hide'); writeRescue(); flush(); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') away();
    // back again: the saves made while hidden have finished, so the rescue copy is not needed
    else setTimeout(() => { if (document.visibilityState === 'visible' && !dirty.size && !saveProj.pending()) { try { localStorage.removeItem(RESCUE); } catch {} } }, 2000);
  });
  window.addEventListener('pagehide', away);
}
