// Combining two copies of the project file (the binder, outline, plan page, boards, settings, scratchpad) that were
// both changed since they last agreed. b = the copy both started from, m = this device's, t = the other device's.
// Only what differs from b counts as a change: a change made on one side is kept, and where both sides changed the
// very same thing, the newer one wins. Longer text that loses that way is collected in `lost`, never thrown away.
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const has = v => v !== undefined;
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  for (const k of Object.keys(a)) if (!same(a[k], b[k])) return false;
  for (const k of Object.keys(b)) if (has(b[k]) && !has(a[k])) return false;
  return true;
}
// a list whose items can be told apart: ids (the children of a folder), or things that carry an id (rows, lines, cards)
const keyOf = x => (typeof x === 'string' ? x : isObj(x) && typeof x.id === 'string' ? x.id : null);
const keyed = a => Array.isArray(a) && a.every(x => keyOf(x) !== null) && new Set(a.map(keyOf)).size === a.length;
const TEXTS = new Set(['text', 'notes', 'sum', 'synopsis', 'scratch']);

function mergeList(b, m, t, mine, lost) {
  const map = a => new Map(a.map(x => [keyOf(x), x]));
  const B = map(keyed(b) ? b : []), M = map(m), T = map(t);
  // the side that put things in a new order decides the order; the newer one if both did
  const inAll = a => [...a.keys()].filter(k => B.has(k) && M.has(k) && T.has(k)).join('\n');
  const mMoved = inAll(M) !== inAll(B), tMoved = inAll(T) !== inAll(B);
  const lead = mMoved === tMoved ? mine : mMoved;
  const P = lead ? M : T, O = lead ? T : M;
  // removed on the other side: it goes, unless it was changed on this one
  const stays = (k, x) => !B.has(k) || (typeof x !== 'string' && !same(B.get(k), x));
  const keys = [...P.keys()].filter(k => O.has(k) || stays(k, P.get(k)));
  let prev = null;
  for (const [k, x] of O) {
    if (!P.has(k)) { if (!stays(k, x)) continue; keys.splice(prev === null ? 0 : keys.indexOf(prev) + 1, 0, k); }
    prev = k;
  }
  return keys.map(k => (M.has(k) && T.has(k) ? merge3(B.get(k), M.get(k), T.get(k), mine, lost) : M.has(k) ? M.get(k) : T.get(k)));
}

export function merge3(b, m, t, mine, lost = [], key = '', owner = null) {
  if (same(m, t) || same(b, t)) return m;
  if (same(b, m)) return t;
  if (isObj(m) && isObj(t)) {
    const base = isObj(b) ? b : {}, out = {};
    if (m.mod && t.mod && m.mod !== t.mod) mine = m.mod > t.mod;
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      if (has(m[k]) && has(t[k])) out[k] = merge3(base[k], m[k], t[k], mine, lost, k, m);
      else {
        const v = has(m[k]) ? m[k] : t[k];
        if (has(v) && (!has(base[k]) || !same(base[k], v))) out[k] = v; // added there, or changed there and removed here
      }
    }
    return out;
  }
  if (keyed(m) && keyed(t)) return mergeList(b, m, t, mine, lost);
  const win = mine ? m : t, lose = mine ? t : m;
  if (TEXTS.has(key) && typeof lose === 'string' && lose.trim() && !String(win).includes(lose.trim()) && !lost.some(l => l.text === lose.trim()))
    lost.push({ what: key === 'scratch' ? '' : (owner && (owner.title || (key !== 'text' && owner.text))) || '', text: lose.trim() });
  return win;
}

// two whole project files; the result can be taken in like any project file from the folder
const FIELDS = ['name', 'author', 'settings', 'pass', 'scratch', 'rows', 'plan', 'followOutline', 'outline', 'beats', 'nodes'];
const pick = f => Object.fromEntries(FIELDS.map(k => [k, f?.[k]]).filter(([, v]) => v !== undefined && v !== null));
export function mergeProject(base, m, t, mineNewer) {
  const lost = [], b = pick(base), a = pick(m), c = pick(t);
  // progress belongs to one edit pass: a pass started since then replaces the older one whole
  if (a.pass && c.pass && a.pass.started !== c.pass.started) a.pass = c.pass = a.pass.started > c.pass.started ? a.pass : c.pass;
  const out = merge3(b, a, c, mineNewer, lost);
  if (lost.length) out.scratch = [out.scratch || '', ...lost.map(l => `[Changed on two devices. The other version${l.what ? ` of “${String(l.what).slice(0, 60)}”` : ''}:]\n${l.text}`)].filter(Boolean).join('\n\n');
  return { ...t, ...out, lost: undefined };
}

// Each project file counts the saves of every device it contains ({ device: saves }), so a device can tell whether a
// file from the folder already holds its own last save (it builds on it) or was written without it.
export const covers = (a = {}, b = {}) => Object.keys(b).every(d => (a[d] || 0) >= b[d]);
export const joinCounts = (a = {}, b = {}) => { const o = { ...a }; for (const d of Object.keys(b)) o[d] = Math.max(o[d] || 0, b[d]); return o; };
