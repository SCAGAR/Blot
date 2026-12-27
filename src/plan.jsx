// The plan page: a blank page for writing the story the way it comes ("and then… and then…"). Any line, or a few
// words picked inside one, can be tied to an arc, a sub-arc, a chapter (written or planned) or a character. A tied
// line gets a coloured tag; it shows with that chapter in the outline and the inspector, and with the character on
// their wiki card. The Sort view lays the tied lines out under the arcs and chapters; drag a line to tie it elsewhere.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, emit, toast, touch, chaptersIn, chapterName, closeDialog, openDialog, select } from './store.js';
import { Icon, Btn, Seg, beginDrag, openMenu, keepFocus } from './ui.jsx';
import { uid } from './util.js';
import { newRow, acts, actColor, rowColor, rowFor, wikiEntries, roleColor, PLACE_COLOR, subtreeEnd, written } from './story.js';

const light = () => touch('light');
const newLine = (text = '', links = []) => ({ id: uid(), text, links });
export function planOf(p = S.p) {
  if (!p.plan || !Array.isArray(p.plan.lines)) p.plan = { lines: [newLine()] };
  if (!p.plan.lines.length) p.plan.lines.push(newLine());
  return p.plan;
}
const isSub = r => r && r.level === 1 && r.tier === 'sub';
const rows = () => S.p.rows || [];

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
const sameTarget = (a, b) => {
  if (a.t === b.t && a.id === b.id) return true;
  // a planned chapter row that has since been written is the same as its chapter
  const r = a.t === 'row' ? rows().find(x => x.id === a.id) : b.t === 'row' ? rows().find(x => x.id === b.id) : null;
  const other = a.t === 'row' ? b : a;
  return !!(r && r.link && other.t === 'node' && other.id === r.link);
};
// lines tied to a chapter (by its chapter id or its outline row), an arc row, or a wiki page, in page order
export function planLinesFor(target) {
  const p = S.p;
  if (!p?.plan?.lines) return [];
  return p.plan.lines.filter(x => x.text.trim() && x.links.some(l => sameTarget(l, target)));
}
export function linesForRow(r) {
  if (!r) return [];
  if (r.level === 2 && r.link && N(r.link)) return planLinesFor({ t: 'node', id: r.link });
  return planLinesFor({ t: 'row', id: r.id });
}
export function openPlanLine(id) {
  S.ui.olview = 'plan';
  S.ui.planMode = 'page';
  S.ui.focusLine = { id, at: 'end' };
  if (S.ui.dialog?.name === 'outline') emit(); else openDialog('outline');
}
// every lines tied to it, as a small menu (used by the outline rows)
export function planLinesMenu(e, list) {
  openMenu(e, [{ head: 'From the plan page' }, ...list.map(x => ({ label: x.text.length > 90 ? x.text.slice(0, 88) + '…' : x.text, icon: 'type', fn: () => openPlanLine(x.id) }))]);
}

// ---------- tying ----------
function addLink(lines, l, q) {
  for (const x of lines) {
    if (x.links.some(y => sameTarget(y, l) && (y.q || '') === (q || ''))) continue;
    x.links.push(q ? { ...l, q } : { ...l });
  }
  touch();
}
function LinkPicker({ lines, q, onClose }) {
  const [filter, setFilter] = useState('');
  const rs = rows();
  const f = s => !filter || s.toLowerCase().includes(filter.toLowerCase());
  const pick = l => { addLink(lines, l, q); const info = targetInfo(l); toast(`Tied ${lines.length > 1 ? lines.length + ' lines' : q ? '“' + (q.length > 40 ? q.slice(0, 38) + '…' : q) + '”' : 'the line'} to ${info?.name || 'it'}.`); onClose(); };
  const arcs = rs.filter(r => r.level === 1);
  const linkedCh = new Set(rs.filter(r => r.level === 2 && r.link).map(r => r.link));
  const chapters = [];
  // the outline's order first (written and planned), then any written chapter it does not have
  for (const r of rs) if (r.level === 2) chapters.push(r.link && N(r.link) ? { l: { t: 'node', id: r.link }, name: chapterName(r.link), sub: 'written' } : { l: { t: 'row', id: r.id }, name: r.text || 'Planned chapter', sub: 'planned' });
  for (const c of chaptersIn()) if (!linkedCh.has(c)) chapters.push({ l: { t: 'node', id: c }, name: chapterName(c), sub: 'written' });
  const cast = wikiEntries().sort((a, b) => (a.kind === 'Character' ? 0 : 1) - (b.kind === 'Character' ? 0 : 1) || a.title.localeCompare(b.title));
  const newChapter = () => {
    const text = (q || lines[0].text).trim().slice(0, 120);
    const r = newRow(2, text);
    rs.push(r);
    pick({ t: 'row', id: r.id });
  };
  const Opt = ({ l, name, sub, color }) => (
    <button class="lp-opt" style={`--pc:${color}`} onClick={() => pick(l)}><b><i class="pl-dot" />{name}</b><span>{sub}</span></button>
  );
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small link-pick" role="dialog" aria-label="Tie to">
        <header class="d-head"><h2>Tie {lines.length > 1 ? `${lines.length} lines` : q ? 'these words' : 'this line'} to…</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          <p class="muted lp-beat">{q || lines.map(x => x.text).join(' / ').slice(0, 240)}</p>
          <input class="field" placeholder="Find an arc, chapter or character" value={filter} onInput={e => setFilter(e.target.value)} aria-label="Find" />
          {arcs.some(r => f(r.text || '')) && <h3 class="pl-h">Arcs and sub-arcs</h3>}
          <div class="lp-list">{arcs.filter(r => f(r.text || '')).map(r => <Opt key={r.id} l={{ t: 'row', id: r.id }} name={(isSub(r) ? '↳ ' : '') + (r.text || (isSub(r) ? 'Untitled sub-arc' : 'Untitled arc'))} sub={isSub(r) ? 'Sub-arc' : 'Arc'} color={actColor(r)} />)}</div>
          <h3 class="pl-h">Chapters</h3>
          <div class="lp-list">
            {chapters.filter(c => f(c.name)).map(c => <Opt key={c.l.id} l={c.l} name={c.name} sub={c.sub} color={targetInfo(c.l)?.color || '#8b94a8'} />)}
            <button class="lp-opt add" onClick={newChapter}><b><Icon n="plus" s={14} /> A new planned chapter from {q ? 'these words' : 'this line'}</b><span>added to the outline</span></button>
          </div>
          {cast.some(e => f(e.title)) && <h3 class="pl-h">Characters and the wiki</h3>}
          <div class="lp-list">{cast.filter(e => f(e.title)).map(e => <Opt key={e.id} l={{ t: 'wiki', id: e.id }} name={e.title} sub={e.kind} color={targetInfo({ t: 'wiki', id: e.id })?.color} />)}</div>
        </div>
      </div>
    </div>
  );
}

// ---------- the page ----------
function autosize(el) { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }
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
  const live = line.links.map(l => ({ l, info: targetInfo(l) })).filter(x => x.info);
  if (!live.length) return null;
  const menu = (e, l, info) => openMenu(e, [
    { head: `${info.kind}: ${info.name}` },
    ...(l.t === 'node' ? [{ label: 'Open the chapter', icon: 'doc', fn: () => { closeDialog(); select(l.id); } }] : []),
    ...(l.t === 'wiki' ? [{ label: 'Open the wiki page', icon: 'book', fn: () => { closeDialog(); select(l.id); } }] : []),
    ...(l.t === 'row' ? [{ label: 'Show it in the outline', icon: 'outline', fn: () => { S.ui.olview = 'outline'; S.ui.focusRow = { id: l.id }; emit(); } }] : []),
    { label: 'Untie', icon: 'x', danger: true, fn: () => { line.links = line.links.filter(y => y !== l); touch(); } },
  ]);
  return (
    <span class="pl-tags">
      {live.map(({ l, info }, k) => (
        <button key={k} class="pl-tag" style={`--pc:${info.color}`} title={`${info.kind}: ${info.name}${l.q ? ' — “' + l.q + '”' : ''}`} onClick={e => menu(e, l, info)}>
          <i />{info.name}{l.q ? <small>“{l.q.length > 18 ? l.q.slice(0, 16) + '…' : l.q}”</small> : null}
        </button>
      ))}
    </span>
  );
}

function PageView({ picked, setPicked, onLink }) {
  const plan = planOf(), lines = plan.lines;
  const refs = useRef({});
  useLayoutEffect(() => {
    const f = S.ui.focusLine, el = f && refs.current[f.id];
    if (!el) return;
    S.ui.focusLine = null;
    el.focus();
    const at = f.at === 'start' ? 0 : typeof f.at === 'number' ? f.at : el.value.length;
    el.setSelectionRange(at, at);
    el.scrollIntoView({ block: 'nearest' });
  });
  const focus = (id, at = 'end') => { S.ui.focusLine = { id, at }; };
  const idx = l => lines.indexOf(l);
  const key = (l, e) => {
    const el = e.target, i = idx(l);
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
      const nl = newLine(after, moved);
      lines.splice(i + 1, 0, nl);
      focus(nl.id, 'start');
      touch();
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && i > 0) {
      e.preventDefault();
      const prev = lines[i - 1], at = prev.text.length;
      prev.text += l.text;
      for (const x of l.links) if (!prev.links.some(y => sameTarget(y, x) && (y.q || '') === (x.q || ''))) prev.links.push(x);
      lines.splice(i, 1);
      focus(prev.id, at);
      touch();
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
      let i = idx(l), last = l;
      for (const t of rest) { last = newLine(t); lines.splice(++i, 0, last); }
      focus(last.id);
      touch();
      return;
    }
    l.text = v;
    autosize(e.target);
    light();
  };
  const tick = (l, e) => {
    const s = new Set(picked);
    if (e.shiftKey && S.ui.planAnchor) {
      const a = lines.findIndex(x => x.id === S.ui.planAnchor), b = idx(l);
      for (let k = Math.min(a, b); k <= Math.max(a, b); k++) s.add(lines[k].id);
    } else s.has(l.id) ? s.delete(l.id) : s.add(l.id);
    S.ui.planAnchor = l.id;
    setPicked(s);
  };
  return (
    <div class="pl-page">
      {lines.map(l => {
        const head = /^#\s/.test(l.text);
        const col = l.links.map(targetInfo).find(Boolean)?.color;
        return (
          <div key={l.id} class={`pl-line ${head ? 'head' : ''} ${picked.has(l.id) ? 'picked' : ''} ${l.links.length ? 'tied' : ''}`} style={col ? `--pc:${col}` : ''} data-line={l.id}>
            <button class="pl-gut" title="Pick this line (Shift: pick a run of lines)" aria-label="Pick line" onClick={e => tick(l, e)} {...keepFocus}><i /></button>
            <div class="pl-box">
              <Mirror line={l} />
              <textarea rows={1} class="pl-text" value={l.text} placeholder={lines.length === 1 ? 'Write the story as it comes. And then… and then…' : ''} aria-label="Plan line"
                ref={el => { refs.current[l.id] = el; autosize(el); }} onInput={e => input(l, e)} onKeyDown={e => key(l, e)}
                onFocus={() => { S.ui.planCur = l.id; }} onSelect={e => { S.ui.planSel = { id: l.id, a: e.target.selectionStart, b: e.target.selectionEnd }; }}
                onContextMenu={e => { e.preventDefault(); onLink(l, e.target); }} />
            </div>
            <Tags line={l} />
          </div>
        );
      })}
    </div>
  );
}

// ---------- the sort view: lines laid out under the arcs and chapters, by drag ----------
function SortView() {
  const plan = planOf(), lines = plan.lines.filter(l => l.text.trim());
  const rs = rows();
  // cards: one per (line, tag); untied lines go in the first column
  const cards = target => lines.filter(l => l.links.some(x => sameTarget(x, target))).map(l => ({ l, from: l.links.find(x => sameTarget(x, target)) }));
  const loose = lines.filter(l => !l.links.some(x => targetInfo(x))).map(l => ({ l, from: null }));
  const drag = (e, c) => beginDrag(e, {
    label: c.l.text.slice(0, 40),
    find(x, y) { const el = document.elementFromPoint(x, y)?.closest('[data-drop]'); return el ? { el, pos: 'in', to: el.dataset.drop } : null; },
    drop({ to }) {
      const [t, ...rest] = to.split(':'), id = rest.join(':');
      if (c.from) c.l.links = c.l.links.filter(y => y !== c.from);
      if (t !== 'none') { const nl = { t, id }; if (c.from?.q) nl.q = c.from.q; if (!c.l.links.some(y => sameTarget(y, nl) && (y.q || '') === (nl.q || ''))) c.l.links.push(nl); }
      touch();
    },
  });
  const Card = ({ c }) => (
    <div class="pl-card" onPointerDown={e => drag(e, c)} onDblClick={() => openPlanLine(c.l.id)} title="Press and hold to move. Double-click to edit on the page.">
      {c.from?.q ? <><mark>“{c.from.q}”</mark> <small>{c.l.text}</small></> : c.l.text}
    </div>
  );
  const Box = ({ target, title, kind, color, children }) => (
    <div class="pl-drop" data-drop={`${target.t}:${target.id}`} style={`--pc:${color}`}>
      <div class="pl-dh"><i class="pl-dot" /><b>{title}</b><small>{kind}</small></div>
      {cards(target).map(c => <Card key={c.l.id + (c.from?.q || '')} c={c} />)}
      {children}
    </div>
  );
  const chBox = r => {
    const target = r.link && N(r.link) ? { t: 'node', id: r.link } : { t: 'row', id: r.id };
    const info = targetInfo(target);
    return info && <Box key={r.id} target={target} title={info.name} kind={info.kind} color={info.color} />;
  };
  const span = r => { const i = rs.indexOf(r); return rs.slice(i + 1, subtreeEnd(i, rs)).filter(x => x.level === 2); };
  const groups = [];
  let g = null;
  for (const r of rs) {
    if (r.level === 1 && !isSub(r)) { g = { arc: r, subs: [] }; groups.push(g); }
    else if (isSub(r)) { if (!g) { g = { arc: null, subs: [] }; groups.push(g); } g.subs.push(r); }
  }
  const before = rs.findIndex(r => r.level === 1);
  const pre = rs.slice(0, before < 0 ? rs.length : before).filter(r => r.level === 2);
  const cast = wikiEntries().filter(e => e.kind === 'Character');
  return (
    <div class="pl-sort ol-board">
      <section class="ol-col pl-col" data-drop="none:">
        <header><b>Not tied yet</b></header>
        <p class="muted small">Drag a line onto an arc, a chapter or a character. Drag it back here to untie it.</p>
        {loose.map(c => <Card key={c.l.id} c={c} />)}
      </section>
      {pre.length > 0 && <section class="ol-col pl-col"><header><b>Before the first arc</b></header>{pre.map(chBox)}</section>}
      {groups.map(gr => (
        <section key={gr.arc?.id || 'x'} class="ol-col pl-col" style={gr.arc ? `--pc:${actColor(gr.arc)}` : ''}>
          {gr.arc && <Box target={{ t: 'row', id: gr.arc.id }} title={gr.arc.text || 'Untitled arc'} kind="Arc" color={actColor(gr.arc)}>{span(gr.arc).map(chBox)}</Box>}
          {gr.subs.map(sb => (
            <div key={sb.id} class="pl-subarc">
              <Box target={{ t: 'row', id: sb.id }} title={sb.text || 'Untitled sub-arc'} kind="Sub-arc" color={actColor(sb)}>{span(sb).map(chBox)}</Box>
            </div>
          ))}
        </section>
      ))}
      <section class="ol-col pl-col">
        <header><b>Characters</b></header>
        {!cast.length && <p class="muted small">Characters you add to the wiki show here, to follow how each one changes.</p>}
        {cast.map(e => <Box key={e.id} target={{ t: 'wiki', id: e.id }} title={e.title} kind={targetInfo({ t: 'wiki', id: e.id })?.kind} color={roleColor(e)} />)}
      </section>
    </div>
  );
}

export function PlanView() {
  const [picked, setPicked] = useState(() => new Set());
  const [linking, setLinking] = useState(null);
  const mode = S.ui.planMode === 'sort' ? 'sort' : 'page';
  planOf();
  const lines = S.p.plan.lines;
  // "Tie to…": the picked lines, or the words picked inside the line you are in, or that whole line
  const startLink = (l, el) => {
    if (picked.size) { setLinking({ lines: lines.filter(x => picked.has(x.id)), q: '' }); return; }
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
  const tied = lines.filter(l => l.text.trim() && l.links.some(x => targetInfo(x))).length, all = lines.filter(l => l.text.trim()).length;
  return (
    <div class="pl">
      <div class="ol-bar" role="toolbar" aria-label="Plan page tools">
        <Seg label="Plan view" value={mode} onChange={v => { S.ui.planMode = v; emit(); }} options={[{ v: 'page', icon: 'type', label: 'Write' }, { v: 'sort', icon: 'grid', label: 'Sort' }]} />
        {mode === 'page' && <button class="btn primary" {...keepFocus} onClick={() => startLink(null, document.activeElement?.classList.contains('pl-text') ? document.activeElement : null)} title="Tie the line you are in (or the words you picked in it, or the lines picked with the dots) to an arc, chapter or character (Ctrl+L)"><Icon n="link" /><span>Tie to…</span></button>}
        {picked.size > 0 && <><span class="muted small">{picked.size} picked</span><button class="btn link" onClick={() => setPicked(new Set())}>Clear</button></>}
        <span class="spacer" />
        <span class="muted small">{all} line{all === 1 ? '' : 's'}, {tied} tied</span>
      </div>
      {mode === 'page' ? <PageView picked={picked} setPicked={setPicked} onLink={startLink} /> : <SortView />}
      {linking && <LinkPicker lines={linking.lines} q={linking.q} onClose={() => { setLinking(null); setPicked(new Set()); }} />}
    </div>
  );
}

// the lines tied to a chapter, an arc row or a wiki page, for the inspector and the wiki card
export function PlanLines({ target, label = 'From the plan page' }) {
  const list = Array.isArray(target) ? [...new Set(target.flatMap(planLinesFor))] : planLinesFor(target);
  if (!list.length) return null;
  return (
    <div class="fld">
      <span class="fld-l">{label}</span>
      {list.map(x => (
        <button key={x.id} class="i-beat pl-ln" onClick={() => openPlanLine(x.id)} title="Open on the plan page">
          <Icon n="type" s={14} /><span>{x.text}</span>
        </button>
      ))}
    </div>
  );
}
