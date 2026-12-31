// The outline: one list of rows (acts, chapters, scenes or beats), shown three ways.
// Story = the plan as written, with marks for where things start (plan.jsx). Wall = the same, left to right with strings (wall.jsx).
// Outline = typed rows, like an outliner. Cast = who is in each chapter.
// When "the manuscript follows the outline" is on, the binder's chapter order is the outline's order.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, on, emit, ask, toast, closeDialog, openDialog, select, touch, addNode, wcOf, setMeta, duplicateNode, docsUnder, rootOf, trashNode, chaptersIn, chapterName, isPartFolder, partsAbove, restoreNode, structHooks } from './store.js';
import { Icon, Btn, Seg, Dialog, Check, beginDrag, openMenu, keepFocus, autosize, autosizeNow } from './ui.jsx';
import { fmtNum } from './util.js';
import { PlanView, linesForRow, planLinesMenu } from './plan.jsx';
import { Wall } from './wall.jsx';
import { FoldBtn, FoldMenu, insideOf } from './fold.jsx';
import {
  wikiEntries, castOf, rolesList, PLACE_COLOR, UNSET_COLOR, roleColor, TEMPLATES, PART_COLORS, linkLabel, newRow, subtreeEnd, foldEnd, hiddenRows, revealRow, parentRow, acts, actOfIndex,
  rowColor, written, moveBlock, reconcile, startWriting, outlineMoved, onePiece,
} from './story.js';

const light = () => touch('light');
const rowIndex = id => S.p.rows.findIndex(r => r.id === id);
const linkedChapter = r => r.level === 2 && r.link && N(r.link) && N(r.link).parent === 'manuscript';
const openNode = id => { closeDialog(); select(id); };
const hasKids = i => { const rows = S.p.rows; return i + 1 < rows.length && rows[i + 1].level > rows[i].level; };
const PLACEHOLDER = { 1: 'Arc', 2: 'Chapter title', 3: 'Scene title' };
const placeholderOf = r => (r.level === 1 && r.tier === 'sub' ? 'Sub-arc' : PLACEHOLDER[r.level]);

// ---------- undo ----------
// Every change to the outline is remembered (typing in one row counts as one change), whichever view made it.
const hist = { pid: null, committed: null, undo: [], redo: [], restoring: false, lastText: null, lastAt: 0 };
const UI_ONLY = new Set(['notesOpen', 'collapsed']);
const freeze = p => JSON.stringify({ rows: p.rows, plan: p.plan?.lines || [], strings: p.plan?.strings || [] }, (k, v) => (UI_ONLY.has(k) ? undefined : v));
const shapeOf = s => JSON.stringify([s.rows.map(r => [r.id, r.level, r.link, r.color]), s.plan.map(l => [l.id, l.links, l.at]), s.strings]);
function trackRows() {
  const p = S.p;
  if (!p || !p.rows) return;
  const cur = freeze(p), now = { rows: p.rows, plan: p.plan?.lines || [], strings: p.plan?.strings || [] };
  if (hist.pid !== p.id) { Object.assign(hist, { pid: p.id, committed: cur, undo: [], redo: [], lastText: null }); return; }
  if (cur === hist.committed) return;
  if (hist.restoring) { hist.committed = cur; return; }
  const prev = JSON.parse(hist.committed);
  let coalesce = false;
  if (!prev.plan.length && now.plan.length) { prev.plan = [{ id: now.plan[0].id, text: '', links: [], at: now.plan[0].at }]; hist.committed = JSON.stringify(prev); } // the plan page's first blank line
  if (shapeOf(prev) === shapeOf(now)) {
    const changed = [...now.rows.filter((r, i) => ['text', 'notes', 'sum'].some(k => (r[k] || '') !== (prev.rows[i][k] || ''))), ...now.plan.filter((l, i) => l.text !== prev.plan[i].text)];
    const one = changed.length === 1 ? changed[0].id : null;
    coalesce = !!one && one === hist.lastText && Date.now() - hist.lastAt < 5000;
    hist.lastText = one;
  } else hist.lastText = null;
  hist.lastAt = Date.now();
  if (!coalesce) {
    hist.undo.push({ was: hist.committed, at: Date.now() });
    if (hist.undo.length > 80) hist.undo.shift();
    hist.redo = [];
  }
  hist.committed = cur;
}
structHooks.push(trackRows);
// the outline or plan page came in from another device: undoing past that point would take its changes back out
on('adopted', () => { if (hist.pid === S.p?.id && freeze(S.p) !== hist.committed) Object.assign(hist, { committed: freeze(S.p), undo: [], redo: [], lastText: null }); });
function restoreRows(json, at) {
  const p = S.p, before = p.rows, { rows, plan, strings } = JSON.parse(json);
  const was = new Map(before.map(r => [r.id, r]));
  for (const r of rows) { const o = was.get(r.id); if (o?.collapsed) r.collapsed = true; if (o?.notesOpen) r.notesOpen = true; }
  hist.restoring = true;
  try {
    // chapters the undone change sent to the Trash come back; chapters it started (still empty) go
    for (const r of rows) if (r.link && N(r.link) && rootOf(r.link) === 'trash') restoreNode(r.link);
    const keep = new Set(rows.map(r => r.link).filter(Boolean));
    for (const r of before) if (r.link && !keep.has(r.link) && N(r.link) && rootOf(r.link) === 'manuscript' && (N(r.link).created || 0) >= at - 2000 && !wcOf(r.link)) trashNode(r.link);
    p.rows = rows;
    if (plan.length) p.plan = { ...p.plan, lines: plan, strings };
    outlineMoved.sync = true;
    touch();
  } finally { hist.restoring = false; hist.lastText = null; }
}
export function undoOutline() {
  const e = hist.undo.pop();
  if (!e) return toast('Nothing to undo in the outline.');
  hist.redo.push({ was: hist.committed, at: Date.now() });
  restoreRows(e.was, e.at);
}
export function redoOutline() {
  const e = hist.redo.pop();
  if (!e) return toast('Nothing to redo.');
  hist.undo.push({ was: hist.committed, at: Date.now() });
  restoreRows(e.was, e.at);
}

// ---------- row operations, shared by the views and the keyboard ----------
function focusRow(id, at = 'end') { S.ui.focusRow = { id, at }; }
function addRowAfter(i, level, text = '') {
  const rows = S.p.rows;
  const r = newRow(level, text);
  rows.splice(i < 0 ? rows.length : subtreeEnd(i), 0, r);
  return r;
}
function indent(i) {
  const rows = S.p.rows, r = rows[i];
  if (i === 0 || r.level > rows[i - 1].level) return false;
  if (linkedChapter(r)) { toast('A row linked to a chapter stays at chapter level.'); return false; }
  if (r.folder) { toast('This row follows a folder in the binder, so it stays an arc.'); return false; }
  const block = rows.slice(i, subtreeEnd(i));
  if (block.some(x => x.level >= 3)) return false;
  block.forEach(x => x.level++);
  touch();
  return true;
}
function outdent(i) {
  const rows = S.p.rows, r = rows[i];
  if (r.level <= 1) return false;
  if (linkedChapter(r)) { toast('A row linked to a chapter stays at chapter level.'); return false; }
  rows.slice(i, subtreeEnd(i)).forEach(x => { x.level = Math.max(1, x.level - 1); });
  touch();
  return true;
}
// Alt+Up/Down: swap with the neighbouring row at the same level, or step out of (or into) the act or chapter above or below
function moveUpDown(i, dir) {
  // an arc that is folded, or is a folder in the binder, goes as one piece, sub-arcs and all, and is stepped over as one
  const rows = S.p.rows, r = rows[i], span = k => (onePiece(rows[k]) ? foldEnd(k) : subtreeEnd(k)), end = span(i), len = end - i;
  outlineMoved.ids.push(r.id);
  if (dir < 0) {
    if (i === 0) return false;
    let j = i - 1;
    while (j >= 0 && rows[j].level > r.level) j--;
    if (r.level === 1 && !isSub(r)) for (let k = 0; k < j; k++) if (onePiece(rows[k]) && foldEnd(k) > j) j = k;
    const at = j < 0 ? i - 1 : j;
    const block = rows.splice(i, len);
    rows.splice(at, 0, ...block);
  } else {
    if (end >= rows.length) return false;
    const nx = rows[end];
    const at = nx.level === r.level ? span(end) - len : end + 1 - len;
    const block = rows.splice(i, len);
    rows.splice(at, 0, ...block);
  }
  touch();
  return true;
}
async function deleteRow(i) {
  const rows = S.p.rows, r = rows[i], end = subtreeEnd(i);
  if (r.folder) return toast(`This row follows the folder “${N(r.folder)?.title}”. Take its Arc or Sub-arc label off in the binder to remove the row.`);
  const trash = linkedChapter(r) && S.p.followOutline;
  if (trash) {
    if (!(await ask({ title: `Delete this row and move “${chapterName(r.link)}” to the Trash?`, body: 'The manuscript follows the outline, so the chapter goes with its row. You can restore it from the Trash, or undo.', ok: 'Delete and move to Trash', danger: true }))) return;
  } else if (end - i > 1 && !(await ask({ title: 'Delete this row and the rows under it?', body: 'Linked chapters and scenes are not deleted.', ok: 'Delete rows', danger: true }))) return;
  // the rows go first and the chapter after, so the outline remembers both as one change
  const at = rowIndex(r.id);
  if (at < 0) return;
  const len = subtreeEnd(at) - at, prev = S.p.rows[at - 1];
  S.p.rows.splice(at, len);
  if (prev) focusRow(prev.id);
  if (trash) trashNode(r.link); else touch();
}
// ---------- arcs and sub-arcs ----------
// A sub-arc belongs to the arc above it. An arc's group is its own chapters, then its sub-arcs and theirs.
const isSub = r => r && r.level === 1 && r.tier === 'sub';
export function parentArc(r) { const rows = S.p.rows; if (!isSub(r)) return null; for (let k = rows.indexOf(r) - 1; k >= 0; k--) if (rows[k].level === 1 && !isSub(rows[k])) return rows[k]; return null; }
const groupEnd = r => { const rows = S.p.rows; let j = rows.indexOf(r) + 1; while (j < rows.length && !(rows[j].level === 1 && !isSub(rows[j]))) j++; return j; };
function addSubArc(arc) {
  if (isSub(arc)) arc = parentArc(arc) || arc;
  const rows = S.p.rows;
  if (S.p.followOutline && arc.folder && N(arc.folder)) {
    // the arc is a folder in the binder, so the sub-arc is a folder inside it
    const id = addNode(arc.folder, 'folder', { title: 'New sub-arc', meta: { tier: 'subarc' }, quiet: true });
    touch();
    const r = rows.find(x => x.folder === id);
    if (r) focusRow(r.id);
    toast('Added a sub-arc folder inside the arc in the binder. Type its name; drag chapters under it, or use its ⋯ menu to put chapters you have written in it.');
    return r;
  }
  const nr = newRow(1, '', { tier: 'sub' });
  rows.splice(groupEnd(arc), 0, nr);
  focusRow(nr.id);
  touch();
  return nr;
}
// written chapters into an arc or sub-arc, after the chapters already in it (not inside its sub-arcs)
export function putChapters(arc, ids) {
  const rows = S.p.rows;
  for (const cid of ids) {
    const ai = rowIndex(arc.id);
    if (ai < 0) return;
    const span = rows.slice(ai + 1, subtreeEnd(ai)).filter(x => x.level === 2);
    const last = span[span.length - 1];
    let r = rows.find(x => x.level === 2 && x.link === cid);
    if (r && r === last) continue;
    if (!r) { r = newRow(2, '', { link: cid }); rows.push(r); }
    if (last) moveBlock(r.id, last.id, 'after'); else moveBlock(r.id, arc.id, 'start');
  }
  touch();
}
function ChapterPicker({ arc, onClose }) {
  const [on, setOn] = useState(() => new Set()); // in the order they were ticked
  const chs = chaptersIn();
  const where = cid => { const pt = S.p.rows.find(r => r.id === chapterPartRow(cid)); return pt ? pt.text || 'Untitled arc' : ''; };
  const flip = id => { const s = new Set(on); s.has(id) ? s.delete(id) : s.add(id); setOn(s); };
  const go = () => { putChapters(arc, [...on]); toast(`Put ${on.size} chapter${on.size === 1 ? '' : 's'} in “${arc.text || 'the arc'}”.`); onClose(); };
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small link-pick" role="dialog" aria-label="Put chapters here">
        <header class="d-head"><h2>Put chapters in “{arc.text || (isSub(arc) ? 'Untitled sub-arc' : 'Untitled arc')}”</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          <p class="muted small">Tick the chapters you have written that belong here. They go after the chapters already in it, in the order you tick them.{S.p.followOutline && arc.folder ? ' They move into its folder in the binder too.' : ''}</p>
          <div class="lp-list">
            {!chs.length && <p class="muted">No chapters written yet.</p>}
            {chs.map(cid => (
              <label key={cid} class={`lp-opt pick ${on.has(cid) ? 'on' : ''}`}>
                <input type="checkbox" checked={on.has(cid)} onChange={() => flip(cid)} />
                <b>{chapterName(cid)}</b><span>{where(cid) ? 'now in ' + where(cid) : 'not in an arc'}</span><span>{fmtNum(wcOf(cid))} words</span>
              </label>
            ))}
          </div>
        </div>
        <footer class="d-foot"><button class="btn" onClick={onClose}>Cancel</button><button class="btn primary" disabled={!on.size} onClick={go}>Put {on.size || ''} here</button></footer>
      </div>
    </div>
  );
}
const chapterPartRow = cid => { const rows = S.p.rows, i = rows.findIndex(r => r.level === 2 && r.link === cid); return i < 0 ? '' : actOfIndex(i)?.id || ''; };
function arcMenuItems(r) {
  return [
    { label: 'Put chapters you have written here…', icon: 'book', fn: () => { S.ui.putInto = r.id; emit(); } },
    { label: isSub(r) ? 'Add another sub-arc to this arc' : 'Add a sub-arc inside this arc', icon: 'plus', fn: () => addSubArc(r) },
    { label: isSub(r) ? 'Make this an arc' : 'Make this a sub-arc', icon: 'folder', fn: () => { if (r.folder) { setMeta(r.folder, { tier: isSub(r) ? 'arc' : 'subarc' }); } else r.tier = isSub(r) ? '' : 'sub'; touch(); } },
  ];
}

// a scene row under a chapter row
function addSceneRow(r) {
  const rows = S.p.rows, i = rowIndex(r.id);
  const nr = newRow(3, '');
  rows.splice(subtreeEnd(i), 0, nr);
  r.collapsed = false;
  focusRow(nr.id);
  touch();
}
// versions of one scene: the row's link is the active one; the others are kept as alternates and are not part of the book
const versionsOf = r => (r.link && N(r.link) ? [r.link, ...(r.alts || []).filter(id => N(id))] : []);
function adoptVersion(r, id) {
  const n = N(id);
  if (!n || n.type !== 'doc' || id === r.link) return;
  if (n.alt && n.alt !== r.id) { const o = S.p.rows.find(x => x.id === n.alt); if (o) o.alts = (o.alts || []).filter(x => x !== id); }
  n.alt = r.id;
  r.alts = [...new Set([...(r.alts || []), id])];
  touch();
}
function copyAsVersion(r) {
  const base = N(r.link);
  if (!base) return;
  const before = S.sel;
  duplicateNode(r.link);
  const id = S.sel;
  select(before);
  if (!id || id === r.link) return;
  setMeta(id, { title: `${base.title} (version ${versionsOf(r).length + 1})` });
  adoptVersion(r, id);
  toast('Made a copy to try a different version in. It is kept in the binder beside the scene and is not part of the book until you make it the active one.', { action: { label: 'Open it', fn: () => openNode(id) } });
}
function makeActive(r, id) {
  const old = r.link;
  if (!N(id) || id === old) return;
  if (N(old)) N(old).alt = r.id;
  delete N(id).alt;
  r.alts = [...(r.alts || []).filter(x => x !== id), old].filter(x => N(x));
  r.link = id;
  touch();
  toast(`“${N(id).title}” is now the version in the book.`);
}
function versionMenu(e, r) {
  const vs = versionsOf(r);
  openMenu(e, [
    { head: 'Versions of this scene' },
    ...vs.map((id, k) => ({ label: `${k === 0 ? 'In the book: ' : 'Make active: '}${N(id).title} (${fmtNum(N(id).wc || 0)} words)`, icon: k === 0 ? 'check' : 'sync', fn: () => (k === 0 ? openNode(id) : makeActive(r, id)) })),
    '-',
    { label: 'Start another version (copy of the active one)', icon: 'plus', fn: () => copyAsVersion(r) },
    { label: 'Add an existing scene as a version…', icon: 'link', fn: () => { S.ui.linkRow = r.id; S.ui.linkAlt = true; emit(); } },
    ...(vs.length > 1 ? vs.slice(1).map(id => ({ label: `Take “${N(id).title}” out of the versions`, icon: 'x', fn: () => { delete N(id).alt; r.alts = (r.alts || []).filter(x => x !== id); touch(); } })) : []),
  ]);
}
function startRow(r) {
  if (r.level === 1) return;
  const sc = startWriting(r.id);
  if (!sc) return toast('Write or link the chapter above it first.');
  toast(r.level === 2 ? `Created “${chapterName(r.link)}”. It is in the binder, in its place in the outline.` : `Created the scene “${chapterName(r.link)}”.`, { action: { label: 'Open', fn: () => openNode(sc) } });
}
function colorMenu(e, r) {
  openMenu(e, [
    ...PART_COLORS.map(c => ({ label: '', swatch: c, fn: () => { r.color = c; touch(); } })),
    { label: 'No colour', fn: () => { r.color = ''; touch(); } },
  ]);
}
function linkMenuItems(r) {
  const items = [];
  if (r.level >= 2 && !written(r)) items.push({ label: 'Start writing', icon: 'type', fn: () => startRow(r) });
  if (r.level >= 2) items.push({ label: written(r) ? 'Link to a different one…' : 'Link to an existing one…', icon: 'book', fn: () => { S.ui.linkRow = r.id; emit(); } });
  if (r.level === 2) items.push({ label: 'Add a scene under this chapter', icon: 'plus', fn: () => addSceneRow(r) });
  if (r.level === 3 && written(r)) items.push({ label: 'Versions of this scene…', icon: 'stack', fn: e => versionMenu(e, r) });
  if (r.link) items.push({ label: 'Unlink', icon: 'x', fn: () => { if (linkedChapter(r) && S.p.followOutline) return toast('While the manuscript follows the outline, every chapter keeps its row. Delete the row to remove the chapter.'); r.link = ''; touch(); } });
  return items;
}

// pick the chapter (for chapter rows) or scene (for scene rows) a row stands for
function LinkPicker({ row, onClose }) {
  const rows = S.p.rows, i = rows.indexOf(row), alt = !!S.ui.linkAlt;
  const chs = chaptersIn().map(N).filter(Boolean);
  const par = row.level === 3 ? parentRow(i) : null;
  const scenes = row.level === 3 ? (par && written(par) ? docsUnder(par.link) : docsUnder('manuscript')).filter(id => !alt || id !== row.link).map(N) : [];
  const pick = id => {
    if (alt) { adoptVersion(row, id); S.ui.linkAlt = false; onClose(); return; }
    if (row.level === 2) {
      const old = rows.find(x => x !== row && x.level === 2 && x.link === id);
      if (old) { const oi = rows.indexOf(old); if (!old.text.trim() && !hasKids(oi)) rows.splice(oi, 1); else old.link = ''; }
    }
    row.link = id;
    touch();
    onClose();
  };
  const list = row.level === 2 ? chs : scenes;
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small link-pick" role="dialog" aria-label="Link this row">
        <header class="d-head"><h2>{alt ? 'Add a version of this scene' : row.level === 2 ? 'Link to a chapter' : 'Link to a scene'}</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          {row.text && <p class="muted lp-beat">{row.text}</p>}
          {!list.length && <p class="muted">Nothing to link yet.</p>}
          {list.map(n => (
            <button key={n.id} class={`lp-opt ${row.link === n.id ? 'on' : ''}`} onClick={() => pick(n.id)}>
              <b>{row.level === 2 ? chapterName(n.id) : linkLabel(n.id)}</b><span>{row.level === 2 && partsAbove(n.id).length ? partsAbove(n.id).map(x => N(x).title).join(' › ') : ''}</span><span>{fmtNum(wcOf(n.id))} words{rows.some(x => x !== row && x.link === n.id) ? ', linked to another row' : ''}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- the dialog ----------
export function OutlineDialog() {
  const view = ['plan', 'wall', 'outline', 'cast'].includes(S.ui.olview) ? S.ui.olview : 'plan';
  useEffect(() => {
    if (S.p && hist.pid !== S.p.id) trackRows();
    const key = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undoOutline(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); e.stopPropagation(); redoOutline(); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  const pick = v => { S.ui.olview = v; emit(); };
  const linkRow = S.ui.linkRow && S.p.rows.find(r => r.id === S.ui.linkRow);
  return (
    <Dialog title="Outline" onClose={closeDialog} wide full page>
      <div class="th-pick">
        <Seg label="Outline view" value={view} onChange={pick} options={[
          { v: 'plan', icon: 'type', label: 'Story' }, { v: 'wall', icon: 'threads', label: 'Wall' }, { v: 'outline', icon: 'doc', label: 'Outline' }, { v: 'cast', icon: 'users', label: 'Cast' },
        ]} />
        <Btn icon="undo" title="Undo (Ctrl+Z)" disabled={!hist.undo.length} onClick={undoOutline} />
        <Btn icon="redo" title="Redo (Ctrl+Shift+Z)" disabled={!hist.redo.length} onClick={redoOutline} />
        <span class="spacer" />
        {view === 'outline' && <Check label="The manuscript follows the outline" hint={S.p.followOutline ? 'Chapter order in the binder is the outline’s order.' : 'The outline is a plan only; the binder keeps its own order.'} checked={S.p.followOutline}
          onChange={v => { S.p.followOutline = v; if (v) reconcile(); touch(); }} />}
      </div>
      {view === 'plan' && <PlanView />}
      {view === 'outline' && <OutlineEditor />}
      {view === 'wall' && <Wall />}
      {view === 'cast' && <CastMap />}
      {linkRow && <LinkPicker row={linkRow} onClose={() => { S.ui.linkRow = null; S.ui.linkAlt = false; emit(); }} />}
      <PutPicker />
    </Dialog>
  );
}

// the outline beside the scene you are writing (the right half of the side-by-side view)
export function OutlinePanel() {
  useEffect(() => { if (S.p && hist.pid !== S.p.id) trackRows(); }, []);
  const linkRow = S.ui.linkRow && S.p.rows.find(r => r.id === S.ui.linkRow);
  return (
    <div class="side-outline">
      <div class="th-pick">
        <Btn icon="undo" title="Undo" disabled={!hist.undo.length} onClick={undoOutline} />
        <Btn icon="redo" title="Redo" disabled={!hist.redo.length} onClick={redoOutline} />
        <span class="spacer" />
        <Btn icon="outline" label="Full outline" title="Open the outline full screen, with the Story page and the Wall" onClick={() => { S.ui.olview = 'outline'; openDialog('outline'); }} />
      </div>
      <OutlineEditor />
      {linkRow && <LinkPicker row={linkRow} onClose={() => { S.ui.linkRow = null; S.ui.linkAlt = false; emit(); }} />}
      <PutPicker />
    </div>
  );
}
function PutPicker() {
  const arc = S.ui.putInto && S.p.rows.find(r => r.id === S.ui.putInto);
  return arc ? <ChapterPicker arc={arc} onClose={() => { S.ui.putInto = null; emit(); }} /> : null;
}

// a template's acts: the first goes at the very top, so everything planned so far starts in it
function applyTemplate(name) {
  const made = TEMPLATES[name].map(([t, note]) => newRow(1, t, { notes: note }));
  S.p.rows.splice(0, 0, made[0]);
  S.p.rows.push(...made.slice(1));
  touch();
}
// one act for each folder that holds chapters (the deepest part above them), named after the folders it sits in
const partFolders = () => { const out = []; const walk = id => { for (const c of N(id)?.children || []) if (isPartFolder(c)) { out.push(c); walk(c); } }; walk('manuscript'); return out; };
function labelFolders() {
  for (const f of partFolders()) if (!N(f).tier) N(f).tier = partsAbove(f).length ? 'subarc' : 'arc';
  touch();
  toast('Labelled. Each arc and sub-arc now has a row in the outline, and renaming either one renames both.');
}
function actsFromParts() {
  const rows = S.p.rows;
  let last = null;
  for (const cid of chaptersIn()) {
    const ups = partsAbove(cid), part = ups[ups.length - 1] || null;
    if (part === last) continue;
    last = part;
    if (!part) continue;
    const i = rows.findIndex(r => r.level === 2 && r.link === cid);
    if (i < 0) continue;
    rows.splice(i, 0, newRow(1, ups.map(x => N(x).title).join(' › ')));
  }
  touch();
}
function Empty() {
  const tmpl = applyTemplate;
  return (
    <div class="empty">
      <p>Plan the book in three levels: arcs, then chapters, then scenes or beats. Enter adds a row; Tab and Shift+Tab (or the arrow buttons) change its level.</p>
      <p>While the manuscript follows the outline, every chapter in the binder has a row here and sits in the same order. Planned chapters you have not written yet wait in their place.</p>
      <p class="btn-row">{Object.keys(TEMPLATES).map(k => <button key={k} class="btn" onClick={() => tmpl(k)}>Start from “{k}”</button>)}
        <button class="btn primary" onClick={() => { const r = newRow(1, ''); S.p.rows.push(r); focusRow(r.id); touch(); }}>Start blank</button></p>
    </div>
  );
}

// ---------- outline: typed rows ----------
function OutlineEditor() {
  const p = S.p, rows = p.rows;
  const refs = useRef({});
  const [cur, setCur] = useState(null);
  useLayoutEffect(() => {
    const f = S.ui.focusRow;
    const el = f && refs.current[f.id];
    if (!el) return;
    S.ui.focusRow = null;
    autosizeNow();
    el.focus();
    const at = f.at === 'start' ? 0 : typeof f.at === 'number' ? f.at : el.value.length;
    el.setSelectionRange(at, at);
    el.scrollIntoView({ block: 'nearest' });
    setCur(f.id);
  });
  if (!rows.length) return <Empty />;
  if (S.ui.focusRow) revealRow(S.ui.focusRow.id); // a row being shown or typed in is never left inside a fold
  const hidden = hiddenRows(rows), vis = rows.filter(r => !hidden.has(r));
  const ci = cur ? rowIndex(cur) : -1, cr = ci >= 0 ? rows[ci] : null;
  // Enter: the first child of an open row, or the next row of the same kind
  const rowBelow = (r, i, text) => (hasKids(i) && !r.collapsed ? newRow(Math.min(3, r.level + 1), text) : newRow(r.level, text, isSub(r) && r.collapsed ? { tier: 'sub' } : {}));
  const key = (r, e) => {
    const i = rowIndex(r.id), el = e.target;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const a = el.selectionStart, b = el.selectionEnd;
      if (a === 0 && b === 0 && r.text) {
        // at the start of a row: a new empty row above it
        const nr = newRow(r.level, '');
        rows.splice(i, 0, nr);
        focusRow(nr.id, 'start');
      } else {
        // anywhere else: split here; the new row goes straight after (as the first child if this row has children)
        const after = r.text.slice(b);
        r.text = r.text.slice(0, a);
        const nr = rowBelow(r, i, after);
        rows.splice(r.collapsed ? foldEnd(i) : i + 1, 0, nr);
        focusRow(nr.id, 'start');
      }
      touch();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey ? outdent(i) : indent(i)) focusRow(r.id, el.selectionStart);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      if (moveUpDown(i, e.key === 'ArrowUp' ? -1 : 1)) focusRow(r.id, el.selectionStart);
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && !r.text && !r.link && !hasKids(i)) {
      e.preventDefault();
      const k = vis.indexOf(r);
      rows.splice(i, 1);
      if (vis[k - 1]) focusRow(vis[k - 1].id);
      touch();
    } else if (e.key === 'ArrowUp' && el.selectionStart === 0) {
      const k = vis.indexOf(r);
      if (vis[k - 1]) { e.preventDefault(); refs.current[vis[k - 1].id]?.focus(); }
    } else if (e.key === 'ArrowDown' && el.selectionStart === el.value.length) {
      const k = vis.indexOf(r);
      if (vis[k + 1]) { e.preventDefault(); const nx = refs.current[vis[k + 1].id]; nx?.focus(); nx?.setSelectionRange(0, 0); }
    }
  };
  const input = (r, e) => {
    const v = e.target.value;
    if (v.includes('\n')) {
      // Enter from a keyboard that does not send key events
      const [first, ...rest] = v.split('\n');
      r.text = first;
      e.target.value = first;
      let i = rowIndex(r.id), last = r;
      for (const t of rest) { last = newRow(r.level, t); rows.splice(i + 1, 0, last); i++; }
      focusRow(last.id, 'start');
      touch();
      return;
    }
    r.text = v;
    if (r.level === 1 && r.folder && N(r.folder)) N(r.folder).title = v || N(r.folder).title; // an arc row and its folder share a name
    autosize(e.target);
    light();
  };
  const sumKey = (r, e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const i = rowIndex(r.id);
      const nr = rowBelow(r, i, '');
      rows.splice(r.collapsed ? foldEnd(i) : i + 1, 0, nr);
      focusRow(nr.id, 'start');
      touch();
    } else if (e.key === 'ArrowUp' && e.target.selectionStart === 0) { e.preventDefault(); refs.current[r.id]?.focus(); }
    else if (e.key === 'Backspace' && e.target.selectionStart === 0 && e.target.selectionEnd === 0 && !r.sum) { e.preventDefault(); refs.current[r.id]?.focus(); }
  };
  const drag = (e, r) => beginDrag(e, {
    label: r.text.slice(0, 40) || (r.link && N(r.link) ? chapterName(r.link) : 'Row'),
    find(x, y) {
      const el = document.elementFromPoint(x, y)?.closest('.orow[data-orid]');
      if (!el || el.dataset.orid === r.id) return null;
      const t = rows.find(z => z.id === el.dataset.orid);
      const rect = el.getBoundingClientRect();
      let pos = y < rect.top + rect.height / 2 ? 'before' : 'after';
      if (pos === 'after' && t.level < r.level) pos = 'start';
      return { el, pos: pos === 'start' ? 'after' : pos, rpos: pos, tid: t.id };
    },
    drop({ tid, rpos }) {
      moveBlock(r.id, tid, rpos);
      touch();
      const into = hiddenRows().has(r) && rows.slice(0, rowIndex(r.id)).reverse().find(x => x.collapsed && !hiddenRows().has(x));
      if (into) toast(`Moved into “${into.text || (into.link && N(into.link) ? chapterName(into.link) : 'Untitled')}”, which is folded.`, { action: { label: 'Unfold', fn: () => { revealRow(r.id); light(); emit(); } } });
    },
  });
  const words = r => {
    if (r.level === 1) { const i = rowIndex(r.id); return rows.slice(i + 1, r.collapsed ? foldEnd(i) : subtreeEnd(i)).filter(x => x.level === 2 && written(x)).reduce((t, x) => t + wcOf(x.link), 0); }
    return written(r) ? wcOf(r.link) : 0;
  };
  const allWords = rows.filter(r => r.level === 2 && written(r)).reduce((t, r) => t + wcOf(r.link), 0);
  const planned = rows.filter(r => r.level === 2 && !written(r)).length;
  return (
    <div class="ol-ed">
      <div class="ol-bar" role="toolbar" aria-label="Row tools">
        <FoldMenu />
        <button class="btn" {...keepFocus} disabled={!cr} title="Outdent (Shift+Tab)" onClick={() => cr && outdent(ci) && focusRow(cr.id)}><Icon n="left" /><span>Outdent</span></button>
        <button class="btn" {...keepFocus} disabled={!cr} title="Indent (Tab)" onClick={() => cr && indent(ci) && focusRow(cr.id)}><Icon n="right" /><span>Indent</span></button>
        <button class="btn" {...keepFocus} disabled={!cr} title="Move up (Alt+Up)" onClick={() => cr && moveUpDown(ci, -1) && focusRow(cr.id)}><Icon n="up" /></button>
        <button class="btn" {...keepFocus} disabled={!cr} title="Move down (Alt+Down)" onClick={() => cr && moveUpDown(ci, 1) && focusRow(cr.id)}><Icon n="down" /></button>
        <button class="btn" {...keepFocus} disabled={!cr} title="Notes under this row" onClick={() => { if (cr) { cr.notesOpen = true; S.ui.focusNotes = cr.id; emit(); } }}><Icon n="note" /><span>Notes</span></button>
        <button class="btn" {...keepFocus} disabled={!cr || cr.level === 1 || written(cr)} onClick={() => cr && startRow(cr)}><Icon n="type" /><span>Start writing</span></button>
        <button class="btn danger" {...keepFocus} disabled={!cr} title="Delete row" onClick={() => cr && deleteRow(ci)}><Icon n="trash" /></button>
        <span class="spacer" />
        <span class="muted small">{acts().length} arc{acts().length === 1 ? '' : 's'}, {rows.filter(r => r.level === 2).length} chapter{rows.filter(r => r.level === 2).length === 1 ? '' : 's'} ({planned} not written yet), {fmtNum(allWords)} words</span>
      </div>
      <div class="ol-rows">
        {vis.map(r => {
          const i = rowIndex(r.id), kids = foldEnd(i) > i + 1, color = rowColor(r), w = words(r);
          const notesOpen = r.notes || r.notesOpen;
          return (
            <div key={r.id} class={`orow-wrap l${r.level} ${r.level === 1 && r.tier === 'sub' ? 'sub' : ''}`} style={color ? `--pc:${color}` : ''}>
              <div class={`orow l${r.level} ${cur === r.id ? 'cur' : ''} ${r.level >= 2 && !written(r) ? 'planned' : ''} ${kids && r.collapsed ? 'shut' : ''}`} data-orid={r.id}>
                <span class="grip" onPointerDown={e => drag(e, r)} title="Press and hold to move" aria-hidden="true">⋮⋮</span>
                {kids ? <FoldBtn r={r} name={r.text || (r.link && N(r.link) ? chapterName(r.link) : placeholderOf(r))} /> : <span class="fold" />}
                <button class="odot" title="Colour" aria-label="Colour" onClick={e => colorMenu(e, r)} />
                <div class="ofields">
                  <textarea rows={1} class="otext" value={r.text} placeholder={r.level === 2 && written(r) ? chapterName(r.link) : placeholderOf(r)} aria-label={`Level ${r.level} title`}
                    ref={el => { refs.current[r.id] = el; autosize(el); }} onFocus={() => setCur(r.id)} onInput={e => input(r, e)} onKeyDown={e => key(r, e)} />
                  <textarea rows={1} class="osum" value={r.sum || ''} placeholder="What happens" aria-label={`Level ${r.level} summary`}
                    ref={el => autosize(el)} onFocus={() => setCur(r.id)} onInput={e => { r.sum = e.target.value; autosize(e.target); light(); }} onKeyDown={e => sumKey(r, e)} />
                </div>
                <span class="ometa">
                  {kids && r.collapsed && <button class="chip add fold-in" title="Unfold" onClick={() => { revealRow(r.id, true); light(); emit(); }}>{insideOf(r)}</button>}
                  {r.level >= 2 && written(r) && <button class="chip" onClick={() => openNode(r.link)} title="Open">{r.level === 2 ? chapterName(r.link) : linkLabel(r.link)}</button>}
                  {r.level >= 2 && !written(r) && <button class="chip add" onClick={() => startRow(r)}><Icon n="plus" s={12} /><span>Start writing</span></button>}
                  {r.level === 3 && written(r) && (r.alts || []).some(id => N(id)) && <button class="chip ver" onClick={e => versionMenu(e, r)} title="This scene has other versions">v1 of {versionsOf(r).length}</button>}
                  {r.level === 2 && <button class="chip add" onClick={() => addSceneRow(r)} title="Add a scene to this chapter"><Icon n="plus" s={12} /><span>Scene</span></button>}
                  {linesForRow(r).length > 0 && <button class="chip pl-chip" title="Lines for this on the Story page" onClick={e => planLinesMenu(e, linesForRow(r))}><Icon n="type" s={12} /><span>{linesForRow(r).length} from the story</span></button>}
                  {isSub(r) && parentArc(r) && <span class="muted small o-in">in {parentArc(r).text || 'Untitled arc'}</span>}
                  {(r.level === 1 || written(r)) && <span class="owc">{fmtNum(w)}</span>}
                </span>
                <Btn icon="note" title="Notes" active={!!notesOpen} onClick={() => { r.notesOpen = !notesOpen; if (!r.notesOpen) r.notes = r.notes || ''; S.ui.focusNotes = r.notesOpen ? r.id : null; emit(); }} />
                <Btn icon="more" title="More" onClick={e => openMenu(e, [...linkMenuItems(r), '-', ...(r.level === 2 ? [{ label: 'Start a new arc here', icon: 'plus', fn: () => { const nr = newRow(1, ''); rows.splice(rowIndex(r.id), 0, nr); focusRow(nr.id); touch(); } }] : []), ...(r.level === 1 ? arcMenuItems(r) : []), ...(r.text && !r.sum ? [{ label: 'Move this text down into the summary', icon: 'down', fn: () => { r.sum = r.text; r.text = ''; touch(); } }] : []), { label: 'Add a row above', icon: 'up', fn: () => { const nr = newRow(r.level, ''); rows.splice(rowIndex(r.id), 0, nr); focusRow(nr.id); touch(); } }, { label: 'Colour…', icon: 'sliders', fn: () => colorMenu(e, r) }, { label: 'Delete row', icon: 'trash', danger: true, fn: () => deleteRow(rowIndex(r.id)) }])} />
              </div>
              {notesOpen && <textarea class="onotes" rows={1} value={r.notes} placeholder="Notes" ref={el => { autosize(el); if (el && S.ui.focusNotes === r.id) { S.ui.focusNotes = null; el.focus(); } }}
                onInput={e => { r.notes = e.target.value; autosize(e.target); light(); }} onBlur={() => { if (!r.notes) { r.notesOpen = false; emit(); } }} />}
            </div>
          );
        })}
        <p class="btn-row ol-foot">
          <button class="btn" onClick={() => { const r = newRow(1, ''); rows.push(r); focusRow(r.id); touch(); }}><Icon n="plus" /><span>Arc</span></button>
          <button class="btn" onClick={() => { const r = newRow(1, '', { tier: 'sub' }); rows.push(r); focusRow(r.id); touch(); }}><Icon n="plus" /><span>Sub-arc</span></button>
          <button class="btn" onClick={() => { const r = newRow(2, ''); rows.push(r); focusRow(r.id); touch(); }}><Icon n="plus" /><span>Chapter</span></button>
          <button class="btn" disabled={!cr || cr.level < 2} title={cr && cr.level >= 2 ? 'Add a scene to the chapter you are in' : 'Click in a chapter or scene row first'} onClick={() => { const ch = cr.level === 2 ? cr : parentRow(rowIndex(cr.id)); if (ch) addSceneRow(ch); }}><Icon n="plus" /><span>Scene</span></button>
          {!acts().length && <button class="btn" onClick={e => openMenu(e, Object.keys(TEMPLATES).map(k => ({ label: k, icon: 'outline', fn: () => applyTemplate(k) })))}><Icon n="outline" /><span>Add arcs from a template</span></button>}
          {partFolders().some(f => !N(f).tier) && <button class="btn" title="Label the folders that hold other folders: the top ones as Arcs, the ones inside as Sub-arcs. The outline then shows a row for each." onClick={labelFolders}><Icon n="folder" /><span>Label my folders as arcs and sub-arcs</span></button>}
          {rows.some(r => r.level === 2 && written(r) && N(r.link).type === 'folder' && !hasKids(rowIndex(r.id))) && (
            <button class="btn" title="Add a row for every scene, under its chapter" onClick={() => {
              for (const r of [...rows]) {
                if (r.level !== 2 || !written(r) || N(r.link).type !== 'folder') continue;
                let i = rowIndex(r.id);
                if (hasKids(i)) continue;
                for (const sc of N(r.link).children.filter(c => N(c).type === 'doc')) { const nr = newRow(3, '', { link: sc }); rows.splice(subtreeEnd(i), 0, nr); }
              }
              touch();
            }}><Icon n="doc" /><span>Add rows for my scenes</span></button>
          )}
        </p>
      </div>
    </div>
  );
}

// ---------- cast: who is in each chapter, and how much of it ----------
// A column per chapter, a row per character or place. The bar's height is the share of the chapter's scenes they are in;
// a ring means they are only talked about there. Colours are the character's part in the story.
function CastMap() {
  const [kinds, setKinds] = useState({ Character: true, Place: true });
  const [roles, setRoles] = useState(() => new Set());
  const chs = chaptersIn();
  const data = chs.map(c => {
    const scenes = docsUnder(c);
    const per = new Map();
    for (const d of scenes) for (const [id, v] of castOf(d)) { const o = per.get(id) || { p: 0, m: 0 }; o[v]++; per.set(id, o); }
    return { id: c, scenes: scenes.length, per };
  });
  const totalScenes = data.reduce((t, c) => t + c.scenes, 0) || 1;
  const order = [...rolesList().map(r => r[0]), ''];
  let list = wikiEntries().filter(e => (e.kind === 'Character' || e.kind === 'Place') && kinds[e.kind]).map(e => {
    let pc = 0, ps = 0, mc = 0;
    for (const c of data) { const o = c.per.get(e.id); if (!o) continue; if (o.p) { pc++; ps += o.p; } else if (o.m) mc++; }
    return { e, pc, ps, mc };
  }).filter(x => x.pc + x.mc > 0);
  if (roles.size) list = list.filter(x => x.e.kind !== 'Character' || roles.has(x.e.role || ''));
  list.sort((a, b) => (a.e.kind === b.e.kind ? 0 : a.e.kind === 'Character' ? -1 : 1) || order.indexOf(a.e.role || '') - order.indexOf(b.e.role || '') || b.ps - a.ps || a.e.title.localeCompare(b.e.title));
  const part = c => partsAbove(c)[0] || '';
  const bands = [];
  chs.forEach((c, i) => { const pt = part(c), last = bands[bands.length - 1]; if (last && last.pt === pt) last.n++; else bands.push({ pt, n: 1, i }); });
  const CW = 30;
  if (!chs.length) return <div class="empty"><p>Add chapters to the manuscript and the cast shows up here.</p></div>;
  if (!wikiEntries().some(e => e.kind === 'Character' || e.kind === 'Place')) return <div class="empty"><p>Add characters and places to the story wiki. Names that appear in a scene count as being there. In a scene’s Wiki tab you can mark someone as only mentioned, or add someone who is there without being named.</p></div>;
  const toggleRole = r => { const n = new Set(roles); n.has(r) ? n.delete(r) : n.add(r); setRoles(n); };
  return (<>
    <div class="th-pick cast-pick">
      <span class="tags">
        {['Character', 'Place'].map(k => <button key={k} class={`tag ${kinds[k] ? 'on' : ''}`} aria-pressed={kinds[k]} onClick={() => setKinds({ ...kinds, [k]: !kinds[k] })}>{k}s</button>)}
      </span>
      <span class="cast-legend">
        {[...rolesList(), ['', 'Part not set', UNSET_COLOR]].map(([v, label, col]) => <button key={v} class={`lg ${roles.has(v) ? 'on' : ''}`} aria-pressed={roles.has(v)} title={`Show only: ${label}`} onClick={() => toggleRole(v)}><i style={`background:${col}`} />{label}</button>)}
        <span class="lg"><i style={`background:${PLACE_COLOR}`} />Place</span>
        <span class="lg"><i class="ring" />Only mentioned</span>
      </span>
    </div>
    <div class="cast-wrap">
      <div class="cast" style={`--cw:${CW}px`}>
        <div class="cast-head">
          <div class="cast-name" />
          <div class="cast-cols">
            <div class="cast-bands">{bands.map(b => <span key={b.i} style={`width:${b.n * CW}px`} title={b.pt ? N(b.pt)?.title : ''}>{b.pt ? N(b.pt)?.title : ''}</span>)}</div>
            <div class="cast-nums">{chs.map((c, i) => <button key={c} style={`width:${CW}px`} title={chapterName(c)} onClick={() => openNode(c)}>{i + 1}</button>)}</div>
          </div>
        </div>
        {list.map(({ e, pc, ps, mc }) => {
          const col = roleColor(e);
          return (
            <div class="cast-row" key={e.id}>
              <button class="cast-name" title="Open the wiki page" onClick={() => { closeDialog(); S.ui.wpage = e.id; openDialog('wiki'); }}>
                <i style={`background:${col}`} /><b>{e.title}</b><small>{pc} of {chs.length} ch · {Math.round(100 * ps / totalScenes)}% of scenes{mc ? ` · talked about in ${mc} more` : ''}</small>
              </button>
              <div class="cast-cols">{data.map((c, i) => {
                const o = c.per.get(e.id) || { p: 0, m: 0 }, frac = c.scenes ? o.p / c.scenes : 0;
                const tip = o.p ? `${e.title} in ${chapterName(c.id)}: in ${o.p} of ${c.scenes} scene${c.scenes === 1 ? '' : 's'}${o.m ? `, talked about in ${o.m} more` : ''}` : o.m ? `${e.title} in ${chapterName(c.id)}: only talked about` : `${e.title} is not in ${chapterName(c.id)}`;
                return (
                  <button key={c.id} class={`cast-cell ${o.p ? 'p' : o.m ? 'm' : ''}`} style={`width:${CW}px;--c:${col}`} title={tip} aria-label={tip} onClick={() => openNode(c.id)}>
                    {o.p > 0 && <i style={`height:${Math.max(18, frac * 100)}%`} />}
                    {o.p === 0 && o.m > 0 && <u />}
                    {o.p > 0 && o.m > 0 && <u class="dot" />}
                  </button>);
              })}</div>
            </div>);
        })}
        {!list.length && <p class="muted" style="padding:16px">Nothing matches that filter.</p>}
      </div>
    </div>
    <p class="muted small cast-note">A name in a scene counts as being there. Open a scene’s Wiki tab to mark someone as only mentioned, or to add someone who is there without being named. Set a character’s part in the story on their wiki page.</p>
  </>);
}
