// The app shell: binder, top bar, editor stage, status bar, inspector.
import { Component } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { VERSION } from './version.js';
import {
  S, N, emit, on, toast, ask, openDialog, closeDialog, closeModal, setPref,
  togglePause, addNear, addNode, moveNode, trashNode, restoreNode, purgeNode, emptyTrash, duplicateNode, setMeta, toggleOpen, select,
  setText, rootOf, docsUnder, wcOf, chapterOf, chapterName, isChapter, hasParts, pathTitles, isRoot, isInside, setMode, sessionActive, dayStats, dayGoal, finishEditing, parkedSession, parkedTime, dockPop, addPicture, rememberPlaces, movedToast, undoMove,
  passTouch, passDone, passProgress, sceneProgress, listSnaps, addSnap, restoreSnap, touch,
} from './store.js';
import { makeEditor, makePlain } from './editor.js';
import { ed, gotoDoc, openNote, newNote, closeNote, saveNote, linkNote, colourNote, deleteNote, noteMark, notesLinkingTo, clearMark, lensInfo, runLens, lensSoon, toggleLens, addToDictionary, spellIgnore, spellUnignore, keepGrammar, markExtra, splitScene, lensIgnore, lensUnignore, LENS_NAMES, noteTyping } from './edref.js';
import { suggest, addWords } from './spell.js';
import { ReleaseDialog, dueCount } from './release.jsx';
import { Pomo, PomoSettings } from './pomo.jsx';
import { Scenery } from './scenery.jsx';
import { closePicker, pickerOpen } from './picker.js';
import { Icon, Blot, Btn, Seg, Dialog, ModalHost, Toasts, MenuHost, openMenu, beginDrag, isDragging, touchLike, pointerKind, keepFocus, useStore, Field, Check, LiveInput, Num } from './ui.jsx';
import { fmtNum, fmtHm, fmtClock, fmtDur, fmtTime, dayKey, findMarks, countWords, inlinePlain, inlineHtml, stripMarks, mdBlocks, hash, debounce } from './util.js';
import { Corkboard, TrashView, StatsDialog, CompileDialog, SettingsDialog, ProjectsDialog, copyChapterRR, THEMES } from './panels.jsx';
import { MarkupView, useInk, align, pathOf } from './ink.jsx';
import { db } from './db.js';
import { ManuscriptView, jumpMenu } from './manuscript.jsx';
import { CardStacks, GridView, newStacks, newGrid } from './boards.jsx';
import { checkGrammar } from './lens.js';
import { syncNow, backupNow, shareProject } from './sync.js';
import { pickAndImportFiles, pickAndImportFolder } from './convert.js';
import { OutlinePanel } from './outline.jsx';
import { OutlineDialog, WikiDialog, WikiTab, WikiCard, openWikiPage, ReplaceDialog, DiffView, PopOut, WikiListsEditor } from './story.jsx';
import { FindBar, openFind, closeFind } from './find.jsx';
import { PlanBox } from './plan.jsx';
import { Reader, openReader } from './reader.jsx';
import { runTidy, tidyCount, scopeIds } from './tidy.js';
import { partById, actColor, mentionsIn, chapterPart, rowColor, moveChapterRow, startWriting, written, subtreeEnd, wikiEntries, createEntry, newRow, kindsList, findEntry } from './story.js';

const narrow = () => matchMedia('(max-width: 900px)').matches;
function addBoard(type, parentId) {
  const par = parentId && N(parentId)?.type === 'folder' && rootOf(parentId) !== 'trash' ? parentId : 'notes';
  const id = addNode(par, type, { title: type === 'cards' ? 'Card stacks' : 'Grid', meta: { data: type === 'cards' ? newStacks() : newGrid() } });
  select(id);
}
// select a name in the text, tap Add to wiki, pick what it is
function addSelectionToWiki(e, api = ed.api) {
  const sel = api && api.sel && api.sel();
  const t = sel && !sel.empty ? api.text().slice(sel.from, sel.to).replace(/\s+/g, ' ').trim() : '';
  if (!t) return toast('Select a name or word in the text first, then tap Add to wiki.');
  if (t.length > 60) return toast('That is too long for a wiki name. Select just the name.');
  const ex = findEntry(t);
  if (ex) return toast(`“${ex.title}” is already in the wiki.`, { action: { label: 'Open', fn: () => openWikiPage(ex.id) } });
  openMenu(e, [{ head: `Add “${t.length > 28 ? t.slice(0, 28) + '…' : t}” to the wiki as` }, ...kindsList().map(k => ({ label: k, icon: 'book', fn: () => { const id = createEntry(t, k); setTimeout(runLens, 60); toast(`Added “${t}” as a ${k.toLowerCase()}. Its name is underlined now.`, { action: { label: 'Open page', fn: () => openWikiPage(id) } }); } }))]);
}
const wikiOptions = () => wikiEntries().map(e => ({ label: e.title, detail: e.kind, aka: e.aliases }));
// a status or label no longer in the project's list still shows as the current choice instead of "No status"
const withCurrent = (opts, cur) => (cur && !opts.some(o => o[0] === cur) ? [...opts, [cur, `${cur} (not in the list)`]] : opts);
const showCard = (name, r, isId, hover = false) => { S.ui.wcard = { [isId ? 'id' : 'name']: name, x: r.left, y: r.bottom, top: r.top, hover }; emit(); };

// ---------- binder ----------
function Binder() {
  const p = S.p;
  const [renaming, setRenaming] = useState(null);
  const tree = useRef();
  const H = useRef({}).current; // the latest handlers, for rows that skip re-rendering
  const rows = [];
  const walk = (id, depth) => {
    const n = N(id);
    if (!n) return;
    rows.push({ n, depth });
    if (n.type === 'folder' && p.local.open[id]) n.children.forEach(c => walk(c, depth + 1));
  };
  const followed = p.followOutline && p.rows.length > 0;
  const nested = followed && hasParts();
  if (nested) {
    // a book with parts keeps its folders in the binder; planned chapters wait after the chapter they follow
    const after = new Map(), lead = [];
    let prevCh = null;
    for (const r of p.rows) {
      if (r.level !== 2) continue;
      if (written(r) && isChapter(r.link)) prevCh = r.link;
      else if (prevCh) { if (!after.has(prevCh)) after.set(prevCh, []); after.get(prevCh).push(r); }
      else lead.push(r);
    }
    const ghosts = S.prefs.ghosts !== false;
    const walkG = (id, depth) => {
      const n = N(id);
      if (!n) return;
      rows.push({ n, depth });
      if (n.type === 'folder' && p.local.open[id]) n.children.forEach(c => walkG(c, depth + 1));
      if (ghosts && after.has(id)) for (const r of after.get(id)) rows.push({ ghost: r, depth });
    };
    rows.push({ n: N('manuscript'), depth: 0 });
    if (p.local.open.manuscript) {
      if (ghosts) lead.forEach(r => rows.push({ ghost: r, depth: 1 }));
      N('manuscript').children.forEach(c => walkG(c, 1));
    }
  } else if (followed) {
    rows.push({ n: N('manuscript'), depth: 0 });
    if (p.local.open.manuscript) {
      let hide = false;
      const shown = new Set();
      for (const r of p.rows) {
        if (r.level === 1) { hide = p.local.open['act:' + r.id] === false; rows.push({ act: r, depth: 1, closed: hide }); }
        else if (r.level === 2 && written(r) && N(r.link).parent === 'manuscript') { shown.add(r.link); if (!hide) walk(r.link, 1); }
        else if (r.level === 2 && !hide && S.prefs.ghosts !== false) rows.push({ ghost: r, depth: 1 });
      }
      N('manuscript').children.filter(c => !shown.has(c)).forEach(c => walk(c, 1));
    }
  } else walk('manuscript', 0);
  walk('notes', 0);
  rows.push({ scratch: true, depth: 0 });
  walk('trash', 0);
  const actWords = r => { const i = p.rows.indexOf(r); return p.rows.slice(i + 1, subtreeEnd(i)).filter(x => x.level === 2 && written(x)).reduce((t, x) => t + wcOf(x.link), 0); };
  const toOutline = rowId => { S.ui.olview = 'outline'; S.ui.focusRow = { id: rowId }; openDialog('outline'); };
  const actMenu = (e, r) => openMenu(e, [
    { label: 'Open in the outline', icon: 'doc', fn: () => toOutline(r.id) },
    { label: 'Plan a new chapter in this arc', icon: 'plus', fn: () => { const i = p.rows.indexOf(r); const nr = newRow(2, ''); p.rows.splice(subtreeEnd(i), 0, nr); touch(); toOutline(nr.id); } },
  ]);
  const ghostMenu = (e, r) => openMenu(e, [
    { label: 'Start writing this chapter', icon: 'type', fn: () => { const sc = startWriting(r.id); if (sc) select(sc); } },
    { label: 'Open in the outline', icon: 'doc', fn: () => toOutline(r.id) },
    { label: S.prefs.ghosts === false ? '' : 'Hide planned chapters in the binder', icon: 'eye', fn: () => setPref('ghosts', false) },
  ].filter(x => x.label));

  const rename = id => { if (!isRoot(id)) setRenaming(id); };
  const menu = (e, n) => {
    e.preventDefault();
    e.stopPropagation();
    const p = S.p;
    n = N(n.id) || n;
    const id = n.id, inTrash = rootOf(id) === 'trash';
    const copyMd = () => {
      const text = docsUnder(id).map(d => stripMarks(S.texts[d] || '')).join('\n\n* * *\n\n');
      navigator.clipboard.writeText(text).then(() => toast('Copied as Markdown'));
    };
    if (id === 'trash') return openMenu(e, [{ label: 'Empty trash', icon: 'trash', danger: true, fn: confirmEmpty }]);
    if (isRoot(id)) return openMenu(e, [
      { label: 'Add scene', icon: 'doc', fn: () => { select(id); addNear('doc'); } },
      { label: 'Add folder', icon: 'folder', fn: () => { select(id); addNear('folder'); } },
      { label: 'Add card stacks', icon: 'stack', fn: () => addBoard('cards', id) },
      { label: 'Add a grid (whiteboard)', icon: 'grid', fn: () => addBoard('grid', id) },
      ...(id === 'manuscript' && p.followOutline && S.prefs.ghosts === false ? [{ label: 'Show planned chapters', icon: 'eye', fn: () => setPref('ghosts', true) }] : []),
      '-',
      { label: 'Import files here…', icon: 'import', fn: () => pickAndImportFiles(id) },
      { label: 'Import a whole folder here…', icon: 'folder', fn: () => pickAndImportFolder(id) },
    ]);
    if (inTrash) return openMenu(e, [
      { label: 'Restore', icon: 'undo', fn: () => restoreNode(id) },
      { label: 'Delete forever', icon: 'trash', danger: true, fn: () => confirmPurge(id) },
    ]);
    openMenu(e, [
      { label: 'Rename', icon: 'type', fn: () => rename(id) },
      n.type === 'folder' && { label: 'Add scene inside', icon: 'doc', fn: () => { select(id); addNear('doc'); } },
      n.type === 'folder' && rootOf(id) === 'manuscript' && { select: 'This folder is', value: n.tier || '', options: [['', 'Automatic'], ['arc', 'An arc'], ['subarc', 'A sub-arc'], ['chapter', 'A chapter']], fn: v => setMeta(id, { tier: v }) },
      n.type === 'folder' && { label: 'Add card stacks inside', icon: 'stack', fn: () => addBoard('cards', id) },
      n.type === 'folder' && { label: 'Add a grid inside', icon: 'grid', fn: () => addBoard('grid', id) },
      (n.type === 'doc' || n.type === 'cards' || n.type === 'grid') && { label: 'Add card stacks next to this', icon: 'stack', fn: () => addBoard('cards', n.parent) },
      (n.type === 'doc' || n.type === 'cards' || n.type === 'grid') && { label: 'Add a grid next to this', icon: 'grid', fn: () => addBoard('grid', n.parent) },
      n.type === 'doc' && { label: 'Duplicate', icon: 'doc', fn: () => duplicateNode(id) },
      (n.type === 'doc' || n.type === 'folder') && { label: 'Open in a floating window (Space)', icon: 'popout', fn: () => { S.ui.pop = id; emit(); } },
      '-',
      rootOf(id) === 'manuscript' && { label: 'Copy for Royal Road', icon: 'book', fn: () => copyChapterRR(id) },
      { label: 'Copy as Markdown', icon: 'export', fn: copyMd },
      { label: n.type === 'folder' ? 'Import files into this folder…' : 'Import files next to this…', icon: 'import', fn: () => pickAndImportFiles(n.type === 'folder' ? id : n.parent) },
      { label: n.type === 'folder' ? 'Import a whole folder into this…' : 'Import a whole folder next to this…', icon: 'folder', fn: () => pickAndImportFolder(n.type === 'folder' ? id : n.parent) },
      '-',
      (n.type === 'doc' || n.type === 'folder') && { select: 'Status', value: n.status || '', options: withCurrent([['', 'No status'], ...p.settings.statuses.map(st => [st.name, st.name])], n.status), fn: v => setMeta(id, { status: v }) },
      (n.type === 'doc' || n.type === 'folder') && { select: 'Label', value: n.label || '', options: withCurrent([['', 'No label'], ...p.settings.labels.map(l => [l.name, l.name])], n.label), fn: v => setMeta(id, { label: v }) },
      '-',
      { label: 'Move to…', icon: 'folder', fn: ev => moveToMenu(ev, [id]) },
      { label: 'Select several…', icon: 'check', fn: () => { S.ui.selMode = true; S.ui.multi = [id]; emit(); } },
      { label: 'Move to trash', icon: 'trash', danger: true, fn: () => { const t = N(id).title; rememberPlaces([id]); trashNode(id); movedToast(`Moved “${t}” to the trash.`); } },
    ]);
  };
  const drag = (e, n) => {
    if (isRoot(n.id) || H.renaming || S.ui.selMode) return;
    const id = n.id, p = S.p;
    n = N(id) || n;
    const group = picked().includes(id) && picked().length > 1 ? picked() : [id];
    beginDrag(e, {
      label: group.length > 1 ? `${group.length} items` : n.title, scroller: () => tree.current,
      hold: (x, y) => { select(id); menu({ preventDefault() {}, stopPropagation() {}, clientX: x, clientY: y }, n); },
      find(x, y) {
        const el = document.elementFromPoint(x, y)?.closest('.row[data-nid], .row[data-actid]');
        if (!el) return null;
        if (el.dataset.actid) return (n.type === 'doc' || n.type === 'folder') && rootOf(id) !== 'trash' ? { el, pos: 'in', act: el.dataset.actid } : null;
        const tid = el.dataset.nid, tn = N(tid);
        if (!tn || group.some(g => tid === g || isInside(tid, g))) return null;
        const r = el.getBoundingClientRect(), rel = (y - r.top) / r.height;
        const open = tn.type === 'folder' && p.local.open[tid] && tn.children.length;
        if (isRoot(tid)) return { el, pos: 'in', tid };
        if (tn.type === 'folder') {
          if (rel < 0.28) return { el, pos: 'before', tid };
          if (rel > 0.72) return open ? { el, pos: 'in', tid, first: true } : { el, pos: 'after', tid };
          return { el, pos: 'in', tid };
        }
        return { el, pos: rel < 0.5 ? 'before' : 'after', tid };
      },
      drop({ pos, tid, first, act }) {
        rememberPlaces(group);
        if (act) { for (const g of group) { if (N(g).parent !== 'manuscript') moveNode(g, 'manuscript'); moveChapterRow(g, { rowId: act }, 'start'); } }
        else if (group.length > 1) moveGroup(group, tid, pos, first);
        else {
          const tn = N(tid);
          if (pos === 'in') moveNode(id, tid, first ? 0 : undefined);
          else {
            const i = N(tn.parent).children.indexOf(tid);
            moveNode(id, tn.parent, pos === 'before' ? i : i + 1);
            // in an outline-led book, dropping beside a chapter puts it in that chapter's act
            if (p.followOutline && p.rows.length && isChapter(tid) && isChapter(id)) moveChapterRow(id, { chapterId: tid }, pos);
          }
        }
        const into = act ? 'that arc' : pos === 'in' ? `“${N(tid).title}”` : null;
        movedToast(`Moved ${group.length > 1 ? group.length + ' items' : `“${N(id).title}”`}${into ? ' into ' + into : ''}.`);
      },
    });
  };

  H.order = rows.filter(r => r.n).map(r => r.n.id);
  Object.assign(H, { menu, drag, rename, renaming, setRenaming, pick: (e, id) => pickRow(e, id, H.order) });
  const multi = picked();
  const due = dueCount();
  return (
    <aside class="binder" aria-label="Binder">
      <header class="b-head">
        <button class="proj" onClick={() => openDialog('projects')} title="Projects">
          <Blot s={22} /><span>{p.name}</span><Icon n="down" s={14} />
        </button>
        <nav class="b-tools" aria-label="Project tools">
          <Btn icon="search" title="Search and jump (Ctrl+P)" cap="Search" onClick={() => { S.ui.palette = true; emit(); }} />
          <Btn icon="chart" title="Writing stats" cap="Stats" onClick={() => openDialog('stats')} />
          <Btn icon="outline" title="Outline" cap="Outline" onClick={() => openDialog('outline')} />
          <Btn icon="book" title="Story wiki" onClick={() => openDialog('wiki')} cap="Wiki" />
          <Btn icon="calendar" title="Release tracker" cap="Release" cls={due ? 'due' : ''} aria-label={due ? `Release tracker, ${due} chapter${due > 1 ? 's' : ''} due` : 'Release tracker'} onClick={() => openDialog('release')} />
          <Btn icon="export" title="Compile and export" cap="Compile" onClick={() => openDialog('compile')} />
          <Btn icon="sliders" title="Settings" onClick={() => openDialog('settings')} cap="Settings" />
        </nav>
      </header>
      {(S.ui.selMode || multi.length > 1) && <MultiBar ids={multi} />}
      <div class={`tree ${S.ui.selMode ? 'picking' : ''}`} ref={tree} role="tree" aria-multiselectable="true">
        {rows.map(({ n, depth, act, ghost, closed, scratch }) => {
          if (scratch) return (
            <div key="scratch" class={`row scratch ${S.ui.pop === 'scratch' ? 'sel' : ''}`} style={`--d:0`} role="treeitem" title="A page for loose ideas that stays open as a floating window" onClick={() => { S.ui.pop = S.ui.pop === 'scratch' ? null : 'scratch'; emit(); }}>
              <span class="tw" /><span class="r-ico"><Icon n="note" s={15} /></span><span class="r-title">Project scratchpad</span><span class="r-wc">{S.p.scratch.trim() ? fmtNum(countWords(S.p.scratch)) : ''}</span>
            </div>
          );
          if (act) return (
            <div key={act.id} class="row act" data-actid={act.id} style={`--d:${depth};--pc:${actColor(act)}`} role="treeitem" aria-expanded={!closed}
              onClick={() => { p.local.open['act:' + act.id] = !!closed; emit(); }} onContextMenu={e => { e.preventDefault(); actMenu(e, act); }}>
              <span class="tw"><Icon n={closed ? 'right' : 'down'} s={14} /></span>
              <i class="r-act" /><span class="r-title">{act.text || 'Untitled arc'}</span>
              <span class="r-wc">{fmtNum(actWords(act))}</span>
              <button class="r-more no-drag" aria-label="Arc actions" onClick={e => { e.stopPropagation(); actMenu(e, act); }}><Icon n="more" s={16} /></button>
            </div>
          );
          if (ghost) return (
            <div key={ghost.id} class="row ghost" style={`--d:${depth};--pc:${rowColor(ghost)}`} role="treeitem" title="Planned in the outline, not written yet" onClick={e => ghostMenu(e, ghost)}>
              <span class="tw" /><span class="r-ico"><Icon n="doc" s={15} /></span>
              <span class="r-title">{ghost.text || 'Planned chapter'}</span><span class="r-wc">planned</span>
            </div>
          );
          const id = n.id, open = !!p.local.open[id];
          const lab = n.label && p.settings.labels.find(l => l.name === n.label);
          const stat = n.status && p.settings.statuses.find(s => s.name === n.status);
          const prog = S.mode === 'edit' && n.type === 'doc' && rootOf(id) === 'manuscript' ? sceneProgress(id) : null;
          const pt = n.parent === 'manuscript' && p.rows.length > 0 && !p.followOutline ? partById(chapterPart(id)) : null;
          const wc = id === 'trash' ? String(n.children.length || '') : n.type === 'cards' || n.type === 'grid' ? '' : fmtNum(wcOf(id));
          const r = { id, depth, open, sel: S.sel === id, edit: renaming === id, lab: lab ? lab.color : '', stat: stat ? stat.color + '\u0001' + stat.name : '', prog, part: pt ? actColor(pt) + '\u0001' + pt.text : '', wc };
          r.picked = multi.includes(id); r.mode = !!S.ui.selMode;
          const sig = [p.id, n.type, n.title, n.tier || '', n.alt ? 1 : 0, n.kind ? 1 : 0, depth, open, r.sel, r.edit, r.lab, r.stat, prog, r.part, wc, r.picked, r.mode].join('\u0002');
          return <BRow key={id} sig={sig} r={r} H={H} />;
        })}
      </div>
      <footer class="b-foot">
        <Btn icon="plus" label="Scene" onClick={() => addNear('doc')} title="New scene" />
        <Btn icon="folder" label="Folder" onClick={() => addNear('folder')} title="New folder" />
        <Btn icon="stack" title="New card stacks or grid" onClick={e => openMenu(e, [
          { label: 'Card stacks', icon: 'stack', fn: () => addBoard('cards', N(S.sel)?.type === 'folder' && rootOf(S.sel) === 'notes' ? S.sel : 'notes') },
          { label: 'Grid (whiteboard)', icon: 'grid', fn: () => addBoard('grid', N(S.sel)?.type === 'folder' && rootOf(S.sel) === 'notes' ? S.sel : 'notes') },
        ])} />
        <Btn icon="shield" title={S.bak.name ? `Back up now to ${S.bak.name}` : 'Back up now'} onClick={async () => { const where = await backupNow(true); if (where) toast(`Backup saved to ${where}.`); }} />
        <Btn icon="share" title="Send this whole project to another device (Quick Share)" onClick={doShare} />
        <Btn icon="check" title="Pick several scenes or chapters (tick boxes)" active={!!S.ui.selMode} onClick={() => { S.ui.selMode = !S.ui.selMode; S.ui.multi = S.ui.selMode && S.sel && !isRoot(S.sel) ? [S.sel] : []; emit(); }} />
        <span class="spacer" />
        <SyncBadge />
      </footer>
    </aside>
  );
}
// One binder row. Rows only redraw when something they show has changed (sig), which keeps typing and other updates
// quick in a book with hundreds of scenes. Handlers come from H, so they are always the Binder's latest ones.
class BRow extends Component {
  shouldComponentUpdate(np) { return np.sig !== this.props.sig; }
  render({ r, H }) {
    const id = r.id, n = N(id);
    if (!n) return null;
    const root = isRoot(id);
    const [stCol, stName] = r.stat ? r.stat.split('\u0001') : [];
    const [ptCol, ptName] = r.part ? r.part.split('\u0001') : [];
    return (
      <div class={`row ${n.type} ${r.sel ? 'sel' : ''} ${r.picked ? 'picked' : ''} ${root ? 'root' : ''}`} data-nid={id} style={`--d:${r.depth}`}
        role="treeitem" aria-selected={r.sel || r.picked} aria-expanded={n.type === 'folder' ? r.open : undefined}
        onClick={e => { if (isDragging() || H.pick(e, id)) return; if (S.view === 'side' && S.ui.half === 'side' && N(id)?.type === 'doc' && rootOf(id) !== 'trash' && id !== S.sel) { S.ui.side = id; emit(); if (narrow()) { S.ui.binder = false; emit(); } return; } select(id); if (narrow() && N(id)?.type === 'doc') { S.ui.binder = false; emit(); } }}
        onDblClick={() => H.rename(id)} onContextMenu={e => { if (touchLike()) { e.preventDefault(); return; } H.menu(e, N(id)); }}
        onPointerDown={e => { if (e.pointerType === 'pen' && (e.button === 2 || e.button === 5 || (e.buttons & 2))) { H.menu(e, N(id)); return; } H.drag(e, N(id)); }}>
        {n.type === 'folder'
          ? <button class="tw no-drag" aria-label={r.open ? 'Collapse' : 'Expand'} onClick={e => { e.stopPropagation(); toggleOpen(id); }}><Icon n={r.open ? 'down' : 'right'} s={14} /></button>
          : <span class="tw" />}
        {r.mode && !root && <span class={`r-tick ${r.picked ? 'on' : ''}`} aria-hidden="true">{r.picked && <Icon n="check" s={13} />}</span>}
        {ptCol && <i class="r-part" style={`background:${ptCol}`} title={ptName} />}
        {!root && <span class="r-ico" style={r.lab ? `color:${r.lab}` : ''}><Icon n={n.type === 'folder' ? 'folder' : n.type === 'cards' ? 'stack' : n.type === 'grid' ? 'grid' : n.kind ? 'book' : 'doc'} s={15} /></span>}
        {r.edit
          ? <input class="r-edit" value={n.title} ref={el => { if (el && !el.dataset.on) { el.dataset.on = 1; el.focus(); el.select(); } }} onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
              onBlur={e => { const v = e.target.value.trim(); const cur = N(id); if (cur && v && v !== cur.title) setMeta(id, { title: v }); H.setRenaming(null); }}
              onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = N(id)?.title || ''; e.target.blur(); } }} />
          : <span class="r-title">{n.title}</span>}
        {n.type === 'folder' && n.tier && <span class={`r-tier t-${n.tier}`}>{n.tier === 'subarc' ? 'Sub-arc' : n.tier === 'arc' ? 'Arc' : 'Chapter'}</span>}
        {n.type === 'doc' && n.alt && <span class="r-tier t-alt" title="Another version of a scene. It is not part of the book until you make it the active one in the outline.">Alt</span>}
        {stCol && <span class="r-stat" style={`background:${stCol}`} title={`Status: ${stName}`} />}
        {r.prog > 0 && r.prog < 1 && <span class="r-prog" style={`--v:${r.prog}`} title={`${Math.round(r.prog * 100)}% read through in this edit pass`} />}
        {r.prog >= 1 && <span class="r-done" title="Read through to the end in this edit pass"><Icon n="check" s={14} /></span>}
        <span class="r-wc">{r.wc}</span>
        {r.sel && <button class="r-more no-drag" aria-label="More actions" onClick={e => H.menu(e, N(id))}><Icon n="more" s={16} /></button>}
      </div>
    );
  }
}

async function doShare() {
  const r = await shareProject();
  if (r === 'saved') toast('This browser cannot share files directly, so the backup zip was saved instead. Send that file to your other device.');
}
async function confirmPurge(id) {
  if (await ask({ title: `Delete “${N(id).title}” forever?`, body: 'This removes it and its version history from this device.', ok: 'Delete forever', danger: true })) purgeNode(id);
}
async function confirmEmpty() {
  const n = N('trash').children.length;
  if (n && await ask({ title: 'Empty the trash?', body: `${n} item${n > 1 ? 's' : ''} will be deleted forever.`, ok: 'Empty trash', danger: true })) emptyTrash();
}

function SyncBadge() {
  const s = S.sync;
  if (!s.linked) return <button class="sync off" onClick={() => openDialog('settings', { tab: 'files' })} title="Choose where on this device your scenes are saved as files">Choose folder</button>;
  const label = { ok: 'Saved to folder', busy: s.checking ? (s.done ? `Checking… ${s.done} files` : 'Checking for changes…') : s.done ? `Saving… ${s.done} files` : 'Saving…', perm: 'Reconnect folder', err: 'Folder problem', off: 'Folder' }[s.state] || 'Folder';
  return (
    <button class={`sync ${s.state}`} title={s.state === 'err' || s.msg ? s.msg : `Project folder: ${s.name}`}
      onClick={() => (s.state === 'perm' ? syncNow(true) : s.state === 'err' ? openDialog('settings', { tab: 'files' }) : syncNow(true))}>
      <i />{label}
    </button>
  );
}

// ---------- right-click (or S Pen button) on the text ----------
// Touch keeps Android's own menu (copy, paste, select all); a mouse or pen gets Blot's. Shift with right-click shows the browser's.
const HL_HEX = { y: 'var(--hc-y)', r: 'var(--hc-r)', g: 'var(--hc-g)', b: 'var(--hc-b)', p: 'var(--hc-p)' };
const TC_SW = { r: '#d9473f', y: '#c99a1a', g: '#3a9a57' };
// Tidy, for this scene, its chapter or the whole book; each line says how many it would fix
function tidyMenu(e, id) {
  if (!id) return;
  const scopes = [['scene', 'This scene'], ...(chapterOf(id) && chapterOf(id) !== id ? [['chapter', 'This chapter']] : []), ['book', 'The whole book']];
  const items = [];
  for (const [sc, name] of scopes) {
    const ids = scopeIds(sc, id);
    items.push({ head: name });
    for (const k of ['blank', 'spaces']) {
      const c = tidyCount(k, ids);
      items.push({ label: `${k === 'blank' ? 'Remove empty lines between paragraphs' : 'Fix double spaces'}${c ? ` (${fmtNum(c)})` : ' (none)'}`, icon: k === 'blank' ? 'list' : 'type', fn: () => runTidy(k, ids) });
    }
  }
  openMenu(e, items);
}

function editorMenu(e, api, docId, main, fromButton) {
  if (!api || api.plain || e.shiftKey || (pointerKind() === 'touch' && !fromButton)) return;
  const view = api.view;
  e.preventDefault();
  let sel = api.sel();
  const pos = fromButton ? sel.head : view.posAtCoords({ x: e.clientX, y: e.clientY });
  // a right-click outside the selection moves the cursor there first, as in any editor
  // (without scrolling: the text stays where it is and the menu fits around it)
  if (pos != null && (sel.empty || pos < sel.from || pos > sel.to)) { view.dispatch({ selection: { anchor: pos } }); view.focus(); sel = api.sel(); }
  const text = sel.empty ? '' : api.text().slice(sel.from, sel.to);
  const back = fn => () => { fn(); api.focus(); };
  const items = [];
  const sp = main && pos != null ? lensInfo.spell.find(m => m.from <= pos && pos <= m.to && api.text().slice(m.from, m.to) === m.word) : null;
  if (sp) {
    items.push({ head: `“${sp.word}” is not in the dictionary` });
    for (const sg of suggest(sp.word).slice(0, 4)) items.push({ label: sg, icon: 'check', fn: back(() => { api.replace(sp.from, sp.to, sg); emit(); }) });
    items.push({ label: `Ignore “${sp.word}” in this scene`, icon: 'eye', fn: back(() => spellIgnore(docId, sp.word)) }, { label: `Add “${sp.word}” to the dictionary`, icon: 'plus', fn: () => addToDictionary(sp.word) }, '-');
  }
  // prose lens flags under the cursor: keep this one as written
  const lz = main && pos != null ? lensInfo.ranges.filter(r => r.from <= pos && pos <= r.to) : [];
  for (const r of lz.slice(0, 2)) items.push({ label: `Keep ${r.kind === 'long' ? 'this long sentence' : `“${api.text().slice(r.from, r.to).slice(0, 24)}”`} here (${LENS_NAMES[r.kind] || 'lens'})`, icon: 'eye', fn: back(() => lensIgnore(docId, r)) });
  if (lz.length) items.push('-');
  if (text) {
    items.push(
      { label: 'Cut', icon: 'x', fn: back(() => navigator.clipboard.writeText(text).then(() => api.replace(sel.from, sel.to, '')).catch(() => toast('Blot was not allowed to use the clipboard.'))) },
      { label: 'Copy', icon: 'doc', fn: back(() => navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => toast('Blot was not allowed to use the clipboard.'))) },
    );
  }
  items.push({ label: 'Paste', icon: 'import', fn: back(() => navigator.clipboard.readText().then(t => { const s = api.sel(); if (t) api.replace(s.from, s.to, t); }).catch(() => toast('Blot was not allowed to read the clipboard. Use Ctrl+V instead.'))) });
  const lk = pos != null ? [...api.text().matchAll(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g)].find(m => m.index <= pos && pos <= m.index + m[0].length) : null;
  if (lk) items.push({ label: 'Open link', icon: 'link', fn: () => window.open(lk[2], '_blank', 'noopener') }, { label: 'Remove link (keep the words)', icon: 'x', fn: back(() => api.replace(lk.index, lk.index + lk[0].length, lk[1])) }, '-');
  if (text) {
    items.push('-',
      { label: 'Bold', icon: 'bold', fn: back(() => api.bold()) },
      { label: 'Link to a web page…', icon: 'link', fn: () => addLink(api) },
      { label: 'Italic', icon: 'italic', fn: back(() => api.italic()) },
      { head: 'Highlight' },
      ...Object.entries(HL_HEX).map(([c, col]) => ({ swatch: col, name: 'Highlight ' + { y: 'yellow', r: 'red', g: 'green', b: 'blue', p: 'purple' }[c], fn: back(() => { setPref('hlColor', c); api.highlight(c); }) })),
      { head: 'Text colour' },
      ...Object.entries(TC_SW).map(([c, col]) => ({ swatch: col, name: 'Text ' + { r: 'red', y: 'yellow', g: 'green' }[c], fn: back(() => api.textColor(c)) })),
      { label: 'Normal text colour', icon: 'tcolor', fn: back(() => api.textColor('none')) },
      '-',
      { label: 'Add a note', icon: 'note', fn: () => newNote(api, docId) },
      { label: 'Link to another part of the book…', icon: 'arrow', fn: () => newNote(api, docId, { pick: true }) },
      { label: 'Add to the story wiki', icon: 'book', fn: ev => addSelectionToWiki(ev, api) },
    );
    if (text.length < 80 && !/\n/.test(text)) items.push({ label: `Find “${text.length > 24 ? text.slice(0, 24) + '…' : text}” in every scene`, icon: 'search', fn: () => { S.ui.paletteQ = text; S.ui.palette = true; emit(); } });
  } else {
    items.push('-', { label: 'Add a note here', icon: 'note', fn: () => newNote(api, docId) }, { label: 'Put a picture here…', icon: 'image', fn: () => addPictureHere(api) }, { label: 'Tidy spacing…', icon: 'sliders', fn: ev => tidyMenu(ev, docId) });
  }
  if (main) {
    items.push('-', { label: 'Start the next scene here', icon: 'brk', fn: () => splitScene() });
    items.push({ label: S.prefs.fmtHide ? 'Show the toolbar' : 'Hide the toolbar', icon: S.prefs.fmtHide ? 'down' : 'up', fn: () => setPref('fmtHide', !S.prefs.fmtHide) });
  }
  openMenu({ clientX: e.clientX || 1, clientY: e.clientY || 1 }, items);
}

// ---------- editor ----------
// before the editor is made again after a failure: come back to the same place in the scene
function keepPlace() {
  if (!ed.id || !ed.api || ed.pending) return;
  const { from, to } = ed.api.sel();
  ed.pending = { id: ed.id, from, to, focus: false };
}
function EditorPane({ id, hidden }) {
  const host = useRef();
  const plain = S.prefs.plain;
  useEffect(() => {
    const cb = {
      onChange(text) { if (ed.id) { setText(ed.id, text); noteTyping(); lensSoon(); } },
      onCursor(sel) {
        if (!ed.id) return;
        if (pointerKind() === 'touch') { const k = sel.empty ? '' : sel.from + ':' + sel.to; if (k !== lastTouchSel) { lastTouchSel = k; emit(); } }
        if (S.mode === 'edit' && ed.api?.hasFocus()) passTouch(ed.id, sel.head); // a search going by does not count as having edited up to there
        const hit = S.prefs.wikiMarks !== false && mentionsIn(ed.id).find(h => h.from <= sel.head && sel.head <= h.to);
        if ((hit ? hit.id : null) !== (S.ui.wikiAt || null)) { S.ui.wikiAt = hit ? hit.id : null; emit(); }
        const sp = lensInfo.spell.find(m => m.from <= sel.head && sel.head <= m.to && ed.api.text().slice(m.from, m.to) === m.word);
        if ((sp ? sp.from + sp.word : '') !== (S.ui.spellAt ? S.ui.spellAt.from + S.ui.spellAt.word : '')) { S.ui.spellAt = sp ? { ...sp, sugg: suggest(sp.word) } : null; emit(); }
      },
      onNote: pos => openNote(pos),
      onNoteCmd: () => newNote(),
      onHighlightCmd: () => ed.api?.highlight(S.prefs.hlColor || 'y'),
      onSceneBreak: () => splitScene(),
      typewriter: () => S.ui.focus && S.prefs.typewriter,
      wikiOptions,
      createEntry: (name, kind) => { createEntry(name, kind); setTimeout(runLens, 50); },
      onWiki: (name, r, isId, hover) => { const c = S.ui.wcard; if (c && (c.name === name || c.id === name)) return; showCard(name, r, isId, hover); },
    };
    ed.api = (plain ? makePlain : makeEditor)(host.current, cb, S.prefs);
    ed.id = null;
    return () => { ed.api.destroy(); ed.api = null; ed.id = null; };
  }, [plain]);
  useEffect(() => {
    if (!id || !ed.api) return;
    if (ed.id !== id) { ed.id = id; ed.api.open(id, S.texts[id] ?? ''); runLens(); }
    const pg = ed.pending;
    if (pg && pg.id === id) { ed.pending = null; setTimeout(() => ed.api?.goto(pg.from, pg.to, pg.focus !== false), 40); }
  });
  // ('text' too: the same scene can be open in the manuscript view or the right-hand side and be typed in there)
  useEffect(() => {
    const follow = x => { if (x === ed.id && ed.api && ed.api.text() !== (S.texts[x] ?? '')) { ed.api.setText(S.texts[x] ?? ''); runLens(); } };
    const a = on('text-external', follow), b = on('text', follow);
    return () => { a(); b(); };
  }, []);
  useEffect(() => on('project-open', () => { ed.id = null; }), []);

  const n = id && N(id);
  const inMs = id && rootOf(id) === 'manuscript';
  const done = id && S.p.pass.scenes[id]?.done;
  const doneNext = () => {
    passDone(id, !done);
    if (!done) { S.ui.binder = true; S.ui.focus = false; emit(); toast('Marked done. Pick the next scene to edit in the binder.'); } // you choose what to edit next
  };
  const a = fn => () => ed.api && fn(ed.api);
  const inked = useInk(id);
  const inkOn = !!(S.prefs.inkOver && inked > 0 && !hidden && !plain);
  useInkOverlay(id, inkOn, host);
  return (
    <div onPointerDownCapture={() => { if (S.ui.half !== 'main') { S.ui.half = 'main'; emit(); } }} onFocusCapture={() => { if (S.ui.half !== 'main') { S.ui.half = 'main'; emit(); } }} class={`ed-pane main-pane ${S.view === 'side' && S.ui.half !== 'side' ? 'half-on' : ''} ${hidden ? 'hide' : ''} ${S.prefs.dim ? 'dim' : ''} ${S.ui.focus && S.prefs.typewriter ? 'typing-centred' : ''} ${inkOn ? 'ink-on' : ''} ${S.prefs.fmtHide ? 'fmt-off' : ''}`}>
      {S.prefs.fmtHide && <button type="button" class="fmt-show" {...keepFocus} title="Show the formatting toolbar" aria-label="Show the formatting toolbar" onClick={() => setPref('fmtHide', false)}><Icon n="down" s={16} /></button>}
      <div class="fmt" role="toolbar" aria-label="Formatting">
        <Btn keep icon="bold" title="Bold (Ctrl+B)" onClick={a(x => x.bold())} />
        <Btn keep icon="italic" title="Italic (Ctrl+I)" onClick={a(x => x.italic())} />
        <span class="fmt-wrap">
          <Btn keep icon="marker" title="Highlight (Ctrl+H)" cap="Highlight" onClick={a(x => x.highlight(S.prefs.hlColor || 'y'))} />
          <button type="button" class="btn btn-ico sw-open" {...keepFocus} aria-label="Highlight colour" title="Highlight colour" onClick={e => fmtMenu(e, 'hl')}><i class={`sw hl-${S.prefs.hlColor || 'y'}`} /></button>
          <Btn keep icon="tcolor" title="Text colour: select text, then pick red, yellow or green" cap="Colour" active={S.ui.fmtMenu === 'tc'} onClick={e => fmtMenu(e, 'tc')} />
        </span>
        <Btn keep icon="note" title="Add a note (Ctrl+M or Ctrl+N)" cap="Note" onClick={() => newNote()} />
        <Btn keep cls="fmt-mid" icon="book" title="Add the selected name to the story wiki" cap="To wiki" onClick={e => addSelectionToWiki(e)} />
        {!plain && <Btn keep cls="fmt-wide" icon="link" title="Link the selected words to a web page" cap="Link" onClick={() => addLink(ed.api)} />}
        {!plain && <Btn keep cls="fmt-wide" icon="image" title="Put a picture here" cap="Picture" onClick={() => addPictureHere(ed.api)} />}
        <Btn keep icon="brk" title="Scene break: start the next scene here (Ctrl+Shift+Enter)" cap="Next scene" onClick={() => splitScene()} />
        <i class="sep" />
        <Btn keep icon="undo" title="Undo" onClick={a(x => x.undo())} />
        <Btn keep icon="redo" title="Redo" onClick={a(x => x.redo())} />
        <Btn icon="search" title="Find in this chapter or the whole book (Ctrl+F)" active={!!S.ui.find} onClick={() => (S.ui.find ? closeFind() : openFind())} />
        <Btn keep cls="fmt-wide" icon="sliders" title="Tidy: remove empty lines between paragraphs, fix double spaces" cap="Tidy" onClick={e => tidyMenu(e, id)} />
        <Btn keep icon="page" title="Page: margins, width and spacing" cap="Page" active={!!S.ui.pageAt} onClick={e => { const b = e.currentTarget.getBoundingClientRect(); S.ui.pageAt = S.ui.pageAt ? null : { x: b.left + b.width / 2, y: b.bottom + 6 }; emit(); }} />
        {!plain && <Btn keep icon="eye" title="Prose lens" active={S.prefs.lensOn} onClick={() => toggleLens()} />}
        <span class="spacer" />
        {S.ui.wikiAt && N(S.ui.wikiAt) && <button class="btn" {...keepFocus} onClick={e => showCard(S.ui.wikiAt, e.currentTarget.getBoundingClientRect(), true)} title="Show this wiki page"><Icon n="book" /><span>{N(S.ui.wikiAt).title}</span></button>}
        {inked > 0 && !hidden && !plain && <button class={`btn pen-hint ${inkOn ? 'on' : ''}`} aria-pressed={inkOn} onClick={() => setPref('inkOver', !S.prefs.inkOver)} title={inkOn ? 'Hide the pen marks' : 'Show your handwritten marks over the text'}><Icon n="pen" /><span>{inkOn ? 'Hide pen marks' : `Show ${inked} pen mark${inked > 1 ? 's' : ''}`}</span></button>}
        {S.mode === 'edit' && inMs && n && (
          <button class={`btn ${done ? 'on' : ''}`} onClick={doneNext} title="Counts this whole scene as edited, then opens the binder so you can choose what to edit next">
            <Icon n="check" /><span>{done ? 'Scene done' : 'Done, choose next'}</span>
          </button>
        )}
        <Btn keep icon="up" title="Hide this toolbar for more room (right-click the text, or tap the small arrow, to bring it back)" onClick={() => setPref('fmtHide', true)} />
      </div>
      <div class="ed-host" ref={host} onContextMenu={e => editorMenu(e, ed.api, ed.id, true)} />
      <SpellBox api={ed.api} />
      <TouchMenuButton api={ed.api} docId={ed.id} />
    </div>
  );
}

// Spelling fixes float just under the misspelled word. Nothing on the page moves when they appear, so the second
// tap of a double tap still lands on the same word.
function SpellBox({ api }) {
  const ref = useRef();
  const [, tick] = useState(0);
  useEffect(() => {
    const v = api?.view;
    if (!v) return;
    const f = () => tick(x => x + 1), later = () => setTimeout(f, 0);
    v.scrollDOM.addEventListener('scroll', f, { passive: true });
    v.contentDOM.addEventListener('focus', later);
    v.contentDOM.addEventListener('blur', later);
    window.addEventListener('resize', f);
    return () => { v.scrollDOM.removeEventListener('scroll', f); v.contentDOM.removeEventListener('focus', later); v.contentDOM.removeEventListener('blur', later); window.removeEventListener('resize', f); };
  }, [api]);
  const m = S.ui.spellAt, touch = pointerKind() === 'touch';
  // placed once it is on the page and its size is known
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = api.coords(m.from), b = api.coords(m.to);
    const page = api.view ? api.view.scrollDOM.getBoundingClientRect() : el.parentNode.getBoundingClientRect();
    if (!a || !b || a.bottom < page.top || a.top > page.bottom) { el.style.visibility = 'hidden'; return; }
    const w = el.offsetWidth, h = el.offsetHeight;
    const mid = b.top === a.top ? (a.left + b.left) / 2 : a.left;
    let top = b.bottom + (touch ? 34 : 6); // with a finger, below Android's own cursor handle
    if (top + h > page.bottom - 4) top = a.top - h - (touch ? 12 : 6);
    el.style.left = Math.max(page.left + 6, Math.min(page.right - w - 6, mid - w / 2)) + 'px';
    el.style.top = top + 'px';
    el.style.visibility = '';
  });
  if (!m || (api?.view && !api.view.hasFocus)) return null;
  const done = () => { S.ui.spellAt = null; };
  const still = { onPointerDown: e => e.preventDefault(), onMouseDown: e => e.preventDefault() }; // the keyboard stays up
  return (
    <div ref={ref} class="spell-box spell-fix" role="toolbar" aria-label="Spelling suggestions">
      {m.sugg.slice(0, 3).map(sg => <button key={sg} class="btn" {...still} onClick={() => { done(); ed.api.replace(m.from, m.to, sg); emit(); }}>{sg}</button>)}
      <button class="btn link" {...still} onClick={() => { done(); spellIgnore(ed.id, m.word); }}>Ignore here</button>
      <button class="btn link" {...still} onClick={() => { done(); addToDictionary(m.word); }}>Add “{m.word}”</button>
      {touch && <button class="btn spell-more" {...still} aria-label="More for this word" title="More: formatting, colours, a note" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); editorMenu({ clientX: r.left, clientY: r.bottom, preventDefault() {}, shiftKey: false }, api, ed.id, true, true); }}><Icon n="more" s={18} /></button>}
    </div>
  );
}

// With a finger there is no right-click: Android shows its own Cut, Copy and Paste. This round button sits just
// under the selected words (or a misspelled word the cursor is on) and opens Blot's menu: formatting, colours, a
// note, the wiki, and spelling fixes.
// ---------- several rows at once ----------
// Shift+click picks a run of rows, Ctrl, Cmd or Alt+click adds or removes one; on the tablet, Select (or Select
// several in a row's menu) shows tick boxes. The picked rows move, take a status or label, or go to the trash together.
const picked = () => (S.ui.multi || []).filter(id => N(id) && !isRoot(id));
function pickRow(e, id, order) {
  const cur = picked();
  if (isRoot(id)) return false;
  if (S.ui.selMode) { S.ui.multi = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]; emit(); return true; }
  if (e.shiftKey) {
    const a = order.indexOf(S.ui.anchor && N(S.ui.anchor) ? S.ui.anchor : S.sel), b = order.indexOf(id);
    if (a < 0 || b < 0) return false;
    S.ui.multi = order.slice(Math.min(a, b), Math.max(a, b) + 1).filter(x => !isRoot(x));
    emit();
    return true;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) {
    const base = cur.length ? cur : (S.sel && !isRoot(S.sel) ? [S.sel] : []);
    S.ui.multi = base.includes(id) ? base.filter(x => x !== id) : [...base, id];
    S.ui.anchor = id;
    emit();
    return true;
  }
  S.ui.anchor = id;
  if (cur.length) S.ui.multi = [];
  return false;
}
// the picked rows in binder order, leaving out any that sit inside another picked folder
function inOrder(ids) {
  const order = [];
  const walk = x => { for (const c of N(x)?.children || []) { order.push(c); walk(c); } };
  ['manuscript', 'notes', 'trash'].forEach(walk);
  return order.filter(x => ids.includes(x) && !ids.some(o => o !== x && isInside(x, o)));
}
function moveGroup(ids, tid, pos, first) {
  ids = inOrder(ids);
  const tn = N(tid);
  if (pos === 'in') { let i = first ? 0 : null; for (const g of ids) { moveNode(g, tid, i == null ? undefined : i); if (i != null) i = N(tid).children.indexOf(g) + 1; } return; }
  let anchor = tid;
  for (const g of ids) {
    const sib = N(tn.parent).children;
    const i = pos === 'before' && anchor === tid ? sib.indexOf(tid) : sib.indexOf(anchor) + 1;
    moveNode(g, tn.parent, i);
    anchor = g;
  }
}
// "Move to…": every folder in the book and the notes, indented as in the binder
function moveToMenu(e, ids) {
  ids = inOrder(ids);
  const items = [{ head: ids.length > 1 ? `Move ${ids.length} items into` : 'Move into' }];
  const walk = (x, d) => { for (const c of N(x).children) { const n = N(c); if (n.type !== 'folder') continue; if (!ids.some(g => c === g || isInside(c, g))) items.push({ label: '\u2003'.repeat(d) + n.title, icon: 'folder', fn: () => go(c) }); walk(c, d + 1); } };
  const go = to => { rememberPlaces(ids); moveGroup(ids, to, 'in'); S.ui.multi = []; S.ui.selMode = false; movedToast(`Moved ${ids.length > 1 ? ids.length + ' items' : `“${N(ids[0]).title}”`} into “${N(to).title}”.`); };
  for (const root of ['manuscript', 'notes']) { items.push({ label: N(root).title, icon: 'folder', fn: () => go(root) }); walk(root, 1); }
  openMenu(e, items);
}
function MultiBar({ ids }) {
  const p = S.p, done = () => { S.ui.multi = []; S.ui.selMode = false; emit(); };
  const all = (fn, field) => v => { for (const id of ids) if (N(id)?.type === 'doc' || N(id)?.type === 'folder') setMeta(id, { [field]: v }); fn?.(); };
  return (
    <div class="multi-bar" role="toolbar" aria-label="Picked rows">
      <span class="mb-n">{ids.length ? `${ids.length} picked` : 'Tap rows to pick them'}</span>
      {ids.length > 0 && <>
        <button class="btn" onClick={e => moveToMenu(e, ids)}><Icon n="folder" /><span>Move to…</span></button>
        <select class="field mb-sel" aria-label="Status for the picked rows" value="" onChange={e => { all(null, 'status')(e.target.value === '-' ? '' : e.target.value); e.target.value = ''; }}>
          <option value="">Status…</option><option value="-">No status</option>{p.settings.statuses.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
        </select>
        <select class="field mb-sel" aria-label="Label for the picked rows" value="" onChange={e => { all(null, 'label')(e.target.value === '-' ? '' : e.target.value); e.target.value = ''; }}>
          <option value="">Label…</option><option value="-">No label</option>{p.settings.labels.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
        </select>
        <button class="btn danger" onClick={() => { const list = inOrder(ids); rememberPlaces(list); list.forEach(id => trashNode(id)); done(); movedToast(`Moved ${list.length} item${list.length > 1 ? 's' : ''} to the trash.`); }}><Icon n="trash" /><span>Trash</span></button>
      </>}
      <button class="btn" onClick={done}><Icon n="x" /><span>Done</span></button>
    </div>
  );
}

// ---------- links and pictures ----------
async function addLink(api) {
  if (!api) return;
  const s = api.sel(), words = api.text().slice(s.from, s.to).replace(/\n[\s\S]*$/, '');
  const url = await ask({ title: words ? `Link “${words.length > 40 ? words.slice(0, 40) + '…' : words}” to a web page` : 'Add a link', body: 'Paste or type the address. Links work in compiled e-books, web pages and Word files, and in Copy for Royal Road.', input: true, placeholder: 'https://…', ok: 'Add link' });
  if (!url) return;
  const href = /^(https?:|mailto:)/i.test(url) ? url.replace(/\s/g, '') : 'https://' + url.replace(/\s/g, '');
  api.replace(s.from, s.from + words.length, `[${(words || href).replace(/[\[\]]/g, '')}](${href})`);
  api.focus();
}
function pickPicture() {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => res(i.files[0] || null); i.click(); });
}
async function addPictureHere(api) {
  if (!api) return;
  const f = await pickPicture();
  if (!f) return;
  try {
    const id = await addPicture(f);
    const s = api.sel(), text = api.text();
    const lineEnd = text.indexOf('\n', s.to) < 0 ? text.length : text.indexOf('\n', s.to);
    const lineStart = text.lastIndexOf('\n', s.from - 1) + 1, empty = !text.slice(lineStart, lineEnd).trim();
    const ins = (empty ? '' : '\n') + `![](blot:${id})` + (lineEnd < text.length ? '' : '\n');
    api.replace(empty ? lineStart : lineEnd, empty ? lineEnd : lineEnd, ins);
    toast('Picture added. Put the cursor on its line to add a caption between the [ ].', { ms: 6000 });
  } catch (e) { toast(e.message, { kind: 'err' }); }
}

let lastTouchSel = '';
function TouchMenuButton({ api, docId }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const sc = api?.view?.scrollDOM;
    if (!sc) return;
    const f = () => tick(x => x + 1);
    sc.addEventListener('scroll', f, { passive: true });
    window.addEventListener('resize', f);
    return () => { sc.removeEventListener('scroll', f); window.removeEventListener('resize', f); };
  }, [api]);
  if (!api?.view || api.plain || pointerKind() !== 'touch' || !api.view.hasFocus) return null;
  const sel = api.sel();
  if (S.ui.spellAt) return null; // the spelling box has this button in it
  if (sel.empty && !lensInfo.ranges.some(r => r.from <= sel.head && sel.head <= r.to)) return null;
  const c = api.view.coordsAtPos(sel.empty ? sel.head : sel.to), box = api.view.scrollDOM.getBoundingClientRect();
  if (!c || c.bottom < box.top || c.bottom > box.bottom - 30) return null;
  const x = Math.max(box.left + 8, Math.min(box.right - 52, c.left - 22)), y = c.bottom + 44; // below Android's own selection handles
  return (
    <button class="touch-menu" style={`left:${x}px;top:${Math.min(y, box.bottom - 46)}px`} aria-label="More for the selected words" title="More: formatting, colours, a note, spelling"
      onPointerDown={e => e.preventDefault()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); editorMenu({ clientX: r.left, clientY: r.bottom, preventDefault() {}, shiftKey: false }, api, docId, true, true); }}>
      <Icon n="more" s={18} />
    </button>
  );
}

// pen marks drawn over the editor: the text is set in the markup page's typeface and width, so lines wrap the same
function useInkOverlay(id, show, host) {
  useEffect(() => {
    const api = ed.api;
    if (!api || api.plain) return;
    const pane = host.current?.closest('.ed-pane');
    if (!show || !id) { api.setInk?.(null); pane?.style.removeProperty('--ink-s'); requestAnimationFrame(() => ed.api?.relayout?.()); return; }
    let alive = true, data = null;
    const build = () => {
      if (!alive || !ed.api || ed.id !== id || !data || !host.current) return;
      const text = S.texts[id] ?? '';
      const blocks = mdBlocks(text);
      const assign = align(data, blocks.map(b => hash(b.text)), blocks.map(b => b.text));
      const s = Math.max(0.55, Math.min(S.prefs.size / 18, (host.current.clientWidth - 64) / 490));
      pane?.style.setProperty('--ink-s', s.toFixed(3));
      const items = [];
      assign.forEach((list, j) => {
        const st = list.flatMap(e => e.strokes);
        if (st.length) items.push({ from: blocks[j].from, paths: st.map(x => ({ d: pathOf(x.pts), c: x.c, w: x.w, o: x.o })) });
      });
      // the typeface changed under CodeMirror: have it measure the lines again before placing the marks
      requestAnimationFrame(() => { ed.api?.relayout?.(); ed.api?.setInk?.({ scale: s, items }); });
    };
    const load = () => db.get('ink', S.p.id + '/' + id).then(r => { data = r ? r.paras || [] : []; build(); }).catch(() => {});
    const soon = debounce(build, 350);
    const t = setTimeout(load, 30);
    const offs = [on('ink', load), on('ink-external', x => { if (x === id) load(); }), on('text', x => { if (x === id) soon(); })];
    const ro = new ResizeObserver(soon);
    if (host.current) ro.observe(host.current);
    return () => { alive = false; clearTimeout(t); offs.forEach(f => f()); ro.disconnect(); ed.api?.setInk?.(null); };
  }, [id, show, S.prefs.size, S.prefs.width, S.prefs.side, S.prefs.fill]);
}

// a second scene beside the one you are writing (or beside index cards, a board or anything else):
// a scene, a note, the outline, the scratchpad, or a chapter shown as one read-only page
function SidePane({ mainId }) {
  const host = useRef();
  const api = useRef(null);
  const all = [...docsUnder('manuscript'), ...docsUnder('notes')];
  const sn = S.ui.side && N(S.ui.side);
  const sid = sn?.type === 'doc' && rootOf(S.ui.side) !== 'trash' ? S.ui.side : null;
  const fid = sn?.type === 'folder' && rootOf(S.ui.side) !== 'trash' ? S.ui.side : null;
  const isOutline = S.ui.side === '@outline', isScratch = S.ui.side === '@scratch';
  const same = sid && sid === mainId;
  useEffect(() => {
    const marks = debounce(() => markExtra(a, a.id), 500);
    const a = makeEditor(host.current, {
      onChange(text) { if (a.id) { setText(a.id, text); marks(); } },
      onNote: pos => openNote(pos, false, a, a.id),
      onNoteCmd: () => newNote(a, a.id),
      wikiOptions,
      createEntry: (name, kind) => createEntry(name, kind),
      onWiki: (name, r, isId, hover) => showCard(name, r, isId, hover),
    }, S.prefs);
    a.id = null;
    api.current = ed.side = a;
    const follow = x => { if (x === a.id && a.text() !== (S.texts[x] ?? '')) { a.setText(S.texts[x] ?? ''); marks(); } };
    const off = on('text-external', follow), off1 = on('text', follow);
    const off2 = on('struct', () => marks());
    const off3 = on('spell-ready', () => marks());
    return () => { off(); off1(); off2(); off3(); a.destroy(); api.current = ed.side = ed.sidePending = null; };
  }, []);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const want = sid && !same ? sid : null;
    if (a.id !== want) { a.id = want; a.open(want || '', want ? S.texts[want] ?? '' : ''); markExtra(a, want); }
    const pg = ed.sidePending;
    if (pg) { ed.sidePending = null; if (pg.id === want) setTimeout(() => { if (a.id === want && !a.gone) a.goto(pg.from, pg.to, pg.focus); }, 40); }
  });
  const label = d => { const ch = chapterOf(d); return ch && ch !== d ? `${chapterName(ch)} › ${N(d).title}` : N(d).title; };
  const fdocs = fid ? docsUnder(fid) : [];
  const editorHidden = same || !sid || isOutline || isScratch;
  return (
    <div class={`ed-pane side-pane ${S.ui.half === 'side' ? 'half-on' : ''}`} onPointerDownCapture={() => { if (S.ui.half !== 'side') { S.ui.half = 'side'; emit(); } }} onFocusCapture={() => { if (S.ui.half !== 'side') { S.ui.half = 'side'; emit(); } }}>
      <div class="fmt side-head">
        <select class="field" value={isOutline ? '@outline' : isScratch ? '@scratch' : sid || fid || ''} aria-label="Shown on the right" onChange={e => { S.ui.side = e.target.value; emit(); }}>
          {!sid && !fid && !isOutline && !isScratch && <option value="">Pick a scene or note…</option>}
          <option value="@outline">The outline</option>
          <option value="@scratch">Project scratchpad</option>
          {fid && <option value={fid}>{N(fid).title} (read through)</option>}
          <optgroup label="Manuscript">{docsUnder('manuscript').map(d => <option key={d} value={d}>{label(d)}</option>)}</optgroup>
          {Object.values(S.p.nodes).some(x => x.alt) && <optgroup label="Other versions of scenes">{Object.values(S.p.nodes).filter(x => x.alt && x.type === 'doc').map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</optgroup>}
          <optgroup label="Notes">{docsUnder('notes').map(d => <option key={d} value={d}>{label(d)}</option>)}</optgroup>
        </select>
        <span class="spacer" />
        {sid && <span class="muted small">{fmtNum(N(sid).wc || 0)} words</span>}
        {fid && <span class="muted small">{fmtNum(wcOf(fid))} words</span>}
        <Btn icon="popout" title="Float this in a window instead" disabled={!sid && !fid && !isScratch} onClick={() => { S.ui.pop = isScratch ? 'scratch' : sid || fid; S.view = 'edit'; emit(); }} />
        <Btn icon="sync" title="Swap the two sides" disabled={!sid || same || !mainId} onClick={() => { const m = mainId; select(sid); S.ui.side = m; emit(); }} />
        <Btn icon="x" title="Close the right-hand side" onClick={() => { S.view = 'edit'; emit(); }} />
      </div>
      {isOutline && <OutlinePanel />}
      {isScratch && <LiveInput multiline key={S.p.id + ':sidescratch'} class="side-scratch" value={S.p.scratch} placeholder="Loose ideas, a to-do list, names you like" onCommit={v => { S.p.scratch = v; touch('light'); }} />}
      {fid && <div class="side-read">
        {fdocs.map(d => (
          <section key={d}>
            <button class="pop-h side-open" title="Open this scene here to edit it" onClick={() => { S.ui.side = d; emit(); }}>{N(d).title}</button>
            {mdBlocks(S.texts[d] || '').map((b, i) => <p key={i} dangerouslySetInnerHTML={{ __html: b.type === 'break' ? '* * *' : inlineHtml(b.text, true) }} />)}
            {!(S.texts[d] || '').trim() && <p class="muted">Nothing written here yet.</p>}
          </section>
        ))}
        {!fdocs.length && <p class="muted">Nothing in here yet.</p>}
      </div>}
      {same && <p class="side-msg muted">This scene is already open on the left. Pick another one above.</p>}
      {!sid && !fid && !isOutline && !isScratch && all.length < 2 && <p class="side-msg muted">Add another scene or note to see two side by side.</p>}
      <div class={`ed-host ${editorHidden ? 'hide' : ''}`} ref={host} onContextMenu={e => editorMenu(e, api.current, api.current?.id, false)} />
    </div>
  );
}

// the colour choices open as a small panel under their button. It sits outside the toolbar, which scrolls sideways
// on a narrow screen and would otherwise hide it.
function fmtMenu(e, kind) {
  const r = e.currentTarget.getBoundingClientRect();
  S.ui.fmtMenu = S.ui.fmtMenu === kind ? null : kind;
  S.ui.fmtAt = { x: r.left, y: r.bottom + 4 };
  emit();
}
const HL_COLS = [['y', 'Yellow'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue'], ['p', 'Purple']];
const TC_COLS = [['r', 'Red'], ['y', 'Yellow'], ['g', 'Green']];
function FmtPop() {
  const k = S.ui.fmtMenu, box = useRef();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect(), at = S.ui.fmtAt || { x: 10, y: 60 };
    el.style.left = Math.max(8, Math.min(at.x, innerWidth - r.width - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) + 'px';
    el.style.visibility = 'visible';
  });
  if (!k) return null;
  const api = ed.api;
  const done = fn => () => { S.ui.fmtMenu = null; emit(); if (api) fn(api); };
  return (
    <div class="menu-catch" {...keepFocus} onPointerDown={e => { if (e.target === e.currentTarget) { S.ui.fmtMenu = null; emit(); } }}>
      <div class="fmt-pop" ref={box} style="visibility:hidden" role="menu" aria-label={k === 'hl' ? 'Highlight colours' : 'Text colours'}>
        {k === 'hl' && HL_COLS.map(([c, nm]) => (
          <button key={c} type="button" class={`sw-btn ${(S.prefs.hlColor || 'y') === c ? 'on' : ''}`} {...keepFocus} title={nm} aria-label={`Highlight ${nm}`} onClick={done(x => { setPref('hlColor', c); x.highlight(c); })}><i class={`sw hl-${c}`} /></button>
        ))}
        {k === 'tc' && <>{TC_COLS.map(([c, nm]) => (
          <button key={c} type="button" class="sw-btn" {...keepFocus} title={nm} aria-label={`Text ${nm}`} onClick={done(x => { if (!x.textColor(c) && x.plain) toast('Coloured text needs the standard editor. Turn off “Plain text editor” in Settings.'); })}><i class={`sw tcs-${c}`}>A</i></button>
        ))}<button type="button" class="sw-btn" {...keepFocus} title="Back to normal text colour" aria-label="Remove text colour" onClick={done(x => x.textColor('none'))}><Icon n="x" s={14} /></button></>}
      </div>
    </div>
  );
}

// Where a note can link to: scenes, chapters, notes and wiki pages. With nothing typed, the ones nearest this scene.
function linkTargets(q, not) {
  const ql = q.trim().toLowerCase(), out = [];
  const all = Object.values(S.p.nodes).filter(x => (x.type === 'doc' || x.type === 'folder') && !isRoot(x.id) && !not.includes(x.id) && rootOf(x.id) !== 'trash');
  if (ql) {
    for (const x of all) { const t = chapterName(x.id).toLowerCase(), i = Math.min(...[t.indexOf(ql), x.title.toLowerCase().indexOf(ql)].map(v => (v < 0 ? 1e9 : v))); if (i < 1e9) out.push([i, x]); }
    return out.sort((a, b) => a[0] - b[0]).slice(0, 30).map(x => x[1]);
  }
  const docs = docsUnder('manuscript'), at = Math.max(0, docs.indexOf(not[0]));
  return docs.map((d, i) => [Math.abs(i - at), d]).sort((a, b) => a[0] - b[0]).slice(0, 12).map(([, d]) => N(d)).filter(x => !not.includes(x.id));
}
function LinkPick({ not, onPick, onClose }) {
  const [q, setQ] = useState('');
  const ref = useRef();
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const list = linkTargets(q, not);
  return (
    <div class="np-pick">
      <input ref={ref} class="field" value={q} placeholder="Find a scene, chapter or wiki page" aria-label="Find what to link to" onInput={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && list[0]) { e.preventDefault(); onPick(list[0].id); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }} />
      <div class="np-list">
        {list.map(x => <button key={x.id} onClick={() => onPick(x.id)}><Icon n={x.kind ? 'book' : x.type === 'folder' ? 'folder' : 'doc'} s={14} /><b>{x.title}</b><span>{pathTitles(x.id).slice(0, -1).join(' / ')}</span></button>)}
        {!list.length && <p class="muted small">Nothing in this book is called that.</p>}
      </div>
    </div>
  );
}

// The note box floats over the page: drag its top to move it. The text behind stays put and can still be used.
function NotePop() {
  const n = S.ui.note;
  const ref = useRef(), box = useRef();
  const m = n && noteMark(n);
  const away = n && (S.sel !== n.sel || (n.api && (n.api.gone || n.api.id !== n.id)) || (S.view === 'markup' && !n.api));
  useEffect(() => { if (n && (away || !m)) closeNote(undefined, false); });
  const keep = () => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect(), vv = window.visualViewport, h = vv ? vv.offsetTop + vv.height : innerHeight;
    el.style.left = Math.max(8, Math.min(r.left, innerWidth - r.width - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(r.top, h - r.height - 8)) + 'px';
  };
  useEffect(() => {
    if (!n || !box.current) return;
    const el = box.current, r = el.getBoundingClientRect();
    el.style.left = Math.max(10, Math.min(n.x - 20, innerWidth - r.width - 10)) + 'px';
    // under the note mark if it fits, otherwise above its line, so the text it is about stays in view
    el.style.top = (n.y + 8 + r.height + 10 <= innerHeight ? n.y + 8 : Math.max(10, n.y - 28 - r.height)) + 'px';
    el.style.visibility = 'visible';
    // with a finger or the pen, reading a note must not bring up the keyboard: tap in the box to change it
    if (!n.pick && (n.isNew || pointerKind() === 'mouse')) { const t = ref.current; t?.focus({ preventScroll: true }); t?.setSelectionRange(t.value.length, t.value.length); }
    // the on-screen keyboard or a turned tablet must not leave the box out of sight
    window.addEventListener('resize', keep); window.visualViewport?.addEventListener('resize', keep);
    return () => { window.removeEventListener('resize', keep); window.visualViewport?.removeEventListener('resize', keep); };
  }, [n]);
  useEffect(keep, [n?.pick, n?.links?.length]);
  if (!n || !m || away) return null;
  const drag = e => {
    if (e.button > 0 || e.target.closest('button')) return;
    e.preventDefault();
    const el = box.current, r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { el.style.left = Math.max(60 - r.width, Math.min(innerWidth - 60, ev.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const text = n.draft, setText = v => { n.draft = v; emit(); };
  const toggleTag = t => {
    const tag = '#' + t.replace(/\s+/g, '-');
    setText(text.includes(tag) ? text.replace(tag, '').replace(/\s+/g, ' ').trim() : (tag + ' ' + text).trim());
  };
  const full = m.api.text(), about = m.refTo > m.refFrom, words = about ? refExcerpt(full, m) : '';
  const hl = m.hl !== null ? m.color : m.within ? m.within.color : findMarks(full.slice(m.refFrom, m.noteFrom)).find(x => x.hl !== null)?.color || null;
  const links = n.links || [];
  const go = id => { closeNote(undefined, false); if (narrow()) { S.ui.binder = false; S.ui.insp = false; } select(id); };
  return (
    <div class="note-pop" ref={box} style="visibility:hidden" role="dialog" aria-label="Note">
      <header class="np-head" onPointerDown={drag} title="Drag to move">
        <i class="np-grip" aria-hidden="true" /><b>Note</b>
        {words && <q class="np-ref">{words}</q>}
        <span class="spacer" />
        <Btn icon="x" title="Close (keeps what you typed)" onClick={() => closeNote()} />
      </header>
      <textarea ref={ref} value={text} rows={3} placeholder={links.length ? 'Say something about the link, or leave it empty' : 'What needs to change here?'} onInput={e => setText(e.target.value)} onBlur={() => { if (S.ui.note === n) saveNote(); }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); closeNote(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNote(n.isNew ? '' : n.text); } }} />
      <div class="tags">
        {S.p.settings.tags.map(t => <button key={t} class={`tag ${text.includes('#' + t.replace(/\s+/g, '-')) ? 'on' : ''}`} onClick={() => toggleTag(t)}>{t}</button>)}
      </div>
      {about && <div class="np-cols" role="group" aria-label="Highlight colour">
        {HL_COLS.map(([c, nm]) => <button key={c} type="button" class={`sw-btn ${hl === c ? 'on' : ''}`} aria-pressed={hl === c} title={`Highlight ${nm.toLowerCase()}`} aria-label={`Highlight ${nm}`} onClick={() => colourNote(c)}><i class={`sw hl-${c}`} /></button>)}
        <button type="button" class="sw-btn" title="No highlight" aria-label="No highlight" disabled={!hl} onClick={() => colourNote(null)}><Icon n="x" s={14} /></button>
      </div>}
      <div class="np-links">
        {links.map(id => (
          <span key={id} class="chip np-link">
            {N(id) ? <button onClick={() => go(id)} title={`Go to ${pathTitles(id).join(' / ')}`}><Icon n="arrow" s={12} />{N(id).title}{rootOf(id) === 'trash' ? ' (in the Trash)' : ''}</button> : <span class="muted">No longer in the book</span>}
            <button class="np-unlink" aria-label="Remove this link" title="Remove this link" onClick={() => linkNote(links.filter(x => x !== id))}><Icon n="x" s={11} /></button>
          </span>
        ))}
        {!n.pick && <button class="chip add" onClick={() => { n.pick = true; emit(); }}><Icon n="link" s={12} />Link to…</button>}
      </div>
      {n.pick && <LinkPick not={[n.id, ...links]} onClose={() => { n.pick = false; emit(); }} onPick={id => { n.pick = false; linkNote([...links, id]); }} />}
      <div class="np-foot">
        <button class="btn link danger" onClick={deleteNote}>Delete note</button>
        <span class="spacer" />
        <button class="btn primary" onClick={() => closeNote()}>Save note</button>
      </div>
    </div>
  );
}

// ---------- when something breaks ----------
// A part of the screen that fails shows a small message instead of taking the whole app down. Your text is saved
// separately, so nothing typed is lost. "Copy details" puts the error on the clipboard to send.
let lastErr = '';
export function errorText(err, where) { return `Blot ${VERSION} · ${where || ''} · ${navigator.userAgent}\n${err?.stack || err?.message || err}`; }
class Guard extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  componentDidCatch(err) {
    console.error(err);
    lastErr = errorText(err, this.props.name);
    // the editor starts again by itself; only a second failure soon after leaves the message on screen
    const again = this.props.restart && Date.now() - (this.last || 0) > 10000;
    this.last = Date.now();
    if (again) { try { this.props.restart(); } catch { /* it opens at the top instead */ } }
    this.setState({ err }, again ? () => setTimeout(() => this.setState({ err: null })) : undefined);
    if (again) toast('The editor stopped for a moment and started again. Your writing is saved.', { ms: 9000, action: { label: 'Copy details', fn: () => navigator.clipboard?.writeText(lastErr) } });
  }
  // picking something else gives the part a fresh start
  componentDidUpdate(prev) { if (this.state.err && prev.on !== this.props.on) this.setState({ err: null }); }
  render() {
    const { err } = this.state;
    if (!err) return this.props.children;
    const reset = () => { try { this.props.onReset?.(); } catch {} this.setState({ err: null }); };
    return (
      <div class="guard" role="alert">
        <b>This part of Blot hit a problem.</b>
        <span class="muted small">Your writing is saved. {String(err?.message || err).slice(0, 140)}</span>
        <span class="btn-row"><button class="btn primary" onClick={reset}>Try again</button><button class="btn" onClick={() => { navigator.clipboard?.writeText(lastErr); toast('Details copied. Paste them to me so I can fix it.'); }}>Copy details</button></span>
      </div>
    );
  }
}
if (typeof window !== 'undefined') {
  let shown = 0;
  const report = (err, kind) => {
    const msg = String(err?.message || err || '');
    if (!msg || /ResizeObserver|Script error|AbortError|The user aborted/i.test(msg)) return;
    lastErr = errorText(err, kind);
    if (Date.now() - shown < 20000) return;
    shown = Date.now();
    toast(`Something went wrong: ${msg.slice(0, 120)}. Your writing is saved.`, { ms: 12000, action: { label: 'Copy details', fn: () => navigator.clipboard?.writeText(lastErr) } });
  };
  window.addEventListener('error', e => report(e.error || e.message, 'error'));
  window.addEventListener('unhandledrejection', e => report(e.reason, 'promise'));
}

// ---------- top bar, status bar ----------
function ModeSwitch() {
  const [, tick] = useState(0);
  useEffect(() => {
    if (S.mode !== 'edit') return;
    const t = setInterval(() => tick(v => v + 1), 1000);
    return () => clearInterval(t);
  }, [S.mode]);
  const paused = S.session?.paused;
  const parked = S.mode === 'write' ? parkedSession() : null; // editing paused while you write
  return (<>
    {S.mode === 'edit' && <Btn icon={paused ? 'play' : 'pause'} title={paused ? 'Resume the editing timer' : 'Pause the editing timer'} active={!!paused} onClick={togglePause} />}
    {(S.mode === 'edit' || parked) && <Btn icon="check" title="Finish this editing session and see what it came to" onClick={finishEditing} />}
    <Seg label="Mode" value={S.mode} onChange={setMode} options={[
      { v: 'write', label: 'Writing', title: 'Counts the words you write. Switching here pauses the editing timer.' },
      { v: 'edit', label: S.mode === 'edit' ? (paused ? 'Paused ' : 'Editing ') + fmtClock(sessionActive()) : parked ? 'Paused ' + fmtClock(parkedTime()) : 'Editing', title: parked ? 'Your editing session is paused. Tap to carry on with it (Ctrl+Shift+E).' : 'Times your editing and tracks how far you get (Ctrl+Shift+E)' },
    ]} />
  </>);
}

// the editing timer in focus mode, at the top right: tap to pause it or carry on. Minutes while it runs, seconds when paused.
function EditTimer() {
  const on = S.mode === 'edit', parked = on ? null : parkedSession(), shown = S.ui.focus && (on || parked), [, tick] = useState(0);
  useEffect(() => {
    if (!shown || !on) return;
    const t = setInterval(() => tick(v => v + 1), 5000);
    return () => clearInterval(t);
  }, [shown, on]);
  if (!shown) return null;
  const going = on && !S.session?.paused, ms = on ? sessionActive() : parkedTime();
  return (
    <div class={`pomo edit ${going ? 'going' : 'held'}`}>
      <button class="pomo-main" title={going ? 'Pause the editing timer' : 'Carry on with the editing timer'} aria-label={`Editing timer, ${fmtHm(ms)}. ${going ? 'Pause' : 'Carry on'}`} {...keepFocus} onClick={() => (on ? togglePause() : setMode('edit'))}>
        <Icon n="pen" s={14} /><span class="pomo-t">{going ? fmtHm(ms) : fmtClock(ms)}</span><Icon n={going ? 'pause' : 'play'} s={16} />
      </button>
    </div>
  );
}

function TopBar() {
  const n = N(S.sel);
  const titles = pathTitles(S.sel);
  const isDoc = n?.type === 'doc';
  const renameCur = async () => {
    if (isRoot(S.sel)) return;
    const v = await ask({ title: 'Rename', input: true, value: n.title, ok: 'Rename' });
    if (v) setMeta(S.sel, { title: v });
  };
  return (
    <header class="top">
      <Btn icon="sidebar" title="Show or hide the binder (Ctrl+\)" active={S.ui.binder} onClick={() => { S.ui.binder = !S.ui.binder; emit(); }} />
      <div class="crumbs">
        {titles.slice(0, -1).map((t, i) => <span key={i} class="crumb">{t}</span>)}
        <button class="crumb cur" onClick={renameCur} title={isRoot(S.sel) ? '' : 'Rename'}>{titles[titles.length - 1]}</button>
      </div>
      <span class="spacer" />
      <div class="top-mid">
      {n?.type === 'folder' && S.sel !== 'trash' && rootOf(S.sel) !== 'trash' && (
        <Seg label="Folder view" value={S.ui.fview || 'cork'} onChange={v => { S.ui.fview = v; emit(); }} options={[
          { v: 'cork', icon: 'cards', title: 'Index cards' }, { v: 'read', icon: 'book', title: 'Manuscript: the whole thing as one document, edited in place' },
        ]} />
      )}
      {isDoc && (
        <Seg label="View" value={S.view} onChange={v => {
          S.view = v;
          if (v === 'markup') S.ui.focus = false; // focus mode is for writing, not for marking up
          if (v === 'side') {
            const all = [...docsUnder('manuscript'), ...docsUnder('notes')];
            if (!S.ui.side || S.ui.side === S.sel || !N(S.ui.side) || rootOf(S.ui.side) === 'trash') { const i = all.indexOf(S.sel); S.ui.side = all[i + 1] || all[i - 1] || null; }
            if (innerWidth < 1700) S.ui.insp = false; // the binder stays, so a click there can fill either half
            if (innerWidth < 1100) S.ui.binder = false;
          }
          emit();
        }} options={[
          { v: 'edit', icon: 'type', title: 'Write' },
          { v: 'markup', icon: 'pen', title: 'Markup: handwrite on the page' },
          { v: 'side', icon: 'split', title: 'Two scenes side by side' },
        ]} />
      )}
      <ModeSwitch />
      {n?.type === 'folder' && S.ui.fview === 'read' && rootOf(S.sel) !== 'trash' && docsUnder(S.sel).length > 1 && <Btn icon="list" title="Jump to a scene or chapter on this page" onClick={jumpMenu} />}
      <Btn icon="book" title="Read the book as pages, like an e-book (no editing)" onClick={() => openReader(S.sel)} />
      <Btn icon="focus" title={S.view === 'markup' && isDoc ? 'Focus mode is for writing. Switch back to Write first.' : 'Focus mode'} disabled={S.view === 'markup' && isDoc} onClick={() => { S.ui.focus = true; emit(); if (S.prefs.typewriter) requestAnimationFrame(() => ed.api?.center?.()); }} />
      </div>
      <Btn icon="panel" title="Show or hide the inspector" active={S.ui.insp} onClick={() => { S.ui.insp = !S.ui.insp; emit(); }} />
    </header>
  );
}

function StatusBar() {
  const [, tick] = useState(0);
  useEffect(() => { // the editing time in the day's goal moves on without a key being pressed
    if (S.mode !== 'edit') return;
    const t = setInterval(() => tick(v => v + 1), 20000);
    return () => clearInterval(t);
  }, [S.mode]);
  const p = S.p, n = N(S.sel);
  if (!n) return null;
  const ch = chapterOf(S.sel);
  const target = p.settings.chapterTarget;
  const chWc = ch ? wcOf(ch) : 0;
  const day = dayGoal(), byTime = day.lead === 'edit';
  const s = S.session;
  const pass = S.mode === 'edit' ? passProgress() : null;
  return (
    <footer class="status">
      <span class="st"><b>{fmtNum(wcOf(S.sel))}</b> words</span>
      {ch && ch !== S.sel && (
        <span class="st">chapter <b>{fmtNum(chWc)}</b>{target ? <> of {fmtNum(target)}<i class="bar" style={`--v:${Math.min(1, chWc / target)}`} /></> : null}</span>
      )}
      <span class="spacer" />
      <BackupAge />
      {s && s.type === 'write' && <span class="st">this session <b>{fmtNum(s.added - s.cut)}</b></span>}
      {pass && pass.total > 0 && <span class="st">{p.pass.name} <b>{Math.round(100 * pass.got / pass.total)}%</b><i class="bar" style={`--v:${pass.got / pass.total}`} /></span>}
      <button class="st goal" onClick={() => openDialog('stats')} title="Writing stats">
<Blot s={18} fill={day.fill} /><b>{byTime ? fmtHm(day.ms) : fmtNum(day.words)}</b>{byTime ? ` of ${fmtHm(day.goalMs)} editing` : day.goal ? ` of ${fmtNum(day.goal)}` : ''}<span class="st-today"> today</span>
      </button>
    </footer>
  );
}

// How long ago a full copy of the project was last saved somewhere other than this browser: the backup folder, the
// daily zip in the project folder, or a downloaded backup. Amber after two days with changes; tap to back up now.
export const lastBackup = p => Math.max(p.local.bakAt || 0, p.local.sync?.backupAt || 0);
export function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
function BackupAge() {
  const p = S.p, at = lastBackup(p), stale = !at || (Date.now() - at > 2 * 86400000 && p.mod > at);
  const go = async () => {
    if (!S.bak.name && !S.sync.linked) { openDialog('settings', { tab: 'files' }); return; }
    const where = await backupNow(true);
    if (where) toast(`Backup saved to ${where}.`);
  };
  return (
    <button class={`st bak ${stale ? 'stale' : ''}`} onClick={go} title={at ? `Last full backup ${fmtTime(at)}. Tap to back up now.` : 'Not backed up yet: choose a backup folder or project folder'}>
      <Icon n="shield" s={15} /><span>{at ? `Backed up ${ago(at)}` : 'Not backed up'}</span>
    </button>
  );
}

// ---------- inspector ----------
function Inspector() {
  const id = S.sel, n = N(id);
  if (!n) return null;
  const tab = S.ui.tab;
  return (
    <aside class="insp" aria-label="Inspector">
      <Seg label="Inspector" value={tab} onChange={v => { S.ui.tab = v; emit(); }} options={[
        { v: 'info', icon: 'doc', title: 'Details', cap: 'Details' }, { v: 'notes', icon: 'note', title: 'Notes', cap: 'Notes' },
        { v: 'marks', icon: 'marker', title: 'Highlights and notes to fix', cap: 'Marks' }, { v: 'check', icon: 'eye', title: 'Prose lens and grammar', cap: 'Check' },
        { v: 'wiki', icon: 'book', title: 'Story wiki', cap: 'Wiki' },
        { v: 'hist', icon: 'clock', title: 'Version history', cap: 'History' },
      ]} />
      <div class="i-body">
        {tab === 'info' && <InfoTab n={n} />}
        {tab === 'notes' && <NotesTab n={n} />}
        {tab === 'marks' && <MarksTab n={n} />}
        {tab === 'check' && <CheckTab n={n} />}
        {tab === 'wiki' && <WikiTab n={n} key={n.id} />}
        {tab === 'hist' && <HistTab n={n} key={n.id} />}
      </div>
    </aside>
  );
}

function InfoTab({ n }) {
  const p = S.p, id = n.id, root = isRoot(id);
  const povs = [...new Set(Object.values(p.nodes).map(x => x.pov).filter(Boolean))];
  if (root) return <p class="muted">{id === 'manuscript' ? 'Everything in Manuscript counts toward your word totals and compiles into the book.' : id === 'notes' ? 'Notes hold characters, world details and ideas. They never count toward the manuscript.' : 'Deleted scenes wait here until you empty the trash.'}</p>;
  return (
    <div class="form">
      <Field label="Title"><LiveInput key={id + ':title'} class="field" value={n.title} onCommit={v => v.trim() && setMeta(id, { title: v.trim() })} /></Field>
      <Field label="Synopsis"><LiveInput multiline key={id + ':syn'} class="field" rows={4} value={n.synopsis || ''} placeholder="What happens here, in a line or two" onCommit={v => setMeta(id, { synopsis: v })} /></Field>
      {rootOf(id) === 'manuscript' && <PlanBox id={id} />}
      <Field label="Status">
        <select class="field" value={n.status || ''} onChange={e => setMeta(id, { status: e.target.value })}>
          {withCurrent([['', 'None'], ...p.settings.statuses.map(s => [s.name, s.name])], n.status).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field label="Label">
        <select class="field" value={n.label || ''} onChange={e => setMeta(id, { label: e.target.value })}>
          {withCurrent([['', 'None'], ...p.settings.labels.map(s => [s.name, s.name])], n.label).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field label="Point of view">
        <LiveInput key={id + ':pov'} class="field" list="povs" value={n.pov || ''} placeholder="Whose head are we in?" onCommit={v => setMeta(id, { pov: v.trim() })} />
        <datalist id="povs">{povs.map(v => <option key={v} value={v} />)}</datalist>
      </Field>
      {rootOf(id) === 'manuscript' && <Check label="Include when compiling" checked={n.include !== false} onChange={v => setMeta(id, { include: v })} />}
      <p class="muted small">{n.type === 'doc' ? `${fmtNum(n.wc)} words. ` : `${docsUnder(id).length} scenes, ${fmtNum(wcOf(id))} words. `}Last changed {fmtTime(n.tmod || n.mod)}.</p>
    </div>
  );
}

// the words a note is about, shortened for a list
const refExcerpt = (text, m) => { const t = inlinePlain(text.slice(m.refFrom, m.refTo).replace(/%%.*?%%/g, '')).replace(/==(\{[rgbyp]\})?/g, '').replace(/\s+/g, ' ').trim(); return t.length > 110 ? t.slice(0, 50) + ' … ' + t.slice(-50) : t; };
// open a note from a list: go to the scene, then open the note there (it shows what it is about)
function openNoteIn(id, m) {
  gotoDoc(id, m.noteFrom, m.noteFrom);
  let tries = 0;
  const go = () => {
    if (ed.id === id && ed.api) { const x = findMarks(ed.api.text()).find(y => y.noteFrom === m.noteFrom); if (x) { openNote(x.noteFrom); return; } }
    if (++tries < 20) setTimeout(go, 60);
  };
  setTimeout(go, 30);
}
// every note made in a scene's text (Add a note), in order, with what each is about
function SceneNotes({ id }) {
  const marks = findMarks(S.texts[id] || '').filter(m => m.note !== null);
  return (
    <div class="fld scene-notes">
      <span class="fld-l">Notes in the text <small class="muted">{marks.length}</small></span>
      {!marks.length && <p class="muted small">Select some words and tap the note button (Ctrl+M) to add one. They are listed here.</p>}
      {marks.map(m => (
        <div class="mark" key={m.from}>
          <button class="m-main" onClick={() => openNoteIn(id, m)} title="Show it in the text">
            {m.hl !== null ? <mark>{inlinePlain(m.hl).slice(0, 90)}</mark> : m.span > 0 || m.within ? <q class="m-ref">{refExcerpt(S.texts[id] || '', m)}</q> : null}
            <span>{m.note ? m.note.replace(/#([\w-]+)/g, (_, t) => '[' + t.replace(/-/g, ' ') + ']') : m.links.length ? null : <i class="muted">Empty note</i>}</span>
            {m.links.length > 0 && <span class="m-links">↗ {m.links.map(x => N(x)?.title || 'No longer in the book').join(', ')}</span>}
          </button>
          <Btn icon="check" title="Done: remove this note (the text stays)" onClick={() => clearMark(id, m)} />
        </div>
      ))}
    </div>
  );
}

// notes elsewhere that link to this scene, chapter or page
function LinkedHere({ id }) {
  const list = notesLinkingTo(id);
  if (!list.length) return null;
  return (
    <div class="fld linked-here">
      <span class="fld-l">Linked here from <small class="muted">{list.length}</small></span>
      {list.map(({ id: d, m }) => (
        <div class="mark" key={d + m.from}>
          <button class="m-main" onClick={() => openNoteIn(d, m)} title="Show it in the text">
            <b class="small">{N(d).title}</b>
            {m.refTo > m.refFrom && <q class="m-ref">{refExcerpt(S.texts[d] || '', m)}</q>}
            {m.note && <span>{m.note}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}

function NotesTab({ n }) {
  const root = isRoot(n.id);
  return (
    <div class="form notes-tab">
      {!root && <Field label={n.type === 'doc' ? 'Notes for this scene' : 'Notes for this folder'}>
        <LiveInput multiline key={n.id + ':notes'} class="field tall" value={n.notes || ''} placeholder="Reminders, research, things to set up later" onCommit={v => setMeta(n.id, { notes: v })} />
      </Field>}
      {n.type === 'doc' && rootOf(n.id) !== 'trash' && <SceneNotes id={n.id} />}
      {!root && <LinkedHere id={n.id} />}
      <Btn icon="popout" cap="" title="Open the scratchpad in a floating window" label="Pop out the scratchpad" onClick={() => { S.ui.pop = 'scratch'; emit(); }} />
      <Field label="Project scratchpad" hint="One running page for the whole project. Always here, whatever scene is open.">
        <LiveInput multiline key={S.p.id + ':scratch'} class="field tall" value={S.p.scratch} placeholder="Loose ideas, a to-do list, names you like" onCommit={v => { S.p.scratch = v; touch('light'); }} />
      </Field>
    </div>
  );
}

function MarksTab({ n }) {
  const [all, setAll] = useState(false);
  const [tag, setTag] = useState('');
  const inked = useInk(n.type === 'doc' ? n.id : null);
  const ids = all || n.type !== 'doc' ? docsUnder(n.type === 'doc' ? 'manuscript' : n.id) : [n.id];
  const groups = ids.map(id => ({ id, marks: findMarks(S.texts[id] || '').filter(m => !tag || (m.note || '').includes('#' + tag)) })).filter(g => g.marks.length);
  const total = groups.reduce((s, g) => s + g.marks.length, 0);
  const tagsUsed = [...new Set(ids.flatMap(id => [...(S.texts[id] || '').matchAll(/%%[^%\n]*?#([\w-]+)/g)].map(m => m[1])))];
  const jump = (id, m) => gotoDoc(id, m.refFrom, m.refTo);
  return (
    <div class="marks">
      <div class="m-head">
        <b>{total} to fix</b>
        {n.type === 'doc' && <Check label="All scenes" checked={all} onChange={setAll} />}
      </div>
      {tagsUsed.length > 0 && <div class="tags">
        <button class={`tag ${!tag ? 'on' : ''}`} onClick={() => setTag('')}>All</button>
        {tagsUsed.map(t => <button key={t} class={`tag ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>{t.replace(/-/g, ' ')}</button>)}
      </div>}
      {inked > 0 && n.type === 'doc' && <button class={`btn pen-hint ${S.prefs.inkOver ? 'on' : ''}`} aria-pressed={!!S.prefs.inkOver} onClick={() => {
            // draw the handwriting over the text in the editor (the same as Show pen marks above the text)
            if (S.view === 'markup') S.view = 'edit';
            if (S.sel !== n.id) select(n.id);
            setPref('inkOver', !S.prefs.inkOver);
            if (narrow()) S.ui.insp = false;
            emit();
          }}><Icon n="pen" /><span>{inked} paragraph{inked > 1 ? 's' : ''} with pen marks: {S.prefs.inkOver ? 'hide them' : 'show them over the text'}</span></button>}
      {!total && <p class="muted">Nothing marked. Select text and tap the highlighter or the note button to flag it for later.</p>}
      {groups.map(g => (
        <div key={g.id}>
          {(all || n.type !== 'doc') && <h4>{N(g.id).title}</h4>}
          {g.marks.map(m => (
            <div class="mark" key={m.from}>
              <button class="m-main" onClick={() => jump(g.id, m)}>
                {m.hl !== null && <mark>{inlinePlain(m.hl).slice(0, 90)}</mark>}
                {m.hl === null && m.span > 0 && <q class="m-ref">{refExcerpt(S.texts[g.id] || '', m)}</q>}
                {m.note && <span>{m.note.replace(/#([\w-]+)/g, (_, t) => '[' + t.replace(/-/g, ' ') + ']')}</span>}
                {m.links?.length > 0 && <span class="m-links">↗ {m.links.map(x => N(x)?.title || 'No longer in the book').join(', ')}</span>}
                {m.hl === null && !m.note && !m.links?.length && <span class="muted">Empty note</span>}
              </button>
              <Btn icon="check" title="Fixed: clear this mark" onClick={() => clearMark(g.id, m)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// Lens flags kept as written, for every scene in this chapter (this scene first). Each can be flagged again.
function KeptFlags({ n }) {
  const ch = n.parent && N(n.parent)?.type === 'folder' ? N(n.parent) : null;
  const ids = [n.id, ...(ch ? ch.children.filter(c => c !== n.id && N(c)?.type === 'doc') : [])];
  const groups = ids.map(id => [id, (N(id)?.lensIgnore || []).filter(k => LENS_NAMES[k.k])]).filter(([, l]) => l.length);
  const total = groups.reduce((a, [, l]) => a + l.length, 0);
  return (
    <details class="kept" open={total > 0 && total < 8}>
      <summary>Kept as written in {ch ? 'this chapter' : 'this scene'}: {total}</summary>
      {!total && <p class="muted small">Right-click a flagged word (with a finger: tap it, then the round ⋯ button) and choose Keep to stop flagging that one place.</p>}
      {groups.map(([id, list]) => (
        <div key={id}>
          {ids.length > 1 && <p class="kept-scene"><button class="btn link" onClick={() => select(id)}>{N(id).title}</button></p>}
          {list.map((k, i) => (
            <div class="gram-item" key={i}>
              <span class="m-main"><b>{k.k === 'long' ? 'Long sentence' : `“${k.w}”`}</b> <small class="muted">{LENS_NAMES[k.k] || ''}</small><br /><small class="muted">{k.s.length > 90 ? k.s.slice(0, 90) + '…' : k.s}</small></span>
              <div class="reps"><button class="tag" onClick={() => lensUnignore(id, k)}>Flag again</button></div>
            </div>))}
        </div>))}
    </details>
  );
}

function CheckTab({ n }) {
  const [busy, setBusy] = useState(false);
  const [ran, setRan] = useState(false);
  const dictRef = useRef();
  const p = S.prefs, lens = p.lens;
  const c = lensInfo.counts;
  const kinds = [['filter', 'Filter words', 'just, really, seemed, began to'], ['repeat', 'Close repeats', 'the same word again within a few lines'],
    ['long', 'Long sentences', 'over 35 words'], ['mech', 'Slips', 'doubled words, stray spaces, unpaired quotes'], ['dialogue', 'Tint dialogue', 'see the balance of talk and narration']];
  const setKind = (k, v) => { setPref('lens', { ...lens, [k]: v }); runLens(); };
  const gram = ed.api && n.type === 'doc' ? ed.api.grammar() : [];
  const run = async () => {
    if (!ed.api) return;
    if (!p.ltOk) {
      const ok = await ask({ title: 'Send this scene to the grammar checker?', body: `Grammar checking sends the text of the open scene to ${new URL(p.ltUrl).host}. Nothing else leaves this device. You can point Blot at your own LanguageTool server in Settings.`, ok: 'Check grammar' });
      if (!ok) return;
      setPref('ltOk', true);
    }
    setBusy(true);
    try { const found = await checkGrammar(ed.api.text(), p); ed.api.setGrammar(keepGrammar(ed.api.text(), found)); setRan(true); }
    catch (e) { toast(navigator.onLine ? e.message : 'Grammar checking needs an internet connection.', { kind: 'err' }); }
    setBusy(false);
    emit();
  };
  if (n.type !== 'doc') return <p class="muted">Open a scene to check its prose.</p>;
  if (S.prefs.plain) return <p class="muted">The prose lens and grammar check need the standard editor. Turn off “Plain text editor” in Settings.</p>;
  return (
    <div class="check">
      <Check label="Prose lens" hint="Flags habits worth a second look. It never changes your text." checked={p.lensOn} onChange={v => toggleLens(v)} />
      {p.lensOn && <div class="lens-list">
        {kinds.map(([k, label, hint]) => (
          <label class="lens-row" key={k}>
            <input type="checkbox" checked={!!lens[k]} onChange={e => setKind(k, e.target.checked)} />
            <i class={`sw lens-${k}`} /><span>{label}<small>{hint}</small></span>
            {c && k !== 'dialogue' && lens[k] && <b>{c[k] || 0}</b>}
          </label>
        ))}
        {lensInfo.top.length > 0 && <p class="muted small">Most used: {lensInfo.top.map(t => `${t.word} ${t.n}`).join(', ')}</p>}
        <KeptFlags n={n} />
      </div>}
      <hr />
      <Check label="Spell check" hint="Works offline. Underlines words that are not in the built-in English list, your own dictionary or your wiki." checked={p.spell !== false} onChange={v => { setPref('spell', v); runLens(); }} />
      {p.spell !== false && <div class="spell-list">
        <p class="muted small">{lensInfo.spell.length} word{lensInfo.spell.length === 1 ? '' : 's'} flagged in this scene. Your dictionary holds {(S.p.settings.dict || []).length} word{(S.p.settings.dict || []).length === 1 ? '' : 's'}.</p>
        {[...new Map(lensInfo.spell.map(m => [m.word, m])).values()].slice(0, 25).map(m => (
          <div class="gram-item" key={m.word}>
            <button class="m-main" onClick={() => ed.api.goto(m.from, m.to)}><b>{m.word}</b></button>
            <div class="reps">{suggest(m.word).slice(0, 4).map(sg => <button key={sg} class="tag" onClick={() => { ed.api.replace(m.from, m.to, sg); emit(); }}>{sg}</button>)}<button class="tag" onClick={() => spellIgnore(n.id, m.word)}>Ignore</button><button class="tag on" onClick={() => addToDictionary(m.word)}>Add to dictionary</button></div>
          </div>))}
        {n.spellIgnore?.length > 0 && <details class="kept" open={n.spellIgnore.length < 8}>
          <summary>Ignored in this scene: {n.spellIgnore.length}</summary>
          {n.spellIgnore.map(w => <div class="gram-item" key={w}><span class="m-main"><b>{w}</b></span><div class="reps"><button class="tag" onClick={() => spellUnignore(n.id, w)}>Flag again</button></div></div>)}
        </details>}
        <p class="btn-row"><button class="btn" onClick={() => dictRef.current.click()}><Icon n="import" /><span>Upload a dictionary</span></button>
          <input ref={dictRef} type="file" accept=".txt,.dic,.csv,text/plain" hidden onChange={async e => { const f = e.target.files[0]; if (!f) return; const n = addWords((await f.text()).split(/[\r\n,]+/)); e.target.value = ''; touch(); runLens(); toast(`Added ${n} word${n === 1 ? '' : 's'} to your dictionary.`); }} /></p>
        <p class="muted small">A dictionary file is plain text with one word per line (Hunspell .dic files work too). Names in your story wiki are accepted automatically.</p>
      </div>}
      <hr />
      <div class="m-head"><b>Grammar</b><button class="btn" disabled={busy} onClick={run}>{busy ? 'Checking…' : ran ? 'Check again' : 'Check this scene'}</button></div>
      {ran && !gram.length && !busy && <p class="muted">No issues found.</p>}
      {gram.map(g => (
        <div class="gram-item" key={g.from + ':' + g.to}>
          <button class="m-main" onClick={() => ed.api.goto(g.from, g.to)}><b>{g.short}</b><span>{g.msg}</span></button>
          <div class="reps">
            {g.reps.map(r => <button key={r} class="tag" onClick={() => { ed.api.replace(g.from, g.to, r); emit(); }}>{r || '(remove)'}</button>)}
            {g.type === 'spell' && !/\s/.test(ed.api.text().slice(g.from, g.to).trim()) && (
              <><button class="tag" onClick={() => spellIgnore(n.id, ed.api.text().slice(g.from, g.to).trim())}>Ignore</button><button class="tag add-dict" title="Never flag this word again, in either checker" onClick={() => { const w = ed.api.text().slice(g.from, g.to).trim(); addToDictionary(w); toast(`Added “${w}” to the dictionary.`); }}>+ Add to dictionary</button></>
            )}
          </div>
        </div>
      ))}
      <p class="muted small">The grammar checker leaves out names, wiki names and the words in your dictionary. Add a word here and neither checker flags it again.</p>
    </div>
  );
}

function HistTab({ n }) {
  const [snaps, setSnaps] = useState([]);
  const [open, setOpen] = useState(null);
  const [cmp, setCmp] = useState(false);
  const load = () => { if (n.type === 'doc') listSnaps(n.id).then(setSnaps); };
  useEffect(() => { load(); return on('snaps', x => { if (x === n.id) load(); }); }, [n.id]);
  if (n.type !== 'doc') return <p class="muted">Open a scene to see its earlier versions.</p>;
  return (
    <div class="hist">
      <button class="btn" onClick={() => addSnap(n.id, S.texts[n.id] || '', 'Saved by you')}><Icon n="plus" /><span>Save a version now</span></button>
      <p class="muted small">Blot also keeps a version automatically before you start changing a scene.</p>
      {snaps.map(s => (
        <button class="snap" key={s.id} onClick={() => setOpen(s)}>
          <b>{fmtTime(s.ts)}</b><span>{s.reason}, {fmtNum(s.wc)} words</span>
        </button>
      ))}
      {open && (
        <Dialog title={`Version from ${fmtTime(open.ts)}`} onClose={() => setOpen(null)} wide
          foot={<><Check label="Show what changed since then" checked={cmp} onChange={setCmp} /><span class="spacer" /><button class="btn" onClick={() => setOpen(null)}>Close</button><button class="btn primary" onClick={() => { restoreSnap(open); setOpen(null); toast('Version restored. Your previous text was saved to History first.'); }}>Restore this version</button></>}>
          {cmp ? <DiffView oldText={open.text} newText={S.texts[n.id] || ''} /> : <div class="snap-text">{open.text}</div>}
        </Dialog>
      )}
    </div>
  );
}

// ---------- search and jump ----------
function Palette() {
  const [q, setQ] = useState(() => { const v = S.ui.paletteQ || ''; S.ui.paletteQ = ''; return v; });
  const [i, setI] = useState(0);
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); }, []);
  const close = () => { S.ui.palette = false; emit(); };
  const ql = q.trim().toLowerCase();
  const res = [];
  if (ql) {
    for (const n of Object.values(S.p.nodes)) if (!isRoot(n.id) && n.title.toLowerCase().includes(ql)) res.push({ id: n.id, title: n.title, sub: pathTitles(n.id).slice(0, -1).join(' / ') });
    if (ql.length >= 2) {
      for (const id of [...docsUnder('manuscript'), ...docsUnder('notes')]) {
        const t = S.texts[id] || '', tl = t.toLowerCase();
        const at = tl.indexOf(ql);
        if (at < 0 || res.length > 60) continue;
        let cnt = 0;
        for (let k = at; k >= 0; k = tl.indexOf(ql, k + ql.length)) cnt++;
        const a = Math.max(0, at - 30);
        res.push({ id, title: `${N(id).title} (${cnt} match${cnt > 1 ? 'es' : ''})`, from: at, to: at + ql.length, sub: (a ? '…' : '') + t.slice(a, at + ql.length + 50).replace(/\n/g, ' ') });
      }
    }
  } else for (const id of docsUnder('manuscript').slice(0, 30)) res.push({ id, title: N(id).title, sub: pathTitles(id).slice(1, -1).join(' / ') });
  const go = r => { close(); if (r.from !== undefined) gotoDoc(r.id, r.from, r.to); else select(r.id); };
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="palette" role="dialog" aria-label="Search">
        <input ref={ref} class="field" placeholder="Jump to a scene, or search every scene’s text" value={q}
          onInput={e => { setQ(e.target.value); setI(0); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(res.length - 1, i + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); }
            else if (e.key === 'Enter' && res[i]) go(res[i]);
            else if (e.key === 'Escape') close();
          }} />
        <div class="p-list">
          {res.map((r, k) => (
            <button key={k} class={k === i ? 'on' : ''} onClick={() => go(r)}>
              <b>{r.title}</b><span>{r.sub}</span>
            </button>
          ))}
          {ql && !res.length && <p class="muted">Nothing matches “{q}”.</p>}
        </div>
        <button class="btn link" onClick={() => { close(); openDialog('replace'); }}>Find and replace everywhere…</button>
      </div>
    </div>
  );
}

function Summary() {
  const s = S.ui.summary;
  if (!s) return null;
  const close = () => { S.ui.summary = null; emit(); };
  const net = s.added - s.cut;
  return (
    <Dialog title="Editing session" onClose={close} foot={<button class="btn primary" onClick={close}>Done</button>}>
      <div class="figs">
        <div><b>{fmtDur(s.active)}</b><span>spent editing</span></div>
        <div><b>{fmtNum(s.covered || 0)}</b><span>words you got through</span></div>
        <div><b>{net > 0 ? '+' : ''}{fmtNum(net)}</b><span>net change in words</span></div>
        <div><b>{s.notesDone || 0}</b><span>marks cleared</span></div>
      </div>
      <p class="muted">You worked in {s.scenes} scene{s.scenes === 1 ? '' : 's'}. “Got through” counts new ground only: text between where this pass had reached and the furthest point your cursor got to.</p>
    </Dialog>
  );
}

// your starred themes (or, before you star any, the themes not tucked away), to switch without leaving the page
function themeMenu(e) {
  const pr = S.prefs, fav = pr.themeFav || [], away = pr.themeAway || [];
  const list = fav.length ? THEMES.filter(t => fav.includes(t[0])) : THEMES.filter(t => !away.includes(t[0]) && t[0] !== 'custom');
  openMenu(e, [
    { head: fav.length ? 'Favourite themes' : 'Themes (star favourites in Settings, Look)' },
    ...list.map(([v, label]) => ({ label, on: pr.theme === v, fn: () => { setPref('theme', v); requestAnimationFrame(() => ed.api?.relayout?.()); } })),
    '-',
    { label: 'All themes…', icon: 'sliders', fn: () => { S.ui.focus = false; openDialog('settings'); } },
  ]);
}

// ---------- focus mode controls: hidden behind a small blot at the top left; tap it to show or hide them ----------
function FocusBar() {
  const p = S.prefs;
  const remeasure = () => requestAnimationFrame(() => ed.api?.relayout?.());
  const open = !!S.ui.focusBar;
  const toggle = () => { S.ui.focusBar = !open; emit(); };
  const side = p.fmSide ?? 28, lh = p.fmLh ?? p.lh, filled = !!(p.fmFill || (p.fill && !p.fmWidth)), fmW = filled ? Math.min(2000, innerWidth) : p.fmWidth || p.width;
  return (
    <>
    <button class={`focus-blot ${open ? 'on' : ''}`} onClick={toggle} title={open ? 'Hide the focus mode settings' : 'Show the focus mode settings'} aria-label="Focus mode settings" aria-expanded={open} {...keepFocus}><Blot s={22} /></button>
    {open && <div class="focus-bar" role="toolbar" aria-label="Focus mode settings">
      <button class={`btn ${p.typewriter ? 'on' : ''}`} aria-pressed={!!p.typewriter} title="Typewriter mode: keeps the line you are typing in the middle of the screen and softens the edges of the page. Only in focus mode." {...keepFocus}
        onClick={() => { setPref('typewriter', !p.typewriter); requestAnimationFrame(() => ed.api?.center?.()); }}>
        <Icon n="type" /><span>Typewriter</span>
      </button>
      <Num label="Text size" value={p.size} min={12} max={48} names={['Smaller text', 'Larger text']} onChange={v => { setPref('size', v); remeasure(); }} />
      <Seg label="Typeface" value={p.font} onChange={v => { setPref('font', v); remeasure(); }} options={[{ v: 'serif', label: 'Serif' }, { v: 'sans', label: 'Sans' }, { v: 'mono', label: 'Mono' }]} />
      <button class="btn" title="Switch between your favourite themes" {...keepFocus} onClick={e => themeMenu(e)}><Icon n="sun" /><span>Theme</span></button>
      <span class="fb-break" />
      <button class={`btn ${S.mode === 'edit' ? 'on' : ''}`} aria-pressed={S.mode === 'edit'} title={S.mode === 'edit' ? 'Back to Writing. This pauses the editing timer.' : 'Switch to Editing and time it'} {...keepFocus} onClick={() => setMode(S.mode === 'edit' ? 'write' : 'edit')}><Icon n="pen" /><span>Editing timer</span></button>
      <PomoSettings />
      <span class="fb-break" />
      <Num slider label="Margins" unit="px" value={side} min={0} max={240} step={4} title="Space at the left and right of the text, in focus mode on this device" onChange={v => { setPref('fmSide', v); remeasure(); }} />
      <Num slider label="Line spacing" value={+lh} min={1} max={3} step={0.05} digits={2} title="Space between lines, in focus mode on this device" onChange={v => { setPref('fmLh', v); remeasure(); }} />
      <Num slider label="Page width" unit="px" value={fmW} min={320} max={2000} step={20} title="How wide the text can get on a big screen, in focus mode on this device" onChange={v => { S.prefs.fmFill = false; setPref('fmWidth', v); remeasure(); }} />
      <Check label="Fill the screen" checked={filled} onChange={v => { if (!v) S.prefs.fmWidth = p.fmWidth || p.width; setPref('fmFill', v); remeasure(); }} />
      {(p.fmSide != null || p.fmLh != null || p.fmWidth || p.fmFill != null) && <button class="btn link" onClick={() => { setPref('fmFill', null); setPref('fmSide', null); setPref('fmLh', null); setPref('fmWidth', null); remeasure(); }}>Reset</button>}
    </div>}
    </>
  );
}

// The same, for the normal writing view: margins, page width and spacing, from the Page button in the formatting bar.
// Kept per device, so the tablet can use its whole screen without changing the PC.
function PageControls({ slider = true }) {
  const p = S.prefs, set = (k, v) => { setPref(k, v); requestAnimationFrame(() => ed.api?.relayout?.()); };
  return (<>
    <Check label="Fill the screen" hint="Uses all the room between the side panels, less the margins." checked={!!p.fill} onChange={v => set('fill', v)} />
    <Num slider={slider} label="Page width" unit="px" value={p.fill ? Math.min(2000, innerWidth) : p.width} min={320} max={2000} step={20} title="How wide the text can get" onChange={v => { S.prefs.fill = false; set('width', v); }} />
    <Num slider={slider} label="Margins" unit="px" value={p.side ?? 28} min={0} max={240} step={4} title="The least space at the left and right of the text" onChange={v => set('side', v)} />
    <Num slider={slider} label="Line spacing" value={p.lh} min={1} max={3} step={0.05} digits={2} onChange={v => set('lh', v)} />
    <Num slider={slider} label="Space between paragraphs" unit="lines" value={p.gap ?? 0.85} min={0} max={3} step={0.05} digits={2} onChange={v => set('gap', v)} />
    <Num slider={slider} label="Text size" value={p.size} min={12} max={48} names={['Smaller text', 'Larger text']} onChange={v => set('size', v)} />
  </>);
}
function PagePop() {
  const at = S.ui.pageAt, box = useRef();
  useEffect(() => {
    if (!at || !box.current) return;
    const el = box.current, r = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(at.x - r.width / 2, innerWidth - r.width - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) + 'px';
    el.style.visibility = 'visible';
  }, [at]);
  if (!at || S.ui.focus) return null;
  const close = () => { S.ui.pageAt = null; emit(); };
  const pr = S.prefs, changed = pr.fill || pr.width !== 680 || (pr.side ?? 28) !== 28;
  return (
    <div class="page-pop" ref={box} style="visibility:hidden" role="dialog" aria-label="Page layout" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }}>
      <PageControls slider={false} />
      <div class="np-foot">
        {changed && <button class="btn link" onClick={() => { S.prefs.fill = false; S.prefs.width = 680; setPref('side', 28); requestAnimationFrame(() => ed.api?.relayout?.()); }}>Reset width and margins</button>}
        <span class="spacer" /><button class="btn primary" onClick={close}>Done</button>
      </div>
    </div>
  );
}

// ---------- swipe across the page to open or close the side panels ----------
// Right brings in the binder (or puts the inspector away), left brings in the inspector (or puts the binder away).
// It only counts as a swipe when it is quick, level and long enough, made with one finger, and nothing else wants that
// movement: selected text, something being dragged, a slider, or a strip that itself scrolls sideways.
function swipePanels() {
  let s = null;
  const wants = el => {
    for (; el && el !== document.body; el = el.parentElement) {
      // a box you are typing in keeps the movement for its cursor; one you only swipe across does not
      if (el.matches('input, select, textarea') ? el === document.activeElement || el.type === 'range' : el.matches('.g-box, .map-wrap, .mk-scroll, .resizer, .split-drag, .note-pop, .page-pop, .pop, .menu, [role=dialog]')) return true;
      if (!el.matches('input, select, textarea') && el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };
  const picked = () => { const x = getSelection(); return (x && !x.isCollapsed) || (ed.api && !ed.api.sel().empty && ed.api.hasFocus()); };
  const start = e => {
    s = null;
    const t = e.touches[0], u = S.ui;
    if (e.touches.length !== 1 || S.prefs.swipe === false || u.focus || u.dialog || u.modal || u.palette || u.read || u.menu || u.summary || u.wedit || pickerOpen()) return;
    if (t.touchType === 'stylus' || !e.target.closest?.('.app') || wants(e.target) || picked()) return;
    // the very edges belong to Android's own back swipe
    if (t.clientX < 24 || t.clientX > innerWidth - 24) return;
    s = { x: t.clientX, y: t.clientY, at: Date.now() };
  };
  const end = e => {
    const a = s, t = e.changedTouches[0];
    s = null;
    if (!a || !t || e.touches.length || isDragging() || picked()) return;
    const dx = t.clientX - a.x, dy = t.clientY - a.y;
    if (Date.now() - a.at > 700 || Math.abs(dx) < 70 || Math.abs(dx) < 2.2 * Math.abs(dy)) return;
    // the same wherever it starts: what is open on the side you swipe towards goes away first, and only then does
    // the other side come in, so a swipe back always undoes the last one
    const [mine, other] = dx > 0 ? ['binder', 'insp'] : ['insp', 'binder'], u = S.ui;
    if (u[other]) u[other] = false;
    else if (!u[mine]) u[mine] = true;
    else return;
    if (narrow() && u[mine]) document.activeElement?.blur?.(); // the keyboard makes room for the panel
    emit();
  };
  const move = e => { if (e.touches.length > 1) s = null; };
  const o = { passive: true, capture: true };
  window.addEventListener('touchstart', start, o); window.addEventListener('touchmove', move, o); window.addEventListener('touchend', end, o);
  const stop = () => { s = null; };
  window.addEventListener('touchcancel', stop, o);
  return () => { window.removeEventListener('touchstart', start, o); window.removeEventListener('touchmove', move, o); window.removeEventListener('touchend', end, o); window.removeEventListener('touchcancel', stop, o); };
}

// ---------- drag the edge of the binder or the inspector to make it wider or narrower ----------
const PANE = { binder: { pref: 'bw', v: '--bwu', def: 284, min: 210 }, insp: { pref: 'iw', v: '--iwu', def: 316, min: 250 } };
const paneMax = () => Math.max(320, Math.min(720, innerWidth * 0.42));
function Resizer({ side }) {
  const c = PANE[side];
  const set = (app, w) => { w = Math.round(Math.max(c.min, Math.min(paneMax(), w))); app.style.setProperty(c.v, w + 'px'); return w; };
  const down = e => {
    if (e.button > 0) return;
    e.preventDefault();
    const el = e.currentTarget, app = el.closest('.app');
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('on');
    let w = null;
    const mv = ev => { w = set(app, side === 'binder' ? ev.clientX : innerWidth - ev.clientX); };
    const up = () => {
      el.classList.remove('on');
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (w) { setPref(c.pref, w); requestAnimationFrame(() => ed.api?.relayout?.()); }
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const cur = () => S.prefs[c.pref] || c.def;
  const key = e => {
    const step = e.shiftKey ? 40 : 12, dir = side === 'binder' ? 1 : -1;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setPref(c.pref, set(e.currentTarget.closest('.app'), cur() + (e.key === 'ArrowRight' ? step : -step) * dir));
  };
  const reset = e => { e.currentTarget.closest('.app').style.setProperty(c.v, c.def + 'px'); setPref(c.pref, 0); };
  return <div class={`resizer rz-${side}`} role="separator" aria-orientation="vertical" tabIndex={0} aria-valuenow={cur()}
    aria-label={side === 'binder' ? 'Drag to make the binder wider or narrower. Double-tap to reset.' : 'Drag to make the inspector wider or narrower. Double-tap to reset.'}
    title="Drag to resize. Double-tap to reset." onPointerDown={down} onDblClick={reset} onKeyDown={key} />;
}

// the line between the two halves of split view can be dragged; a double-tap makes them equal again
function SplitDrag() {
  const down = e => {
    if (e.button > 0) return;
    e.preventDefault();
    const el = e.currentTarget, stage = el.parentElement;
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('on');
    let pct = null;
    const mv = ev => { const r = stage.getBoundingClientRect(); pct = Math.round(Math.max(20, Math.min(80, (r.right - ev.clientX) / r.width * 100))); stage.style.setProperty('--sw', pct + '%'); };
    const up = () => {
      el.classList.remove('on');
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (pct) { setPref('sw', pct); requestAnimationFrame(() => ed.api?.relayout?.()); }
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const key = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setPref('sw', Math.max(20, Math.min(80, (S.prefs.sw || 50) + (e.key === 'ArrowLeft' ? 4 : -4))));
  };
  return <div class="split-drag" role="separator" aria-orientation="vertical" tabIndex={0} aria-valuenow={S.prefs.sw || 50}
    aria-label="Drag to change how much room each half gets. Double-tap to make them equal." title="Drag to resize the two halves. Double-tap to make them equal."
    onPointerDown={down} onKeyDown={key} onDblClick={e => { e.currentTarget.parentElement.style.removeProperty('--sw'); setPref('sw', 0); }} />;
}

// ---------- shell ----------
function closeTop() {
  if (closePicker()) return true;
  const u = S.ui;
  if (u.menu) u.menu = null;
  else if (u.fmtMenu) u.fmtMenu = null;
  else if (u.modal) { closeModal(null); return true; }
  else if (u.note) { closeNote(); return true; }
  else if (u.pageAt) u.pageAt = null;
  else if (u.read) u.read = null;
  else if (u.wcard) u.wcard = null;
  else if (u.palette) u.palette = false;
  else if (u.summary) u.summary = null;
  else if (u.wedit) u.wedit = null;
  else if (u.dialog) u.dialog = null;
  else if (u.pop) u.pop = null;
  else if (u.find) { closeFind(); return true; }
  else if (u.focus) u.focus = false;
  else if (narrow() && (u.binder || u.insp)) { u.binder = false; u.insp = false; }
  else return false;
  emit();
  return true;
}

export function App() {
  useStore();
  useEffect(swipePanels, []);
  useEffect(() => {
    if (narrow()) { S.ui.binder = false; S.ui.insp = false; emit(); }
    else if (matchMedia('(max-width: 1450px)').matches) { S.ui.insp = false; emit(); }
    let escFocus = false; // seen before the editor acts on the key: focus mode, with no list of names open over the text
    const pre = e => { escFocus = e.key === 'Escape' && S.ui.focus && !!e.target.closest?.('.cm-content') && !document.querySelector('.cm-tooltip-autocomplete'); };
    window.addEventListener('keydown', pre, true);
    const key = e => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && !e.shiftKey && (k === 'p' || k === 'k')) { e.preventDefault(); S.ui.palette = true; emit(); }
      else if ((mod && !e.altKey && (k === 'f' || k === 'g') && !(k === 'f' && e.shiftKey)) || e.key === 'F3') {
        if (S.ui.dialog || S.ui.palette || S.ui.modal || S.ui.read || !N(S.sel)) return;
        e.preventDefault();
        if (k === 'f' || !S.ui.find) openFind(); else S.ui.find.step?.(e.shiftKey ? -1 : 1);
      }
      else if (mod && e.key === '\\') { e.preventDefault(); S.ui.binder = !S.ui.binder; emit(); }
      else if (mod && e.shiftKey && k === 'e') { e.preventDefault(); setMode(S.mode === 'edit' ? 'write' : 'edit'); }
      else if (mod && e.altKey && k === 'n') { e.preventDefault(); addNear('doc'); }
      else if (e.key === ' ' && S.prefs.spaceFloat !== false && !mod && !e.altKey && !e.shiftKey && S.sel && !S.ui.dialog && !S.ui.palette && !S.ui.modal && !e.target.closest?.('input, textarea, select, button, a, [contenteditable], .cm-editor, [role=dialog], .menu')) {
        const n = N(S.sel);
        if (n && rootOf(S.sel) !== 'trash' && (n.type === 'doc' || n.type === 'folder') && !isRoot(S.sel)) { e.preventDefault(); S.ui.pop = S.ui.pop === S.sel ? null : S.sel; emit(); }
      }
      // the editor uses Esc to drop a selection; in focus mode one press leaves all the same
      else if (e.key === 'Escape' && (!e.defaultPrevented || escFocus || (S.ui.find && e.target.closest?.('.cm-content') && !document.querySelector('.cm-tooltip-autocomplete')))) closeTop();
    };
    window.addEventListener('keydown', key);
    // turning the tablet to portrait: tuck the side panels away so the page is never buried
    const mq = matchMedia('(max-width: 900px)');
    const onNarrow = () => { if (mq.matches) { S.ui.binder = false; S.ui.insp = false; emit(); } };
    mq.addEventListener('change', onNarrow);
    // Android's back swipe should close whatever is open, not quit the app
    history.pushState({ blot: 1 }, '');
    let last = 0;
    const pop = () => {
      if (closeTop()) { history.pushState({ blot: 1 }, ''); return; }
      if (Date.now() - last < 2500) { history.back(); return; }
      last = Date.now();
      history.pushState({ blot: 1 }, '');
      toast('Swipe back again to leave Blot', { ms: 2500 });
    };
    window.addEventListener('popstate', pop);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('popstate', pop); };
  }, []);

  // once a day, remind anyone without a project folder that the work lives only in this browser
  useEffect(() => {
    if (!S.ready || !S.p) return;
    const t = setTimeout(() => {
      if (!S.prefs.welcomed) { setPref('welcomed', true); toast('Welcome to Blot. First step: choose where your files and backups are kept.', { ms: 30000, welcome: true, action: { label: 'Set up now', fn: () => openDialog('settings', { tab: 'files' }) } }); return; }
      const at = lastBackup(S.p);
      if ((S.sync.linked || S.bak.name) && S.prefs.nudge !== dayKey() && S.p.mod > at && Date.now() - at > 3 * 86400000) {
        setPref('nudge', dayKey());
        toast(at ? `Your last backup was ${ago(at)}. Make one now?` : 'This project has not been backed up yet. Make a backup now?', { ms: 15000, action: { label: 'Back up now', fn: async () => { const w = await backupNow(true); if (w) toast(`Backup saved to ${w}.`); } } });
        return;
      }
      if (S.sync.linked || S.bak.name || S.prefs.nudge === dayKey() || wcOf('manuscript') < 300) return;
      setPref('nudge', dayKey());
      toast('Your writing is stored inside this browser only. Choose a project folder, or download a backup, to keep a copy as files.', { ms: 12000, action: { label: 'Set up', fn: () => openDialog('settings', { tab: 'files' }) } });
    }, 4000);
    return () => clearTimeout(t);
  }, [S.ready, S.p?.id]);

  if (!S.ready || !S.p) return <div class="boot"><Blot s={56} /></div>;
  const n = N(S.sel), isDoc = n?.type === 'doc';
  if (S.view === 'split') S.view = 'edit'; // (an old view name a saved state may still hold)
  if (S.ui.focus && isDoc && S.view === 'markup') S.ui.focus = false;
  const view = isDoc ? S.view : n?.type === 'cards' || n?.type === 'grid' ? n.type : 'cork';
  const d = S.ui.dialog;
  return (
    <div class={`app ${S.ui.binder ? '' : 'no-binder'} ${S.ui.insp ? '' : 'no-insp'} ${S.ui.focus ? 'focus' : ''} mode-${S.mode}`} style={`--bwu:${S.prefs.bw || PANE.binder.def}px;--iwu:${S.prefs.iw || PANE.insp.def}px`}>
      <Scenery />
      <Guard name="binder"><Binder /></Guard>
      {S.ui.binder && !S.ui.focus && <Resizer side="binder" />}
      {S.ui.insp && !S.ui.focus && N(S.sel) && <Resizer side="insp" />}
      <main class="main">
        <TopBar />
        <Guard name="find" onReset={() => { S.ui.find = null; emit(); }}><FindBar /></Guard>
        <section class={`stage v-${view} ${S.view === 'side' && view !== 'side' ? 'split' : ''}`} style={S.prefs.sw ? `--sw:${S.prefs.sw}%` : ''}>
          <Guard name="view" key={'g' + S.sel}>
            {n?.type === 'folder' && (S.sel === 'trash' ? <TrashView /> : S.ui.fview === 'read' && rootOf(S.sel) !== 'trash' ? <ManuscriptView id={S.sel} key={S.sel} /> : <Corkboard id={S.sel} />)}
            {n?.type === 'cards' && <CardStacks id={S.sel} key={S.sel} />}
            {n?.type === 'grid' && <GridView id={S.sel} key={S.sel} />}
            {isDoc && view === 'markup' && <MarkupView id={S.sel} key={S.sel} />}
          </Guard>
          <Guard name="editor" on={S.sel} restart={keepPlace}><EditorPane id={isDoc ? S.sel : null} hidden={!isDoc || view === 'markup'} /></Guard>
          {S.view === 'side' && n && S.sel !== 'trash' && rootOf(S.sel) !== 'trash' && <SplitDrag />}
          {S.view === 'side' && n && S.sel !== 'trash' && rootOf(S.sel) !== 'trash' && <Guard name="side"><SidePane mainId={isDoc ? S.sel : null} /></Guard>}
        </section>
        <Guard name="status"><StatusBar /></Guard>
        {S.ui.focus && isDoc && S.prefs.typewriter && <div class="focus-blur" aria-hidden="true" />}
        {S.ui.focus && <FocusBar />}
        <div class="fm-corner"><EditTimer /><Pomo /></div>
        {S.ui.focus && <button class="unfocus" onClick={() => { S.ui.focus = false; emit(); }} title="Leave focus mode (Esc)"><Icon n="x" /></button>}
      </main>
      <Guard name="inspector" key={'i' + S.sel}><Inspector /></Guard>
      <div class="scrim" onClick={() => { S.ui.binder = false; S.ui.insp = false; emit(); }} />
      <Guard name="dialog" key={'d' + (d?.name || '')} onReset={closeDialog}>
        {d?.name === 'stats' && <StatsDialog />}
        {d?.name === 'release' && <ReleaseDialog />}
        {d?.name === 'compile' && <CompileDialog />}
        {d?.name === 'settings' && <SettingsDialog tab={d.tab} />}
        {d?.name === 'projects' && <ProjectsDialog />}
        {d?.name === 'outline' && <OutlineDialog />}
        {d?.name === 'wiki' && <WikiDialog />}
        {d?.name === 'replace' && <ReplaceDialog />}
      </Guard>
      <Guard name="popout"><PopOut /></Guard>
      <Guard name="wikicard"><WikiCard /></Guard>
      <Guard name="lists"><WikiListsEditor /></Guard>
      <Guard name="summary"><Summary /></Guard>
      {S.ui.palette && <Guard name="palette"><Palette /></Guard>}
      <Guard name="note" onReset={() => { S.ui.note = null; emit(); }}><NotePop /></Guard>
      <FmtPop />
      <PagePop />
      <MenuHost />
      <ModalHost />
      {S.ui.read && <Guard name="reader" onReset={() => { S.ui.read = null; emit(); }}><Reader /></Guard>}
      <Toasts />
    </div>
  );
}
