// Markup: a read-only page you write on with the S Pen. Ink is anchored to the paragraph
// it was drawn on, so it stays with that paragraph while you fix the text beside it.
import { useEffect, useRef, useState } from 'preact/hooks';
import { db } from './db.js';
import { S, on, fire, ask, setPref } from './store.js';
import { mdBlocks, inlineHtml, hash, debounce } from './util.js';
import { ed } from './edref.js';
import { Btn, Icon } from './ui.jsx';

const PAGE_W = 680;
// how many paragraphs of a scene carry pen marks (0 when none)
export function useInk(id) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!id) { setN(0); return; }
    const load = () => db.get('ink', S.p.id + '/' + id).then(r => setN(r ? (r.paras || []).filter(e => e.strokes.length).length : 0)).catch(() => {});
    load();
    const a = on('ink', load), b = on('ink-external', load);
    return () => { a(); b(); };
  }, [id]);
  return n;
}
const r1 = v => Math.round(v * 10) / 10;
const TOOLS = [
  { id: 'red', kind: 'pen', c: '#d6453d', w: 2.2, o: 1, title: 'Red pen' },
  { id: 'blue', kind: 'pen', c: '#2f6fde', w: 2.2, o: 1, title: 'Blue pen' },
  { id: 'green', kind: 'pen', c: '#1f9a61', w: 2.2, o: 1, title: 'Green pen' },
  { id: 'hl', kind: 'pen', c: '#f5c518', w: 16, o: 0.38, title: 'Highlighter' },
  { id: 'erase', kind: 'erase', title: 'Eraser (or hold the S Pen button)' },
];

export function pathOf(p) {
  if (p.length < 4) return `M${p[0]} ${p[1]}l0.1 0`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${r1((p[i] + p[i + 2]) / 2)} ${r1((p[i + 1] + p[i + 3]) / 2)}`;
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

// Match stored ink to today's paragraphs: identical text first, then a paragraph that still
// starts or ends the same way (it was edited, split or merged), then by position.
const sig = t => [t.slice(0, 24), t.slice(-24)];
export function align(paras, H, texts) {
  const res = H.map(() => []);
  if (!H.length) return res;
  const matched = [], pending = [];
  const nearest = (e, test) => {
    let best = -1, bd = 1e9;
    for (let j = 0; j < H.length; j++) if (test(j) && Math.abs(j - e.i) < bd) { best = j; bd = Math.abs(j - e.i); }
    return best;
  };
  for (const e of paras) {
    if (!e.strokes.length) continue;
    const j = nearest(e, k => H[k] === e.h);
    if (j >= 0) { res[j].push(e); matched.push([e.i, j]); } else pending.push(e);
  }
  for (const e of pending) {
    let j = e.z ? nearest(e, k => texts[k].endsWith(e.z)) : -1;
    if (j < 0 && e.a) j = nearest(e, k => texts[k].startsWith(e.a));
    if (j < 0) {
      let shift = 0, bd = 1e9;
      for (const [oi, nj] of matched) if (Math.abs(oi - e.i) < bd) { bd = Math.abs(oi - e.i); shift = nj - oi; }
      j = Math.max(0, Math.min(H.length - 1, e.i + shift));
    }
    res[j].push(e);
  }
  return res;
}

export function MarkupView({ id, split }) {
  const [, setVer] = useState(0);
  const [tool, setTool] = useState('red');
  const [scale, setScale] = useState(1);
  const [pageH, setPageH] = useState(0);
  const ink = useRef({ mod: 0, paras: [] });
  const undo = useRef([]);
  const scroller = useRef(), page = useRef();
  const cur = useRef(null), lastType = useRef('');
  const key = S.p.id + '/' + id;
  const bump = () => setVer(v => v + 1);

  const load = () => db.get('ink', key).then(r => { ink.current = r ? { mod: r.mod, paras: r.paras || [] } : { mod: 0, paras: [] }; undo.current = []; bump(); });
  useEffect(() => { load(); return on('ink-external', x => { if (x === id) load(); }); }, [id]);
  const save = useRef(debounce(() => {
    const k = ink.current;
    db.put('ink', { k: key, pid: S.p.id, nid: id, mod: k.mod, paras: k.paras.filter(e => e.strokes.length) }).then(() => fire('ink'));
  }, 700)).current;
  // saved on leaving, and at once when Blot goes to the background
  useEffect(() => { const off = on('hide', save.flush); return () => { off(); save.flush(); }; }, []);

  const text = S.texts[id] ?? '';
  const blocks = mdBlocks(text);
  const H = blocks.map(b => hash(b.text));
  const texts = blocks.map(b => b.text);
  const assign = align(ink.current.paras, H, texts);
  const anchor = (e, j) => { e.h = H[j]; e.i = j; [e.a, e.z] = sig(texts[j]); };
  const commit = () => {
    assign.forEach((list, j) => list.forEach(e => anchor(e, j)));
    ink.current.mod = Date.now();
    save();
    bump();
  };
  // keep anchors fresh as the text changes, so later edits cannot strand the ink
  useEffect(() => {
    let moved = false;
    assign.forEach((list, j) => list.forEach(e => { if (e.h !== H[j] || e.i !== j) { anchor(e, j); moved = true; } }));
    if (moved) { ink.current.mod = Date.now(); save(); }
  }, [text]);

  // fit the fixed-width page to the pane
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      if (!scroller.current || !page.current) return;
      setScale(Math.min(1.5, (scroller.current.clientWidth - 12) / PAGE_W));
      setPageH(page.current.offsetHeight);
    });
    ro.observe(scroller.current);
    ro.observe(page.current);
    return () => ro.disconnect();
  }, []);

  // the pen draws and a finger scrolls: stop the browser from panning only for pen strokes
  useEffect(() => {
    const el = scroller.current;
    const pd = e => { lastType.current = e.pointerType; };
    const ts = e => { if ((lastType.current === 'pen' || S.prefs.inkFinger) && !e.target.closest('.mk-done')) e.preventDefault(); };
    el.addEventListener('pointerdown', pd, true);
    el.addEventListener('touchstart', ts, { passive: false });
    return () => { el.removeEventListener('pointerdown', pd, true); el.removeEventListener('touchstart', ts); };
  }, []);

  const paraAt = (x, y) => {
    const hit = document.elementFromPoint(x, y)?.closest('.mk-p');
    if (hit && page.current.contains(hit)) return hit;
    let best = null, bd = 1e9;
    for (const el of page.current.querySelectorAll('.mk-p')) {
      const r = el.getBoundingClientRect(), d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < bd) { bd = d; best = el; }
    }
    return best;
  };
  const eraseAt = (x, y) => {
    let hit = false;
    for (const el of page.current.querySelectorAll('.mk-p.has-ink')) {
      const r = el.getBoundingClientRect();
      if (y < r.top - 300 || y > r.bottom + 300) continue;
      const sc = r.width / el.offsetWidth, lx = (x - r.left) / sc, ly = (y - r.top) / sc;
      for (const e of assign[+el.dataset.i] || []) {
        for (let k = e.strokes.length - 1; k >= 0; k--) {
          const p = e.strokes[k].pts, rad = 9 + e.strokes[k].w / 2;
          for (let q = 0; q < p.length; q += 2) {
            if (Math.abs(p[q] - lx) < rad && Math.abs(p[q + 1] - ly) < rad) { undo.current.push({ e, s: e.strokes[k], del: true }); e.strokes.splice(k, 1); hit = true; break; }
          }
        }
      }
    }
    if (hit) bump();
    return hit;
  };
  const jump = i => { if (split && ed.api && blocks[i]) ed.api.goto(blocks[i].from, blocks[i].from, false); };

  const down = e => {
    const pen = e.pointerType === 'pen', mouse = e.pointerType === 'mouse';
    if (!(pen || mouse || S.prefs.inkFinger) || (mouse && e.button !== 0) || e.target.closest('.mk-done')) return;
    const el = paraAt(e.clientX, e.clientY);
    if (!el) return;
    const t = TOOLS.find(x => x.id === tool);
    const erase = t.kind === 'erase' || (pen && (e.button === 5 || (e.buttons & 34) !== 0));
    e.preventDefault();
    try { page.current.setPointerCapture(e.pointerId); } catch {}
    const r = el.getBoundingClientRect(), sc = r.width / el.offsetWidth;
    const c = { el, i: +el.dataset.i, r, sc, erase, t, pts: [r1((e.clientX - r.left) / sc), r1((e.clientY - r.top) / sc)], sx: e.clientX, sy: e.clientY, far: 0, at: Date.now(), path: null, changed: false };
    if (erase) c.changed = eraseAt(e.clientX, e.clientY);
    else {
      c.path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      c.path.setAttribute('stroke', t.c);
      c.path.setAttribute('stroke-width', t.w);
      c.path.setAttribute('opacity', t.o);
      el.querySelector('svg').appendChild(c.path);
    }
    cur.current = c;
  };
  const move = e => {
    const c = cur.current;
    if (!c) return;
    const list = e.getCoalescedEvents?.() || [];
    for (const ev of list.length ? list : [e]) {
      if (c.erase) { if (eraseAt(ev.clientX, ev.clientY)) c.changed = true; continue; }
      const x = r1((ev.clientX - c.r.left) / c.sc), y = r1((ev.clientY - c.r.top) / c.sc), n = c.pts.length;
      if (Math.hypot(x - c.pts[n - 2], y - c.pts[n - 1]) >= 1.2) c.pts.push(x, y);
    }
    c.far = Math.max(c.far, Math.hypot(e.clientX - c.sx, e.clientY - c.sy));
    if (c.path) c.path.setAttribute('d', pathOf(c.pts));
  };
  const up = () => {
    const c = cur.current;
    if (!c) return;
    cur.current = null;
    c.path?.remove();
    if (c.erase) { if (c.changed) commit(); return; }
    if (c.far < 4 && Date.now() - c.at < 400) return jump(c.i);
    let entry = assign[c.i][0];
    if (!entry) { entry = { h: H[c.i], i: c.i, strokes: [] }; anchor(entry, c.i); ink.current.paras.push(entry); assign[c.i].push(entry); }
    const s = { c: c.t.c, w: c.t.w, o: c.t.o, pts: c.pts };
    entry.strokes.push(s);
    undo.current.push({ e: entry, s });
    commit();
  };
  const undoLast = () => {
    const u = undo.current.pop();
    if (!u) return;
    if (u.del) { if (!ink.current.paras.includes(u.e)) ink.current.paras.push(u.e); u.e.strokes.push(u.s); }
    else u.e.strokes = u.e.strokes.filter(x => x !== u.s);
    commit();
  };
  const clearPara = i => { for (const e of assign[i]) { e.strokes.forEach(s => undo.current.push({ e, s, del: true })); e.strokes = []; } commit(); };
  const clearAll = async () => {
    if (!(await ask({ title: 'Clear all ink on this scene?', ok: 'Clear ink', danger: true }))) return;
    ink.current.paras = [];
    undo.current = [];
    commit();
  };
  const any = ink.current.paras.some(e => e.strokes.length);

  return (
    <div class={`mk ${split ? 'split' : ''}`}>
      <div class="mk-tools" role="toolbar" aria-label="Markup tools">
        {TOOLS.map(t => (
          <button key={t.id} class={`mk-tool ${tool === t.id ? 'on' : ''}`} title={t.title} aria-label={t.title} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
            {t.kind === 'erase' ? <Icon n="eraser" /> : <i style={`background:${t.c};${t.id === 'hl' ? 'border-radius:3px;height:10px' : ''}`} />}
          </button>
        ))}
        <i class="sep" />
        <Btn icon="undo" title="Undo last stroke" onClick={undoLast} />
        <Btn icon="trash" title="Clear all ink on this scene" onClick={clearAll} disabled={!any} />
        <span class="spacer" />
        <label class="chk tight" title="Turn on to draw with a finger or when no pen is detected. Scroll with the scrollbar while it is on.">
          <input type="checkbox" checked={S.prefs.inkFinger} onChange={e => setPref('inkFinger', e.target.checked)} /><span>Draw with finger</span>
        </label>
      </div>
      <div class={`mk-scroll ${S.prefs.inkFinger ? 'finger' : ''}`} ref={scroller}>
        <div class="mk-fit" style={`width:${PAGE_W * scale}px;height:${pageH * scale}px`}>
          <div class="mk-page" ref={page} style={`width:${PAGE_W}px;transform:scale(${scale})`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {!blocks.length && <p class="muted">This scene is empty. Write something first, then come back to mark it up.</p>}
            {blocks.map((b, i) => {
              const strokes = assign[i].flatMap(e => e.strokes);
              return (
                <div class={`mk-p t-${b.type} ${strokes.length ? 'has-ink' : ''}`} data-i={i} key={i} onClick={e => { if (e.pointerType !== 'pen' && !S.prefs.inkFinger) jump(i); }}>
                  <div class="mk-text" dangerouslySetInnerHTML={{ __html: b.type === 'break' ? '* * *' : inlineHtml(b.text, true) }} />
                  <svg class="mk-ink" aria-hidden="true">{strokes.map((s, k) => <path key={k} d={pathOf(s.pts)} stroke={s.c} stroke-width={s.w} opacity={s.o} />)}</svg>
                  {strokes.length > 0 && <button class="mk-done" title="Fixed: clear the ink on this paragraph" aria-label="Clear ink on this paragraph" onClick={e => { e.stopPropagation(); clearPara(i); }}><Icon n="check" s={14} /></button>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
