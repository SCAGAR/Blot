// The Wall: the Story page seen left to right, like a detective's board. Arcs run across the top, chapters stand in
// order under them, and each line of the story is a card. A coloured line follows every person or thing in the wiki
// through the chapters they are in; red strings tie one moment to another. Tap anything to light up what it is tied to.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, emit, ask, toast, touch, chaptersIn, chapterName, closeDialog, docsUnder, openDialog, select, wcOf } from './store.js';
import { Icon, Btn, Seg, beginDrag, isDragging } from './ui.jsx';
import { fmtNum } from './util.js';
import { actColor, castOf, createEntry, findEntry, moveBlock, rolesList, rowColor, startWriting, textEntries, written } from './story.js';
import { NameChips, addString, cutString, isSub, kindOf, lineById, openPlanLine, placeLine, placeName, rowById, rowName, sendLines, storyGroups, stringsList, tiedTo } from './plan.jsx';

const LANE = 26, BAND = 44, MAX = 8;
const COL = { arc: 250, ch: 206, all: 240 }, GAP = 26;
// everyone gets a colour of their own, so one line can be followed by eye
const HUES = ['#d9822b', '#3d7bd9', '#2f9e6e', '#b04fd0', '#19a6a0', '#d2556e', '#8a7a1f', '#7466e0', '#5f8f2e', '#b0633a'];

// the columns: one for each chapter (or each arc, zoomed out), and one for lines that are not in a chapter
function columns(zoom) {
  const rs = S.p.rows, { groups } = storyGroups(), text = id => groups.get(id).filter(l => l.text.trim()), out = [];
  let arc = null, u = null, n = 0;
  const open = o => { u = { arc, row: null, items: [], lines: [], docs: [], chapters: [], ids: new Set(), color: (arc && actColor(arc)) || '#8b94a8', ...o }; out.push(u); };
  const add = r => { u.ids.add(r.id); for (const l of text(r.id)) { u.items.push({ l }); u.lines.push(l); u.ids.add(l.id); } };
  if (text('').length) { open({ key: 'loose', title: 'Not placed yet', home: '' }); for (const l of text('')) { u.items.push({ l }); u.lines.push(l); u.ids.add(l.id); } u = null; }
  for (const r of rs) {
    if (r.level === 1) {
      arc = r;
      open({ key: r.id, home: r.id, ...(zoom === 'arc' ? { row: r, title: rowName(r) } : { soft: true, title: 'Not in a chapter yet' }) });
      add(r);
      continue;
    }
    if (r.level === 2) {
      n++;
      if (zoom === 'arc') { if (!u) open({ key: 'pre', title: 'Before the first arc' }); u.chapters.push(rowName(r)); }
      else {
        if (u?.soft && !u.lines.length) out.pop();
        open({ key: r.id, home: r.id, row: r, num: n, title: rowName(r), color: rowColor(r) || '#8b94a8' });
      }
      if (written(r)) u.docs.push(...docsUnder(r.link));
      add(r);
      continue;
    }
    if (!u) open({ key: 'in' + r.id, home: r.id, soft: true, title: 'Not in a chapter yet' });
    u.items.push({ r });
    add(r);
  }
  // chapters the outline has no row for (only when the manuscript does not follow it)
  const linked = new Set(rs.map(r => r.link));
  for (const c of chaptersIn()) if (!linked.has(c)) { arc = null; if (zoom === 'arc') { if (u?.key !== 'rest') open({ key: 'rest', title: 'Not in the outline' }); u.chapters.push(chapterName(c)); u.docs.push(...docsUnder(c)); } else open({ key: c, node: c, num: ++n, title: chapterName(c), docs: docsUnder(c) }); }
  // who is where: in the text, in a line of the story, or tied by hand; 'm' = only talked about
  for (const c of out) {
    c.who = new Map();
    for (const d of c.docs) for (const [id, v] of castOf(d)) if (c.who.get(id) !== 'p') c.who.set(id, v);
    for (const l of c.lines) for (const id of whoIn(l)) c.who.set(id, 'p');
  }
  return out;
}
const whoIn = l => new Set([...textEntries(l.text), ...l.links.filter(x => x.t === 'wiki' && N(x.id)).map(x => x.id)]);

export function Wall() {
  const zoom = COL[S.ui.wallZoom] ? S.ui.wallZoom : 'all';
  const wrap = useRef(), stage = useRef();
  const [geo, setGeo] = useState('{}');
  const [everyone, setEveryone] = useState(false);
  const [tying, setTying] = useState(null); // { from } while a string is being tied
  const sel = S.ui.wallSel || null;
  const pick = id => { S.ui.wallSel = id; emit(); };
  const go = id => { Object.assign(S.ui, { wallSel: id, wallGo: id }); if (lineById(id)) S.ui.wallZoom = 'all'; emit(); };
  const cols = columns(zoom), W = COL[zoom], cardW = W - GAP;

  // ----- the people and things followed -----
  const count = new Map();
  for (const c of cols) for (const id of c.who.keys()) if (N(id)?.kind) count.set(id, (count.get(id) || 0) + 1);
  const role = e => { const i = rolesList().findIndex(r => r[0] === e.role); return e.kind !== 'Character' ? 200 : i < 0 ? 99 : i; };
  const all = [...count.keys()].map(N).sort((a, b) => role(a) - role(b) || count.get(b.id) - count.get(a.id) || a.title.localeCompare(b.title));
  const who = everyone ? all : all.slice(0, MAX), colorOf = e => HUES[all.indexOf(e) % HUES.length];
  const top = BAND + who.length * LANE + 30;

  // ----- what is lit up -----
  const selLine = sel && lineById(sel), selRow = sel && !selLine ? rowById(sel) : null, selWho = sel && !selLine && !selRow && N(sel)?.kind ? N(sel) : null;
  const ties = selLine || selRow ? tiedTo(sel) : [];
  const lit = selLine || selRow || selWho ? new Set([sel, ...ties.map(t => t.id)]) : null;
  const litWho = new Set(selWho ? [sel] : selLine ? whoIn(selLine) : selRow ? cols.filter(c => c.ids.has(sel)).flatMap(c => [...c.who.keys()]) : []);
  const hotLine = l => !lit || lit.has(l.id) || (selWho && whoIn(l).has(sel)) || (selRow && storyGroups().home(l) === sel);
  const hotCol = c => !lit || (selWho ? c.who.has(sel) : [...lit].some(id => c.ids.has(id)) || (selRow?.level === 1 && c.arc === selRow));

  // ----- where the cards ended up, for the strings -----
  useLayoutEffect(() => {
    const st = stage.current, o = st.getBoundingClientRect(), out = {};
    const want = new Set(stringsList().flatMap(s => [s.a, s.b]));
    for (const id of want) {
      const own = st.querySelector(`[data-w="${CSS.escape(id)}"]`), c = own ? null : cols.find(x => x.ids.has(id)), el = own || (c && st.querySelector(`[data-w="${CSS.escape(c.key)}"]`));
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out[id] = [el.dataset.w, Math.round(r.left - o.left), Math.round(r.right - o.left), Math.round(r.top - o.top + Math.min(r.height / 2, 40))];
    }
    const json = JSON.stringify(out);
    if (json !== geo) setGeo(json);
  });
  // opened on one card (from the side panel, or a tie that was tapped): bring it into view
  useLayoutEffect(() => {
    const id = S.ui.wallGo;
    if (!id) return;
    S.ui.wallGo = null;
    const el = stage.current.querySelector(`[data-w="${CSS.escape(id)}"]`) || stage.current.querySelector(`[data-w="${CSS.escape(cols.find(c => c.ids.has(id))?.key || '')}"]`);
    if (!el) return;
    const a = el.getBoundingClientRect(), b = wrap.current.getBoundingClientRect(), wide = a.width > b.width - 120;
    wrap.current.scrollLeft += wide ? a.left - b.left - 120 : a.left - b.left - Math.max(120, (b.width - a.width) / 2);
    wrap.current.scrollTop += a.bottom > b.bottom || a.top < b.top ? a.top - b.top - b.height / 3 : 0;
  });

  // a card tapped near the foot stays in view above the box that opens
  useLayoutEffect(() => {
    const id = S.ui.wallNear;
    S.ui.wallNear = null;
    const el = id && stage.current.querySelector(`[data-w="${CSS.escape(id)}"]`);
    if (el) wrap.current.scrollTop += Math.max(0, el.getBoundingClientRect().bottom + 12 - wrap.current.getBoundingClientRect().bottom);
  });

  // ----- tapping, tying and dragging -----
  const tap = id => e => {
    e.stopPropagation();
    if (isDragging()) return;
    if (!tying) { S.ui.wallNear = sel === id ? null : id; return pick(sel === id ? null : id); }
    if (!tying.from) return setTying({ from: id });
    if (tying.from === id) return setTying({});
    if (!addString(tying.from, id)) toast('Those two are already tied.');
    setTying(null);
    S.ui.wallNear = id;
    pick(id);
  };
  const find = (x, y, me) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-line], [data-home]');
    if (!el || el.dataset.line === me) return null;
    if (el.dataset.line) { const b = el.getBoundingClientRect(); return { el, line: el.dataset.line, pos: y < b.top + b.height / 2 ? 'before' : 'after' }; }
    return { el, home: el.dataset.home, pos: 'in' };
  };
  const dragLine = (e, l) => beginDrag(e, {
    label: l.text.slice(0, 40), find: (x, y) => find(x, y, l.id),
    drop: t => (t.line ? placeLine(l, lineById(t.line), t.pos) : sendLines([l], t.home)),
  });
  const dragChapter = (e, r) => beginDrag(e, {
    label: rowName(r),
    find(x, y) { const el = document.elementFromPoint(x, y)?.closest('[data-ch]'); if (!el || el.dataset.ch === r.id) return null; const b = el.getBoundingClientRect(); return { el, id: el.dataset.ch, pos: x < b.left + b.width / 2 ? 'before' : 'after' }; },
    drop: t => { moveBlock(r.id, t.id, t.pos); touch(); },
  });
  const addName = async () => {
    const v = await ask({ title: 'Who should the wall follow?', body: 'Type a name just as you write it in the story. It gets a page in your wiki, and a line on the wall through every chapter it is in.', input: true, placeholder: 'A name', ok: 'Follow' });
    if (!v) return;
    if (findEntry(v)) return toast(`“${v}” is in the wiki already. It shows here once a line or a scene has the name in it.`);
    createEntry(v, 'Character');
    touch();
    if (!all.length && !S.p.plan?.lines.some(l => l.text.includes(v))) toast(`Added “${v}”. Its line shows once the name is in your story.`);
  };

  // ----- drawing -----
  const NAMES = 108, x0 = NAMES + 8;
  const at = JSON.parse(geo), seen = new Set(), strings = [];
  for (const s of stringsList()) {
    let a = at[s.a], b = at[s.b];
    if (!a || !b || a[0] === b[0]) continue;
    const hot = !lit || s.a === sel || s.b === sel, k = [a[0], b[0]].sort().join();
    if (zoom !== 'all' && seen.has(k) && !hot) continue;
    seen.add(k);
    if (b[1] < a[1]) [a, b] = [b, a];
    const same = a[1] === b[1], x2 = same ? b[2] : b[1], bend = same ? 34 : Math.max(30, Math.min(160, Math.abs(x2 - a[2]) / 2));
    strings.push({ s, hot, d: `M${a[2]} ${a[3]}C${a[2] + bend} ${a[3]} ${same ? x2 + bend : x2 - bend} ${b[3]} ${x2} ${b[3]}`, ends: [[a[2], a[3]], [x2, b[3]]] });
  }
  const bands = [];
  cols.forEach((c, i) => { const l = bands[bands.length - 1]; if (l && l.arc === c.arc && !!l.loose === (c.key === 'loose')) l.n++; else bands.push({ arc: c.arc, i, n: 1, loose: c.key === 'loose' }); });
  const parent = a => { const rs = S.p.rows; if (!isSub(a)) return ''; for (let k = rs.indexOf(a) - 1; k >= 0; k--) if (rs[k].level === 1 && !isSub(rs[k])) return rowName(rs[k]) + ' › '; return ''; };
  const step = Math.min(26, (cardW - 30) / Math.max(1, who.length));
  const px = (i, k) => x0 + i * W + 16 + k * step;
  const openNode = id => { closeDialog(); select(id); };
  const write = r => { const sc = startWriting(r.id); if (sc) openNode(sc); else toast('Mark the chapter this scene is in first.'); };

  return (
    <div class="wall">
      <div class="th-pick wall-bar">
        <Seg label="How much to show" value={zoom} onChange={v => { S.ui.wallZoom = v; setTying(null); emit(); }} options={[{ v: 'arc', label: 'Arcs' }, { v: 'ch', label: 'Chapters' }, { v: 'all', label: 'Everything' }]} />
        <button class={`btn ${tying ? 'primary' : ''}`} aria-pressed={!!tying} onClick={() => setTying(tying ? null : { from: selLine || selRow ? sel : null })}><Icon n="threads" /><span>{tying ? 'Stop tying' : 'Tie a string'}</span></button>
        <span class="muted small" role="status">{tying ? (tying.from ? 'Now tap the card it leads to.' : 'Tap the first card.') : ''}</span>
      </div>
      <NameChips />
      <div class="wall-wrap" ref={wrap} onClick={() => sel && !tying && pick(null)}>
        <div class={`wall-stage${lit ? ' lit' : ''}`} ref={stage} style={`--colw:${cardW}px;width:${x0 + cols.length * W + 30}px`}>
          <svg class="wall-svg" aria-hidden="true">
            {who.map((e, k) => {
              const y = BAND + k * LANE + LANE / 2, on = cols.map((c, i) => (c.who.has(e.id) ? i : -1)).filter(i => i >= 0), hot = !lit || litWho.has(e.id), c = colorOf(e);
              return <g key={e.id} class={hot ? '' : 'dim'} stroke={c} fill={c}>
                <path d={`M${px(on[0], k)} ${y}H${px(on[on.length - 1], k)}`} fill="none" stroke-width={selWho === e ? 3.5 : 2.5} />
                {on.map(i => { const m = cols[i].who.get(e.id) === 'm'; return <g key={i} class={hot && lit && !hotCol(cols[i]) ? 'dim' : ''}><path class="w-peg" d={`M${px(i, k)} ${y}V${top}`} stroke-dasharray={m ? '3 4' : ''} /><circle cx={px(i, k)} cy={y} r="4.5" fill={m ? 'var(--paper)' : c} stroke-width="1.5" /></g>; })}
              </g>;
            })}
            {strings.map(x => <g key={x.s.id} class={`w-string${x.hot ? '' : ' dim'}`}><path d={x.d} />{x.ends.map((p, k) => <circle key={k} cx={p[0]} cy={p[1]} r="4.5" />)}</g>)}
          </svg>
          <div class="w-bands" style={`height:${BAND}px;padding-left:${x0}px`}>
            {bands.map(b => <div key={b.i} style={`width:${b.n * W}px`}>{b.arc && <button class={`w-band${lit && !cols.slice(b.i, b.i + b.n).some(hotCol) ? ' cold' : ''}`} data-w={zoom === 'arc' ? undefined : b.arc.id} style={`--pc:${actColor(b.arc)}`} onClick={tap(b.arc.id)}><span>{parent(b.arc)}{rowName(b.arc)}</span></button>}</div>)}
          </div>
          <div class="w-names" style={`width:${NAMES}px;min-height:${top - BAND}px`}>
            {who.map(e => <button key={e.id} class={`w-name${litWho.has(e.id) ? ' on' : lit ? ' cold' : ''}`} style={`height:${LANE}px;--pc:${colorOf(e)}`} aria-pressed={sel === e.id} onClick={ev => { ev.stopPropagation(); pick(sel === e.id ? null : e.id); }}><i /><span>{e.title}</span></button>)}
            <span class="w-more">{all.length > MAX && <button class="btn link" onClick={e => { e.stopPropagation(); setEveryone(!everyone); }}>{everyone ? 'Fewer' : `All ${all.length}`}</button>}<button class="btn link" onClick={e => { e.stopPropagation(); addName(); }} title="Follow a person or thing through the story">+ Name</button></span>
          </div>
          <div class="w-cols" style={`padding-left:${x0}px;gap:${GAP}px;margin-top:${-(top - BAND)}px;padding-top:${top - BAND}px`}>
            {cols.map(c => (
              <section key={c.key} class={`w-col${hotCol(c) ? '' : ' cold'}`} style={`--pc:${c.color}`} data-home={zoom === 'all' ? c.home : undefined}>
                {c.row ? <button class={`w-card head${c.row.level === 2 && !written(c.row) ? ' plan' : ''}${sel === c.key ? ' sel' : ''}${tying?.from === c.key ? ' from' : ''}`} data-w={c.key} data-ch={c.row.level === 2 ? c.key : undefined} onClick={tap(c.key)} onPointerDown={c.row.level === 2 ? e => dragChapter(e, c.row) : undefined} aria-pressed={sel === c.key}>
                  {c.num && <small>Chapter {c.num}{written(c.row) ? ` · ${fmtNum(wcOf(c.row.link))} words` : ' · planned'}</small>}<b>{c.title}</b>
                  {(c.row.sum || (c.row.link && N(c.row.link)?.synopsis)) && <em>{c.row.sum || N(c.row.link).synopsis}</em>}
                  {zoom !== 'all' && <small>{[c.lines.length && `${c.lines.length} line${c.lines.length === 1 ? '' : 's'}`, ...c.chapters.slice(0, 12)].filter(Boolean).map((t, i) => <span key={i}>{t}</span>)}</small>}
                </button> : <div class="w-card head soft" data-w={c.key} onClick={c.node ? () => openNode(c.node) : undefined}><b>{c.title}</b>{zoom !== 'all' && <small>{[c.lines.length && `${c.lines.length} line${c.lines.length === 1 ? '' : 's'}`, ...c.chapters.slice(0, 12)].filter(Boolean).map((t, i) => <span key={i}>{t}</span>)}</small>}</div>}
                {zoom === 'all' && c.items.map(({ l, r }) => (r
                  ? <button key={r.id} class={`w-scene${sel === r.id ? ' sel' : ''}${lit && !lit.has(r.id) ? ' cold' : ''}${tying?.from === r.id ? ' from' : ''}`} data-w={r.id} data-home={r.id} onClick={tap(r.id)}>{rowName(r)}</button>
                  : <button key={l.id} class={`w-card${sel === l.id ? ' sel' : ''}${hotLine(l) ? '' : ' cold'}${tying?.from === l.id ? ' from' : ''}`} data-w={l.id} data-line={l.id} aria-pressed={sel === l.id} onClick={tap(l.id)} onPointerDown={e => dragLine(e, l)}>{l.text}</button>))}
              </section>
            ))}
          </div>
          {!cols.length && <p class="w-empty muted">The wall builds itself from the Story page. Write what happens there, then tap a + where each arc and chapter starts.</p>}
        </div>
      </div>
      {(selLine || selRow || selWho) && !tying && <div class="wall-sel">
        <div class="ws-head"><b>{selLine ? selLine.text : selRow ? rowName(selRow) : selWho.title}</b>
          <span class="muted small">{selLine ? placeName(selLine) : selRow ? kindOf(selRow) + (selRow.level === 2 ? (written(selRow) ? `, ${fmtNum(wcOf(selRow.link))} words` : ', not written yet') : '') : `${selWho.kind}, in ${count.get(sel) || 0} ${zoom === 'arc' ? 'arc' : 'chapter'}${count.get(sel) === 1 ? '' : 's'}`}</span>
          <Btn icon="x" title="Close" onClick={() => pick(null)} /></div>
        {ties.length > 0 && <div class="ws-ties">{ties.map(t => <span key={t.s.id} class="ws-tie"><button onClick={() => go(t.id)} title="Go to it"><Icon n="threads" s={13} /><span>{t.text}</span><small>{t.where}</small></button><Btn icon="x" title="Cut this string" onClick={() => cutString(t.s)} /></span>)}</div>}
        <div class="ws-do">
          {selLine && <button class="btn" onClick={() => openPlanLine(sel)}><Icon n="type" /><span>Edit it on the Story page</span></button>}
          {selRow && selRow.level >= 2 && (written(selRow) ? <button class="btn" onClick={() => openNode(selRow.link)}><Icon n="doc" /><span>Open the {kindOf(selRow).toLowerCase()}</span></button> : <button class="btn" onClick={() => write(selRow)}><Icon n="type" /><span>Start writing it</span></button>)}
          {selRow && <button class="btn" onClick={() => { S.ui.olview = 'outline'; S.ui.focusRow = { id: sel }; emit(); }}><Icon n="outline" /><span>In the outline</span></button>}
          {selWho && <button class="btn" onClick={() => { closeDialog(); S.ui.wpage = sel; openDialog('wiki'); }}><Icon n="book" /><span>Wiki page</span></button>}
        </div>
      </div>}
    </div>
  );
}
