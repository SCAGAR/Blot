// The Story page as plain text, to paste into a chat with Claude (or anywhere) and back again.
// Every mark and line carries a short code, [k3f9], taken from the end of its id: the same on every device, and how a
// pasted copy is matched to what is here, however it was moved or reworded. Strings are "-> [code]" after either end.
import { S, N, touch } from './store.js';
import { uid } from './util.js';
import { createEntry, findEntry, kindsList, newRow, outlineMoved, wikiEntries, textEntries, written } from './story.js';
import { nameMark, planOf, rowName, storyGroups, stringsList } from './plan.jsx';

const HELP = `// This is my story plan, from my writing app. You can edit it, and I will paste your version back into the app.
// Arc, Sub-arc, Chapter and Scene lines are marks: everything under a mark belongs to it, until the next mark.
// Every other line is one thing that happens. "> " under a mark is a one-line summary of it.
// The code in [brackets] says which line is which. Keep a line's code with it when you move or reword it.
// For a new line or mark, make up a code that is not used yet, such as [new1].
// "-> [code]" at the end of a line ties it with a string to the line or mark with that code. Write each string once.
// "@Character: Name, Name" lists who I follow through the story. New names can be added.
// Please reply with the whole plan, not only the parts you changed, in one code block, from START to END.`;
const START = 'BLOT STORY START', END = 'BLOT STORY END', LOOSE = 'Not placed yet';
const one = t => (t || '').replace(/\s*\n\s*/g, ' ').trim();
const kindName = r => (r.level === 1 ? (r.tier === 'sub' ? 'Sub-arc' : 'Arc') : r.level === 2 ? 'Chapter' : 'Scene');

function codes() {
  const ids = [...S.p.rows, ...planOf().lines].map(x => x.id), out = new Map();
  for (let n = 4, left = ids; left.length; n++) {
    const seen = new Map();
    for (const id of left) seen.set(id.slice(-n), (seen.get(id.slice(-n)) || 0) + 1);
    left = left.filter(id => { if (seen.get(id.slice(-n)) > 1 && n < id.length) return true; out.set(id, id.slice(-n)); return false; });
  }
  return out;
}

export function storyText() {
  const code = codes(), { groups } = storyGroups(), out = [START, HELP, ''], done = new Set();
  const ties = id => {
    const to = stringsList().filter(s => !done.has(s.id) && (s.a === id || s.b === id)).map(s => { const o = s.a === id ? s.b : s.a; if (!code.has(o)) return ''; done.add(s.id); return `[${code.get(o)}]`; }).filter(Boolean);
    return to.length ? ' -> ' + to.join(' ') : '';
  };
  const lines = id => { for (const l of groups.get(id)) if (l.text.trim()) out.push(`[${code.get(l.id)}] ${one(l.text)}${ties(l.id)}`); };
  const who = new Map();
  const used = new Set(planOf().lines.flatMap(l => [...textEntries(l.text), ...l.links.filter(x => x.t === 'wiki').map(x => x.id)]));
  for (const e of wikiEntries()) if (used.has(e.id)) who.set(e.kind, [...(who.get(e.kind) || []), e.title]);
  for (const [k, v] of who) out.push(`@${k}: ${v.join(', ')}`);
  if (who.size) out.push('');
  if (groups.get('').some(l => l.text.trim())) { out.push(LOOSE + ':'); lines(''); }
  for (const r of S.p.rows) {
    out.push('', `${'#'.repeat(r.level)} ${kindName(r)}: ${one(rowName(r))} [${code.get(r.id)}]${ties(r.id)}`);
    if (one(r.sum)) out.push('> ' + one(r.sum));
    lines(r.id);
  }
  out.push('', END);
  return out.join('\n');
}

const MARK = /^(#{0,3})\s*(Arc|Sub-?arc|Chapter|Scene)\b[ \d.]*:\s*(.*)$/i;
export const looksLikeStory = t => t.includes(START) || (t.match(/^\s*#{1,3}\s*(Arc|Sub-?arc|Chapter|Scene)\b.*\[[\w-]{2,12}\]/gim) || []).length > 0;

// text -> { items: [{ kind, code, text, sum, ties }], names, cut }; null when there is no plan in it
export function readStory(text) {
  let t = text.replace(/\r/g, ''), cut = false;
  const a = t.lastIndexOf(START);
  if (a >= 0) { t = t.slice(a + START.length); const b = t.indexOf(END); cut = b < 0; if (b >= 0) t = t.slice(0, b); }
  const items = [], names = [];
  let mark = null;
  for (const raw of t.split('\n')) {
    let s = raw.trim().replace(/\*\*/g, '');
    if (!s || s.startsWith('//') || s.startsWith('```')) continue;
    const who = s.match(/^@([^:]+):\s*(.*)$/);
    if (who) { names.push(...who[2].split(',').map(x => x.trim()).filter(Boolean).map(name => ({ kind: who[1].trim(), name }))); continue; }
    if (/^#*\s*not placed yet:?$/i.test(s)) { items.push({ kind: 'loose' }); mark = null; continue; }
    const ties = [], tie = s.match(/\s*(?:->|→|=>)\s*((?:\[[\w-]+\][\s,]*)+)$/);
    if (tie) { ties.push(...[...tie[1].matchAll(/\[([\w-]+)\]/g)].map(m => m[1])); s = s.slice(0, tie.index).trim(); }
    const m = s.match(MARK), end = m && m[3].match(/\s*\[([\w-]{2,12})\]$/);
    if (m && (m[1] || end)) {
      const k = m[2].toLowerCase().replace('subarc', 'sub-arc');
      mark = { kind: 'mark', level: k === 'chapter' ? 2 : k === 'scene' ? 3 : 1, sub: k === 'sub-arc', code: end?.[1], text: (end ? m[3].slice(0, end.index) : m[3]).trim(), ties };
      items.push(mark);
      continue;
    }
    if (s.startsWith('>') && mark) { mark.sum = [mark.sum, s.slice(1).trim()].filter(Boolean).join(' '); continue; }
    s = s.replace(/^[-*•]\s+/, '');
    const c = s.match(/^\[([\w-]{2,12})\]\s*/);
    items.push({ kind: 'line', code: c?.[1], text: c ? s.slice(c[0].length) : s, ties });
  }
  return items.some(x => x.kind !== 'loose') ? { items, names, cut } : null;
}

// Work out what a pasted plan would change, without changing anything. What it leaves out stays where it is, unless
// drop is set; chapters you have written, and arcs that are folders, always stay.
export function planChange(read, drop = false) {
  const oldRows = S.p.rows, oldLines = planOf().lines, { home, groups } = storyGroups(), shownNow = [...groups.values()].flat(), code = codes();
  const byCode = new Map([...code].map(([id, c]) => [c, id])), rowOf = new Map(oldRows.map(r => [r.id, r])), lineOf = new Map(oldLines.map(l => [l.id, l]));
  const used = new Set(), ids = new Map(), n = { added: 0, changed: 0, moved: 0, left: 0, marks: 0, strings: 0, cut: 0, names: 0 };
  const known = new Set(read.items.map(x => x.code && byCode.get(x.code)).filter(Boolean));
  // by its code; a code that went missing is made up for by the very same words
  const match = (it, map, same) => {
    let id = it.code && byCode.get(it.code);
    if (!map.has(id) || used.has(id)) id = it.code && byCode.has(it.code) && !map.has(byCode.get(it.code)) ? null : [...map.values()].find(x => !used.has(x.id) && !known.has(x.id) && same(x))?.id;
    if (id) used.add(id);
    return id ? map.get(id) : null;
  };
  const rows = [], lines = [], ties = [];
  let at = '';
  for (const it of read.items) {
    if (it.kind === 'loose') { at = ''; continue; }
    let id;
    if (it.kind === 'mark') {
      const o = match(it, rowOf, r => r.level === it.level && one(rowName(r)).toLowerCase() === it.text.toLowerCase());
      const r = o ? { ...o } : newRow(it.level, it.text, it.sub ? { tier: 'sub' } : {});
      if (o) {
        if (!o.link && !o.folder) { r.level = it.level; if (it.level === 1) r.tier = it.sub ? 'sub' : ''; }
        r.rename = it.text && it.text !== one(rowName(o)) ? it.text : null;
        if (it.sum && it.sum !== one(o.sum)) r.sum = it.sum;
        if (r.rename || r.sum !== o.sum || r.level !== o.level || (r.tier || '') !== (o.tier || '')) n.changed++;
      } else { if (it.sum) r.sum = it.sum; n.marks++; }
      rows.push(r);
      at = id = r.id;
    } else {
      const o = match(it, lineOf, l => one(l.text) === it.text);
      if (o && one(o.text) !== it.text) n.changed++;
      if (o && home(o) !== at) n.moved++;
      if (!o) n.added++;
      const l = o ? { ...o, text: one(o.text) === it.text ? o.text : it.text, at, links: o.links.filter(x => x.q || x.t === 'wiki') } : { id: uid(), text: it.text, links: [], at };
      lines.push(l);
      id = l.id;
    }
    if (it.code && !ids.has(it.code)) ids.set(it.code, id);
    for (const c of it.ties) ties.push([id, c]);
  }
  // what the pasted plan left out
  const after = (list, old, keep) => old.forEach((x, i) => {
    if (used.has(x.id)) return;
    if (!keep(x)) return;
    const prev = old.slice(0, i).reverse().find(y => list.some(z => z.id === y.id));
    list.splice(prev ? list.findIndex(z => z.id === prev.id) + 1 : 0, 0, { ...x });
  });
  const stays = r => !!r.link || !!r.folder || !!(r.alts || []).length;
  n.left = oldLines.filter(l => l.text.trim() && !used.has(l.id)).length + oldRows.filter(r => !used.has(r.id) && !stays(r)).length;
  after(rows, oldRows, r => stays(r) || !drop);
  after(lines, oldLines.map(l => ({ ...l, at: home(l) })), l => l.text.trim() && !drop);
  const order = new Set(rows.map(r => r.id));
  for (const l of lines) if (l.at && !order.has(l.at)) l.at = '';
  const oldOrder = oldRows.filter(r => rows.some(x => x.id === r.id)).map(r => r.id).join(), newOrder = rows.filter(r => rowOf.has(r.id)).map(r => r.id).join();
  n.reordered = oldOrder !== newOrder;
  // strings: the text says what is tied, for everything that is in it
  const live = new Set([...rows, ...lines].map(x => x.id)), key = (a, b) => [a, b].sort().join(), had = new Map(stringsList().map(s => [key(s.a, s.b), s])), strings = [], seen = new Set();
  for (const [a, c] of ties) { const b = ids.get(c) || byCode.get(c), k = b && key(a, b); if (!b || b === a || !live.has(b) || seen.has(k)) continue; seen.add(k); if (!had.has(k)) n.strings++; strings.push(had.get(k) || { id: uid(), a, b }); }
  for (const [k, s] of had) if (!seen.has(k)) { if (live.has(s.a) && live.has(s.b) && !(used.has(s.a) && used.has(s.b))) strings.push(s); else n.cut++; }
  const names = read.names.filter((x, i, all) => !findEntry(x.name) && all.findIndex(y => y.name === x.name) === i);
  n.names = names.length;
  n.any = n.added + n.changed + n.moved + n.marks + n.strings + n.cut + n.names + (n.reordered ? 1 : 0) + (drop ? n.left : 0) > 0 || [lines.filter(l => !l.at), ...rows.map(r => lines.filter(l => l.at === r.id))].flat().map(l => l.id).join() !== shownNow.filter(l => l.text.trim()).map(l => l.id).join();
  return { rows, lines, strings, names, n };
}

export function applyStory(c) {
  const p = S.p, plan = planOf(), before = p.rows.filter(written).map(r => r.id).join();
  for (const r of c.rows) {
    const to = r.rename;
    delete r.rename;
    if (!to) continue;
    nameMark(r, to);
    if (r.folder && N(r.folder)) N(r.folder).title = to;
  }
  if (c.rows.filter(written).map(r => r.id).join() !== before) outlineMoved.ids.push(...c.rows.filter(r => r.level === 2 && written(r)).map(r => r.id));
  const arcOrder = rs => rs.filter(r => r.level === 1 && r.folder).map(r => r.id).join();
  if (arcOrder(c.rows) !== arcOrder(p.rows)) outlineMoved.sync = true;
  p.rows.splice(0, p.rows.length, ...c.rows);
  plan.lines = c.lines;
  plan.strings = c.strings;
  touch(); // one change, so one Undo
  for (const x of c.names) createEntry(x.name, kindsList().includes(x.kind) ? x.kind : 'Character');
  if (c.names.length) touch();
}
