// Outline board, story wiki, chapter read-through, project-wide replace, version compare.
import { PlanLines } from './plan.jsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { S, N, emit, ask, toast, closeDialog, openDialog, setPref, setMeta, select, touch, wcOf, docsUnder, rootOf, chapterOf, statusIndex, chapterStatus, trashNode, imageOf, setImage, dockPop } from './store.js';
import { Icon, Btn, Seg, Dialog, Field, Check, beginDrag, openMenu, LiveInput } from './ui.jsx';
import { fmtNum, mdBlocks, inlineHtml, inlinePlain, escapeHtml, saveBlob, safeName, uid } from './util.js';
import { toDocx, toMarkdown, toText } from './io.js';
import { WIKI_RX } from './editor.js';
import { ed, gotoDoc, runLens } from './edref.js';
import { KINDS, castOf, mentionsIn, wikiEntries, entriesIn, appearances, createEntry, diffText, findAll, replaceAll, findEntry, fieldsFor, linkedFrom, shrinkImage, kindsList, rolesList, setKinds, renameKind, setRoles, FIXED_KINDS } from './story.js';

// ---------- outline: see outline.jsx ----------
export { OutlineDialog } from './outline.jsx';

// ---------- wiki: an index of pages, each with a picture, quick facts and an article ----------
const initials = t => (t || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
function Avatar({ e, s = 44 }) {
  return imageOf(e.id)
    ? <span class="w-av" style={`width:${s}px;height:${s}px;background-image:url(${imageOf(e.id)})`} aria-hidden="true" />
    : <span class="w-av none" style={`width:${s}px;height:${s}px;font-size:${Math.round(s * 0.38)}px`} aria-hidden="true">{initials(e.title)}</span>;
}
// [[links]] inside an article become buttons that open the linked page
function wikiHtml(text) {
  let out = '', last = 0;
  for (const m of text.matchAll(WIKI_RX)) {
    out += inlineHtml(text.slice(last, m.index), true);
    const name = m[1].trim(), shown = (m[2] || m[1]).trim();
    out += `<a class="wl${findEntry(name) ? '' : ' missing'}" data-wname="${name.replace(/"/g, '&quot;')}">${escapeHtml(shown)}</a>`;
    last = m.index + m[0].length;
  }
  return out + inlineHtml(text.slice(last), true);
}
function Article({ id, onLink }) {
  const blocks = mdBlocks(S.texts[id] || '');
  if (!blocks.length) return <p class="muted">Nothing written about this yet.</p>;
  return (
    <div class="w-article" onClick={e => { const a = e.target.closest('a.wl'); if (a) { e.preventDefault(); onLink(a.dataset.wname); } }}>
      {blocks.map((b, i) => {
        const Tag = b.type === 'h' ? 'h3' : b.type === 'quote' ? 'blockquote' : 'p';
        return <Tag key={i} dangerouslySetInnerHTML={{ __html: b.type === 'break' ? '* * *' : wikiHtml(b.text) }} />;
      })}
    </div>
  );
}
async function pickPicture(n) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try { await setImage(n.id, await shrinkImage(f)); } catch (e) { toast(e.message); }
  };
  inp.click();
}
function Picture({ n, s = 120 }) {
  return (
    <button class="w-pic" style={`width:${s}px;height:${s}px`} title={imageOf(n.id) ? 'Change or remove the picture' : 'Add a picture'}
      onClick={e => imageOf(n.id) ? openMenu(e, [{ label: 'Change picture…', icon: 'image', fn: () => pickPicture(n) }, { label: 'Remove picture', icon: 'trash', danger: true, fn: () => setImage(n.id, '') }]) : pickPicture(n)}>
      {imageOf(n.id) ? <img src={imageOf(n.id)} alt="" /> : <span><Icon n="image" s={26} /><small>Add a picture</small></span>}
    </button>
  );
}
function setFact(n, k, v) { setMeta(n.id, { facts: { ...(n.facts || {}), [k]: v } }); }
function Facts({ n }) {
  const fields = fieldsFor(n.kind);
  const extra = Object.keys(n.facts || {}).filter(k => !fields.includes(k));
  const all = [...fields, ...extra];
  const addField = async () => {
    const k = await ask({ title: 'Add a quick fact', body: 'A label such as Eye colour or First seen.', input: true, ok: 'Add' });
    if (k && k.trim()) setFact(n, k.trim(), (n.facts || {})[k.trim()] || '');
  };
  const editFields = async () => {
    const v = await ask({ title: `Fields for every ${n.kind.toLowerCase()}`, body: 'Separate them with commas. Values already filled in are kept.', input: true, value: fields.join(', '), ok: 'Save fields' });
    if (v == null) return;
    S.p.settings.wikiFields = { ...(S.p.settings.wikiFields || {}), [n.kind]: v.split(',').map(x => x.trim()).filter(Boolean) };
    touch();
  };
  return (
    <div class="w-facts">
      {all.map(k => (
        <label key={k} class="w-fact">
          <span>{k}{extra.includes(k) && <button class="w-fx" title={`Remove ${k}`} aria-label={`Remove ${k}`} onClick={e => { e.preventDefault(); const f = { ...n.facts }; delete f[k]; setMeta(n.id, { facts: f }); }}>×</button>}</span>
          <LiveInput class="field" value={(n.facts || {})[k] || ''} placeholder="—" onCommit={v => setFact(n, k, v)} />
        </label>
      ))}
      <p class="w-facts-foot"><button class="btn link" onClick={addField}>+ Add a fact</button><button class="btn link" onClick={editFields}>Change the fields for every {n.kind.toLowerCase()}</button></p>
    </div>
  );
}
function NewEntry({ kind: k0, onDone, initial = '' }) {
  const box = useRef();
  const [name, setName] = useState(initial);
  const [kind, setKind] = useState(k0 || 'Character');
  useEffect(() => { if (k0) setKind(k0); }, [k0]);
  const add = () => {
    const nm = name.trim();
    if (!nm) { box.current?.focus(); return; }
    const had = findEntry(nm);
    if (had) { toast(`“${had.title}” is already in the wiki.`); onDone?.(had.id); return; }
    const id = createEntry(nm, kind);
    setName('');
    onDone?.(id);
  };
  return (
    <form class="wiki-add" onSubmit={e => { e.preventDefault(); add(); }}>
      <input ref={box} class="field" value={name} placeholder="New entry: a name, exactly as written in the story" aria-label="Name" onInput={e => setName(e.target.value)} />
      <KindSelect value={kind} onChange={setKind} />
      <button class="btn primary" type="submit"><Icon n="plus" /><span>Create page</span></button>
    </form>
  );
}
const goScene = (d, from, to) => { closeDialog(); S.ui.wcard = null; gotoDoc(d, from, to); };
function Appears({ id }) {
  const ap = appearances(id), lf = linkedFrom(id);
  return (<>
    <h4>Appears {ap.total} time{ap.total === 1 ? '' : 's'}{ap.chapters.length ? ` in ${ap.chapters.length} chapter${ap.chapters.length > 1 ? 's' : ''}` : ''}</h4>
    {!ap.total && <p class="muted small">Not found in the manuscript. Names match exactly as written, capitals included; add other names under “Also known as”.</p>}
    {ap.chapters.map(c => (
      <div key={c.id} class="ap">
        <b>{c.title}<span>{c.n}</span></b>
        {c.scenes.map(s => <button key={s.id} onClick={() => goScene(s.id, s.from, s.to)}>{s.title}<span>{s.n}</span></button>)}
      </div>))}
    {lf.length > 0 && <>
      <h4>Linked from</h4>
      <div class="w-links">{lf.map(x => <button key={x.id} class="chip" onClick={() => { const e = N(x.id); if (e.kind) { S.ui.wpage = x.id; emit(); } else goScene(x.id); }}>{N(x.id).kind ? <Avatar e={N(x.id)} s={18} /> : <Icon n="doc" s={13} />}{N(x.id).title}</button>)}</div>
    </>}
  </>);
}
function openLink(name) {
  const e = findEntry(name);
  if (e) { S.ui.wpage = e.id; emit(); }
  else toast(`There is no page called “${name}” yet.`, { action: { label: 'Create it', fn: () => { S.ui.wpage = createEntry(name, 'Character'); emit(); } } });
}
function WikiPage({ id }) {
  const n = N(id);
  if (!n || !n.kind) { S.ui.wpage = null; return null; }
  const back = () => { S.ui.wpage = null; emit(); };
  return (
    <div class="w-page">
      <div class="w-page-bar">
        <button class="btn" onClick={back}><Icon n="left" /><span>All entries</span></button>
        <span class="spacer" />
        <button class="btn" onClick={() => { closeDialog(); select(id); }} title="Write the article in the editor"><Icon n="type" /><span>Write the article</span></button>
        <Btn icon="popout" title="Keep this page open beside your writing" onClick={() => { closeDialog(); S.ui.pop = id; emit(); }} />
        <Btn icon="more" title="More" onClick={e => openMenu(e, [
          { label: 'Rename…', icon: 'type', fn: async () => { const v = await ask({ title: 'Rename', input: true, value: n.title, ok: 'Rename' }); if (v && v.trim()) setMeta(id, { title: v.trim() }); } },
          { label: 'Take off the wiki (keeps the note)', icon: 'x', fn: () => { setMeta(id, { kind: '' }); back(); } },
          { label: 'Move to trash', icon: 'trash', danger: true, fn: () => { trashNode(id); back(); } },
        ])} />
      </div>
      <header class="w-head">
        <Picture n={n} />
        <div class="w-head-main">
          <LiveInput class="w-title" value={n.title} aria-label="Name" onCommit={v => v.trim() && setMeta(id, { title: v.trim() })} />
          <div class="w-meta">
            <KindSelect value={n.kind} onChange={k => setMeta(id, { kind: k })} />
            {n.kind === 'Character' && <RoleSelect n={n} />}
            <label class="w-aka"><span>Also known as</span><LiveInput class="field" value={(n.aliases || []).join(', ')} placeholder="Nicknames, titles, short forms" onCommit={v => setMeta(id, { aliases: v.split(',').map(x => x.trim()).filter(Boolean) })} /></label>
          </div>
          <Facts n={n} />
        </div>
      </header>
      <section class="w-body">
        <div class="w-main"><Article id={id} onLink={openLink} /></div>
        <aside class="w-side"><Appears id={id} /></aside>
      </section>
    </div>
  );
}
function exportWiki(fmt) {
  const by = {};
  for (const e of wikiEntries()) (by[e.kind] ||= []).push(e);
  const order = kindsList(), rank = k => (order.indexOf(k) < 0 ? 999 : order.indexOf(k));
  const items = Object.keys(by).sort((a, b) => rank(a) - rank(b)).map((k, i) => ({
    id: k, num: i + 1, title: k === 'Magic' ? 'Magic' : k + 's',
    scenes: by[k].sort((a, b) => a.title.localeCompare(b.title)).map(e => {
      const facts = Object.entries(e.facts || {}).filter(([, v]) => v);
      const lines = [];
      if (e.aliases?.length) lines.push(`*Also known as ${e.aliases.join(', ')}*`);
      for (const [k2, v] of facts) lines.push(`**${k2}:** ${v}`);
      return { id: e.id, title: e.title, text: [...lines, S.texts[e.id] || ''].filter(Boolean).join('\n\n') };
    }),
  }));
  if (!items.length) return toast('The wiki is empty.');
  const o = { heading: 'title', sceneTitles: true, sep: 'blank', keepMarks: false, manuscript: false };
  const base = safeName(`${S.p.name} wiki`);
  if (fmt === 'docx') saveBlob(toDocx(items, o, { title: `${S.p.name}: story wiki`, author: S.p.author }), base + '.docx');
  else if (fmt === 'md') saveBlob(new Blob([`# ${S.p.name}: story wiki\n\n` + toMarkdown(items, o)], { type: 'text/markdown' }), base + '.md');
  else saveBlob(new Blob([toText(items, o)], { type: 'text/plain' }), base + '.txt');
}
function WikiIndex() {
  const [q, setQ] = useState('');
  const kind = S.ui.wkind || '';
  const view = S.ui.wview || 'list';
  const setUi = (k, v) => { S.ui[k] = v; emit(); };
  const all = wikiEntries();
  const kinds = kindsList().filter(k => all.some(e => e.kind === k)).concat([...new Set(all.map(e => e.kind))].filter(k => !kindsList().includes(k)));
  const list = all.filter(e => (!kind || e.kind === kind) && (!q || (e.title + ' ' + (e.aliases || []).join(' ')).toLowerCase().includes(q.toLowerCase())))
    .map(e => ({ e, ap: appearances(e.id) })).sort((a, b) => b.ap.total - a.ap.total || a.e.title.localeCompare(b.e.title));
  const open = id => setUi('wpage', id);
  const first = e => { const t = (S.texts[e.id] || '').split('\n').find(x => x.trim()); return t ? inlinePlain(t).slice(0, 140) : ''; };
  const cols = kind ? fieldsFor(kind) : [];
  return (<>
    <NewEntry kind={kind} onDone={open} />
    <div class="wiki-bar">
      <div class="tags" role="tablist" aria-label="Kinds">
        <button class={`tag ${!kind ? 'on' : ''}`} onClick={() => setUi('wkind', '')}>All <small>{all.length}</small></button>
        {kinds.map(k => <button key={k} class={`tag ${kind === k ? 'on' : ''}`} onClick={() => setUi('wkind', kind === k ? '' : k)}>{k} <small>{all.filter(e => e.kind === k).length}</small></button>)}
      </div>
      <span class="spacer" />
      {all.length > 0 && <input class="field w-search" value={q} placeholder="Search the wiki" onInput={e => setQ(e.target.value)} />}
      <Seg label="Wiki view" value={view} onChange={v => setUi('wview', v)} options={[{ v: 'list', icon: 'list', title: 'List' }, { v: 'gallery', icon: 'cards', title: 'Gallery' }, { v: 'table', icon: 'table', title: 'Table' }]} />
      <Btn icon="export" title="Export the wiki" onClick={e => openMenu(e, [
        { label: 'Word document (.docx)', icon: 'doc', fn: () => exportWiki('docx') },
        { label: 'Markdown (.md)', icon: 'doc', fn: () => exportWiki('md') },
        { label: 'Plain text (.txt)', icon: 'doc', fn: () => exportWiki('txt') },
      ])} />
    </div>
    {!all.length && <div class="empty"><p>The wiki keeps a page for every character, place and thing in the story: a picture, quick facts, an article, and every scene they appear in.</p><p>Create a page above, or type <b>[[</b> in any scene to link a name and create its page from there.</p></div>}
    {all.length > 0 && !list.length && <p class="muted">Nothing matches.</p>}
    {view === 'list' && list.length > 0 && <div class="w-list">{list.map(({ e, ap }) => (
      <button key={e.id} class="w-row" onClick={() => open(e.id)}>
        <Avatar e={e} />
        <span class="w-row-main"><b>{e.title}</b>{e.aliases?.length ? <small class="muted"> also {e.aliases.join(', ')}</small> : null}<span class="muted">{first(e) || 'No article yet'}</span></span>
        <span class="w-row-side"><span class="w-kind">{e.kind}</span><small>{ap.total ? `${ap.total} mention${ap.total > 1 ? 's' : ''}, ${ap.chapters.length} ch.` : 'Not in the story yet'}</small></span>
      </button>))}</div>}
    {view === 'gallery' && list.length > 0 && <div class="w-gallery">{list.map(({ e, ap }) => (
      <button key={e.id} class="w-tile" onClick={() => open(e.id)}>
        {imageOf(e.id) ? <img src={imageOf(e.id)} alt="" /> : <span class="w-tile-ph">{initials(e.title)}</span>}
        <b>{e.title}</b><small>{e.kind}{ap.total ? `, ${ap.total} mentions` : ''}</small>
      </button>))}</div>}
    {view === 'table' && list.length > 0 && <div class="w-table-wrap"><table class="tbl w-table">
      <thead><tr><th>Name</th>{!kind && <th>Kind</th>}{cols.map(c => <th key={c}>{c}</th>)}<th>Mentions</th><th>Appears in</th></tr></thead>
      <tbody>{list.map(({ e, ap }) => (
        <tr key={e.id}>
          <td><button class="btn link w-tname" onClick={() => open(e.id)}><Avatar e={e} s={22} />{e.title}</button></td>
          {!kind && <td>{e.kind}</td>}
          {cols.map(c => <td key={c}><LiveInput class="cell" value={(e.facts || {})[c] || ''} aria-label={`${e.title}: ${c}`} onCommit={v => setFact(e, c, v)} /></td>)}
          <td>{ap.total}</td>
          <td class="muted">{ap.chapters.length ? `${ap.chapters[0].title}${ap.chapters.length > 1 ? ' to ' + ap.chapters[ap.chapters.length - 1].title : ''}` : '—'}</td>
        </tr>))}</tbody>
    </table>{!kind && <p class="muted small">Pick a kind above to see and edit its quick facts as columns.</p>}</div>}
  </>);
}
export function WikiDialog() {
  const page = S.ui.wpage && N(S.ui.wpage) ? S.ui.wpage : null;
  return (
    <Dialog title="Story wiki" onClose={() => { S.ui.wpage = null; closeDialog(); }} wide full page>
      {page ? <WikiPage id={page} key={page} /> : <WikiIndex />}
    </Dialog>
  );
}
export const openWikiPage = id => { S.ui.wpage = id; S.ui.wcard = null; openDialog('wiki'); };

// the inspector's Wiki tab
export function WikiTab({ n }) {
  const [open, setOpen] = useState(null);
  if (n.kind) {
    return (
      <div class="form w-insp">
        <div class="w-insp-head"><Picture n={n} s={72} /><div><b>{n.title}</b><KindSelect value={n.kind} onChange={k => setMeta(n.id, { kind: k })} /></div></div>
        {n.kind === 'Character' && <Field label="Part in the story" hint="Colours this character on the cast map."><RoleSelect n={n} /></Field>}
        <Field label="Also known as" hint="Nicknames, titles, short forms. Separate with commas."><LiveInput class="field" value={(n.aliases || []).join(', ')} onCommit={v => setMeta(n.id, { aliases: v.split(',').map(x => x.trim()).filter(Boolean) })} /></Field>
        <Facts n={n} />
        <button class="btn" onClick={() => openWikiPage(n.id)}><Icon n="book" /><span>Open the wiki page</span></button>
        <PlanLines target={{ t: 'wiki', id: n.id }} label="On the Story page" />
        <Appears id={n.id} />
      </div>
    );
  }
  const scenes = n.type === 'doc' ? [n.id] : docsUnder(n.id);
  const by = new Map();
  if (rootOf(n.id) === 'manuscript') for (const d of scenes) for (const x of entriesIn(d)) { const o = by.get(x.entry.id); if (o) o.n += x.n; else by.set(x.entry.id, { ...x, doc: d }); }
  const found = [...by.values()].sort((a, b) => b.n - a.n);
  const sel = ed.api && n.type === 'doc' && ed.id === n.id ? ed.api.sel() : null;
  const picked = sel && !sel.empty && sel.to - sel.from < 60 ? ed.api.text().slice(sel.from, sel.to).trim() : '';
  return (
    <div class="wiki-tab">
      {n.type === 'doc' && rootOf(n.id) === 'notes' && <p><button class="btn" onClick={() => setMeta(n.id, { kind: 'Character' })}>Make this note a wiki page</button></p>}
      {rootOf(n.id) === 'manuscript' && <>
        <h4>{n.type === 'doc' ? 'In this scene' : 'In this chapter'}</h4>
        {!found.length && <p class="muted small">No wiki names appear here yet.</p>}
        {found.map(x => (
          <div class="we" key={x.entry.id}>
            <button class="m-main" onClick={() => setOpen(open === x.entry.id ? null : x.entry.id)}><Avatar e={x.entry} s={28} /><span><b>{x.entry.title}</b><span>{x.entry.kind}, {x.n} mention{x.n > 1 ? 's' : ''}</span></span></button>
            {n.type === 'doc' && ['Character', 'Place'].includes(x.entry.kind) && <PresenceToggle doc={n.id} e={x.entry} />}
            {open === x.entry.id && <div class="we-body">
              <FactLines e={x.entry} />
              <p>{inlinePlain((S.texts[x.entry.id] || '').slice(0, 400)) || 'Nothing written about this yet.'}</p>
              <p class="btn-row"><button class="btn" onClick={() => gotoDoc(x.doc, x.from, x.to)}>Show first mention</button><button class="btn" onClick={() => openWikiPage(x.entry.id)}>Open page</button></p>
            </div>}
          </div>))}
      </>}
      {rootOf(n.id) === 'manuscript' && n.type === 'doc' && <CastAdd n={n} />}
      <h4>New wiki page</h4>
      <NewEntry key={picked} initial={picked} onDone={id => toast(`Created “${N(id).title}”.`, { action: { label: 'Open', fn: () => openWikiPage(id) } })} />
      <p class="muted small">Tip: select a name in the text first and it is filled in for you, or type [[ in a scene to link one.</p>
      <Check label="Underline wiki names in the text" checked={S.prefs.wikiMarks !== false} onChange={v => { setPref('wikiMarks', v); runLens(); }} />
    </div>
  );
}
function FactLines({ e, max = 4 }) {
  const f = Object.entries(e.facts || {}).filter(([, v]) => v).slice(0, max);
  return f.length ? <dl class="w-dl">{f.map(([k, v]) => <><dt key={k}>{k}</dt><dd key={k + '_'}>{v}</dd></>)}</dl> : null;
}

// the card that appears when you tap a [[link]] or rest the mouse on a wiki name
export function WikiCard() {
  const c = S.ui.wcard;
  const box = useRef();
  const e = c && (c.id ? N(c.id) : findEntry(c.name));
  useEffect(() => {
    if (!c) return;
    const close = ev => { if (box.current && !box.current.contains(ev.target)) { S.ui.wcard = null; emit(); } };
    const esc = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); S.ui.wcard = null; emit(); } }; // only the card: not focus mode with it
    const t = setTimeout(() => { document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', esc, true); }, 0);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', esc, true); };
  }, [c]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !c) return;
    const r = el.getBoundingClientRect();
    let top = c.y + 6;
    if (top + r.height > innerHeight - 10) top = Math.max(10, c.top - r.height - 6);
    el.style.left = Math.max(10, Math.min(c.x - 20, innerWidth - r.width - 10)) + 'px';
    el.style.top = top + 'px';
    el.style.visibility = 'visible';
  });
  if (!c) return null;
  const close = () => { S.ui.wcard = null; emit(); };
  if (!e || !e.kind) {
    return (
      <div class="wiki-tip" ref={box} style="visibility:hidden" role="dialog" aria-label="Wiki link" onMouseLeave={c.hover ? close : undefined}>
        <p><b>{c.name}</b> has no wiki page yet.</p>
        <p class="btn-row">{['Character', 'Place', 'Item', 'Term'].map(k => <button key={k} class="btn" onClick={() => { const id = createEntry(c.name, k); runLens(); openWikiPage(id); }}>Create as {k.toLowerCase()}</button>)}</p>
      </div>
    );
  }
  const ap = appearances(e.id);
  const first = (S.texts[e.id] || '').split('\n').find(x => x.trim());
  return (
    <div class="wiki-tip" ref={box} style="visibility:hidden" role="dialog" aria-label={`${e.title}, ${e.kind}`} onMouseLeave={c.hover ? close : undefined}>
      <header><Avatar e={e} s={52} /><div><b>{e.title}</b><span class="w-kind">{e.kind}</span>{e.aliases?.length ? <small class="muted">also {e.aliases.join(', ')}</small> : null}</div></header>
      <FactLines e={e} />
      {first && <p class="wiki-tip-p">{inlinePlain(first).slice(0, 220)}{first.length > 220 ? '…' : ''}</p>}
      <p class="muted small">{ap.total ? `Appears ${ap.total} time${ap.total > 1 ? 's' : ''} in ${ap.chapters.length} chapter${ap.chapters.length > 1 ? 's' : ''}.` : 'Not in the manuscript yet.'}</p>
      <p class="btn-row"><button class="btn primary" onClick={() => openWikiPage(e.id)}>Open page</button><button class="btn" onClick={() => { S.ui.pop = e.id; S.ui.wcard = null; emit(); }}><Icon n="popout" /><span>Pop out</span></button></p>
    </div>
  );
}

// ---------- find and replace everywhere ----------
export function ReplaceDialog() {
  const [q, setQ] = useState('');
  const [w, setW] = useState('');
  const [o, setO] = useState({ matchCase: true, whole: true, everywhere: false });
  const found = findAll(q, o);
  const run = async () => {
    if (!found.total) return;
    if (!(await ask({ title: `Replace ${found.total} match${found.total > 1 ? 'es' : ''} in ${found.hits.length} scene${found.hits.length > 1 ? 's' : ''}?`, body: `“${q}” becomes “${w}”. Each scene is saved to its History first, so any of them can be put back.`, ok: 'Replace all' }))) return;
    await replaceAll(found, w);
    toast(`Replaced ${found.total} match${found.total > 1 ? 'es' : ''}.`);
    setQ('');
  };
  return (
    <Dialog title="Find and replace everywhere" onClose={closeDialog}
      foot={<><span class="muted">{q ? `${found.total} match${found.total === 1 ? '' : 'es'} in ${found.hits.length} scene${found.hits.length === 1 ? '' : 's'}` : ''}</span><span class="spacer" /><button class="btn primary" disabled={!found.total} onClick={run}>Replace all</button></>}>
      <div class="form">
        <Field label="Find"><input class="field" value={q} onInput={e => setQ(e.target.value)} /></Field>
        <Field label="Replace with"><input class="field" value={w} onInput={e => setW(e.target.value)} /></Field>
        <Check label="Match capitals" checked={o.matchCase} onChange={v => setO({ ...o, matchCase: v })} />
        <Check label="Whole words only" checked={o.whole} onChange={v => setO({ ...o, whole: v })} />
        <Check label="Include Notes and the wiki" checked={o.everywhere} onChange={v => setO({ ...o, everywhere: v })} />
        <div class="p-list">
          {found.hits.slice(0, 40).map(h => <button key={h.id} onClick={() => { closeDialog(); gotoDoc(h.id, h.from, h.to); }}><b>{N(h.id).title} ({h.n})</b><span>{h.snip}</span></button>)}
        </div>
      </div>
    </Dialog>
  );
}

// ---------- compare a saved version with the text now ----------
export function DiffView({ oldText, newText }) {
  const parts = diffText(oldText, newText);
  const changed = parts.some(x => x[0] !== 'same');
  return (
    <div class="snap-text diff">
      {!changed && <p class="muted">This version is identical to the scene as it is now.</p>}
      {parts.map(([t, s], i) => t === 'same' ? s : t === 'add' ? <ins key={i}>{s}</ins> : <del key={i}>{s}</del>)}
    </div>
  );
}

// ---------- pop-out: keep one scene or note floating beside what you are writing ----------
export function PopOut() {
  const id = S.ui.pop, scratch = id === 'scratch', n = scratch ? { title: 'Project scratchpad', type: 'doc' } : id && N(id);
  const [pos, setPos] = useState({ x: Math.max(20, innerWidth - 460), y: 90 });
  const [size, setSize] = useState(null); // set once the window is resized with the corner grip
  if (!n) return null;
  const follow = (e, fn) => {
    e.preventDefault();
    const mv = ev => fn(ev);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const drag = e => {
    if (e.target.closest('button')) return;
    const sx = e.clientX - pos.x, sy = e.clientY - pos.y;
    follow(e, ev => setPos({ x: Math.max(0, Math.min(innerWidth - 80, ev.clientX - sx)), y: Math.max(0, Math.min(innerHeight - 40, ev.clientY - sy)) }));
  };
  // the corner grip resizes with a finger or the pen too (the browser's own resize corner only works with a mouse)
  const resize = e => {
    const box = e.currentTarget.parentElement.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    follow(e, ev => setSize({ w: Math.max(240, Math.min(innerWidth - box.left - 4, box.width + ev.clientX - sx)), h: Math.max(160, Math.min(innerHeight - box.top - 4, box.height + ev.clientY - sy)) }));
  };
  // a chapter or arc opens as all of its scenes, one after another
  const docs = !scratch && n.type === 'folder' ? docsUnder(id) : [id];
  return (
    <div class="pop" style={`left:${pos.x}px;top:${pos.y}px${size ? `;width:${size.w}px;height:${size.h}px` : ''}`} role="dialog" aria-label={`Floating window: ${n.title}`}>
      <header onPointerDown={drag}><b>{n.title}</b><Btn icon="split" title="Open in split view, to the right of what you have open" onClick={dockPop} />{!scratch && n.type === 'doc' && <Btn icon="type" title="Open this in the editor" onClick={() => select(id)} />}<Btn icon="x" title="Close the floating window (Space)" onClick={() => { S.ui.pop = null; emit(); }} /></header>
      {scratch
        ? <LiveInput multiline key={S.p.id + ':popscratch'} class="pop-body pop-scratch" value={S.p.scratch} placeholder="Loose ideas, a to-do list, names you like" onCommit={v => { S.p.scratch = v; touch('light'); }} />
        : <div class="pop-body">
          {docs.map(d => (
            <section key={d}>
              {docs.length > 1 && <h4 class="pop-h">{N(d).title}</h4>}
              {mdBlocks(S.texts[d] || '').map((b, i) => <p key={i} dangerouslySetInnerHTML={{ __html: b.type === 'break' ? '* * *' : inlineHtml(b.text, true) }} />)}
              {!(S.texts[d] || '').trim() && <p class="muted">Nothing written here yet.</p>}
            </section>
          ))}
          {!docs.length && <p class="muted">Nothing in here yet.</p>}
        </div>}
      <div class="pop-size" onPointerDown={resize} title="Drag to resize" aria-hidden="true" />
    </div>
  );
}

// ---------- who is in a scene ----------
function RoleSelect({ n }) {
  return (
    <select class="field" value={n.role || ''} aria-label="Part in the story" onChange={async e => {
      const v = e.target.value;
      if (v === '__edit') { e.target.value = n.role || ''; S.ui.wedit = 'roles'; emit(); return; }
      if (v === '__add') {
        e.target.value = n.role || '';
        const name = await ask({ title: 'A new part in the story', body: 'For example Rival, Mentor or Love interest. You can pick its colour in the list afterwards.', input: true, ok: 'Add' });
        if (!name || !name.trim()) return;
        const id = uid();
        setRoles([...rolesList(), [id, name.trim(), '#c46be0']]);
        setMeta(n.id, { role: id });
        return;
      }
      setMeta(n.id, { role: v });
    }}>
      <option value="">Part in the story: not set</option>
      {rolesList().map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      <option value="__add">＋ Add a new part…</option>
      <option value="__edit">✎ Edit this list…</option>
    </select>
  );
}
// the kind of a wiki page, with your own kinds added to the list
export function KindSelect({ value, onChange }) {
  const list = [...new Set([...kindsList(), ...(value ? [value] : [])])];
  return (
    <select class="field" value={value} aria-label="Kind" onChange={async e => {
      const v = e.target.value;
      if (v === '__edit') { e.target.value = value; S.ui.wedit = 'kinds'; emit(); return; }
      if (v === '__add') {
        e.target.value = value;
        const name = await ask({ title: 'A new kind of wiki page', body: 'For example Skill, Technique, Sect or Dungeon.', input: true, ok: 'Add' });
        const k = name && name.trim();
        if (!k) return;
        if (!kindsList().includes(k)) setKinds([...kindsList(), k]);
        onChange(k);
        return;
      }
      onChange(v);
    }}>
      {list.map(k => <option key={k} value={k}>{k}</option>)}
      <option value="__add">＋ Add a new kind…</option>
      <option value="__edit">✎ Edit this list…</option>
    </select>
  );
}
// rename, remove, reorder and add kinds of wiki page, or parts in the story (with their colours)
export function WikiListsEditor() {
  const which = S.ui.wedit;
  const [nw, setNw] = useState('');
  const [gen, setGen] = useState(0); // bumped to put a refused name back in its box
  if (which !== 'kinds' && which !== 'roles') return null;
  const close = () => { S.ui.wedit = null; setNw(''); emit(); };
  const used = k => wikiEntries().filter(e => (which === 'kinds' ? e.kind === k : e.role === k)).length;
  if (which === 'kinds') {
    const list = kindsList();
    const move = (i, d) => { const l = list.slice(); const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setKinds(l); };
    const add = () => { const k = nw.trim(); if (!k) return; if (list.includes(k)) return toast(`“${k}” is already in the list.`); setKinds([...list, k]); setNw(''); };
    return (
      <Dialog title="Kinds of wiki page" onClose={close} foot={<button class="btn primary" onClick={close}>Done</button>}>
        <p class="muted small">Renaming a kind moves every page of that kind with it. Character and Place drive the cast tracker, so they keep their names.</p>
        <div class="list-ed">
          {list.map((k, i) => (
            <div key={k}>
              <LiveInput key={k + ':' + gen} class="field" value={k} delay={600000} disabled={FIXED_KINDS.includes(k)} aria-label={`Name of ${k}`} onCommit={v => { if (v.trim() === k) return; if (!renameKind(k, v)) { if (v.trim()) toast('That name is already used.'); setGen(x => x + 1); } }} />
              <span class="muted small">{used(k) || ''}</span>
              <Btn icon="up" title="Move up" disabled={!i} onClick={() => move(i, -1)} />
              <Btn icon="down" title="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} />
              <Btn icon="x" title={FIXED_KINDS.includes(k) ? 'The cast tracker needs this one' : 'Remove from the list'} disabled={FIXED_KINDS.includes(k)} onClick={async () => {
                const u = used(k);
                if (u && !await ask({ title: `Remove “${k}” from the list?`, body: `${u} page${u > 1 ? 's are' : ' is'} this kind. They keep it until you change them.`, ok: 'Remove' })) return;
                setKinds(list.filter(x => x !== k));
              }} />
            </div>
          ))}
        </div>
        <form class="list-add" onSubmit={e => { e.preventDefault(); add(); }}><input class="field" value={nw} placeholder="A new kind, such as Skill or Sect" onInput={e => setNw(e.target.value)} /><button class="btn" type="submit" disabled={!nw.trim()}><Icon n="plus" /><span>Add</span></button></form>
        <p><button class="btn link" onClick={() => setKinds(KINDS)}>Back to the standard list</button></p>
      </Dialog>
    );
  }
  const list = rolesList();
  const upd = (i, patch) => setRoles(list.map((r, j) => (j === i ? [patch.id ?? r[0], patch.name ?? r[1], patch.color ?? r[2]] : r)));
  const add = () => { const k = nw.trim(); if (!k) return; setRoles([...list, [uid(), k, '#c46be0']]); setNw(''); };
  return (
    <Dialog title="Parts in the story" onClose={close} foot={<button class="btn primary" onClick={close}>Done</button>}>
      <p class="muted small">Each character can have one part. Its colour marks them on the cast tracker and the map.</p>
      <div class="list-ed">
        {list.map((r, i) => (
          <div key={r[0]}>
            <input type="color" value={r[2]} aria-label={`Colour of ${r[1]}`} onChange={e => upd(i, { color: e.target.value })} />
            <LiveInput key={r[0] + ':' + gen} class="field" value={r[1]} delay={600000} aria-label="Name" onCommit={v => { if (v.trim()) upd(i, { name: v.trim() }); else setGen(x => x + 1); }} />
            <span class="muted small">{used(r[0]) || ''}</span>
            <Btn icon="x" title="Remove" disabled={list.length < 2} onClick={async () => {
              const u = used(r[0]);
              if (u && !await ask({ title: `Remove “${r[1]}”?`, body: `${u} character${u > 1 ? 's have' : ' has'} this part. They become “not set”.`, ok: 'Remove' })) return;
              for (const e of wikiEntries()) if (e.role === r[0]) e.role = '';
              setRoles(list.filter((_, j) => j !== i));
            }} />
          </div>
        ))}
      </div>
      <form class="list-add" onSubmit={e => { e.preventDefault(); add(); }}><input class="field" value={nw} placeholder="A new part, such as Rival or Mentor" onInput={e => setNw(e.target.value)} /><button class="btn" type="submit" disabled={!nw.trim()}><Icon n="plus" /><span>Add</span></button></form>
    </Dialog>
  );
}
function setPresence(doc, id, v) {
  const d = N(doc);
  d.cast = { ...(d.cast || {}), [id]: v };
  touch();
}
// there, or only talked about
function PresenceToggle({ doc, e }) {
  const v = castOf(doc).get(e.id) || 'p', place = e.kind === 'Place';
  return (
    <div class="presence" role="group" aria-label={`${e.title} in this scene`}>
      <button class={v === 'p' ? 'on' : ''} aria-pressed={v === 'p'} onClick={() => setPresence(doc, e.id, 'p')}>{place ? 'Set here' : 'There'}</button>
      <button class={v === 'm' ? 'on' : ''} aria-pressed={v === 'm'} onClick={() => setPresence(doc, e.id, 'm')}>Mentioned only</button>
    </div>
  );
}
// somebody who is in the scene without being named in the text
function CastAdd({ n }) {
  const here = castOf(n.id);
  const pickable = wikiEntries().filter(e => ['Character', 'Place'].includes(e.kind) && !here.has(e.id)).sort((a, b) => a.title.localeCompare(b.title));
  const mine = Object.entries(n.cast || {}).filter(([id, v]) => v === 'p' && N(id)?.kind && !mentionsIn(n.id).some(h => h.id === id));
  return (
    <div class="cast-add">
      {mine.length > 0 && <p class="small muted">There, but not named in the text: {mine.map(([id]) => (
        <button key={id} class="chip" title="Take out of this scene" onClick={() => { const c = { ...n.cast }; delete c[id]; n.cast = c; touch(); }}>{N(id).title} <Icon n="x" s={11} /></button>))}</p>}
      {pickable.length > 0 && (
        <label class="fld"><span class="fld-l">Add someone who is here but not named</span>
          <select class="field" value="" onChange={e => { if (e.target.value) setPresence(n.id, e.target.value, 'p'); }}>
            <option value="">Choose from the wiki…</option>
            {pickable.map(e => <option key={e.id} value={e.id}>{e.title} ({e.kind})</option>)}
          </select></label>
      )}
    </div>
  );
}
