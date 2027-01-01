// Manuscript view: a folder (or the whole book) as one scrolling document, edited in place.
// When the manuscript follows the outline, acts divide it and chapters you have planned but not
// written wait in their place with their plan, ready to start.
import { useEffect, useRef, useState } from 'preact/hooks';
import { S, N, on, emit, select, setText, docsUnder, wcOf, rootOf, openDialog, toast, chaptersIn, chapterName, isPartFolder, hasParts, isChapter } from './store.js';
import { Icon, openMenu } from './ui.jsx';
import { fmtNum, mdBlocks, inlineHtml, escapeHtml, findMarks } from './util.js';
import { makeEditor } from './editor.js';
import { ed, openNote, newNote, markExtra, sceneApi } from './edref.js';
import { debounce } from './util.js';
import { wikiEntries, createEntry, acts, actColor, rowColor, written, subtreeEnd, startWriting, isChapterNode } from './story.js';

// rendered scenes are cached by their text, so typing in one scene never re-renders the rest
const htmlCache = new Map();
function sceneHtml(id) {
  const text = S.texts[id] || '';
  const c = htmlCache.get(id);
  if (c && c.text === text) return c.html;
  const html = mdBlocks(text).map(b => {
    const tag = b.type === 'h' ? 'h3' : b.type === 'quote' ? 'blockquote' : 'p';
    return `<${tag} data-from="${b.from}"${b.type === 'break' ? ' class="ms-break"' : ''}>${b.type === 'break' ? '* * *' : inlineHtml(b.text, true)}</${tag}>`;
  }).join('');
  htmlCache.set(id, { text, html });
  return html;
}

// one editor, moved into whichever scene you tap
function useInline() {
  const box = useRef(null);
  const [active, setActive] = useState(null);
  const api = useRef(null);
  useEffect(() => {
    const holder = document.createElement('div');
    const marks = debounce(() => markExtra(a, a.id), 500);
    const a = makeEditor(holder, {
      onChange(text) { if (a.id) { setText(a.id, text); if (ed.id === a.id) ed.id = null; marks(); } },
      onNote: pos => openNote(pos, false, a, a.id),
      onNoteCmd: () => newNote(a, a.id),
      wikiOptions: () => wikiEntries().map(e => ({ label: e.title, detail: e.kind, aka: e.aliases })),
      createEntry: (name, kind) => createEntry(name, kind),
      onWiki: (name, r, isId, hover) => { S.ui.wcard = { [isId ? 'id' : 'name']: name, x: r.left, y: r.bottom, top: r.top, hover: !!hover }; emit(); },
    }, S.prefs);
    a.id = null;
    api.current = a;
    // a sync, a tool or another editor changed the open scene: show that, so typing here never writes over it
    const follow = x => { if (x === a.id && a.text() !== (S.texts[x] ?? '')) { a.setText(S.texts[x] ?? ''); marks(); } };
    const off = on('text-external', follow), off1 = on('text', follow);
    return () => { off(); off1(); a.destroy(); api.current = null; };
  }, []);
  const open = (id, pos) => {
    const a = api.current;
    if (!a) return;
    if (a.id !== id) { a.id = id; a.open(id, S.texts[id] ?? ''); markExtra(a, id); }
    setActive(id);
    requestAnimationFrame(() => {
      const slot = box.current && box.current.querySelector(`.ms-slot[data-sid="${id}"]`);
      if (!slot) return;
      if (a.view.dom.parentNode !== slot) slot.appendChild(a.view.dom);
      a.view.requestMeasure();
      if (pos != null) a.goto(Math.min(pos, a.text().length), Math.min(pos, a.text().length), false);
      a.focus();
    });
  };
  const close = () => setActive(null);
  return { box, active, open, close, api };
}

function Scene({ id, inline, showTitle }) {
  const n = N(id);
  const on = inline.active === id;
  const tap = e => {
    if (on || e.target.closest('button, a')) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && e.currentTarget.contains(sel.anchorNode)) return; // let people select text to copy
    const p = e.target.closest('[data-from]');
    // a note's pencil opens the note where it is, without turning the scene into an editor (which would move the page)
    const chip = e.target.closest('.r-note');
    if (chip && p) {
      const k = [...p.querySelectorAll('.r-note')].indexOf(chip), a = sceneApi(id);
      const m = findMarks(a.text()).filter(x => x.note !== null && x.noteFrom >= +p.dataset.from).sort((x, y) => x.noteFrom - y.noteFrom)[k];
      if (m) { openNote(m.noteFrom, false, a, id, chip.getBoundingClientRect()); return; }
    }
    inline.open(id, p ? +p.dataset.from : (S.texts[id] || '').length);
  };
  return (
    <article class={`ms-scene ${on ? 'on' : ''}`} data-scene={id}>
      {showTitle && <button class="ms-scene-t" onClick={() => select(id)} title="Open this scene on its own">{n.title}<span>{fmtNum(n.wc || 0)}</span></button>}
      {on ? <div class="ms-slot" data-sid={id} />
        : <div class="ms-text" onClick={tap} dangerouslySetInnerHTML={{ __html: sceneHtml(id) || `<p class="muted">${rootOf(id) === 'manuscript' ? 'Empty scene. Tap to write.' : 'Nothing written yet. Tap to write.'}</p>` }} />}
    </article>
  );
}

function Chapter({ id, row, inline, num }) {
  const n = N(id);
  const scenes = n.type === 'doc' ? [id] : docsUnder(id);
  return (
    <section class="ms-ch" data-nav={id} style={row ? `--pc:${rowColor(row)}` : ''}>
      <header class="ms-ch-head">
        <button class="ms-ch-t" onClick={() => select(id)}>{num && !/^(\d+|chapter\b.*)$/i.test(n.title.trim()) ? <small>Chapter {num}</small> : null}{chapterName(id)}</button>
        <span class="muted small">{fmtNum(wcOf(id))} words</span>
      </header>
      {row && row.text && <p class="ms-plan" title="The plan for this chapter, from the outline">{row.text}</p>}
      {scenes.map((s, i) => (
        <div key={s}>
          {i > 0 && <p class="ms-sep" aria-hidden="true">* * *</p>}
          <Scene id={s} inline={inline} showTitle={scenes.length > 1} />
        </div>
      ))}
      {!scenes.length && <p class="muted">No scenes in this chapter yet.</p>}
    </section>
  );
}

// a chapter in the outline that has not been written yet
function Planned({ row, inline, num }) {
  const rows = S.p.rows, i = rows.indexOf(row);
  const beats = rows.slice(i + 1, subtreeEnd(i)).filter(r => r.level === 3);
  const start = () => {
    const sc = startWriting(row.id);
    if (!sc) return;
    setTimeout(() => inline.open(sc, 0), 30);
  };
  return (
    <section class="ms-ch planned" data-nav={row.id} style={`--pc:${rowColor(row)}`}>
      <header class="ms-ch-head"><span class="ms-ch-t">{num ? <small>Chapter {num}</small> : null}<em>Not written yet</em></span></header>
      <p class="ms-plan">{row.text || 'No plan written for this chapter yet.'}</p>
      {row.notes && <p class="ms-notes">{row.notes}</p>}
      {beats.length > 0 && <ul class="ms-beats">{beats.map(b => <li key={b.id}>{b.text || 'Untitled beat'}</li>)}</ul>}
      <p class="btn-row"><button class="btn primary" onClick={start}><Icon n="type" /><span>Start writing</span></button>
        <button class="btn" onClick={() => { S.ui.olview = 'outline'; S.ui.focusRow = { id: row.id }; openDialog('outline'); }}><Icon n="doc" /><span>Plan it in the outline</span></button></p>
    </section>
  );
}

// what is on the page, for the "Jump to" button in the top bar
const places = { list: [], box: null };
export function jumpMenu(e) {
  const box = places.box?.current;
  if (!box) return;
  const at = id => box.querySelector(`[data-nav="${id}"], [data-scene="${id}"]`), top = box.getBoundingClientRect().top + 60;
  // one chapter: its scenes; more: the chapters (and arcs)
  const list = places.list.filter(x => at(x.id)), here = list.filter(x => at(x.id).getBoundingClientRect().top <= top).pop() || list[0];
  openMenu(e, [{ head: 'Jump to' }, ...list.map(x => ({ label: x.label, dot: x.color, on: x === here, fn: () => at(x.id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }))]);
}

export function ManuscriptView({ id }) {
  const inline = useInline();
  const p = S.p, n = N(id);
  const followed = id === 'manuscript' && p.followOutline && p.rows.length > 0 && !hasParts();
  const planning = p.followOutline && p.rows.length > 0;
  // close the editor when you tap outside any scene
  useEffect(() => {
    const el = inline.box.current;
    if (!el) return;
    const down = e => { if (inline.active && !e.target.closest('.ms-scene.on, .cm-tooltip, .wiki-tip')) inline.close(); };
    el.addEventListener('pointerdown', down);
    return () => el.removeEventListener('pointerdown', down);
  });
  const nav = [];
  const body = [];
  if (followed) {
    let num = 0, act = null;
    for (const r of p.rows) {
      if (r.level === 1) {
        act = r;
        nav.push({ id: r.id, label: r.text || 'Untitled arc', act: true, color: actColor(r) });
        body.push(<div key={r.id} class="ms-act" data-nav={r.id} style={`--pc:${actColor(r)}`}><h2>{r.text || 'Untitled arc'}</h2>{r.notes && <p>{r.notes}</p>}</div>);
      } else if (r.level === 2) {
        num++;
        if (written(r) && N(r.link).parent === 'manuscript') {
          nav.push({ id: r.link, label: N(r.link).title, color: rowColor(r) });
          body.push(<Chapter key={r.link} id={r.link} row={r} inline={inline} num={num} />);
        } else {
          nav.push({ id: r.id, label: r.text ? r.text.slice(0, 40) : 'Planned chapter', planned: true, color: rowColor(r) });
          body.push(<Planned key={r.id} row={r} inline={inline} num={num} />);
        }
      }
    }
  } else if (n.type === 'folder') {
    // parts (arcs, sections) become headings; chapters are numbered through the whole book
    const order = chaptersIn(), numOf = c => order.indexOf(c) + 1;
    // planned chapters from the outline wait after the chapter they follow
    const after = new Map(), lead = [];
    if (planning) {
      let prev = null;
      for (const r of p.rows) {
        if (r.level !== 2) continue;
        if (written(r) && isChapter(r.link)) prev = r.link;
        else if (prev) { if (!after.has(prev)) after.set(prev, []); after.get(prev).push(r); }
        else lead.push(r);
      }
    }
    const planned = c => (after.get(c) || []).forEach(r => { nav.push({ id: r.id, label: r.text ? r.text.slice(0, 40) : 'Planned chapter', planned: true }); body.push(<Planned key={r.id} row={r} inline={inline} />); });
    if (id === 'manuscript') lead.forEach(r => { nav.push({ id: r.id, label: r.text ? r.text.slice(0, 40) : 'Planned chapter', planned: true }); body.push(<Planned key={r.id} row={r} inline={inline} />); });
    const walk = (fid, depth) => {
      for (const c of N(fid).children.map(N).filter(c => c && (c.type === 'doc' || c.type === 'folder'))) {
        if (isPartFolder(c.id)) {
          nav.push({ id: c.id, label: c.title, act: true });
          body.push(<div key={c.id} class={`ms-part d${Math.min(depth, 3)}`} data-nav={c.id}><h2>{c.title}</h2></div>);
          walk(c.id, depth + 1);
        } else if (c.type === 'folder') {
          nav.push({ id: c.id, label: chapterName(c.id) });
          body.push(<Chapter key={c.id} id={c.id} inline={inline} num={rootOf(fid) === 'manuscript' ? numOf(c.id) : 0} />);
          planned(c.id);
        } else {
          nav.push({ id: c.id, label: c.title });
          body.push(<section key={c.id} class="ms-ch loose" data-nav={c.id}><Scene id={c.id} inline={inline} showTitle /></section>);
          planned(c.id);
        }
      }
    };
    walk(id, 1);
  }
  places.list = nav; places.box = inline.box;
  const planned = nav.filter(x => x.planned).length;
  return (
    <div class="ms" ref={inline.box}>
      <div class="ms-col">
        <header class="ms-top">
          <h1>{id === 'manuscript' ? p.name : n.title}</h1>
          <p class="muted">{fmtNum(wcOf(id))} words{planned ? `, ${planned} planned chapter${planned > 1 ? 's' : ''} not written yet` : ''}. Tap any paragraph to write there.{id === 'manuscript' && !p.followOutline ? ' Turn on “The manuscript follows the outline” in the Outline to see planned chapters here.' : ''}</p>
        </header>
        {body}
        {!body.length && <p class="muted">Nothing here yet.</p>}
      </div>
    </div>
  );
}
