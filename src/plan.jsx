// The Story page: the story written the way it comes, with marks for where each arc, chapter and scene starts.
// A mark is a row of the outline, and every line belongs to the row it sits under (line.at), so the page, the wall and
// the outline are three looks at one plan. Lines not under a mark yet wait at the top. Lines, or words picked inside
// one, can also be tied to a character. Strings between lines or marks live in plan.strings and are drawn on the wall.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, emit, toast, touch, chaptersIn, chapterName, chapterOf, closeDialog, openDialog, select, setMeta, wcOf } from './store.js';
import { Icon, Btn, openMenu, keepFocus, autosize, autosizeNow } from './ui.jsx';
import { uid } from './util.js';
import { newRow, actColor, rowColor, rowFor, wikiEntries, roleColor, PLACE_COLOR, written, actOfIndex, parentRow, startWriting, createEntry, findEntry, textEntries, foldEnd, hiddenRows, revealRow,
} from './story.js';
import { undoOutline } from './outline.jsx';
import { FoldBtn, FoldMenu, insideOf } from './fold.jsx';
import { applyStory, looksLikeStory, planChange, readStory, storyText } from './storytext.js';

const light = () => touch('light');
const newLine = (text = '', at = '', links = []) => ({ id: uid(), text, links, at });
export function planOf(p = S.p) {
  if (!p.plan || !Array.isArray(p.plan.lines)) p.plan = { ...p.plan, lines: [newLine()] };
  if (!p.plan.lines.length) p.plan.lines.push(newLine());
  return p.plan;
}
export const isSub = r => !!r && r.level === 1 && r.tier === 'sub';
const rows = () => S.p.rows || [];
const rank = r => (isSub(r) ? 1.5 : r.level);
export const KIND = { 1: 'Arc', 1.5: 'Sub-arc', 2: 'Chapter', 3: 'Scene' };
export const kindOf = r => KIND[rank(r)];
export const rowName = r => r.text || (r.link && N(r.link) ? chapterName(r.link) : `Untitled ${kindOf(r).toLowerCase()}`);

// ---------- which mark each line sits under ----------
// { home(line) -> row id or '', groups: Map(row id or '' -> its lines in order) }. Lines from before 2026.12.29c have no
// "at": the arc or chapter they were tied to is their place.
export function storyGroups() {
  const rs = rows(), byId = new Map(rs.map(r => [r.id, r])), byNode = new Map(rs.filter(r => r.link).map(r => [r.link, r]));
  const home = l => {
    if (l.at !== undefined) return byId.has(l.at) ? l.at : '';
    for (const x of l.links) if (!x.q) { const r = x.t === 'row' ? byId.get(x.id) : x.t === 'node' ? byNode.get(x.id) : null; if (r) return r.id; }
    return '';
  };
  const groups = new Map([['', []], ...rs.map(r => [r.id, []])]);
  for (const l of S.p.plan?.lines || []) groups.get(home(l)).push(l);
  return { home, groups };
}
const setHome = (l, id) => { l.at = id; l.links = l.links.filter(x => x.q || x.t === 'wiki'); };
// put lines at the end of what a mark already holds
export function sendLines(ls, id, save = true) {
  const P = S.p.plan.lines, set = new Set(ls), there = storyGroups().groups.get(id).filter(x => !set.has(x));
  ls.forEach(l => setHome(l, id));
  if (there.length) { const rest = P.filter(x => !set.has(x)); rest.splice(rest.indexOf(there[there.length - 1]) + 1, 0, ...ls); P.splice(0, P.length, ...rest); }
  if (save) touch();
}
// put one line just before or after another
export function placeLine(l, target, pos) {
  if (l === target) return;
  const P = S.p.plan.lines, id = storyGroups().home(target);
  P.splice(P.indexOf(l), 1);
  P.splice(P.indexOf(target) + (pos === 'after' ? 1 : 0), 0, l);
  setHome(l, id);
  touch();
}
// the marks that start exactly at this line (an arc and its first chapter can share a spot), lowest first
function marksAt(l) {
  const rs = rows(), { home, groups } = storyGroups(), h = home(l), out = [];
  if (!h || groups.get(h)[0] !== l) return out;
  let i = rs.findIndex(r => r.id === h);
  out.push(rs[i]);
  while (i > 0 && rank(rs[i - 1]) < rank(rs[i]) && !groups.get(rs[i - 1].id).length) out.push(rs[--i]);
  return out;
}
// "a chapter starts here": the lines from this one to the next mark move under a new row of the outline
export function markStart(l, lv, sub = false) {
  const rs = rows(), { home, groups } = storyGroups(), h = home(l), grp = groups.get(h), P = S.p.plan.lines;
  const kind = sub ? 1.5 : lv, spot = marksAt(l), take = grp.slice(grp.indexOf(l));
  let r = newRow(lv, '', sub ? { tier: 'sub' } : {}), at;
  if (spot.length && kind < rank(spot[0])) {
    // an arc over the chapter that already starts here: it goes above it, and the lines stay where they are
    at = rs.indexOf(spot[0]);
    for (const m of spot.slice(1)) if (rank(m) > kind) at = rs.indexOf(m);
  } else {
    if (h) at = rs.findIndex(x => x.id === h) + 1;
    else {
      // not under any mark yet: before the mark that comes next in the story, or at the end
      let k = P.indexOf(take[take.length - 1]) + 1;
      while (k < P.length && !home(P[k])) k++;
      at = k < P.length ? rs.findIndex(x => x.id === home(P[k])) : rs.length;
      while (at > 0 && at < rs.length && rank(rs[at - 1]) < rank(rs[at]) && !groups.get(rs[at - 1].id).length) at--;
    }
    // scenes already written stay with their own chapter
    let e = at;
    while (rs[e]?.level === 3) e++;
    if (lv < 3 && rs.slice(at, e).some(written)) at = e;
    // a new project's one empty chapter becomes the first chapter marked, so there is no spare one left over
    const chs = rs.filter(x => x.level === 2), b = chs[0];
    if (lv === 2 && chs.length === 1 && written(b) && !b.text && !b.sum && b.id !== h && !groups.get(b.id).length && !wcOf('manuscript') && rs[rs.indexOf(b) + 1]?.level !== 3) {
      const bi = rs.indexOf(b);
      rs.splice(bi, 1);
      if (bi < at) at--;
      r = b;
    }
    take.forEach(x => setHome(x, r.id));
  }
  rs.splice(at, 0, r);
  S.ui.focusLine = { id: r.id };
  touch();
  return r;
}
// naming a mark; an empty chapter still called "Chapter 1" (or by this very name) takes the name in the binder too
export function nameMark(r, v) {
  const n = r.level === 2 && r.link && N(r.link);
  if (n && v.trim() && !wcOf(r.link) && (/^Chapter \d+$/.test(n.title) || n.title === r.text.trim())) n.title = v.trim();
  r.text = v;
}
const canUnmark = r => !(r.level === 2 && written(r)) && !r.folder && !(r.alts || []).length;
// take a mark off: its lines join what comes before it
function removeMark(r) {
  const rs = rows(), prev = rs[rs.indexOf(r) - 1]?.id || '', { groups } = storyGroups(), name = rowName(r);
  const mine = groups.get(r.id), kept = [r.sum, r.notes].filter(t => t && t.trim()).map(t => newLine(t.trim(), r.id));
  if (kept.length) { const P = S.p.plan.lines; P.splice(mine.length ? P.indexOf(mine[0]) : P.length, 0, ...kept); }
  sendLines([...kept, ...mine], prev, false); // one change, so one Undo
  rs.splice(rs.indexOf(r), 1);
  touch();
  toast(`Took off the mark “${name}”. Its lines are still here.`, { action: { label: 'Undo', fn: undoOutline } });
}

// ---------- strings: one moment tied to another ----------
export const stringsList = () => S.p.plan?.strings || [];
export const lineById = id => S.p.plan?.lines?.find(l => l.id === id);
export const rowById = id => rows().find(r => r.id === id);
export function addString(a, b) {
  if (a === b) return false;
  const plan = planOf();
  plan.strings ||= [];
  if (plan.strings.some(s => (s.a === a && s.b === b) || (s.a === b && s.b === a))) return false;
  plan.strings.push({ id: uid(), a, b });
  touch();
  return true;
}
export function cutString(s) { S.p.plan.strings = stringsList().filter(x => x.id !== s.id); touch(); }
// what a line or a mark is tied to: [{ s, id, text, where }]
export function tiedTo(id) {
  const out = [];
  for (const s of stringsList()) {
    if (s.a !== id && s.b !== id) continue;
    const o = s.a === id ? s.b : s.a, l = lineById(o), r = l ? null : rowById(o);
    if (l) out.push({ s, id: o, text: l.text, where: placeName(l) });
    else if (r) out.push({ s, id: o, text: rowName(r), where: kindOf(r) });
  }
  return out;
}
// the chapter (or arc) a line is in, in words
export function placeName(l) {
  const r = rowById(storyGroups().home(l));
  if (!r) return 'not placed yet';
  const up = r.level === 3 ? parentRow(rows().indexOf(r)) : null;
  return rowName(up || r);
}
export function openWall(id) { Object.assign(S.ui, { olview: 'wall', wallZoom: 'all', wallSel: id, wallGo: id }); if (S.ui.dialog?.name === 'outline') emit(); else openDialog('outline'); }

// ---------- what a tag points at ----------
// { t: 'row', id } an arc, sub-arc or planned chapter row; { t: 'node', id } a written chapter; { t: 'wiki', id } a character or other wiki page
export function targetInfo(l) {
  if (l.t === 'row') {
    const r = rows().find(x => x.id === l.id);
    if (!r) return null;
    if (r.level === 1) return { name: r.text || (isSub(r) ? 'Untitled sub-arc' : 'Untitled arc'), color: actColor(r) || '#8b94a8', kind: isSub(r) ? 'Sub-arc' : 'Arc' };
    if (r.link && N(r.link)) return targetInfo({ t: 'node', id: r.link });
    return { name: r.text || 'Planned chapter', color: rowColor(r) || '#8b94a8', kind: r.level === 2 ? 'Planned chapter' : 'Scene' };
  }
  if (l.t === 'node') {
    const n = N(l.id);
    if (!n) return null;
    const r = rowFor(l.id);
    return { name: chapterName(l.id), color: (r && rowColor(r)) || '#6b7aa8', kind: 'Chapter' };
  }
  if (l.t === 'wiki') {
    const n = N(l.id);
    if (!n) return null;
    return { name: n.title, color: n.kind === 'Character' ? roleColor(n) : PLACE_COLOR, kind: n.kind || 'Page' };
  }
  return null;
}
export const sameTarget = (a, b) => {
  if (a.t === b.t && a.id === b.id) return true;
  // a planned chapter row that has since been written is the same as its chapter
  const r = a.t === 'row' ? rows().find(x => x.id === a.id) : b.t === 'row' ? rows().find(x => x.id === b.id) : null;
  const other = a.t === 'row' ? b : a;
  return !!(r && r.link && other.t === 'node' && other.id === r.link);
};
// lines that belong to a chapter (by its chapter id or its outline row), an arc row, or a wiki page, in page order
export function planLinesFor(target) {
  if (!S.p?.plan?.lines) return [];
  const { home } = storyGroups(), row = target.t === 'row' ? target.id : target.t === 'node' ? rowFor(target.id)?.id : null;
  return S.p.plan.lines.filter(x => x.text.trim() && ((row && home(x) === row) || x.links.some(l => (l.q || l.t === 'wiki') && sameTarget(l, target)) || (target.t === 'wiki' && textEntries(x.text).has(target.id))));
}
export function linesForRow(r) {
  if (!r) return [];
  return planLinesFor(r.level === 2 && r.link && N(r.link) ? { t: 'node', id: r.link } : { t: 'row', id: r.id });
}
export function openPlanLine(id) {
  S.ui.olview = 'plan';
  S.ui.focusLine = { id, at: 'end' };
  if (S.ui.dialog?.name === 'outline') emit(); else openDialog('outline');
}
// every line under a row, as a small menu (used by the outline rows)
export function planLinesMenu(e, list) {
  openMenu(e, [{ head: 'From the Story page' }, ...list.map(x => ({ label: x.text.length > 90 ? x.text.slice(0, 88) + '…' : x.text, icon: 'type', fn: () => openPlanLine(x.id) }))]);
}

// ---------- names in the story that are not in the wiki yet ----------
export function newNames() {
  const skip = new Set((S.p.plan?.skip || []).map(x => x.id)), by = new Map();
  for (const l of S.p.plan?.lines || []) for (const m of l.text.matchAll(/(^|[.!?…:“"]\s*)?(?<![\p{L}\p{N}])(\p{Lu}\p{Ll}{2,})(?![\p{L}\p{N}])/gu)) {
    const o = by.get(m[2]) || { n: 0, mid: 0 };
    o.n++;
    if (m[1] === undefined) o.mid++;
    by.set(m[2], o);
  }
  const known = new Set(wikiEntries().flatMap(e => [e.title, ...(e.aliases || [])]).flatMap(t => t.split(/\s+/)));
  return [...by].filter(([w, o]) => o.n > 1 && o.mid && !known.has(w) && !skip.has(w)).sort((a, b) => b[1].n - a[1].n).slice(0, 5).map(x => x[0]);
}
export function NameChips() {
  const names = newNames();
  if (!names.length) return null;
  const add = (w, kind) => { createEntry(w, kind); touch(); };
  return (
    <p class="st-names"><span class="muted small">Follow these on the wall?</span>
      {names.map(w => <button key={w} class="chip add" onClick={e => openMenu(e, [{ head: `“${w}” is…` }, ...['Character', 'Place', 'Item'].map(k => ({ label: k === 'Item' ? 'A thing' : `A ${k.toLowerCase()}`, icon: 'plus', fn: () => add(w, k) })), '-',
        { label: 'Not a name', icon: 'x', fn: () => { const p = planOf(); p.skip = [...(p.skip || []), { id: w }]; touch(); } }])}><Icon n="plus" s={12} /><span>{w}</span></button>)}
    </p>
  );
}

// ---------- sending lines somewhere ----------
function LinkPicker({ lines, q, onClose }) {
  const [filter, setFilter] = useState('');
  const rs = rows(), what = lines.length > 1 ? `${lines.length} lines` : q ? 'these words' : 'this line';
  const f = s => !filter || s.toLowerCase().includes(filter.toLowerCase());
  const undo = { action: { label: 'Undo', fn: undoOutline } };
  // whole lines move under the mark; words picked inside a line, and people, are tied without moving anything
  const toRow = r => { if (q) tie({ t: r.level === 2 && r.link ? 'node' : 'row', id: r.level === 2 && r.link ? r.link : r.id }); else { sendLines(lines, r.id); toast(`Moved ${what} under “${rowName(r)}”.`, undo); onClose(); } };
  const tie = l => {
    for (const x of lines) if (!x.links.some(y => sameTarget(y, l) && (y.q || '') === q)) x.links.push(q ? { ...l, q } : { ...l });
    touch();
    toast(`Tied ${what} to “${targetInfo(l)?.name}”.`);
    onClose();
  };
  const linked = new Set(rs.map(r => r.link).filter(Boolean)), more = chaptersIn().filter(c => !linked.has(c));
  const cast = wikiEntries().sort((a, b) => (a.kind === 'Character' ? 0 : 1) - (b.kind === 'Character' ? 0 : 1) || a.title.localeCompare(b.title));
  const Opt = ({ name, sub, color, pad, go }) => <button class="lp-opt" style={`--pc:${color}${pad ? ';margin-left:' + pad + 'px' : ''}`} onClick={go}><b><i class="pl-dot" />{name}</b><span>{sub}</span></button>;
  const { groups } = storyGroups();
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small link-pick" role="dialog" aria-label="Send to">
        <header class="d-head"><h2>{q ? 'Tie these words to…' : `Send ${what} to…`}</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          <p class="muted lp-beat">{q || lines.map(x => x.text).join(' / ').slice(0, 240)}</p>
          <input class="field" placeholder="Find an arc, chapter or character" value={filter} onInput={e => setFilter(e.target.value)} aria-label="Find" />
          <h3 class="pl-h">Arcs, chapters and scenes</h3>
          <div class="lp-list">
            {rs.filter(r => f(rowName(r))).map(r => <Opt key={r.id} name={rowName(r)} sub={kindOf(r) + (r.level === 2 && written(r) ? ', written' : '')} color={rowColor(r) || '#8b94a8'} pad={(rank(r) - 1) * 12} go={() => toRow(r)} />)}
            {more.filter(c => f(chapterName(c))).map(c => <Opt key={c} name={chapterName(c)} sub="Chapter, written" color="#6b7aa8" go={() => { const r = newRow(2, '', { link: c }); rs.push(r); toRow(r); }} />)}
            <button class="lp-opt add" onClick={() => { const r = newRow(2, (q || lines[0].text).trim().slice(0, 120)); rs.push(r); toRow(r); }}><b><Icon n="plus" s={14} /> A new planned chapter from {q ? 'these words' : what}</b><span>added at the end</span></button>
            {!q && lines.some(l => l.at || storyGroups().home(l)) && <Opt name="Not placed yet" sub="back to the top of the page" color="var(--faint)" go={() => { sendLines(lines, ''); onClose(); }} />}
          </div>
          <h3 class="pl-h">Characters and the wiki</h3>
          <div class="lp-list">
            {cast.filter(e => f(e.title)).map(e => <Opt key={e.id} name={e.title} sub={e.kind} color={targetInfo({ t: 'wiki', id: e.id })?.color} go={() => tie({ t: 'wiki', id: e.id })} />)}
            {q && q.length <= 40 && !findEntry(q) && <button class="lp-opt add" onClick={() => { createEntry(q, 'Character'); touch(); onClose(); }}><b><Icon n="plus" s={14} /> A new character called “{q}”</b><span>added to the wiki</span></button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- the page ----------
// the words a tag picked out, highlighted behind the text in the colour of what they are tied to
function Mirror({ line }) {
  const marks = line.links.filter(l => l.q).map(l => ({ l, at: line.text.indexOf(l.q) })).filter(m => m.at >= 0).sort((a, b) => a.at - b.at);
  const out = [];
  let i = 0;
  for (const m of marks) {
    if (m.at < i) continue;
    out.push(line.text.slice(i, m.at));
    out.push(<mark key={m.at} style={`--pc:${targetInfo(m.l)?.color || '#8b94a8'}`}>{m.l.q}</mark>);
    i = m.at + m.l.q.length;
  }
  out.push(line.text.slice(i) + '​');
  return <div class="pl-mirror" aria-hidden="true">{out}</div>;
}
function Tags({ line }) {
  const live = line.links.map(l => ({ l, info: targetInfo(l) })).filter(x => x.info && (x.l.q || x.l.t === 'wiki'));
  const strings = tiedTo(line.id);
  if (!live.length && !strings.length) return null;
  const menu = (e, l, info) => openMenu(e, [
    { head: `${info.kind}: ${info.name}` },
    ...(l.t !== 'row' ? [{ label: l.t === 'node' ? 'Open the chapter' : 'Open the wiki page', icon: l.t === 'node' ? 'doc' : 'book', fn: () => { closeDialog(); select(l.id); } }] : [{ label: 'Show it in the outline', icon: 'outline', fn: () => { S.ui.olview = 'outline'; S.ui.focusRow = { id: l.id }; emit(); } }]),
    { label: 'Untie', icon: 'x', danger: true, fn: () => { line.links = line.links.filter(y => y !== l); touch(); } },
  ]);
  return (
    <span class="pl-tags">
      {live.map(({ l, info }, k) => (
        <button key={k} class="pl-tag" style={`--pc:${info.color}`} title={`${info.kind}: ${info.name}${l.q ? ' — “' + l.q + '”' : ''}`} onClick={e => menu(e, l, info)}>
          <i />{info.name}{l.q ? <small>“{l.q.length > 18 ? l.q.slice(0, 16) + '…' : l.q}”</small> : null}
        </button>
      ))}
      {strings.length > 0 && <button class="pl-tag str" title={'Tied to: ' + strings.map(x => x.text).join('; ') + '. Show it on the wall'} onClick={() => openWall(line.id)}><Icon n="threads" s={13} />{strings.length}</button>}
    </span>
  );
}

function PageView({ picked, setPicked, onLink }) {
  const plan = planOf(), rs = rows(), { home, groups } = storyGroups();
  // whatever is about to be typed in or shown is never left inside a fold
  if (S.ui.focusLine) { const id = S.ui.focusLine.id, l = lineById(id); if (l) revealRow(home(l), true); else revealRow(id); }
  const hidden = hiddenRows(rs), total = plan.lines.length;
  const lines = [...groups].filter(([id]) => { const r = id && rowById(id); return !r || !(r.collapsed || hidden.has(r)); }).flatMap(g => g[1]); // as they are shown
  const refs = useRef({});
  useLayoutEffect(() => {
    const f = S.ui.focusLine, el = f && refs.current[f.id];
    if (!el) return;
    S.ui.focusLine = null;
    autosizeNow();
    el.focus();
    const at = f.at === 'start' ? 0 : typeof f.at === 'number' ? f.at : el.value.length;
    el.setSelectionRange(at, at);
    el.scrollIntoView({ block: 'nearest' });
  });
  const focus = (id, at = 'end') => { S.ui.focusLine = { id, at }; };
  const insert = (l, ...nl) => plan.lines.splice(plan.lines.indexOf(l) + 1, 0, ...nl);
  // a first line for a mark that has none, or one more at the end of what is not placed yet
  const start = id => { const g = groups.get(id), l = g[g.length - 1]; if (l && !l.text.trim()) focus(l.id); else { const nl = newLine('', id); if (l) insert(l, nl); else plan.lines.push(nl); focus(nl.id); } touch(); };
  const key = (l, e) => {
    const el = e.target, i = lines.indexOf(l);
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); onLink(l, el); return; }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const a = el.selectionStart, b = el.selectionEnd;
      const after = l.text.slice(b);
      l.text = l.text.slice(0, a);
      // tags stay with the half they picked words from; whole-line tags stay on the first half
      const moved = l.links.filter(x => x.q && !l.text.includes(x.q) && after.includes(x.q));
      l.links = l.links.filter(x => !moved.includes(x));
      const nl = newLine(after, home(l), moved);
      insert(l, nl);
      focus(nl.id, 'start');
      touch();
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      const g = groups.get(home(l)), k = g.indexOf(l), prev = g[k - 1];
      if (prev) {
        e.preventDefault();
        const at = prev.text.length;
        prev.text += l.text;
        for (const x of l.links) if (!prev.links.some(y => sameTarget(y, x) && (y.q || '') === (x.q || ''))) prev.links.push(x);
        for (const s of stringsList()) { if (s.a === l.id) s.a = prev.id; if (s.b === l.id) s.b = prev.id; }
        if (plan.strings) plan.strings = plan.strings.filter(s => s.a !== s.b);
        plan.lines.splice(plan.lines.indexOf(l), 1);
        focus(prev.id, at);
        touch();
      } else if (!l.text && home(l)) { // an empty first line under a mark goes
        e.preventDefault();
        plan.lines.splice(plan.lines.indexOf(l), 1);
        focus(home(l));
        touch();
      }
    } else if (e.key === 'ArrowUp' && el.selectionStart === 0 && i > 0) { e.preventDefault(); refs.current[lines[i - 1].id]?.focus(); }
    else if (e.key === 'ArrowDown' && el.selectionStart === el.value.length && i < lines.length - 1) { e.preventDefault(); const nx = refs.current[lines[i + 1].id]; nx?.focus(); nx?.setSelectionRange(0, 0); }
  };
  const input = (l, e) => {
    const v = e.target.value;
    if (v.includes('\n')) {
      // a pasted block, or Enter from a keyboard that sends no key events: one line each
      const [first, ...rest] = v.split('\n');
      l.text = first;
      e.target.value = first;
      const more = rest.map(t => newLine(t, home(l)));
      insert(l, ...more);
      focus(more[more.length - 1].id);
      touch();
      return;
    }
    l.text = v;
    autosize(e.target);
    light();
  };
  const tick = (l, e) => {
    const s = new Set(picked), a = lines.findIndex(x => x.id === S.ui.planAnchor), b = lines.indexOf(l);
    if (e.shiftKey && a >= 0) for (let k = Math.min(a, b); k <= Math.max(a, b); k++) s.add(lines[k].id);
    else s.has(l.id) ? s.delete(l.id) : s.add(l.id);
    S.ui.planAnchor = l.id;
    setPicked(s);
  };
  const plus = (l, e) => {
    const have = marksAt(l).map(rank);
    openMenu(e, [{ head: 'Starts here' }, ...[1, 1.5, 2, 3].filter(k => !have.includes(k)).map(k => ({ label: KIND[k], icon: { 1: 'folder', 1.5: 'folder', 2: 'book', 3: 'doc' }[k], fn: () => markStart(l, Math.floor(k), k === 1.5) }))]);
  };
  const Line = l => {
    const col = home(l) ? rowColor(rowById(home(l))) : '';
    return [
      l.text.trim() && <button key={'+' + l.id} class="st-plus" title="Something starts here: an arc, a chapter or a scene" aria-label={`Start something before: ${l.text.slice(0, 60)}`} onClick={e => plus(l, e)}><Icon n="plus" s={13} /></button>,
      <div key={l.id} class={`pl-line ${picked.has(l.id) ? 'picked' : ''} ${col ? 'tied' : ''}`} style={col ? `--pc:${col}` : ''} data-line={l.id}>
        <button class="pl-gut" title="Pick this line (Shift: pick a run of lines)" aria-label="Pick line" aria-pressed={picked.has(l.id)} onClick={e => tick(l, e)} {...keepFocus}><i /></button>
        <div class="pl-box">
          <Mirror line={l} />
          <textarea rows={1} class="pl-text" value={l.text} placeholder={total === 1 ? 'Write the story as it comes. And then… and then…' : ''} aria-label="Story line"
            ref={el => { refs.current[l.id] = el; autosize(el); }} onInput={e => input(l, e)} onKeyDown={e => key(l, e)}
            onFocus={() => { S.ui.planCur = l.id; }} onSelect={e => { S.ui.planSel = { id: l.id, a: e.target.selectionStart, b: e.target.selectionEnd }; }} />
        </div>
        <Tags line={l} />
      </div>,
    ];
  };
  const markMenu = (e, r) => openMenu(e, [
    { head: `${kindOf(r)}: ${rowName(r)}` },
    { label: 'Show it on the wall', icon: 'threads', fn: () => openWall(r.id) },
    { label: 'Show it in the outline', icon: 'outline', fn: () => { S.ui.olview = 'outline'; S.ui.focusRow = { id: r.id }; emit(); } },
    ...(r.level >= 2 ? [written(r) ? { label: 'Open what you have written', icon: 'doc', fn: () => { closeDialog(); select(r.link); } } : { label: 'Start writing it', icon: 'type', fn: () => { const sc = startWriting(r.id); if (sc) { closeDialog(); select(sc); } else toast('Mark the chapter this scene is in first.'); } }] : []),
    ...(canUnmark(r) ? ['-', { label: 'Take this mark off (its lines stay)', icon: 'x', fn: () => removeMark(r) }] : []),
  ]);
  const nums = new Map(rs.filter(r => r.level === 2).map((r, i) => [r.id, i + 1]));
  return (
    <div class="pl-page">
      {rs.length > 0 && <div class="st-loose">
        {groups.get('').length > 0 && <b>Not placed yet</b>}
        <button class="btn link" onClick={() => start('')}>{groups.get('').length ? 'Add a line' : 'Add a line that has no place yet'}</button>
      </div>}
      {groups.get('').flatMap(Line)}
      {rs.filter(r => !hidden.has(r)).map(r => { const full = groups.get(r.id).length > 0 || foldEnd(rs.indexOf(r)) > rs.indexOf(r) + 1, shut = full && r.collapsed; return (
        <section key={r.id} class="st-sec" style={`--pc:${rowColor(r) || '#8b94a8'}`} data-mark={r.id}>
          <div class={`st-mark k${r.level}${isSub(r) ? ' sub' : ''}${shut ? ' shut' : ''}`}>
            {full ? <FoldBtn r={r} name={rowName(r)} /> : <span class="fold" />}
            <small>{kindOf(r)}{nums.has(r.id) ? ' ' + nums.get(r.id) : ''}</small>
            <input class="st-name" value={r.text} placeholder={r.link && N(r.link) ? chapterName(r.link) : 'Name it, or leave it for later'} aria-label={`${kindOf(r)} name`} ref={el => { refs.current[r.id] = el; }}
              onInput={e => { nameMark(r, e.target.value); if (r.folder && N(r.folder)) N(r.folder).title = r.text || N(r.folder).title; light(); }}
              onKeyDown={e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const f = groups.get(r.id)[0]; if (f) { focus(f.id, 'start'); emit(); } else start(r.id); }} />
            {tiedTo(r.id).length > 0 && <button class="pl-tag str" title="Tied with a string. Show it on the wall" onClick={() => openWall(r.id)}><Icon n="threads" s={13} />{tiedTo(r.id).length}</button>}
            <Btn icon="more" title={`More for this ${kindOf(r).toLowerCase()}`} onClick={e => markMenu(e, r)} />
          </div>
          <textarea rows={1} class={`st-syn k${r.level}`} value={r.sum || ''} placeholder="Synopsis, in a sentence or two" aria-label={`Synopsis of ${rowName(r)}`}
            ref={el => autosize(el)} onInput={e => { r.sum = e.target.value; autosize(e.target); light(); }}
            onKeyDown={e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return; e.preventDefault(); if (shut) return e.target.blur(); const f = groups.get(r.id)[0]; if (f) { focus(f.id, 'start'); emit(); } else start(r.id); }} />
          {shut && <button class="btn link st-add st-in" title="Unfold" onClick={() => { revealRow(r.id, true); light(); emit(); }}>{insideOf(r, x => groups.get(x.id).filter(l => l.text.trim()).length) || 'Empty'}</button>}
          {!shut && groups.get(r.id).flatMap(Line)}
          {!shut && !groups.get(r.id).length && <button class="btn link st-add" onClick={() => start(r.id)}>What happens?</button>}
        </section>
      ); })}
    </div>
  );
}

// a plan edited in a chat, coming back: say what it would change before anything does
function PasteBack({ text: t0, onClose }) {
  const [text, setText] = useState(t0 || ''), [drop, setDrop] = useState(false), box = useRef();
  useEffect(() => { if (!t0) box.current?.focus(); }, []);
  const read = text.trim() ? readStory(text) : null, c = read && (looksLikeStory(text) ? planChange(read, drop) : null), n = c?.n;
  const count = (k, w, many = w + 's') => (k ? `${k} ${k === 1 ? w : many}` : '');
  const says = n && [count(n.added, 'new line'), count(n.marks, 'new arc, chapter or scene', 'new arcs, chapters or scenes'), count(n.changed, 'reworded', 'reworded'), count(n.moved, 'line moved', 'lines moved'), n.reordered && 'arcs, chapters or scenes in a new order', count(n.strings, 'new string'), count(n.cut, 'string cut', 'strings cut'), count(n.names, 'new name for the wiki', 'new names for the wiki')].filter(Boolean);
  const put = () => { applyStory(c); onClose(); toast('Your plan is updated.', { action: { label: 'Undo', fn: undoOutline } }); };
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small paste-back" role="dialog" aria-label="Paste your plan back">
        <header class="d-head"><h2>Paste your plan back</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          <textarea ref={box} class="field" rows={8} value={text} placeholder="Paste Claude’s whole reply here" aria-label="The edited plan" onInput={e => setText(e.target.value)} />
          {text.trim() && !c && <p class="warn-note" role="status">There is no story plan in this. It should have the lines with codes in brackets, such as [k3f9].</p>}
          {c && <div class="pb-says" role="status">
            {read.cut && <p class="warn-note">The end of the plan is missing, so the reply may have been cut short. Ask for the rest, or carry on: what is missing stays as it is.</p>}
            <b>{n.any ? 'This will change:' : 'This is the same as what you have.'}</b>
            {says.length > 0 && <ul>{says.map(x => <li key={x}>{x}</li>)}</ul>}
            {n.any && !says.length && !(drop && n.left) && <p>Some lines are in a new order.</p>}
            {n.left > 0 && <label class="chk"><input type="checkbox" checked={drop} onChange={e => setDrop(e.target.checked)} /><span>Remove the {n.left} {n.left === 1 ? 'thing' : 'things'} it left out<small>Otherwise {n.left === 1 ? 'it stays' : 'they stay'} where {n.left === 1 ? 'it is' : 'they are'}. Chapters you have written are never removed.</small></span></label>}
          </div>}
        </div>
        <footer class="d-foot"><button class="btn" onClick={onClose}>Cancel</button><button class="btn primary" disabled={!n?.any} onClick={put}>Update my plan</button></footer>
      </div>
    </div>
  );
}

export function PlanView() {
  const [pasting, setPasting] = useState(null); // the text being pasted back, or null
  const [picked, setPicked] = useState(() => new Set());
  const [linking, setLinking] = useState(null);
  const lines = planOf().lines;
  // "Send to…": the picked lines, or the words picked inside the line you are in, or that whole line
  const startLink = (l, el) => {
    if (picked.size) { setLinking({ lines: [...storyGroups().groups.values()].flat().filter(x => picked.has(x.id)), q: '' }); return; }
    l ||= lines.find(x => x.id === S.ui.planCur);
    if (!l) return toast('Click in a line first, or pick some lines with the dots on the left.');
    let q = '';
    const s = S.ui.planSel;
    if (el && el.selectionEnd > el.selectionStart) q = el.value.slice(el.selectionStart, el.selectionEnd);
    else if (s && s.id === l.id && s.b > s.a) q = l.text.slice(s.a, s.b);
    q = q.trim();
    if (q === l.text.trim()) q = '';
    setLinking({ lines: [l], q });
  };
  const copyAll = () => navigator.clipboard.writeText(storyText()).then(() => toast('Copied the whole plan. Paste it into your chat with Claude and say what you want done. Then paste the reply back here.'), () => toast('Blot was not allowed to use the clipboard.'));
  const pasteBack = async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { /* paste it by hand */ } setPasting(looksLikeStory(t) ? t : ''); };
  // Ctrl+A picks the whole page; copying it takes the marks, codes and strings along. A plan pasted anywhere on the page is read as one.
  const shown = () => [...storyGroups().groups.values()].flat().filter(l => l.text.trim());
  useEffect(() => {
    const busy = e => pasting !== null || linking || S.ui.modal || (e.target.closest?.('input, textarea') && !e.target.closest('.pl-page'));
    const key = e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && !busy(e) && !e.target.closest?.('.st-syn') && shown().length) { e.preventDefault(); setPicked(new Set(shown().map(l => l.id))); } };
    const copy = e => {
      const el = e.target;
      if (!picked.size || busy(e) || (el.selectionEnd > el.selectionStart) || String(getSelection())) return;
      const ls = shown(), some = ls.filter(l => picked.has(l.id));
      e.preventDefault();
      e.clipboardData.setData('text/plain', some.length === ls.length ? storyText() : some.map(l => l.text).join('\n'));
      setPicked(new Set());
      toast(some.length === ls.length ? 'Copied the whole plan, with its marks and strings.' : `Copied ${some.length} line${some.length === 1 ? '' : 's'}.`);
    };
    const paste = e => { const t = e.clipboardData?.getData('text/plain') || ''; if (busy(e) || !looksLikeStory(t)) return; e.preventDefault(); e.stopPropagation(); setPasting(t); };
    window.addEventListener('keydown', key, true); window.addEventListener('copy', copy, true); window.addEventListener('paste', paste, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('copy', copy, true); window.removeEventListener('paste', paste, true); };
  });
  const all = lines.filter(l => l.text.trim()).length, loose = storyGroups().groups.get('').filter(l => l.text.trim()).length;
  return (
    <div class="pl">
      <div class="ol-bar" role="toolbar" aria-label="Story page tools">
        <button class="btn primary" {...keepFocus} onClick={() => startLink(null, document.activeElement?.classList.contains('pl-text') ? document.activeElement : null)} title="Move the line you are in (or the picked lines) to a chapter, or tie the words you selected to someone (Ctrl+L)"><Icon n="link" /><span>Send to…</span></button>
        <button class="btn" onClick={e => openMenu(e, [{ head: 'Work on the plan with Claude' }, { label: 'Copy the whole plan', icon: 'export', fn: copyAll }, { label: 'Paste it back…', icon: 'import', fn: pasteBack }])} title="Copy the plan into a chat with Claude, and paste the edited one back"><Icon n="sync" /><span>Claude</span></button>
        <FoldMenu hasLines={r => storyGroups().groups.get(r.id)?.length > 0} />
        {picked.size > 0 && <><span class="muted small">{picked.size} picked</span><button class="btn link" onClick={() => setPicked(new Set())}>Clear</button></>}
        <span class="spacer" />
        <span class="muted small">{all} line{all === 1 ? '' : 's'}{all ? `, ${loose} not placed yet` : ''}</span>
      </div>
      <p class="muted small st-hint">{all > 1 ? 'Tap a + where an arc, a chapter or a scene starts. Everything under it belongs to it, until the next one. For a stray line, tap its dot and use “Send to”.' : 'Write the whole story here as it comes to you, one line for each thing that happens. Sort it out afterwards.'}</p>
      <PageView picked={picked} setPicked={setPicked} onLink={startLink} />
      {pasting !== null && <PasteBack text={pasting} onClose={() => setPasting(null)} />}
      {linking && <LinkPicker lines={linking.lines} q={linking.q} onClose={() => { setLinking(null); setPicked(new Set()); }} />}
    </div>
  );
}

// ---------- beside the scene you are writing: its place in the plan ----------
export function PlanBox({ id }) {
  const rs = rows(), n = N(id), chId = chapterOf(id) || id;
  const ch = rs.find(r => r.level === 2 && r.link === chId), sc = id !== chId ? rs.find(r => r.level === 3 && r.link === id) : null, fold = rs.find(r => r.level === 1 && r.folder === id);
  const row = sc || ch || fold;
  if (!row) return null;
  const { groups } = storyGroups(), ri = rs.indexOf(row), arc = row.level === 1 ? row : actOfIndex(ri);
  const up = arc && isSub(arc) ? rs.slice(0, rs.indexOf(arc)).reverse().find(r => r.level === 1 && !isSub(r)) : null;
  // the rows this scene (or whole chapter) covers
  let end = ch ? rs.indexOf(ch) + 1 : 0;
  while (ch && rs[end]?.level === 3) end++;
  const covers = ch ? rs.slice(rs.indexOf(ch), end).filter(r => r === ch || r === sc || n.type === 'folder' || !r.link) : [row];
  const Ties = ({ of }) => tiedTo(of).map(t => <button key={t.s.id} class="pb-tie" onClick={() => openWall(t.id)} title="Show it on the wall"><Icon n="threads" s={13} /><span>{t.text}<small>{t.where}</small></span></button>);
  const lines = covers.flatMap(r => groups.get(r.id)).filter(l => l.text.trim());
  return (
    <div class="fld plan-box" style={`--pc:${rowColor(row) || 'var(--line)'}`}>
      <span class="fld-l">In the outline</span>
      <span class="pb-path">{[up, arc, ch, sc].filter((r, i, a) => r && a.indexOf(r) === i).map((r, i) => <>{i > 0 && ' › '}<button key={r.id} class="btn link" onClick={() => openWall(r.id)} title={`Show this ${kindOf(r).toLowerCase()} on the wall`}>{rowName(r)}</button></>)}</span>
      {arc?.notes && <small class="muted">{arc.notes}</small>}
      {covers.map(r => <div key={r.id} class="pb-row">
        {r === covers[0] || r.level === 3 ? <button class={`i-beat ${r.done ? 'done' : ''}`} style={`--pc:${rowColor(r)}`} onClick={() => { S.ui.olview = 'outline'; S.ui.focusRow = { id: r.id }; openDialog('outline'); }} title="Open this row in the outline"><i /><span>{r.text || (r.level === 2 ? 'Chapter row (no plan written)' : 'Empty row')}{r.sum && r.link !== id ? <small>{r.sum}</small> : null}</span></button> : null}
        <Ties of={r.id} />
        {groups.get(r.id).filter(l => l.text.trim()).map(l => <div key={l.id}><button class="i-beat pl-ln" onClick={() => openWall(l.id)} title="Show this moment on the wall, with what it is tied to"><Icon n="type" s={14} /><span>{l.text}</span></button><Ties of={l.id} /></div>)}
      </div>)}
      <span class="btn-row">
        <button class="btn" onClick={() => openWall(row.id)}><Icon n="threads" /><span>See it on the wall</span></button>
        {lines.length > 0 && !(n.synopsis || '').trim() && <button class="btn link" title="Copies the lines from the Story page into the synopsis" onClick={() => setMeta(id, { synopsis: lines.map(l => l.text.trim()).join('\n') })}>Use as synopsis</button>}
      </span>
    </div>
  );
}

// the lines tied to a chapter, an arc row or a wiki page, for the inspector and the wiki card
export function PlanLines({ target, label = 'From the Story page' }) {
  const list = Array.isArray(target) ? [...new Set(target.flatMap(planLinesFor))] : planLinesFor(target);
  if (!list.length) return null;
  return (
    <div class="fld">
      <span class="fld-l">{label}</span>
      {list.map(x => (
        <button key={x.id} class="i-beat pl-ln" onClick={() => openPlanLine(x.id)} title="Open on the Story page">
          <Icon n="type" s={14} /><span>{x.text}</span>
        </button>
      ))}
    </div>
  );
}
