// Offline spell check: a built-in English word list, your own dictionary, and the names in your wiki.
import { gunzipSync, strFromU8 } from 'fflate';
import DICT from './dict.js';
import { S, fire } from './store.js';
import { wikiEntries } from './story.js';
import { maskMarkup } from './util.js';

let words = null, loading = false;
export const spellReady = () => !!words;
export function loadSpell() {
  if (words || loading) return;
  loading = true;
  setTimeout(() => {
    try { words = new Set(strFromU8(gunzipSync(Uint8Array.from(atob(DICT), c => c.charCodeAt(0)))).split('\n')); fire('spell-ready'); }
    catch (e) { console.error(e); }
  }, 300);
}
const CONTR = new Set(["can't", "won't", "shan't", "ain't", "i'm", "let's", "o'clock", "ma'am", "y'all", "'tis", "'twas"]);
const SUFFIX = ["n't", "'s", "'ll", "'re", "'ve", "'d", "'m", "s'"];
let customCache = { sig: '', set: null };
function custom() {
  const own = S.p?.settings.dict || [];
  const names = wikiEntries().flatMap(e => [e.title, ...(e.aliases || [])]).flatMap(x => x.split(/[^\p{L}'’]+/u)).filter(Boolean);
  const sig = S.p?.id + '|' + own.length + '|' + names.join(',');
  if (sig !== customCache.sig) customCache = { sig, set: new Set([...own, ...names].flatMap(w => [w, w.toLowerCase()])) };
  return customCache.set;
}
function known(w, cs) {
  if (cs.has(w)) return true;
  const l = w.toLowerCase().replace(/’/g, "'");
  if (cs.has(l) || words.has(l) || CONTR.has(l)) return true;
  for (const suf of SUFFIX) if (l.endsWith(suf) && l.length > suf.length) { const b = l.slice(0, -suf.length); if (words.has(b) || cs.has(b)) return true; }
  if (l.endsWith("in'") && words.has(l.slice(0, -1) + 'g')) return true;
  return false;
}
// in your own dictionary, or a wiki name or other name (any capitals)
export function inDictionary(w) {
  const cs = custom(), l = w.toLowerCase().replace(/’/g, "'");
  return cs.has(w) || cs.has(l) || cs.has(l.replace(/'s$/, ''));
}
// how a word is remembered when you ignore it in one scene: any capitals, with or without 's
export const ignoreWord = w => w.toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
// [{ from, to, word }]; skip: the words ignored in this scene
export function misspellings(text, skip = []) {
  if (!words) return [];
  const cs = custom(), ign = new Set(skip);
  const src = maskMarkup(text);
  const toks = [];
  const rx = /[\p{L}]+(?:['’][\p{L}]+)*['’]?/gu;
  let m;
  while ((m = rx.exec(src))) {
    let w = m[0];
    if (/['’]$/.test(w) && !/in['’]$/i.test(w)) w = w.slice(0, -1);
    const start = !/[\p{L}\p{N},;:]\s*$/u.test(src.slice(Math.max(0, m.index - 3), m.index).replace(/[“"‘'*_=(\[]+$/, ''));
    toks.push({ w, from: m.index, to: m.index + w.length, cap: /^\p{Lu}/u.test(w), start });
  }
  // a capitalised word seen mid-sentence is a name, wherever else it appears
  const names = new Set(toks.filter(t => t.cap && !t.start).map(t => t.w));
  const out = [];
  for (const t of toks) {
    if (t.w.length < 2 || t.w === t.w.toUpperCase()) continue;
    if (t.cap && (!t.start || names.has(t.w))) continue;
    if (!known(t.w, cs) && !(ign.size && ign.has(ignoreWord(t.w)))) out.push({ from: t.from, to: t.to, word: t.w });
  }
  return out;
}
const AB = "abcdefghijklmnopqrstuvwxyz'";
export function suggest(word) {
  if (!words) return [];
  const w = word.toLowerCase(), cs = custom(), out = new Set();
  const ok = c => (words.has(c) || cs.has(c)) && c !== w;
  for (let i = 0; i <= w.length; i++) {
    const a = w.slice(0, i), b = w.slice(i);
    if (b) { const c = a + b.slice(1); if (ok(c)) out.add(c); }
    if (b.length > 1) { const c = a + b[1] + b[0] + b.slice(2); if (ok(c)) out.add(c); }
    for (const ch of AB) { if (b) { const c = a + ch + b.slice(1); if (ok(c)) out.add(c); } const d = a + ch + b; if (ok(d)) out.add(d); }
    if (a && b && ok(a) && ok(b)) out.add(a + ' ' + b);
  }
  // closest in length first, then alphabetical; keep the capital if the original had one
  const cap = /^\p{Lu}/u.test(word);
  return [...out].sort((x, y) => Math.abs(x.length - w.length) - Math.abs(y.length - w.length) || (x[0] === w[0] ? -1 : 0) - (y[0] === w[0] ? -1 : 0)).slice(0, 5).map(s => (cap ? s[0].toUpperCase() + s.slice(1) : s));
}
export function addWords(list) {
  const d = (S.p.settings.dict ||= []);
  const have = new Set(d);
  let n = 0;
  for (let w of list) { w = w.split('/')[0].trim(); if (w && !/^\d+$/.test(w) && !have.has(w)) { d.push(w); have.add(w); n++; } }
  return n;
}
