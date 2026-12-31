// Folding the plan: any arc, sub-arc, chapter or scene can be folded to its heading, on the Story page and in the
// outline alike (row.collapsed). An arc hides its sub-arcs too. Folding is only a way of looking: undo leaves it alone.
import { S, emit, toast, touch } from './store.js';
import { Icon, openMenu, keepFocus } from './ui.jsx';
import { foldEnd, rankOf } from './story.js';

const set = (r, v) => { if (v) r.collapsed = true; else delete r.collapsed; };
// fold everything from one rank down (1 arcs, 1.5 sub-arcs, 2 chapters); what is above it opens. null opens it all.
export function foldTo(rank) {
  for (const r of S.p.rows) set(r, rank !== null && rankOf(r) >= rank);
  touch('light');
  emit();
}
const count = (k, w) => (k ? `${k} ${w}${k === 1 ? '' : 's'}` : '');
// what a folded heading holds, in words
export function insideOf(r, lineCount) {
  const rs = S.p.rows, i = rs.indexOf(r), rows = rs.slice(i + 1, foldEnd(i)), n = k => rows.filter(x => rankOf(x) === k).length;
  const lines = lineCount ? [r, ...rows].reduce((t, x) => t + lineCount(x), 0) : 0;
  return [count(n(1.5), 'sub-arc'), count(n(2), 'chapter'), rankOf(r) === 2 && count(n(3), 'scene'), count(lines, 'line')].filter(Boolean).join(', ');
}
export function FoldBtn({ r, name }) {
  const flip = () => { set(r, !r.collapsed); touch('light'); emit(); };
  return <button class="fold" aria-expanded={!r.collapsed} aria-label={`${r.collapsed ? 'Expand' : 'Collapse'} ${name}`} title={r.collapsed ? 'Unfold' : 'Fold'} {...keepFocus} onClick={flip}><Icon n={r.collapsed ? 'right' : 'down'} s={16} /></button>;
}
// open everything in one tap; the folds can be put back
function unfoldAll() {
  const was = S.p.rows.filter(r => r.collapsed).map(r => r.id), pid = S.p.id;
  foldTo(null);
  toast('Everything is unfolded.', { action: { label: 'Fold again', fn: () => { if (S.p?.id !== pid) return; for (const r of S.p.rows) if (was.includes(r.id)) set(r, true); touch('light'); emit(); } } });
}
// hasLines: on the Story page a mark can also be folded over its lines alone
export function FoldMenu({ hasLines }) {
  const rs = S.p.rows || [], has = k => rs.some(r => rankOf(r) === k);
  if (!rs.length) return null;
  const menu = e => openMenu(e, [
    { head: 'Show' },
    ...(has(1) ? [{ label: 'Arcs only', icon: 'folder', fn: () => foldTo(1) }] : []),
    ...(has(1.5) ? [{ label: 'Arcs and sub-arcs', icon: 'folder', fn: () => foldTo(1.5) }] : []),
    ...(has(2) ? [{ label: 'Down to chapters', icon: 'book', fn: () => foldTo(2) }] : []),
    { label: 'Everything', icon: 'down', fn: () => foldTo(null) },
  ]);
  const folded = rs.some((r, i) => r.collapsed && (foldEnd(i) > i + 1 || hasLines?.(r)));
  return <>
    <button class="btn" {...keepFocus} title="Fold the whole plan to its arcs or chapters, or open it all" onClick={menu}><Icon n="list" /><span>Fold</span></button>
    {folded && <button class="btn" {...keepFocus} title="Open everything that is folded" onClick={unfoldAll}><Icon n="down" /><span>Unfold</span></button>}
  </>;
}
