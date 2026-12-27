// Card stacks (index cards in named stacks) and grids (a whiteboard of cards and arrows).
// Both live in the binder like notes. Their contents are saved in the project file.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, on, emit, touch, select, ask, toast, docsUnder } from './store.js';
import { Icon, Btn, Seg, beginDrag, openMenu, LiveInput, autosize } from './ui.jsx';
import { uid, saveBlob, safeName } from './util.js';
import { PART_COLORS, linkLabel } from './story.js';
import { openWikiPage } from './story.jsx';

const save = () => touch('light');
const COLORS = ['', ...PART_COLORS];
function colorItems(obj, after) {
  return COLORS.map(c => ({ label: c ? '' : 'No colour', swatch: c || undefined, fn: () => { obj.color = c; save(); after?.(); } }));
}
function openTarget(id) {
  const n = N(id);
  if (!n) return toast('That item is no longer in the project.');
  if (n.kind) openWikiPage(id); else select(id);
}
const targetName = id => { const n = N(id); return !n ? 'Missing' : n.kind ? n.title : linkLabel(id); };

// pick a scene, note or wiki page to link to
function TargetPicker({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const all = [...docsUnder('manuscript'), ...docsUnder('notes')].map(N).filter(Boolean);
  const k = q.trim().toLowerCase();
  const list = all.filter(n => !k || n.title.toLowerCase().includes(k)).slice(0, 60);
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="dialog small link-pick" role="dialog" aria-label="Link to">
        <header class="d-head"><h2>Link this card to…</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">
          <input class="field" value={q} placeholder="Search scenes, notes and wiki pages" onInput={e => setQ(e.target.value)} ref={el => el && !el.dataset.f && (el.dataset.f = 1) && el.focus()} />
          {list.map(n => (
            <button key={n.id} class="lp-opt" onClick={() => { onPick(n.id); onClose(); }}>
              <b>{n.kind ? n.title : linkLabel(n.id)}</b><span>{n.kind ? `Wiki: ${n.kind}` : n.parent && N(n.parent) ? N(n.parent).title : ''}</span>
            </button>
          ))}
          {!list.length && <p class="muted">Nothing matches.</p>}
        </div>
      </div>
    </div>
  );
}

// ---------- card stacks ----------
export function newStacks() { return { layout: 'board', sections: [{ id: uid(), title: 'Ideas', color: '', cards: [] }, { id: uid(), title: 'Maybe', color: '', cards: [] }, { id: uid(), title: 'Using', color: '', cards: [] }] }; }
function stacksCsv(n) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Stack', 'Title', 'Text', 'Colour', 'Linked to'].map(q).join(',')];
  for (const s of n.data.sections) for (const c of s.cards) lines.push([s.title, c.title, c.text, c.color, c.link ? targetName(c.link) : ''].map(q).join(','));
  saveBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }), safeName(n.title) + '.csv');
}
export function CardStacks({ id }) {
  const n = N(id);
  const [linking, setLinking] = useState(null);
  const [focusCard, setFocusCard] = useState(null);
  if (!n.data || !n.data.sections) n.data = newStacks();
  const d = n.data;
  const findCard = cid => { for (const s of d.sections) { const i = s.cards.findIndex(c => c.id === cid); if (i >= 0) return [s, i]; } return [null, -1]; };
  const addCard = s => { const c = { id: uid(), title: '', text: '', color: '', link: '' }; s.cards.push(c); setFocusCard(c.id); save(); };
  const addStack = () => { d.sections.push({ id: uid(), title: `Stack ${d.sections.length + 1}`, color: '', cards: [] }); save(); };
  const delStack = async s => {
    if (s.cards.length && !(await ask({ title: `Delete the stack “${s.title}” and its ${s.cards.length} card${s.cards.length > 1 ? 's' : ''}?`, ok: 'Delete stack', danger: true }))) return;
    d.sections.splice(d.sections.indexOf(s), 1);
    save();
  };
  const moveStack = (s, dir) => { const i = d.sections.indexOf(s), j = i + dir; if (j < 0 || j >= d.sections.length) return; d.sections.splice(i, 1); d.sections.splice(j, 0, s); save(); };
  const dragCard = (e, c) => beginDrag(e, {
    label: c.title || c.text.slice(0, 30) || 'Card',
    find(x, y) {
      const el = document.elementFromPoint(x, y)?.closest('[data-cs-card], [data-cs-stack]');
      if (!el || el.dataset.csCard === c.id) return null;
      if (el.dataset.csCard) { const r = el.getBoundingClientRect(); const horiz = d.layout === 'grid'; return { el, pos: (horiz ? x < r.left + r.width / 2 : y < r.top + r.height / 2) ? 'before' : 'after', cid: el.dataset.csCard }; }
      return { el, pos: 'in', sid: el.dataset.csStack };
    },
    drop(t) {
      const [from, fi] = findCard(c.id);
      from.cards.splice(fi, 1);
      if (t.cid) { const [to, ti] = findCard(t.cid); to.cards.splice(t.pos === 'before' ? ti : ti + 1, 0, c); }
      else d.sections.find(s => s.id === t.sid)?.cards.push(c);
      save();
    },
  });
  const total = d.sections.reduce((a, s) => a + s.cards.length, 0);
  return (
    <div class={`cs cs-${d.layout}`}>
      <div class="cs-bar">
        <h2>{n.title}</h2>
        <span class="muted small">{d.sections.length} stack{d.sections.length === 1 ? '' : 's'}, {total} card{total === 1 ? '' : 's'}</span>
        <span class="spacer" />
        <Seg label="Layout" value={d.layout} onChange={v => { d.layout = v; save(); }} options={[{ v: 'board', icon: 'outline', label: 'Board' }, { v: 'grid', icon: 'stack', label: 'Rows' }]} />
        <button class="btn" onClick={addStack}><Icon n="plus" /><span>Stack</span></button>
        <Btn icon="export" title="Export as a spreadsheet (CSV)" onClick={() => stacksCsv(n)} />
      </div>
      <div class="cs-stacks">
        {d.sections.map(s => (
          <section key={s.id} class="cs-stack" data-cs-stack={s.id} style={s.color ? `--pc:${s.color}` : ''}>
            <header>
              <button class="odot" title="Colour" aria-label="Stack colour" onClick={e => openMenu(e, colorItems(s))} />
              <LiveInput class="cs-title" value={s.title} aria-label="Stack name" placeholder="Stack name" onCommit={v => { s.title = v; save(); }} />
              <small class="muted">{s.cards.length}</small>
              <Btn icon="more" title="Stack options" onClick={e => openMenu(e, [
                { label: d.layout === 'board' ? 'Move left' : 'Move up', icon: d.layout === 'board' ? 'left' : 'up', fn: () => moveStack(s, -1) },
                { label: d.layout === 'board' ? 'Move right' : 'Move down', icon: d.layout === 'board' ? 'right' : 'down', fn: () => moveStack(s, 1) },
                { label: 'Delete stack', icon: 'trash', danger: true, fn: () => delStack(s) },
              ])} />
            </header>
            <div class="cs-cards">
              {s.cards.map(c => (
                <article key={c.id} class="cs-card" data-cs-card={c.id} style={c.color ? `--cc:${c.color}` : ''}>
                  <div class="cs-grip" onPointerDown={e => dragCard(e, c)} title="Press and hold to move">
                    <span class="grip" aria-hidden="true">⋮⋮</span>
                    <input class="cs-ct" value={c.title} placeholder="Title" aria-label="Card title" onPointerDown={e => e.stopPropagation()}
                      ref={el => { if (el && focusCard === c.id) { setFocusCard(null); el.focus(); } }} onInput={e => { c.title = e.target.value; save(); }} />
                    <Btn icon="more" title="Card options" onClick={e => openMenu(e, [
                      { label: c.link ? 'Link to something else…' : 'Link to a scene or wiki page…', icon: 'link', fn: () => setLinking(c) },
                      ...(c.link ? [{ label: 'Remove link', icon: 'x', fn: () => { c.link = ''; save(); } }] : []),
                      '-', ...colorItems(c), '-',
                      { label: 'Delete card', icon: 'trash', danger: true, fn: () => { const [st, i] = findCard(c.id); st.cards.splice(i, 1); save(); } },
                    ])} />
                  </div>
                  <textarea class="cs-cx" rows={2} value={c.text} placeholder="Write anything" aria-label="Card text" ref={autosize} onInput={e => { c.text = e.target.value; autosize(e.target); save(); }} />
                  {c.link && <button class="chip cs-link" onClick={() => openTarget(c.link)}><Icon n="link" s={12} />{targetName(c.link)}</button>}
                </article>
              ))}
              <button class="btn link cs-add" onClick={() => addCard(s)}>+ Add a card</button>
            </div>
          </section>
        ))}
        {!d.sections.length && <div class="empty"><p>Card stacks hold loose ideas on index cards, sorted into named stacks.</p><button class="btn primary" onClick={addStack}>Add a stack</button></div>}
      </div>
      {linking && <TargetPicker onPick={lid => { linking.link = lid; save(); }} onClose={() => setLinking(null)} />}
    </div>
  );
}

// ---------- grid: a whiteboard ----------
export function newGrid() {
  return { cam: { x: 40, y: 40, z: 1 }, links: [], tiles: [{ id: uid(), x: 0, y: 0, w: 220, h: 130, text: 'Double-tap empty space to add a card. Drag the dot on a card’s edge to another card to draw an arrow.', color: '', link: '' }] };
}
// where the line from a rectangle's centre toward (tx, ty) leaves the rectangle
function edgePoint(t, tx, ty) {
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const s = Math.min(Math.abs((t.w / 2 + 6) / (dx || 1e-9)), Math.abs((t.h / 2 + 6) / (dy || 1e-9)));
  return [cx + dx * s, cy + dy * s];
}
export function GridView({ id }) {
  const n = N(id);
  if (!n.data || !n.data.tiles) n.data = newGrid();
  const d = n.data, cam = d.cam;
  const box = useRef();
  const [, bump] = useState(0);
  const rerender = () => bump(v => v + 1);
  const [linking, setLinking] = useState(null);
  const [focusTile, setFocusTile] = useState(null);
  const [temp, setTemp] = useState(null);
  const ptrs = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const toWorld = (sx, sy) => { const r = box.current.getBoundingClientRect(); return [(sx - r.left - cam.x) / cam.z, (sy - r.top - cam.y) / cam.z]; };
  const zoomAt = (sx, sy, z) => {
    const r = box.current.getBoundingClientRect(), nz = Math.max(0.2, Math.min(3, z));
    const wx = (sx - r.left - cam.x) / cam.z, wy = (sy - r.top - cam.y) / cam.z;
    cam.z = nz; cam.x = sx - r.left - wx * nz; cam.y = sy - r.top - wy * nz;
  };
  const fit = () => {
    const r = box.current.getBoundingClientRect();
    if (!d.tiles.length) { Object.assign(cam, { x: 40, y: 40, z: 1 }); rerender(); save(); return; }
    const x0 = Math.min(...d.tiles.map(t => t.x)), y0 = Math.min(...d.tiles.map(t => t.y));
    const x1 = Math.max(...d.tiles.map(t => t.x + t.w)), y1 = Math.max(...d.tiles.map(t => t.y + t.h));
    const z = Math.max(0.2, Math.min(1.5, (r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0)));
    Object.assign(cam, { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z });
    rerender();
    save();
  };
  const addTile = (wx, wy) => {
    const t = { id: uid(), x: Math.round(wx - 100), y: Math.round(wy - 50), w: 200, h: 110, text: '', color: '', link: '' };
    d.tiles.push(t);
    setFocusTile(t.id);
    save();
  };
  const addCentre = () => { const r = box.current.getBoundingClientRect(); const [wx, wy] = toWorld(r.left + r.width / 2, r.top + r.height / 2); addTile(wx + (Math.random() - 0.5) * 60, wy + (Math.random() - 0.5) * 60); };
  const delTile = t => { d.tiles.splice(d.tiles.indexOf(t), 1); d.links = d.links.filter(l => l.a !== t.id && l.b !== t.id); save(); };

  // the background: one pointer pans, two pinch to zoom, a double tap adds a card
  const bgDown = e => {
    if (e.target !== box.current && !e.target.closest('.g-world-bg')) return;
    box.current.setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: 0 };
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      gesture.current = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: cam.x, cy: cam.y };
    }
  };
  const bgMove = e => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pan' && ptrs.current.size === 1) {
      cam.x = g.cx + e.clientX - g.sx; cam.y = g.cy + e.clientY - g.sy;
      g.moved = Math.max(g.moved, Math.hypot(e.clientX - g.sx, e.clientY - g.sy));
      rerender();
    } else if (g.kind === 'pinch' && ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.x = g.cx + mx - g.mx; cam.y = g.cy + my - g.my;
      zoomAt(mx, my, g.z * dist / g.dist);
      g.z = cam.z; g.dist = dist; g.cx = cam.x; g.cy = cam.y; g.mx = mx; g.my = my;
      rerender();
    }
  };
  const bgUp = e => {
    const had = ptrs.current.delete(e.pointerId);
    if (!had) return;
    const g = gesture.current;
    if (ptrs.current.size === 0) {
      if (g && g.kind === 'pan' && g.moved < 6) {
        const now = Date.now(), lt = lastTap.current;
        if (now - lt.t < 400 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 30) { const [wx, wy] = toWorld(e.clientX, e.clientY); addTile(wx, wy); lastTap.current = { t: 0, x: 0, y: 0 }; }
        else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
        document.activeElement?.blur?.();
      }
      gesture.current = null;
      save();
    } else if (ptrs.current.size === 1) {
      const [p] = [...ptrs.current.values()];
      gesture.current = { kind: 'pan', sx: p.x, sy: p.y, cx: cam.x, cy: cam.y, moved: 99 };
    }
  };
  useEffect(() => {
    const el = box.current;
    const wheel = e => {
      e.preventDefault();
      // (the board's contents are replaced when a change arrives from another device, so always use the current ones)
      const { cam, zoomAt, rerender, saveSoon } = live.current;
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, cam.z * Math.exp(-e.deltaY / 300));
      else { cam.x -= e.deltaX; cam.y -= e.deltaY; }
      rerender();
      saveSoon();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [id]);
  const saveT = useRef(0);
  const saveSoon = () => { clearTimeout(saveT.current); saveT.current = setTimeout(saveNow, 600); };
  const saveNow = () => { if (!saveT.current) return; clearTimeout(saveT.current); saveT.current = 0; save(); };
  const live = useRef();
  live.current = { cam, zoomAt, rerender, saveSoon };
  // words typed on a card in the last moment are saved when Blot goes to the background, or you leave the board
  useEffect(() => { const off = on('hide', saveNow); return () => { off(); saveNow(); }; }, []);

  // a card: drag by its top strip, resize from the corner, draw an arrow from the dot
  const drag = (e, t, mode) => {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, o = { x: t.x, y: t.y, w: t.w, h: t.h };
    const target = e.currentTarget;
    try { target.setPointerCapture(e.pointerId); } catch {}
    const mv = ev => {
      const dx = (ev.clientX - sx) / cam.z, dy = (ev.clientY - sy) / cam.z;
      if (mode === 'move') { t.x = Math.round(o.x + dx); t.y = Math.round(o.y + dy); }
      else if (mode === 'size') { t.w = Math.max(120, Math.round(o.w + dx)); t.h = Math.max(70, Math.round(o.h + dy)); }
      else { const [wx, wy] = toWorld(ev.clientX, ev.clientY); setTemp({ from: t, x: wx, y: wy }); return; }
      rerender();
    };
    const up = ev => {
      target.removeEventListener('pointermove', mv);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      if (mode === 'link') {
        setTemp(null);
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.g-tile');
        const to = el && d.tiles.find(x => x.id === el.dataset.gid);
        if (to && to !== t && !d.links.some(l => (l.a === t.id && l.b === to.id) || (l.a === to.id && l.b === t.id))) d.links.push({ id: uid(), a: t.id, b: to.id, label: '' });
        else if (!to && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 40) {
          // dropped on empty space: make a new card there, already connected
          const [wx, wy] = toWorld(ev.clientX, ev.clientY);
          const nt = { id: uid(), x: Math.round(wx - 100), y: Math.round(wy - 50), w: 200, h: 110, text: '', color: '', link: '' };
          d.tiles.push(nt);
          d.links.push({ id: uid(), a: t.id, b: nt.id, label: '' });
          setFocusTile(nt.id);
        }
      }
      save();
    };
    target.addEventListener('pointermove', mv);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };
  const linkMenu = (e, l) => openMenu(e, [
    { label: l.label ? 'Change the label…' : 'Add a label…', icon: 'type', fn: async () => { const v = await ask({ title: 'Arrow label', input: true, value: l.label, ok: 'Save' }); if (v != null) { l.label = v.trim(); save(); } } },
    { label: 'Reverse the arrow', icon: 'sync', fn: () => { [l.a, l.b] = [l.b, l.a]; save(); } },
    { label: 'Delete the arrow', icon: 'trash', danger: true, fn: () => { d.links.splice(d.links.indexOf(l), 1); save(); } },
  ]);
  const byId = Object.fromEntries(d.tiles.map(t => [t.id, t]));
  const arrows = d.links.map(l => {
    const a = byId[l.a], b = byId[l.b];
    if (!a || !b) return null;
    const [x1, y1] = edgePoint(a, b.x + b.w / 2, b.y + b.h / 2), [x2, y2] = edgePoint(b, a.x + a.w / 2, a.y + a.h / 2);
    return { l, x1, y1, x2, y2 };
  }).filter(Boolean);
  return (
    <div class="g">
      <div class="g-bar">
        <h2>{n.title}</h2>
        <span class="muted small">{d.tiles.length} card{d.tiles.length === 1 ? '' : 's'}, {d.links.length} arrow{d.links.length === 1 ? '' : 's'}</span>
        <span class="spacer" />
        <button class="btn" onClick={addCentre}><Icon n="plus" /><span>Card</span></button>
        <Btn icon="zout" title="Zoom out" onClick={() => { const r = box.current.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, cam.z / 1.25); rerender(); saveSoon(); }} />
        <button class="btn g-zoom" title="Back to 100%" onClick={() => { const r = box.current.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1); rerender(); saveSoon(); }}>{Math.round(cam.z * 100)}%</button>
        <Btn icon="zin" title="Zoom in" onClick={() => { const r = box.current.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, cam.z * 1.25); rerender(); saveSoon(); }} />
        <Btn icon="fit" title="Zoom to fit everything" onClick={fit} />
      </div>
      <div class="g-box" ref={box} onPointerDown={bgDown} onPointerMove={bgMove} onPointerUp={bgUp} onPointerCancel={bgUp}
        style={`background-size:${24 * cam.z}px ${24 * cam.z}px;background-position:${cam.x}px ${cam.y}px`}>
        <div class="g-world" style={`transform:translate(${cam.x}px,${cam.y}px) scale(${cam.z})`}>
          <svg class="g-links" width="1" height="1" aria-hidden="false">
            <defs><marker id={`gh-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--mut)" /></marker></defs>
            {arrows.map(({ l, x1, y1, x2, y2 }) => (
              <g key={l.id} class="g-arrow">
                <line x1={x1} y1={y1} x2={x2} y2={y2} class="g-hit" onClick={e => linkMenu(e, l)} />
                <line x1={x1} y1={y1} x2={x2} y2={y2} class="g-line" marker-end={`url(#gh-${id})`} />
              </g>
            ))}
            {temp && (() => { const [x1, y1] = edgePoint(temp.from, temp.x, temp.y); return <line x1={x1} y1={y1} x2={temp.x} y2={temp.y} class="g-line temp" marker-end={`url(#gh-${id})`} />; })()}
          </svg>
          {arrows.filter(a => a.l.label).map(({ l, x1, y1, x2, y2 }) => (
            <button key={l.id} class="g-label" style={`left:${(x1 + x2) / 2}px;top:${(y1 + y2) / 2}px`} onClick={e => linkMenu(e, l)}>{l.label}</button>
          ))}
          {d.tiles.map(t => (
            <div key={t.id} class="g-tile" data-gid={t.id} style={`left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;${t.color ? `--tc:${t.color}` : ''}`}>
              <div class="g-grip" onPointerDown={e => drag(e, t, 'move')} title="Drag to move">
                <span aria-hidden="true">⋮⋮</span>
                {t.link && <button class="chip" onPointerDown={e => e.stopPropagation()} onClick={() => openTarget(t.link)}><Icon n="link" s={11} />{targetName(t.link)}</button>}
                <span class="spacer" />
                <button class="g-more" aria-label="Card options" onPointerDown={e => e.stopPropagation()} onClick={e => openMenu(e, [
                  { label: t.link ? 'Link to something else…' : 'Link to a scene or wiki page…', icon: 'link', fn: () => setLinking(t) },
                  ...(t.link ? [{ label: 'Remove link', icon: 'x', fn: () => { t.link = ''; save(); } }] : []),
                  '-', ...colorItems(t), '-',
                  { label: 'Delete card', icon: 'trash', danger: true, fn: () => delTile(t) },
                ])}><Icon n="more" s={16} /></button>
              </div>
              <textarea class="g-text" value={t.text} placeholder="Write anything" aria-label="Card text"
                ref={el => { if (el && focusTile === t.id) { setFocusTile(null); el.focus(); } }}
                onInput={e => { t.text = e.target.value; saveSoon(); }} />
              <span class="g-conn" title="Drag to another card to draw an arrow" onPointerDown={e => drag(e, t, 'link')} />
              <span class="g-size" title="Drag to resize" onPointerDown={e => drag(e, t, 'size')} />
            </div>
          ))}
          <div class="g-world-bg" />
        </div>
      </div>
      {linking && <TargetPicker onPick={lid => { linking.link = lid; save(); }} onClose={() => setLinking(null)} />}
    </div>
  );
}
