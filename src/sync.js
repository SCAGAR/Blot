// Project folder: every scene mirrored as a Markdown file so Obsidian can read it and
// Syncthing can carry it between devices. Rules: never destroy text. When two versions
// disagree, the newer one wins and the other is kept in the scene's History.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { db } from './db.js';
import { S, N, on, emit, fire, toast, rootOf, docsUnder, normalizeTree, addSnap, addNode, setText, adoptProject, openProject, select, saveSoon, flush, takeImages, structHooks, myShare, takeShares, sumParts } from './store.js';
import { mergeProject, covers, joinCounts } from './merge.js';
import { hash, parseFM, buildFM, safeName, dayKey, debounce, uid, saveBlob, countWords, softEnd, textToFile, fileToText } from './util.js';

export const fsOK = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
let root = null;
let chain = Promise.resolve();
// Folder work runs one job at a time. A job that stops making progress (a sync app holding files, online-only
// files) is given up on after a while with a message, and no new job starts while it may still be writing.
const stallErr = () => Object.assign(new Error('stalled'), { name: 'StallError' });
const run = fn => {
  const p = chain.then(() => {
    if (hung) throw stallErr();
    const mine = (job = { p: S.p, left: false });
    const w = Promise.resolve().then(fn).then(async v => { if (wrote && root && !mine.left) await writeMark(); return v; }).finally(() => { if (job === mine) job = null; });
    hung = w;
    const clear = () => { if (hung === w) hung = null; };
    w.then(clear, clear);
    return stallGuard(w);
  }).catch(e => { if (e?.name === 'LeftError') return undefined; if (e?.name === 'StallError') { fail(e); return undefined; } throw e; });
  chain = p.catch(() => {});
  return p;
};
// A folder job belongs to the project it started on. If you switch projects while it runs, it stops at its next step:
// from then on the open texts and the linked folder are another project's. Opening that project again finishes the job.
let job = null;
const still = base => { if (job && base === root && (job.left || S.p !== job.p)) throw Object.assign(new Error('project changed'), { name: 'LeftError' }); };
const setState = (state, msg = '') => { S.sync.state = state; S.sync.msg = msg; if (state !== 'busy') S.sync.done = 0; emit(); };
// every file read or written counts as progress; the badge shows the count, and a save that stops moving is stopped
let tick = 0, tickShown = 0, hung = null, lastKey = 0;
const step = () => { tick++; if (S.sync.state === 'busy' && tick - tickShown >= 20) { tickShown = tick; S.sync.done = (S.sync.done || 0) + 20; emit(); } };
const STALL_MS = 90000;
function stallGuard(work) {
  return new Promise((resolve, reject) => {
    let seen = tick, quiet = 0;
    const iv = setInterval(() => {
      if (tick !== seen) { seen = tick; quiet = 0; return; }
      quiet += window.__stallMs ? 500 : 15000;
      if (quiet >= (window.__stallMs || STALL_MS)) { clearInterval(iv); const e = new Error('stalled'); e.name = 'StallError'; reject(e); }
    }, window.__stallMs ? 500 : 15000);
    work.then(v => { clearInterval(iv); resolve(v); }, e => { clearInterval(iv); reject(e); });
  });
}

// ---------- file shapes ----------
export function fileFor(n, text) {
  return buildFM({ id: n.id, title: n.title, status: n.status, label: n.label, pov: n.pov, synopsis: n.synopsis, kind: n.kind, aliases: n.aliases, facts: n.facts && Object.keys(n.facts).length ? JSON.stringify(n.facts) : undefined, include: n.include === false ? false : undefined }) + textToFile(text) + '\n';
}
function parseFile(raw) {
  const { meta, body } = parseFM(raw);
  return { meta, body: fileToText(body.endsWith('\n') ? body.slice(0, -1) : body) };
}
const titleFromName = name => name.replace(/\.md$/i, '').replace(/^\d+[\s._-]+/, '').trim() || 'Untitled';

export function pathMap(p) {
  const paths = { manuscript: 'Manuscript', notes: 'Notes' }, dirs = new Set(['Manuscript', 'Notes']);
  const walk = (id, base) => {
    const kids = p.nodes[id].children, w = kids.length > 99 ? 3 : 2;
    kids.forEach((c, i) => {
      const cn = p.nodes[c], name = `${String(i + 1).padStart(w, '0')} ${safeName(cn.title)}`;
      if (cn.type === 'folder') { paths[c] = base + '/' + name; dirs.add(paths[c]); walk(c, paths[c]); }
      else if (cn.type === 'doc') paths[c] = base + '/' + name + '.md';
    });
  };
  walk('manuscript', 'Manuscript');
  walk('notes', 'Notes');
  return { paths, dirs };
}
export function manifestOf(p, stamp) {
  return {
    app: 'blot', v: 1, id: p.id, name: p.name, author: p.author, created: p.created, structMod: p.structMod,
    stamp, savedAt: Date.now(), device: S.prefs.deviceId, nodes: p.nodes, settings: p.settings, pass: p.pass, scratch: p.scratch, rows: p.rows, plan: p.plan, followOutline: p.followOutline, outline: p.outline, beats: p.beats,
  };
}

// ---------- file system helpers ----------
const split = path => { const i = path.lastIndexOf('/'); return [i < 0 ? '' : path.slice(0, i), path.slice(i + 1)]; };
async function dirAt(path, create, base = root) {
  still(base);
  let d = base;
  if (path) for (const part of path.split('/')) d = await d.getDirectoryHandle(part, { create });
  still(base);
  return d;
}
// A sync app (Syncthing, Dropbox) or Android itself can change a file in the moment between Blot looking at it and
// reading or writing it. The browser then refuses with errors like these. They pass, so Blot waits and tries again
// with fresh handles, and if one file still will not cooperate it is left for the next pass instead of stopping the rest.
const BUSY = new Set(['InvalidStateError', 'NotReadableError', 'NoModificationAllowedError', 'NotFoundError', 'AbortError', 'TypeMismatchError']);
export const isBusyError = e => e && BUSY.has(e.name);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function retry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fn(i); }
    catch (e) { if (i >= tries - 1 || !isBusyError(e)) throw e; await sleep(250 * 2 ** i); }
  }
}
let skipped = [];
// run one file's step; a file that stays busy is noted and skipped this time round
async function gently(path, fn) {
  try { return await retry(fn); }
  catch (e) { if (!isBusyError(e)) throw e; console.warn('Skipped for now:', path, e); skipped.push(path); return undefined; }
}
// Each device leaves a small note, _blot/devices/<device>.json, whenever it changes anything in the folder. Another
// device reads only those few notes to learn whether anything new arrived, instead of opening every scene: on a phone,
// where opening a file is slow, a check with nothing new takes a moment instead of a minute.
let wrote = false;
const deviceId = (() => { try { let d = localStorage.getItem('blot-device'); if (!d) { d = uid(); localStorage.setItem('blot-device', d); } return d; } catch { return 'this-device'; } })();
const MARKS = '_blot/devices', TIMERS = '_blot/timers';
async function writeMark() {
  wrote = false;
  try { await writeAt(`${MARKS}/${deviceId}.json`, JSON.stringify({ at: Date.now(), device: deviceId })); } catch {}
  wrote = false;
}
// what the other devices' notes say now, and whether that differs from what this device last saw
async function readMarks() {
  const now = {};
  try {
    const dir = await dirAt(MARKS, false);
    for await (const [name, h] of dir.entries()) {
      if (h.kind !== 'file' || name === deviceId + '.json') continue;
      const f = await h.getFile();
      step();
      now[name] = f.lastModified + ':' + f.size;
    }
  } catch {}
  return now;
}
// The editing timer: each device keeps its own part of the session in progress in _blot/timers/<device>.json (see
// "one editing session on several devices" in store.js). These files are read on their own, without a full pass, and
// writing one leaves no device note, so a running timer never makes the other devices read the whole folder.
let timers = {};
async function syncTimers(p) {
  const me = S.prefs.deviceId, shares = {}, seen = {};
  let dir = null;
  try { dir = await dirAt(TIMERS, false); } catch (e) { if (e?.name === 'LeftError') throw e; }
  if (dir) try {
    for await (const [name, h] of dir.entries()) {
      if (h.kind !== 'file' || !/^[\w-]+\.json$/.test(name)) continue;
      const dev = name.slice(0, -5);
      if (dev === me) continue;
      let c = timers[dev];
      try {
        const f = await h.getFile(), key = f.lastModified + ':' + f.size;
        step();
        if (!c || c.key !== key) { const v = JSON.parse(await f.text()); c = { key, part: v && v.sid ? v : null }; }
      } catch (e) { if (e?.name === 'LeftError') throw e; } // being replaced right now: what it said last still counts
      if (c) { seen[dev] = c; if (c.part) shares[dev] = c.part; }
    }
  } catch (e) { if (e?.name === 'LeftError') throw e; for (const [d, c] of Object.entries(timers)) if (!seen[d]) { seen[d] = c; if (c.part) shares[d] = c.part; } }
  still(root);
  timers = seen;
  if (S.p !== p) return;
  takeShares(shares);
  const st = p.local.sync, mine = JSON.stringify(myShare() || {});
  if (mine === (st.timer ?? '{}')) return;
  await writeAt(`${TIMERS}/${me}.json`, mine);
  st.timer = mine;
  saveSoon();
}
const sameMarks = (a = {}, b = {}) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => a[k] === b[k]); };
async function writeAt(path, content, base = root) {
  const [dir, name] = split(path);
  still(base);
  if (base === root && !path.startsWith(MARKS) && !path.startsWith(TIMERS)) wrote = true;
  return retry(async () => {
    const fh = await (await dirAt(dir, true, base)).getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    try { still(base); await w.write(content); await w.close(); }
    catch (e) { try { await w.abort(); } catch {} throw e; }
    const f = await fh.getFile();
    step();
    return { mt: f.lastModified, size: f.size };
  });
}
async function fileAt(path, base = root) {
  try { const [dir, name] = split(path); const f = await retry(async () => (await (await dirAt(dir, false, base)).getFileHandle(name)).getFile()); step(); return f; } catch { return null; }
}
// a file's details and text, read together so they always belong to the same moment
async function readAt(path, first, base = root) {
  const [dir, name] = split(path);
  return retry(async i => {
    const fh = i === 0 && first ? first : await (await dirAt(dir, false, base)).getFileHandle(name);
    const file = await fh.getFile();
    step();
    still(base);
    return { file, text: async () => file.text() };
  });
}
// A file that is only there sometimes (wiki pictures, removed sessions). "Not found" is only worth waiting over if the
// file was there before (a sync app swapping it); otherwise every save would wait seconds for a file that never existed.
async function readMaybe(path, st) {
  const got = await gently(path, () => readTextAt(path, null, root, st.has?.[path] ? 4 : 1).catch(e => (e.name === 'NotFoundError' ? null : Promise.reject(e))));
  if (got) (st.has ||= {})[path] = 1; else if (got === null && st.has) delete st.has[path];
  return got;
}
async function readTextAt(path, first, base = root, tries = 4) {
  const [dir, name] = split(path);
  return retry(async i => {
    const fh = i === 0 && first ? first : await (await dirAt(dir, false, base)).getFileHandle(name);
    const file = await fh.getFile();
    const raw = await file.text();
    step();
    still(base);
    return { file, raw };
  }, tries);
}
async function removeAt(path) {
  still(root);
  wrote = true;
  try { const [dir, name] = split(path); await (await dirAt(dir, false)).removeEntry(name); } catch {}
}
async function removeIfEmpty(path) {
  try {
    const d = await dirAt(path, false);
    for await (const _ of d.keys()) return;
    await removeAt(path);
  } catch {}
}
async function walk(dir, base, files, dirs) {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.')) continue;
    const path = base + '/' + name;
    if (h.kind === 'directory') { dirs.push(path); await walk(h, path, files, dirs); }
    else if (/\.md$/i.test(name)) files.push({ path, name, h });
  }
}
async function permitted(interactive) {
  if (!root) return false;
  const opt = { mode: 'readwrite' };
  if (!root.queryPermission) return true;
  if ((await root.queryPermission(opt)) === 'granted') return true;
  if (interactive) return (await root.requestPermission(opt)) === 'granted';
  return false;
}

// ---------- taking in a newer project file written by another device ----------
function adopt(p, disk, st) {
  const old = p.nodes, nn = {};
  for (const [id, dn] of Object.entries(disk.nodes)) {
    const ln = old[id];
    nn[id] = { ...dn };
    if (dn.type === 'folder') nn[id].children = [...(dn.children || [])];
    else { nn[id].wc = ln ? ln.wc : dn.wc || 0; if (ln) nn[id].tmod = ln.tmod; if (!(id in S.texts)) S.texts[id] = ''; }
  }
  for (const [id, ln] of Object.entries(old)) {
    if (nn[id]) continue;
    nn[id] = ln;
    if (old[ln.parent] && !disk.nodes[ln.parent]) continue; // rides along inside a folder that only exists here
    const fresh = (ln.created || 0) > (st.last || 0);
    const par = !fresh ? 'trash' : nn[ln.parent]?.type === 'folder' ? ln.parent : 'manuscript';
    nn[par].children.push(id);
  }
  normalizeTree(nn);
  p.nodes = nn;
  Object.assign(p, { name: disk.name, author: disk.author || '', settings: { ...p.settings, ...disk.settings }, pass: disk.pass || p.pass, scratch: disk.scratch ?? p.scratch, outline: disk.outline || p.outline, beats: disk.beats || p.beats, rows: disk.rows || p.rows, plan: disk.plan || p.plan, followOutline: disk.followOutline ?? p.followOutline, structMod: disk.structMod });
  st.stamp = disk.stamp;
  st.structAt = p.structMod;
  const row = S.projects.find(x => x.id === p.id);
  if (row) row.name = p.name;
  if (!p.nodes[S.sel]) S.sel = 'manuscript';
  fire('adopted');
}

function folderFor(p, dirPath, index) {
  if (index.has(dirPath)) return index.get(dirPath);
  const [parentPath, name] = split(dirPath);
  const parent = parentPath ? folderFor(p, parentPath, index) : 'manuscript';
  const title = titleFromName(name);
  let id = p.nodes[parent].children.find(c => p.nodes[c].type === 'folder' && p.nodes[c].title === title && ![...index.values()].includes(c));
  if (!id) id = addNode(parent, 'folder', { title, quiet: true });
  index.set(dirPath, id);
  return id;
}

// ---------- the sync pass ----------
async function fullSync() {
  const p = S.p, st = p.local.sync;
  const changed = [];
  let conflicts = 0, pulled = 0, bump = false;

  // 1. project file
  const mfr = await gently('_blot/project.json', () => readTextAt('_blot/project.json').catch(e => (e.name === 'NotFoundError' ? null : Promise.reject(e))));
  const mf = mfr ? mfr.file : null;
  let disk = null;
  if (mfr) try { disk = JSON.parse(mfr.raw); } catch {}
  if (disk && disk.id && disk.id !== p.id) throw new Error(`That folder holds a different project (“${disk.name}”).`);
  let localWins = false;
  if (disk && disk.stamp !== st.stamp) {
    const localDirty = p.structMod > (st.structAt || 0);
    const builds = !disk.vv || !st.vv || covers(disk.vv, st.vv); // it already holds this device's last save
    const older = !!disk.vv && !!st.vv && !builds && covers(st.vv, disk.vv); // nothing in it is new here
    if (!localDirty && (builds || older)) { adopt(p, disk, st); pulled++; }
    else if (older) localWins = true;
    else {
      // both sides changed: put the two together, change by change, starting from the last copy they had in common
      const base = await baseFor(p, st, disk, builds);
      still(root);
      if (base || !builds) {
        const merged = mergeProject(base, manifestOf(p, ''), disk, p.structMod > (disk.savedAt || 0));
        adopt(p, merged, st);
        p.structMod = Math.max(Date.now(), (st.structAt || 0) + 1); // the combined file is news to the other device
        structHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } });
        pulled++;
      } else if ((disk.savedAt || 0) >= p.structMod) { adopt(p, disk, st); pulled++; }
      else localWins = true;
    }
    if (!localWins) await keepBase(p, st, disk.stamp, disk.vv, mfr.raw, true);
    st.vv = joinCounts(st.vv, disk.vv);
  } else if (disk && st.baseAt !== disk.stamp) await keepBase(p, st, disk.stamp, disk.vv, mfr.raw, disk.device !== S.prefs.deviceId);

  // 2. read what is on disk
  const files = [], dirsOnDisk = [];
  for (const r of ['Manuscript', 'Notes']) {
    // a folder that is not there yet is fine; a listing cut short is not (every scene in it would look deleted), so that pass is tried again
    try { await walk(await root.getDirectoryHandle(r), r, files, dirsOnDisk); } catch (e) { if (e.name !== 'NotFoundError') throw e; }
  }
  const byPath = {};
  for (const [id, e] of Object.entries(st.files)) byPath[e.path] = id;
  const dirIndex = new Map();
  for (const [id, path] of Object.entries(pathMap(p).paths)) if (p.nodes[id].type === 'folder') dirIndex.set(path, id);
  const seenPath = new Set(), seenId = new Set(), busyPaths = new Set();
  const strays = [];

  for (const f of files) {
    if (f.name.includes('.sync-conflict-')) { strays.push(f); continue; }
    const known = byPath[f.path];
    const peekd = await gently(f.path, () => readAt(f.path, f.h));
    if (!peekd) { busyPaths.add(f.path); if (known) { seenPath.add(f.path); seenId.add(known); } continue; } // busy: leave it exactly as it was until next time
    let { file } = peekd;
    if (known && p.nodes[known] && !seenId.has(known)) {
      const e = st.files[known];
      if (e.mt === file.lastModified && e.size === file.size) { seenPath.add(f.path); seenId.add(known); continue; }
    }
    const got = await gently(f.path, () => readTextAt(f.path, f.h));
    if (!got) { busyPaths.add(f.path); if (known) { seenPath.add(f.path); seenId.add(known); } continue; }
    file = got.file;
    const raw = got.raw;
    const { meta, body } = parseFile(raw);
    let id = null;
    if (meta.id && p.nodes[meta.id]?.type === 'doc') id = meta.id;
    else if (!meta.id && known && p.nodes[known]) id = known;
    if (id && seenId.has(id)) {
      if (body === (S.texts[id] ?? '')) { await removeAt(f.path); continue; } // leftover copy of a file we already have
      id = null;
    }
    if (id && rootOf(id) === 'trash') { if (body === (S.texts[id] ?? '')) await removeAt(f.path); continue; }
    const pick = {};
    for (const k of ['status', 'label', 'pov', 'synopsis', 'kind']) if (typeof meta[k] === 'string') pick[k] = meta[k];
    if (Array.isArray(meta.aliases)) pick.aliases = meta.aliases.map(String);
    if (typeof meta.facts === 'string') { try { const f = JSON.parse(meta.facts); if (f && typeof f === 'object') pick.facts = f; } catch {} }
    if (meta.include === false) pick.include = false;
    if (!id) {
      const parent = folderFor(p, split(f.path)[0], dirIndex);
      id = addNode(parent, 'doc', {
        id: meta.id && !p.nodes[meta.id] ? String(meta.id) : undefined,
        title: typeof meta.title === 'string' && meta.title ? meta.title : titleFromName(f.name), text: body, meta: pick, quiet: true,
      });
      pulled++;
      bump = true;
    } else {
      const local = S.texts[id] ?? '', e = st.files[id], n = p.nodes[id];
      if (body !== local) {
        const localChanged = e ? hash(local) !== e.b : local.trim() !== '';
        if (!localChanged) { setText(id, body, 'sync'); changed.push(id); pulled++; }
        else if (file.lastModified >= (n.tmod || 0)) { await addSnap(id, local, 'Conflict: this device’s version'); still(root); setText(id, body, 'sync'); changed.push(id); conflicts++; }
        else { await addSnap(id, body, 'Conflict: version from the folder'); conflicts++; }
      }
      if (e && hash(raw) !== e.c && (n.mod || 0) <= (st.last || 0)) {
        if (typeof meta.title === 'string' && meta.title) pick.title = meta.title;
        if (Object.keys(pick).some(k => JSON.stringify(n[k]) !== JSON.stringify(pick[k]))) { Object.assign(n, pick); bump = true; }
      }
    }
    seenPath.add(f.path);
    seenId.add(id);
    st.files[id] = { path: f.path, mt: file.lastModified, size: file.size, b: hash(body), c: hash(raw) };
  }
  // Syncthing's conflict copies: when a scene changed on two devices before they synced, Syncthing keeps one as the
  // file and renames the other "… .sync-conflict-<date>-<device>.md". Blot keeps the newer of the two as the scene,
  // puts the other in its History, and removes the copy, so nothing is lost and nothing sits unseen.
  const fixed = [];
  for (const f of strays) {
    const orig = f.path.replace(/\.sync-conflict-\d{8}-\d{6}(-[A-Z0-9]+)?/, '');
    const got = await gently(f.path, () => readTextAt(f.path, f.h));
    if (!got) continue;
    const { meta, body } = parseFile(got.raw);
    let id = meta.id && p.nodes[meta.id]?.type === 'doc' ? meta.id : byPath[orig];
    if (!id || !p.nodes[id]) { const e = Object.entries(st.files).find(([, v]) => v.path === orig); id = e && e[0]; }
    if (!id || !p.nodes[id] || rootOf(id) === 'trash') continue; // not a scene Blot knows: leave it for you to look at
    const local = S.texts[id] ?? '';
    if (body !== local) {
      const when = new Date(got.file.lastModified).toLocaleString();
      const mainAt = st.files[id]?.mt || p.nodes[id].tmod || 0;
      if (got.file.lastModified > mainAt) {
        await addSnap(id, local, 'Sync conflict: the other version');
        still(root);
        setText(id, body, 'sync');
        changed.push(id);
      } else await addSnap(id, body, `Sync conflict: version from another device (${when})`);
      fixed.push(id);
    }
    await removeAt(f.path);
  }
  // files that vanished get written again from our copy
  for (const [id, e] of Object.entries(st.files)) if (!seenId.has(id) || !seenPath.has(e.path)) delete st.files[id];
  if (bump) p.structMod = Date.now();

  // 3. write what changed here
  const { paths, dirs } = pathMap(p);
  const want = new Set(Object.values(paths));
  for (const id of [...docsUnder('manuscript'), ...docsUnder('notes')]) {
    const text = S.texts[id] ?? '', path = paths[id], content = fileFor(p.nodes[id], text), c = hash(content), e = st.files[id];
    if (e && e.path === path && e.c === c) continue;
    if (busyPaths.has(path)) { skipped.push(path); continue; } // not read this time, so not overwritten either
    const info = await gently(path, () => writeAt(path, content));
    if (!info) continue;
    if (e && e.path !== path && !want.has(e.path)) await removeAt(e.path);
    st.files[id] = { path, ...info, b: hash(text), c };
  }
  for (const d of dirs) await dirAt(d, true);
  for (const [id, e] of Object.entries(st.files)) {
    if (p.nodes[id] && rootOf(id) !== 'trash') continue;
    if (!want.has(e.path)) await removeAt(e.path);
    delete st.files[id];
  }
  for (const d of dirsOnDisk.sort((a, b) => b.length - a.length)) if (!dirs.has(d)) await removeIfEmpty(d);

  // trashed scenes keep their text in the folder too, so the trash is the same on every device
  st.trash ||= {};
  const trashIds = docsUnder('trash'), inTrash = new Set(trashIds), onDisk = new Set();
  try { for await (const k of (await dirAt('_blot/trash', false)).keys()) if (k.endsWith('.md')) onDisk.add(k.slice(0, -3)); } catch {}
  for (const id of trashIds) {
    let text = S.texts[id] ?? '';
    if (!text && onDisk.has(id)) {
      const got = await gently(`_blot/trash/${id}.md`, () => readTextAt(`_blot/trash/${id}.md`));
      if (got) { text = parseFile(got.raw).body; if (text) setText(id, text, 'sync'); }
      st.trash[id] = hash(text);
    } else if (text && (st.trash[id] !== hash(text) || !onDisk.has(id))) {
      if (await gently(`_blot/trash/${id}.md`, () => writeAt(`_blot/trash/${id}.md`, fileFor(p.nodes[id], text)))) st.trash[id] = hash(text);
    }
  }
  for (const id of onDisk) if (!inTrash.has(id)) { await removeAt(`_blot/trash/${id}.md`); delete st.trash[id]; }

  // 4. project file, sessions, ink
  if (!disk || localWins || p.structMod !== st.structAt) await writeManifest(p, st);
  else st.mfMt = mf.lastModified;
  await syncSessions(p);
  await syncTimers(p);
  await syncInk(p, st);
  await syncImages(p, st);

  // 5. one dated backup per day that had changes
  const today = dayKey();
  if (st.backup !== today && p.mod > (st.backupAt || 0)) {
    await writeAt(`_blot/backups/${safeName(p.name)} ${today}.zip`, await buildZip(p));
    st.backup = today;
    st.backupAt = Date.now();
    try { await pruneDaily(await dirAt('_blot/backups', false)); } catch {}
  }

  st.last = Date.now();
  st.fullAt = Date.now();
  st.marks = await readMarks();
  saveSoon();
  for (const id of changed) fire('text-external', id);
  if (conflicts) toast(`${conflicts} scene${conflicts > 1 ? 's' : ''} changed in two places. The newer version is open; the other is in History.`, { ms: 10000, kind: 'warn' });
  else if (pulled) toast('Updated from your project folder.');
  if (fixed.length) toast(`${fixed.length} scene${fixed.length > 1 ? 's were' : ' was'} edited on two devices before they synced. Blot kept the newer version${fixed.length > 1 ? 's' : ''}; the other is in History.`, { ms: 15000, kind: 'warn', action: { label: 'Show', fn: () => { select(fixed[0]); S.ui.insp = true; S.ui.tab = 'hist'; emit(); } } });
  emit();
}

async function syncInk(p, st) {
  st.ink ||= {};
  const rows = await db.byIndex('ink', 'pid', p.id);
  const local = Object.fromEntries(rows.map(r => [r.nid, r]));
  let dir = null;
  try { dir = await dirAt('_blot/ink', false); } catch {}
  if (dir) {
    for await (const [name, h] of dir.entries()) {
      if (!name.endsWith('.json')) continue;
      const nid = name.slice(0, -5), rec = st.ink[nid];
      const got = await gently('_blot/ink/' + name, async i => { const f = await (i === 0 ? h : await dir.getFileHandle(name)).getFile(); return { f, raw: rec && rec.mt === f.lastModified ? null : await f.text() }; });
      if (!got || got.raw === null) continue;
      const f = got.f;
      try {
        const d = JSON.parse(got.raw);
        if (d.mod > (local[nid]?.mod || 0)) {
          local[nid] = { k: p.id + '/' + nid, pid: p.id, nid, mod: d.mod, paras: d.paras };
          await db.put('ink', local[nid]);
          fire('ink-external', nid);
        }
        st.ink[nid] = { mt: f.lastModified, mod: d.mod };
      } catch {}
    }
  }
  for (const r of Object.values(local)) {
    if (r.mod > (st.ink[r.nid]?.mod ?? -1)) {
      const info = await gently(`_blot/ink/${r.nid}.json`, () => writeAt(`_blot/ink/${r.nid}.json`, JSON.stringify({ mod: r.mod, paras: r.paras })));
      if (info) st.ink[r.nid] = { mt: info.mt, mod: r.mod };
    }
  }
}

// wiki pictures: one file, written only when a picture changes; the newer picture wins per entry
async function syncImages(p, st) {
  const local = { ...(S.images || {}) };
  const got = await readMaybe('_blot/images.json', st);
  let changed = false;
  if (got && got.file.lastModified !== st.imgMt) {
    let disk = {};
    try { disk = JSON.parse(got.raw) || {}; } catch {}
    for (const [id, e] of Object.entries(disk)) if (e && (!local[id] || e.v > local[id].v)) { local[id] = e; changed = true; }
    st.imgMt = got.file.lastModified;
  }
  if (changed) await takeImages(local, p.id);
  const keep = {};
  // pictures in scenes travel too, as long as some scene still shows them
  const shown = new Set();
  for (const t of Object.values(S.texts)) if (t && t.includes('](blot:')) for (const m of t.matchAll(/\]\(blot:([\w-]+)\)/g)) shown.add('pic:' + m[1]);
  for (const [id, e] of Object.entries(local)) if (p.nodes[id] || shown.has(id)) keep[id] = e;
  const json = JSON.stringify(keep), h = hash(json);
  if (h !== st.imgHash && (Object.keys(keep).length || got)) {
    const info = await gently('_blot/images.json', () => writeAt('_blot/images.json', json));
    if (info) { st.imgHash = h; st.imgMt = info.mt; }
  } else if (!st.imgHash) st.imgHash = h;
}

// The copies a later merge starts from: "last" is the project file as this device last wrote or read it, "common" as it
// last came from another device. Kept beside the project on this device, not in the folder.
const baseKey = p => 'base:' + p.id;
async function keepBase(p, st, stamp, vv, raw, received) {
  try {
    const rec = { stamp, vv, raw };
    await db.put('kv', rec, baseKey(p));
    if (received) await db.put('kv', rec, baseKey(p) + ':common');
    st.baseAt = stamp;
  } catch (e) { console.warn('Could not keep a copy to merge from:', e); }
}
async function baseFor(p, st, disk, builds) {
  try {
    const rec = await db.get('kv', builds ? baseKey(p) : baseKey(p) + ':common');
    if (!rec || (builds ? rec.stamp !== st.stamp : !rec.vv || !covers(disk.vv, rec.vv))) return null;
    return JSON.parse(rec.raw);
  } catch { return null; }
}
async function writeManifest(p, st) {
  const me = S.prefs.deviceId;
  st.vv = { ...(st.vv || {}), [me]: (st.vv?.[me] || 0) + 1 };
  st.stamp = Date.now().toString(36) + '-' + S.prefs.deviceId.slice(0, 4);
  st.structAt = p.structMod;
  const raw = JSON.stringify({ ...manifestOf(p, st.stamp), vv: st.vv });
  st.mfMt = (await writeAt('_blot/project.json', raw)).mt;
  await keepBase(p, st, st.stamp, st.vv, raw, false);
}
// progress and scratchpad changes touch only the project file: no need to scan every scene
async function lightPush() {
  const p = S.p;
  if (!root || !p || !(await permitted(false))) return;
  const st = p.local.sync, mf = await fileAt('_blot/project.json');
  if (!mf || mf.lastModified !== st.mfMt) return fullSync(); // someone else wrote it: do the careful pass
  if (p.structMod !== st.structAt) { await writeManifest(p, st); saveSoon(); }
}

// ---------- quick save of the scenes just edited ----------
const pushQ = new Set();
async function quickPush() {
  const p = S.p;
  if (!root || !p || !(await permitted(false))) return;
  const st = p.local.sync, { paths } = pathMap(p);
  let full = false;
  for (const id of [...pushQ]) {
    pushQ.delete(id);
    const n = p.nodes[id], e = st.files[id];
    if (!n || rootOf(id) === 'trash') continue;
    if (!e || e.path !== paths[id]) { full = true; continue; }
    const cur = await fileAt(e.path);
    if (!cur || cur.lastModified !== e.mt) { full = true; continue; }
    const text = S.texts[id] ?? '', content = fileFor(n, text);
    if (e.c === hash(content)) continue; // a full save got there first: nothing new to write
    const info = await writeAt(e.path, content);
    st.files[id] = { path: e.path, ...info, b: hash(text), c: hash(content) };
  }
  saveSoon();
  if (full) await fullSync();
  S.sync.last = Date.now();
}
const pushSoon = debounce(() => run(() => quickPush().catch(e => { if (isBusyError(e)) tryAgainSoon(5000); else fail(e); })), 2500);
const structSoon = debounce(() => syncNow(false), 3000);
const lightSoon = debounce(() => run(() => lightPush().catch(fail)), 6000);
const timerSoon = debounce(() => run(async () => { if (root && S.p && await permitted(false)) await syncTimers(S.p); }).catch(e => { if (e?.name !== 'LeftError') console.warn(e); }), 1500);
const fail = e => {
  if (e?.name === 'LeftError') return;
  console.error(e);
  if (e?.name === 'StallError') return setState('err', 'Saving to the folder stopped moving for a minute and a half, so Blot stopped waiting. Your work is safe in Blot. This usually means a sync app is holding the files: in Dropbox, right-click the project folder and choose Make available offline, let Dropbox finish, then tap here to try again.');
  setState('err', isBusyError(e)
    ? 'Another app (usually a sync app such as Syncthing or Dropbox) was changing files in the folder while Blot saved. Your work is safe in Blot; it will try again in a minute, or tap Save and check for changes now.'
    : e.message || String(e));
};
let againT = 0;
const tryAgainSoon = ms => { clearTimeout(againT); againT = setTimeout(() => syncNow(false), ms); };

// The quick look: only the other devices' notes. A full pass only when one changed, when this device has unsaved
// structure, or every ten minutes (to catch edits from apps that leave no note, such as Obsidian).
function checkSoon() {
  return run(async () => {
    const p = S.p;
    if (!root || !p || !(await permitted(false).catch(() => false))) return;
    const st = p.local.sync;
    const marks = await readMarks();
    await syncTimers(p).catch(e => { if (!isBusyError(e)) throw e; });
    const stale = Date.now() - (st.fullAt || 0) > 10 * 60000;
    S.sync.last = Date.now();
    if (!stale && sameMarks(marks, st.marks) && p.structMod === st.structAt) return;
    quiet = true;
    tryAgainSoon(0);
  });
}
let quiet = false;
export function syncNow(interactive) {
  return run(async () => {
    if (!root || !S.p) return;
    if (!(await permitted(interactive).catch(() => false))) return setState('perm');
    S.sync.checking = quiet && !interactive;
    quiet = false;
    setState('busy');
    tickShown = tick;
    for (let attempt = 0; ; attempt++) {
      skipped = [];
      try {
        const t0 = Date.now();
        await fullSync();
        S.sync.last = Date.now();
        S.sync.took = S.sync.last - t0;
        if (skipped.length) {
          // a few files were busy: everything else is saved; pick those up shortly
          setState('ok', `${skipped.length} file${skipped.length > 1 ? 's were' : ' was'} busy in another app, so Blot will save ${skipped.length > 1 ? 'them' : 'it'} again shortly.`);
          tryAgainSoon(15000);
        } else setState('ok');
        return;
      } catch (e) {
        if (e.name === 'LeftError') return;
        if (isBusyError(e) && attempt < 2) { await sleep(1500 * (attempt + 1)); continue; }
        fail(e);
        if (isBusyError(e)) tryAgainSoon(60000);
        return;
      }
    }
  });
}

// ---------- linking ----------
async function setRoot(h) {
  root = h;
  await db.put('kv', h, 'dir:' + S.p.id);
  S.sync.linked = true;
  S.sync.name = h.name;
}
async function peek(h) {
  try { return JSON.parse(await (await fileAt('_blot/project.json', h)).text()); } catch { return null; }
}
export async function pickFolder() {
  try { return await window.showDirectoryPicker({ mode: 'readwrite', id: 'blot' }); }
  catch (e) { if (e.name !== 'AbortError') toast('Could not open that folder: ' + e.message, { kind: 'err' }); return null; }
}
// link the open project to a folder. Returns { other } when the folder already holds another Blot project.
export async function linkFolder(h) {
  const disk = await peek(h);
  if (disk && disk.id !== S.p.id) return { other: disk };
  if (!disk) S.p.local.sync = { files: {}, stamp: '', structAt: 0, last: 0, backup: '', ink: {} };
  await setRoot(h);
  await syncNow(true);
  return { ok: true };
}
// open the Blot project stored in a folder (second device, or after reinstalling)
export async function openFolderProject(h) {
  const disk = await peek(h);
  if (!disk) return false;
  if (!S.projects.some(x => x.id === disk.id)) await adoptProject(disk);
  await openProject(disk.id);
  await setRoot(h);
  await syncNow(true);
  return true;
}
export async function unlinkFolder() {
  if (S.p) await db.del('kv', 'dir:' + S.p.id);
  root = null;
  S.sync = { linked: false, state: 'off', msg: '', last: 0, name: '' };
  emit();
}

on('project-open', async id => {
  root = null;
  pushQ.clear();
  S.sync = { linked: false, state: 'off', msg: '', last: 0, name: '' };
  try {
    const h = await db.get('kv', 'dir:' + id);
    if (h && S.p?.id === id) { root = h; S.sync.linked = true; S.sync.name = h.name; emit(); syncNow(false); }
  } catch (e) { console.error(e); }
});
on('project-close', () => { if (job) job.left = true; root = null; pushQ.clear(); pushSoon.cancel(); structSoon.cancel(); lightSoon.cancel(); timerSoon.cancel(); timers = {}; });
on('text', id => { if (root) { pushQ.add(id); pushSoon(); } });
on('struct', () => { if (root) structSoon(); });
on('light', () => { if (root && !structSoon.pending()) lightSoon(); });
on('sessions', () => { if (root) structSoon(); });
on('timer', () => { if (root) timerSoon(); });
on('hide', () => { if (root && myShare()) { timerSoon(); timerSoon.flush(); } });
on('ink', () => { if (root) structSoon(); });
if (typeof document !== 'undefined') {
  // Browsers only let a page ask for folder access in response to a tap or key press,
  // so reconnect on the first one after launch instead of making the person hunt for a button.
  const reconnect = () => { if (root && S.sync.state === 'perm') syncNow(true); };
  window.addEventListener('pointerup', reconnect, true);
  window.addEventListener('keydown', reconnect, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && root && Date.now() - S.sync.last > 30000) checkSoon();
  });
  // While Blot is open, take the quick look for changes from other devices (Syncthing brings them in within seconds)
  // every 30 seconds, once you have stopped typing for a few seconds.
  setInterval(() => {
    if (!root || document.visibilityState !== 'visible' || S.sync.state === 'busy') return;
    const gap = 30000;
    if (Date.now() - S.sync.last < gap) return;
    if (Date.now() - (lastKey || 0) < 4000) return;
    checkSoon();
  }, 10000);
  window.addEventListener('keydown', () => { lastKey = Date.now(); }, true);
  window.addEventListener('input', () => { lastKey = Date.now(); }, true);
}

// ---------- backups ----------
// Writing and editing sessions: _blot/sessions.json holds them all, and _blot/sessions-gone.json the ids of the ones
// removed in Stats, so a removal on one device is not undone by the copy on another. An edited session carries a
// newer "mod", and the newer copy of a session wins. (An older Blot reads sessions.json as before and ignores the other.)
const readJson = async (path, st) => {
  const r = await readMaybe(path, st);
  if (!r) return { raw: null, v: null };
  try { return { raw: r.raw, v: JSON.parse(r.raw) }; } catch { return { raw: r.raw, v: null }; }
};
export function mergeSessions(local, disk, goneLocal, goneDisk) {
  const gone = new Set([...(goneLocal || []), ...(Array.isArray(goneDisk) ? goneDisk : [])]);
  const by = new Map();
  for (const s of local) if (s && s.id) by.set(s.id, s);
  let changed = false;
  for (const s of Array.isArray(disk) ? disk : []) {
    if (!s || !s.id || gone.has(s.id)) continue;
    const l = by.get(s.id);
    if (!l) { by.set(s.id, s); changed = true; }
    else if (l.by && s.by && (s.mod || 0) === (l.mod || 0)) { // one editing session, on several devices: each device's newest part
      let more = false;
      for (const [d, x] of Object.entries(s.by)) if (x.at > (l.by[d]?.at || 0)) { l.by[d] = x; more = true; }
      if (more) { sumParts(l); changed = true; }
    }
    else if ((s.mod || 0) > (l.mod || 0)) { Object.assign(l, s); changed = true; }
  }
  // two devices each finished a session before hearing of the other's: a part counts in one of them only
  for (const r of by.values()) if (r.by && !r.mod) for (const [d, x] of Object.entries(r.by)) {
    if (x.sid !== r.id && by.get(x.sid)?.by?.[d] && Object.keys(r.by).length > 1) { delete r.by[d]; sumParts(r); changed = true; }
  }
  const out = [...by.values()].filter(s => !gone.has(s.id)).sort((a, b) => a.start - b.start);
  if (out.length !== local.length) changed = true;
  return { sessions: out, gone: [...gone].slice(-3000), changed };
}
async function syncSessions(p) {
  const st = p.local.sync, ds = await readJson('_blot/sessions.json', st), dg = await readJson('_blot/sessions-gone.json', st);
  const m = mergeSessions(p.sessions, ds.v, p.sessionsGone, dg.v);
  if (m.changed) { p.sessions = m.sessions; saveSoon(); emit(); }
  p.sessionsGone = m.gone;
  const want = JSON.stringify(p.sessions), wantGone = JSON.stringify(m.gone);
  if (want !== ds.raw) await gently('_blot/sessions.json', () => writeAt('_blot/sessions.json', want));
  if (m.gone.length && wantGone !== dg.raw) await gently('_blot/sessions-gone.json', () => writeAt('_blot/sessions-gone.json', wantGone));
}

// A backup is one zip of the whole project: every scene as Markdown, the project file with sessions, wiki pictures,
// pen marks, and the versions in History that you saved yourself or that a conflict kept (the newest few per scene).
// Automatic versions stay on the device only: a scene can have dozens of them.
const KEPT_PER_SCENE = 3;
async function extrasOf(p) {
  const out = { ink: [], versions: [] };
  try { out.ink = (await db.byIndex('ink', 'pid', p.id)).filter(r => p.nodes[r.nid] && Array.isArray(r.paras) && r.paras.length); } catch (e) { console.warn(e); }
  try {
    const by = {};
    for (const s of await db.byIndex('snaps', 'pid', p.id)) if (s.reason !== 'Automatic' && p.nodes[s.nid]) (by[s.nid] ||= []).push(s);
    for (const list of Object.values(by)) out.versions.push(...list.sort((a, b) => b.ts - a.ts).slice(0, KEPT_PER_SCENE).map(s => ({ nid: s.nid, ts: s.ts, reason: s.reason, text: s.text })));
  } catch (e) { console.warn(e); }
  return out;
}
export async function buildZip(p) {
  const texts = S.texts, images = p === S.p ? S.images : null; // taken now: you may switch projects while this waits
  const extras = await extrasOf(p);
  const { paths } = pathMap(p), out = {};
  for (const id of Object.keys(p.nodes)) {
    const n = p.nodes[id];
    if (n.type !== 'doc') continue;
    const path = paths[id] || `Trash/${id} ${safeName(n.title)}.md`;
    out[path] = strToU8(fileFor(n, texts[id] ?? ''));
  }
  out['_blot/project.json'] = strToU8(JSON.stringify({ ...manifestOf(p, 'backup'), sessions: p.sessions }));
  if (Object.keys(images || {}).length) out['_blot/images.json'] = strToU8(JSON.stringify(images));
  for (const r of extras.ink) out[`_blot/ink/${r.nid}.json`] = strToU8(JSON.stringify({ mod: r.mod, paras: r.paras }));
  if (extras.versions.length) out['_blot/versions.json'] = strToU8(JSON.stringify(extras.versions));
  return zipFiles(out);
}

// Zipping runs in a background worker, so writing never stalls while a backup is made. If the worker cannot start
// (an old browser), the zip is made here as before.
let zw, zseq = 0;
const zjobs = new Map();
function zipWorker() {
  if (zw !== undefined) return zw;
  zw = null;
  try {
    if (typeof Worker === 'function' && typeof __ZIP_WORKER__ === 'string') {
      const w = new Worker(URL.createObjectURL(new Blob([__ZIP_WORKER__], { type: 'text/javascript' })));
      w.onmessage = e => { const j = zjobs.get(e.data.id); if (!j) return; zjobs.delete(e.data.id); if (e.data.out) j.res(e.data.out); else j.rej(new Error(e.data.msg || 'zip failed')); };
      w.onerror = e => { e.preventDefault?.(); for (const j of zjobs.values()) j.rej(new Error('The zip worker stopped.')); zjobs.clear(); w.terminate(); zw = null; };
      zw = w;
    }
  } catch (e) { console.warn('No zip worker:', e); zw = null; }
  return zw;
}
export async function zipFiles(files, level = 6) {
  const w = zipWorker();
  if (w) {
    try {
      // the files are copied to the worker (not handed over), so they are still here if it fails
      return await new Promise((res, rej) => {
        const id = ++zseq;
        // a worker that never answers (stopped by the system, say) must not hold up backups and folder saving
        const t = setTimeout(() => { if (!zjobs.has(id)) return; zjobs.delete(id); w.terminate(); if (zw === w) zw = null; rej(new Error('The zip worker did not answer.')); }, 90000);
        zjobs.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
        w.postMessage({ id, files, level });
      });
    } catch (e) { console.warn('Zipping here instead:', e); }
  }
  return zipSync(files, { level });
}

// ---------- which old backups to remove ----------
// Backup names end in the date (and, in the backup folder, the time): "Soul Shattering 2026-11-18 1420.zip".
const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whenOf = name => { const m = /(\d{4}-\d{2}-\d{2})(?: (\d{4}))?\.zip$/.exec(name); return m ? m[1] + ' ' + (m[2] || '0000') : ''; };
const oldestFirst = (a, b) => { const x = whenOf(a), y = whenOf(b); return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0; };
export const keepDaily = () => Math.max(1, Number(S.prefs?.dailyKeep) || 14);
export const keepBackups = () => Math.max(1, Number(S.prefs?.bakKeep) || 30);
// Every dated zip in the project folder's _blot/backups belongs to this project, whatever the project was called
// then, so they are kept or removed by date alone. Anything else in there is left alone.
async function pruneDaily(bd) {
  const names = [];
  for await (const k of bd.keys()) if (/ \d{4}-\d{2}-\d{2}\.zip$/.test(k)) names.push(k);
  names.sort(oldestFirst);
  for (const k of names.slice(0, Math.max(0, names.length - keepDaily()))) await bd.removeEntry(k);
}
// The backup folder can hold several projects' zips. Only zips this project wrote there are ever removed, so a
// renamed project, or two projects with similar names ("Book" and "Book (restored)"), never thin out each other's.
async function pruneBackupFolder(p, dir, justWrote) {
  const mineRx = new RegExp('^' + escRx(safeName(p.name)) + ' \\d{4}-\\d{2}-\\d{2} \\d{4}\\.zip$');
  const all = [];
  for await (const k of dir.keys()) if (k.endsWith('.zip')) all.push(k);
  const here = new Set(all);
  // the first time, adopt the zips written under this exact name before Blot kept a list
  const known = Array.isArray(p.local.bakFiles) ? p.local.bakFiles : all.filter(k => mineRx.test(k));
  const mine = new Set(known.filter(k => here.has(k)));
  mine.add(justWrote);
  const list = [...mine].sort(oldestFirst);
  const drop = list.slice(0, Math.max(0, list.length - keepBackups()));
  for (const k of drop) { try { await dir.removeEntry(k); } catch {} }
  p.local.bakFiles = list.slice(drop.length);
}

// Send the whole project to another Android device (Quick Share and friends) through the system share sheet.
export async function shareProject() {
  flush();
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const name = `${safeName(S.p.name)} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
  const file = new File([await backupBlob()], name, { type: 'application/zip' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    const title = S.p.name;
    try { await navigator.share({ files: [file], title }); return 'shared'; }
    catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
      // a big project took long enough to zip that the browser no longer counts the original tap: ask for a fresh one
      if (e.name === 'NotAllowedError') {
        toast('Your project is ready to send.', { ms: 0, action: { label: 'Share it', fn: () => shareAgain(file, name, title) } });
        return 'ready';
      }
    }
  }
  await saveBlob(file, name); // this browser cannot share files: save the same zip instead
  return 'saved';
}
// the second tap: if the browser still will not share the zip (some refuse zip files), save it instead and say where
async function shareAgain(file, name, title) {
  try { await navigator.share({ files: [file], title }); }
  catch (e) {
    if (e.name === 'AbortError') return;
    console.warn('Share refused:', e);
    const ok = await saveBlob(file, name);
    toast(ok ? `This browser would not share the zip, so it is saved to your downloads as “${name}”. Send it from your Files app (Share there works). (The browser said: ${e.name}.)` : `Sharing did not work: ${e.message || e.name}.`, { ms: 15000 });
  }
}
export async function backupBlob() { return new Blob([await buildZip(S.p)], { type: 'application/zip' }); }

// A second home for backups on this device (an SD card folder, for example), written with one tap
// and again automatically while you work.
let bak = null;
db.get('kv', 'bakdir').then(h => { if (h) { bak = h; S.bak.name = h.name; emit(); } }).catch(() => {});
export async function setBackupFolder(h) {
  bak = h;
  if (h) await db.put('kv', h, 'bakdir'); else await db.del('kv', 'bakdir');
  S.bak.name = h ? h.name : '';
  emit();
}
// one backup at a time, so a tap on the shield during an automatic backup cannot muddle which zips are whose
let bakChain = Promise.resolve();
export function backupNow(interactive = true) {
  const run = bakChain.then(() => backupOnce(interactive));
  bakChain = run.catch(() => {});
  return run;
}
async function backupOnce(interactive) {
  const p = S.p;
  if (!p) return null;
  flush();
  const d = new Date(), two = n => String(n).padStart(2, '0');
  const name = `${safeName(p.name)} ${dayKey()} ${two(d.getHours())}${two(d.getMinutes())}.zip`;
  if (bak) {
    try {
      const opt = { mode: 'readwrite' };
      let ok = !bak.queryPermission || (await bak.queryPermission(opt)) === 'granted';
      if (!ok && interactive) ok = (await bak.requestPermission(opt)) === 'granted';
      if (ok) {
        await writeAt(name, await buildZip(p), bak);
        await pruneBackupFolder(p, bak, name);
        p.local.bakAt = S.bak.last = Date.now();
        saveSoon();
        emit();
        return bak.name;
      }
    } catch (e) { if (interactive) toast('Could not write to the backup folder: ' + e.message, { kind: 'err' }); }
    if (!interactive) return null;
  }
  if (!interactive) return null;
  const ok = await saveBlob(new Blob([await buildZip(p)], { type: 'application/zip' }), name);
  if (ok) { p.local.bakAt = S.bak.last = Date.now(); saveSoon(); emit(); }
  return ok ? 'your downloads' : null;
}
let autoBusy = false;
const autoBackup = async () => {
  const p = S.p;
  if (autoBusy || !bak || !p || !(p.mod > (p.local.bakAt || 0)) || Date.now() - (p.local.bakAt || 0) <= 20 * 60000) return;
  autoBusy = true;
  try { await backupNow(false); } catch (e) { console.warn(e); } finally { autoBusy = false; }
};
on('sessions', autoBackup);
if (typeof window !== 'undefined') setInterval(autoBackup, 5 * 60000);

export async function restoreZip(file) {
  const z = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!z['_blot/project.json']) throw new Error('That file is not a Blot backup.');
  const mf = JSON.parse(strFromU8(z['_blot/project.json']));
  const texts = {};
  for (const [path, data] of Object.entries(z)) {
    if (!/\.md$/i.test(path)) continue;
    const { meta, body } = parseFile(strFromU8(data));
    if (meta.id && mf.nodes[meta.id]) texts[meta.id] = body;
  }
  if (S.projects.some(x => x.id === mf.id)) { mf.id = uid(); mf.name += ' (restored)'; }
  const id = await adoptProject(mf, texts);
  if (z['_blot/images.json']) { try { await takeImages(JSON.parse(strFromU8(z['_blot/images.json'])), id); } catch {} }
  // pen marks and the versions the backup carried
  const ink = [];
  for (const [path, data] of Object.entries(z)) {
    const m = /^_blot\/ink\/(.+)\.json$/.exec(path);
    if (!m || !mf.nodes[m[1]]) continue;
    try { const d = JSON.parse(strFromU8(data)); if (d && Array.isArray(d.paras)) ink.push({ k: id + '/' + m[1], pid: id, nid: m[1], mod: d.mod || Date.now(), paras: d.paras }); } catch {}
  }
  if (ink.length) await db.putMany('ink', ink);
  if (z['_blot/versions.json']) {
    try {
      const vs = JSON.parse(strFromU8(z['_blot/versions.json']));
      if (Array.isArray(vs)) await db.putMany('snaps', vs.filter(v => v && mf.nodes[v.nid] && typeof v.text === 'string')
        .map(v => ({ doc: id + '/' + v.nid, pid: id, nid: v.nid, ts: v.ts || Date.now(), text: v.text, reason: v.reason || 'From a backup', wc: countWords(v.text) })));
    } catch (e) { console.warn(e); }
  }
  await openProject(id);
  return mf.name;
}
