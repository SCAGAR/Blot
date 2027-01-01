// The find bar (Ctrl+F): finds in the chapter you are in, or in the whole book. Replace waits behind a button.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, N, on, emit, ask, toast, addSnap, setText, docsUnder, chapterOf, isChapter } from './store.js';
import { Icon, Btn, Seg } from './ui.jsx';
import { findRx, matchesIn, swapIn, debounce } from './util.js';
import { ed, gotoDoc } from './edref.js';

// the half that was being used when the bar was opened: the right-hand scene is searched in its own half
const sidePane = () => S.view === 'side' && S.ui.half === 'side' && N(S.ui.side)?.type === 'doc' && S.ui.side !== S.sel;
const hereId = f => (f.side && S.view === 'side' && N(S.ui.side) ? S.ui.side : S.sel);
const apiOf = id => (ed.side?.id === id && S.view === 'side' ? ed.side : ed.id === id && S.sel === id && S.view !== 'markup' ? ed.api : null);

export function openFind() {
  const side = sidePane(), a = apiOf(side ? S.ui.side : S.sel), s = a?.sel();
  const words = s && !s.empty ? a.text().slice(s.from, s.to) : '';
  const was = S.ui.find;
  S.ui.find = { q: was?.q || S.ui.lastFind || '', scope: 'chapter', ...was, side, n: (was?.n || 0) + 1, ...(words && words.length < 100 && !words.includes('\n') ? { q: words } : {}) };
  emit();
}
export function closeFind() {
  const f = S.ui.find;
  if (!f) return;
  const id = hereId(f);
  S.ui.lastFind = f.q;
  S.ui.find = null;
  emit();
  apiOf(id)?.focus();
}
const within = (id, top) => { for (let x = id; x; x = N(x)?.parent) if (x === top) return true; return false; };
// the chapter (or the folder or page) the bar searches; it stays the same while you step through what was found in it
function placeOf(f) {
  const id = hereId(f);
  if (f.place && N(f.place) && within(id, f.place)) return f.place;
  return (f.place = N(id)?.type === 'folder' ? id : chapterOf(id) || id);
}

export function FindBar() {
  const f = S.ui.find;
  return f ? <Bar f={f} /> : null;
}
function Bar({ f }) {
  const box = useRef(), [w, setW] = useState(''), [ver, setVer] = useState(0), cur = useRef(null), from = useRef(null);
  const set = patch => { Object.assign(f, patch); emit(); };
  const place = placeOf(f), book = f.scope === 'book' || place === 'manuscript';
  const ids = () => (book ? docsUnder('manuscript') : N(place)?.type === 'folder' ? docsUnder(place) : [place]);
  const rx = useMemo(() => findRx(f.q, { matchCase: f.caps, whole: f.whole }), [f.q, f.caps, f.whole]);
  const scan = () => (rx ? ids().flatMap(id => matchesIn(S.texts[id] || '', rx).map(m => ({ id, ...m }))) : []);
  const all = useMemo(scan, [rx, book, place, ver]);
  useEffect(() => { const again = debounce(() => setVer(v => v + 1), 150), offs = ['text', 'text-external', 'struct', 'project-open'].map(e => on(e, again)); return () => { offs.forEach(o => o()); again.cancel?.(); }; }, []);
  useLayoutEffect(() => { box.current.focus(); box.current.select(); cur.current = null; from.current = apiOf(hereId(f))?.sel().from ?? 0; }, [f.n]);
  // colour what was found in the open text
  const paint = () => { for (const a of [ed.api, ed.side]) { const id = a === ed.side ? a?.id : ed.id, c = cur.current; a?.setFind?.(rx, c && c.id === id ? c : null); } };
  useEffect(paint);
  useEffect(() => () => { ed.api?.setFind?.(null); ed.side?.setFind?.(null); }, []);

  const inNote = m => [...(S.texts[m.id] || '').matchAll(/%%[^\n]*?%%/g)].some(x => x.index < m.from && x.index + x[0].length > m.to);
  const at = cur.current ? all.findIndex(m => m.id === cur.current.id && m.from === cur.current.from) : -1;
  const show = (m, focus = false) => {
    cur.current = { id: m.id, from: m.from, to: m.to };
    if (f.side && S.view === 'side' && m.id !== S.sel) {
      if (ed.side?.id === m.id) ed.side.goto(m.from, m.to, focus);
      else { ed.sidePending = { id: m.id, from: m.from, to: m.to, focus }; S.ui.side = m.id; }
      emit();
    } else gotoDoc(m.id, m.from, m.to, focus);
    setVer(v => v + 1);
  };
  // from where you are: the last one shown, or the cursor if you have moved it since
  const step = (dir, start) => {
    const list = scan();
    if (!list.length) return;
    const order = new Map(ids().map((id, i) => [id, i])), here = hereId(f), s = apiOf(here)?.sel(), c = cur.current;
    const moving = ed.pending || ed.sidePending, same = c && (moving || c.id !== here || !s || (s.from === c.from && s.to === c.to));
    const p = start || (same ? c : { id: here, from: s ? s.from : 0, to: s ? s.to : 0 });
    const o = order.has(p.id) ? order.get(p.id) : -1;
    const m = dir > 0 ? list.find(x => order.get(x.id) > o || (order.get(x.id) === o && x.from >= p.to)) || list[0]
      : list.findLast(x => order.get(x.id) < o || (order.get(x.id) === o && x.to <= p.from)) || list[list.length - 1];
    show(m);
  };
  f.step = step; // F3 and Ctrl+G from the text
  // while you type, the page goes to the first match after the cursor, as long as it is in the scene you have open
  const typed = useRef();
  typed.current = () => {
    cur.current = null;
    const here = hereId(f), list = matchesIn(S.texts[here] || '', rx), a = apiOf(here);
    if (!a || !list.length || !ids().includes(here)) { setVer(v => v + 1); return; }
    show({ id: here, ...(list.find(m => m.from >= (from.current ?? 0)) || list[0]) });
  };
  const first = useRef(true);
  useLayoutEffect(() => { if (first.current) { first.current = false; if (!f.q) return; } typed.current(); }, [f.q, f.caps, f.whole]);

  const replaceOne = () => {
    const list = scan(), c = cur.current, m = c && list.find(x => x.id === c.id && x.from === c.from), a = m && apiOf(m.id);
    if (!a) return step(1);
    const old = a.text(), text = swapIn(old, [m], w);
    let i = 0, j = old.length, k = text.length; // put in as one small change, so Ctrl+Z takes it back
    while (i < j && i < k && old[i] === text[i]) i++;
    while (j > i && k > i && old[j - 1] === text[k - 1]) { j--; k--; }
    a.replace(i, j, text.slice(i, k));
    const end = m.from + w.length;
    cur.current = null;
    step(1, { id: m.id, from: end, to: end });
  };
  const replaceAll = async () => {
    const list = scan(), docs = [...new Set(list.map(m => m.id))], n = list.length, q = f.q;
    if (!n) return;
    const times = `${n} match${n > 1 ? 'es' : ''}`, scenes = `${docs.length} scene${docs.length > 1 ? 's' : ''}`;
    if (book && !(await ask({ title: `Replace ${times} in ${scenes}?`, body: `“${q}” becomes ${w ? `“${w}”` : 'nothing (it is taken out)'} in the whole book. Each scene is saved to its History first.`, ok: 'Replace all' }))) return;
    const done = [];
    for (const id of docs) {
      const old = S.texts[id] || '', text = swapIn(old, matchesIn(old, rx), w);
      await addSnap(id, old, 'Before replace all');
      if ((S.texts[id] || '') !== old) continue; // changed meanwhile (a sync): leave it
      setText(id, text, 'tool');
      done.push([id, old, text]);
    }
    cur.current = null;
    setVer(v => v + 1);
    toast(`Replaced ${times} in ${scenes}.`, { ms: 12000, action: { label: 'Undo', fn: () => {
      let kept = 0;
      for (const [id, old, text] of done) { if (N(id) && S.texts[id] === text) setText(id, old, 'tool'); else kept++; }
      toast(kept ? `Put back, except ${kept} scene${kept > 1 ? 's' : ''} changed since. The earlier version is in History.` : 'Put back as it was.');
    } } });
  };
  const key = e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } };
  const n = N(place), groups = [];
  if (book && f.q) for (const m of all) { const g = groups[groups.length - 1]; if (g?.id === m.id) g.n++; else groups.push({ id: m.id, n: 1, m }); }
  const snip = m => { const t = S.texts[m.id] || '', a = Math.max(0, m.from - 30); return <>{a ? '…' : ''}{t.slice(a, m.from).replace(/\n/g, ' ')}<b>{t.slice(m.from, m.to)}</b>{t.slice(m.to, m.to + 50).replace(/\n/g, ' ')}</>; };
  return (
    <div class="find-bar" role="search" aria-label="Find" onKeyDown={esc}>
      <div class="find-row">
        <input ref={box} class="field" type="text" enterkeyhint="search" autocapitalize="off" autocomplete="off" spellcheck={false} value={f.q} placeholder={book ? 'Find in the whole book' : 'Find'} aria-label="Find" onInput={e => set({ q: e.target.value })} onKeyDown={key} />
        <span class="find-n" aria-live="polite">{!f.q ? '' : !all.length ? 'No matches' : at >= 0 ? `${at + 1} of ${all.length}${inNote(all[at]) ? ', in a note' : ''}` : `${all.length} match${all.length > 1 ? 'es' : ''}`}</span>
        <Btn icon="up" title="Previous match (Shift+Enter)" disabled={!all.length} onClick={() => step(-1)} />
        <Btn icon="down" title="Next match (Enter)" disabled={!all.length} onClick={() => step(1)} />
        <Btn icon="x" title="Close (Esc)" onClick={closeFind} />
      </div>
      <div class="find-row">
        {place !== 'manuscript' && <Seg value={book ? 'book' : 'chapter'} onChange={v => set({ scope: v })} label="Where to look" options={[{ v: 'chapter', label: isChapter(place) ? 'This chapter' : n?.type === 'folder' ? 'This folder' : 'This page' }, { v: 'book', label: 'Whole book' }]} />}
        <button class={`btn ${f.caps ? 'on' : ''}`} aria-pressed={!!f.caps} title="Match capitals" aria-label="Match capitals" onClick={() => set({ caps: !f.caps })}>Aa</button>
        <button class={`btn ${f.whole ? 'on' : ''}`} aria-pressed={!!f.whole} title="Whole words only" aria-label="Whole words only" onClick={() => set({ whole: !f.whole })}><span class="wide">Whole </span><span>word</span></button>
        <button class={`btn ${f.rep ? 'on' : ''}`} aria-expanded={!!f.rep} title="Show or hide replace" onClick={() => set({ rep: !f.rep })}><Icon n={f.rep ? 'down' : 'right'} s={14} /><span>Replace</span></button>
      </div>
      {f.rep && <div class="find-row">
        <input class="field" type="text" autocapitalize="off" autocomplete="off" value={w} placeholder="Replace with" aria-label="Replace with" onInput={e => setW(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); replaceOne(); } }} />
        <button class="btn" disabled={!all.length} onClick={replaceOne}>Replace</button>
        <button class="btn" disabled={!all.length} onClick={replaceAll}>Replace all</button>
      </div>}
      {groups.length > 0 && <div class="p-list find-list">
        {groups.slice(0, 200).map(g => <button key={g.id} class={cur.current?.id === g.id ? 'on' : ''} onClick={() => show(g.m)}><b>{chapterOf(g.id) && chapterOf(g.id) !== g.id ? `${N(chapterOf(g.id)).title} › ` : ''}{N(g.id)?.title} ({g.n})</b><span>{snip(g.m)}</span></button>)}
      </div>}
    </div>
  );
}
