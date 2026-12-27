// Read: the book as pages, like an e-book. No editing. Turn the page by tapping the right or left side, swiping, or
// with the arrow keys, Page Up/Down, Space, or volume keys where the device passes them to the browser. Made for
// e-ink too: no animation, plain black on white if you like, and big tap areas.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, N, emit, setPref, chaptersIn, chapterName, chapterOf, docsUnder, select } from './store.js';
import { Icon, Btn } from './ui.jsx';
import { toHtml } from './io.js';
import { escapeHtml } from './util.js';

const chaptersToRead = () => chaptersIn().filter(id => N(id) && N(id).include !== false);
const scenesOf = ch => (N(ch).type === 'doc' ? [ch] : docsUnder(ch)).filter(id => N(id) && N(id).include !== false && !N(id).alt);
function chapterHtml(ch) {
  const scenes = scenesOf(ch).map(id => ({ title: N(id).title, text: S.texts[id] || '' }));
  return `<h1 class="rd-ch">${escapeHtml(chapterName(ch))}</h1>` + toHtml([{ title: chapterName(ch), scenes }], { heading: 'none', sep: '*   *   *' }, true);
}

export function openReader(fromId = S.sel) {
  const chs = chaptersToRead();
  if (!chs.length) return;
  const ch = fromId ? chapterOf(fromId) || fromId : null;
  const saved = S.prefs.readAt;
  const start = chs.includes(ch) ? ch : saved && chs.includes(saved.ch) ? saved.ch : chs[0];
  // reopening the chapter you were reading goes back to the same page
  S.ui.read = { ch: start, page: saved && saved.ch === start ? saved.f ?? 0 : 0 };
  emit();
}

export function Reader() {
  const r = S.ui.read;
  const chs = chaptersToRead();
  const [ch, setCh] = useState(r.ch);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [bar, setBar] = useState(true);
  const [toc, setToc] = useState(false);
  const want = useRef(r.page ?? 0); // a fraction (0..1) to land on once the chapter is laid out, or 'last'
  const box = useRef(), flow = useRef();
  const size = S.prefs.readSize || 20, ink = !!S.prefs.readInk;
  const ci = chs.indexOf(ch);
  const html = useMemo(() => chapterHtml(ch), [ch]);

  // lay out the chapter as columns the size of the screen; one column is one page
  const layout = () => {
    const b = box.current, f = flow.current;
    if (!b || !f) return;
    const W = b.clientWidth, H = b.clientHeight, G = 48;
    f.style.height = H + 'px';
    f.style.columnWidth = W + 'px';
    f.style.columnGap = G + 'px';
    const n = Math.max(1, Math.round((f.scrollWidth + G) / (W + G)));
    setPages(n);
    let p = page;
    if (want.current === 'last') p = n - 1;
    else if (typeof want.current === 'number') p = Math.round(want.current * (n - 1));
    want.current = null;
    p = Math.max(0, Math.min(n - 1, p));
    setPage(p);
    f.style.transform = `translateX(${-p * (W + G)}px)`;
  };
  useLayoutEffect(layout, [ch, size, ink]);
  useEffect(() => {
    const b = box.current, f = flow.current;
    if (b && f) f.style.transform = `translateX(${-page * (b.clientWidth + 48)}px)`;
    setPref('readAt', { ch, f: pages > 1 ? page / (pages - 1) : 0 });
  }, [page, pages, ch]);
  useEffect(() => {
    let t;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { want.current = pages > 1 ? page / (pages - 1) : 0; layout(); }, 120); });
    if (box.current) ro.observe(box.current);
    // pictures change the layout once they have loaded
    const imgs = [...(flow.current?.querySelectorAll('img') || [])];
    for (const im of imgs) if (!im.complete) im.addEventListener('load', () => { want.current = pages > 1 ? page / (pages - 1) : 0; layout(); }, { once: true });
    return () => { ro.disconnect(); clearTimeout(t); };
  });

  const next = () => {
    if (page < pages - 1) return setPage(page + 1);
    if (ci >= 0 && ci < chs.length - 1) { want.current = 0; setPage(0); setCh(chs[ci + 1]); }
  };
  const prev = () => {
    if (page > 0) return setPage(page - 1);
    if (ci > 0) { want.current = 'last'; setCh(chs[ci - 1]); }
  };
  const close = () => { S.ui.read = null; emit(); };
  const nav = useRef({});
  nav.current = { next, prev, close };
  useEffect(() => {
    const key = e => {
      if (e.target.closest?.('input, select, textarea')) return;
      const k = e.key;
      const fwd = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'AudioVolumeDown', 'VolumeDown', 'j', 'n'].includes(k);
      const back = ['ArrowLeft', 'ArrowUp', 'PageUp', 'AudioVolumeUp', 'VolumeUp', 'k', 'p'].includes(k) || (k === ' ' && e.shiftKey);
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); nav.current.close(); return; }
      if (back) { e.preventDefault(); e.stopPropagation(); nav.current.prev(); }
      else if (fwd) { e.preventDefault(); e.stopPropagation(); nav.current.next(); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  // taps: left third back, right third on (two thirds on, for one hand), middle shows or hides the bar; swipes turn too
  const touch = useRef(null);
  const down = e => { touch.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const up = e => {
    const s = touch.current;
    touch.current = null;
    if (!s || e.target.closest('.rd-bar, .rd-toc, a')) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) next(); else prev(); return; }
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    const w = window.innerWidth;
    if (e.clientX < w / 3) prev();
    else if (e.clientX > w * 2 / 3) next();
    else setBar(b => !b);
  };
  const edit = () => { const first = scenesOf(ch)[0]; close(); if (first) select(first); };
  const done = Math.round(100 * (ci + (pages > 1 ? page / (pages - 1) : 1)) / Math.max(1, chs.length));
  return (
    <div class={`reader ${ink ? 'ink' : ''}`} style={`--rs:${size}px`} onPointerDown={down} onPointerUp={up} role="dialog" aria-label="Read">
      <div class="rd-page" ref={box}>
        <div class="rd-flow" ref={flow} key={ch} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      <div class="rd-foot" aria-live="polite">{chapterName(ch)} · page {page + 1} of {pages} · {done}% of the book</div>
      {bar && (
        <div class="rd-bar" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
          <Btn icon="x" title="Stop reading (Esc)" onClick={close} />
          <button class="btn" onClick={() => setToc(!toc)}><Icon n="list" /><span>Chapters</span></button>
          <span class="spacer" />
          <Btn icon="left" title="Previous page" onClick={prev} />
          <Btn icon="right" title="Next page" onClick={next} />
          <span class="spacer" />
          <button class="btn" title="Smaller text" onClick={() => setPref('readSize', Math.max(14, size - 2))}>A−</button>
          <button class="btn" title="Bigger text" onClick={() => setPref('readSize', Math.min(34, size + 2))}>A+</button>
          <button class={`btn ${ink ? 'on' : ''}`} title="Plain black on white, for e-ink screens" onClick={() => setPref('readInk', !ink)}>E-ink</button>
          <button class="btn" title="Go back to writing this chapter" onClick={edit}><Icon n="pen" /><span>Edit</span></button>
        </div>
      )}
      {toc && (
        <div class="rd-toc" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
          {chs.map(id => <button key={id} class={`btn ${id === ch ? 'on' : ''}`} onClick={() => { want.current = 0; setPage(0); setCh(id); setToc(false); }}>{chapterName(id)}</button>)}
        </div>
      )}
    </div>
  );
}
