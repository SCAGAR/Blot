import { maskMarkup } from './util.js';
// Prose lens: flags patterns worth a second look. It only points; it never rewrites.
// Grammar: optional check through a LanguageTool server (the public one, or your own).

const FILTER = ['just', 'really', 'very', 'quite', 'rather', 'somewhat', 'suddenly', 'simply', 'actually', 'basically', 'literally',
  'seemed', 'seems', 'seem', 'felt', 'noticed', 'realized', 'realised', 'wondered', 'decided', 'almost', 'nearly', 'slightly',
  'perhaps', 'maybe', 'somehow', 'began to', 'started to', 'managed to', 'tried to', 'a bit', 'sort of', 'kind of', 'in order to',
  'could see', 'could hear', 'could feel', 'there was', 'there were'];
const FILTER_RX = new RegExp('\\b(' + FILTER.join('|') + ')\\b', 'gi');
const NOT_ADVERB = new Set(['only', 'family', 'early', 'likely', 'unlikely', 'lonely', 'lovely', 'ugly', 'holy', 'belly', 'silly', 'fly', 'july', 'reply',
  'supply', 'apply', 'ally', 'bully', 'jelly', 'rely', 'daily', 'friendly', 'elderly', 'deadly', 'costly', 'lively', 'curly', 'hilly', 'chilly',
  'smelly', 'wobbly', 'assembly', 'anomaly', 'butterfly', 'italy', 'monopoly', 'folly', 'jolly', 'rally', 'tally', 'bodily', 'kindly', 'orderly',
  'ghostly', 'heavenly', 'worldly', 'comply', 'imply', 'multiply', 'ply', 'sly', 'gully', 'wily', 'oily', 'lily', 'emily', 'billy', 'molly', 'holly', 'sally', 'weekly', 'monthly', 'yearly', 'hourly', 'nightly', 'homely', 'beastly', 'cowardly', 'scholarly', 'unruly', 'prickly', 'crumbly', 'bubbly', 'cuddly', 'giggly', 'measly', 'pebbly', 'stubbly', 'wrinkly', 'burly', 'surly', 'gnarly', 'pearly', 'manly', 'womanly', 'saintly', 'stately', 'timely', 'shapely', 'sickly', 'bristly', 'gristly', 'thistly', 'dragonfly', 'firefly']);
const STOP = new Set(['that', 'this', 'with', 'from', 'have', 'were', 'they', 'them', 'their', 'there', 'then', 'than', 'what', 'when', 'where', 'which',
  'while', 'would', 'could', 'should', 'into', 'been', 'your', 'about', 'over', 'back', 'down', 'like', 'more', 'some', 'only', 'even', 'just',
  'still', 'will', 'said', 'through', 'before', 'after', 'again', 'around', 'because', 'other', 'himself', 'herself', 'itself', 'those', 'these',
  'here', 'much', 'such', 'very', 'does', 'didn', 'wasn', 'couldn', 'wouldn', 'hadn', 'being', 'both', 'each', 'most', 'every', 'never',
  'without', 'against', 'between', 'toward', 'towards', 'until', 'though', 'something', 'nothing', 'anything', 'everything', 'another', 'might', 'must', 'know', 'knew', 'made', 'make', 'want', 'come', 'came', 'went', 'going', 'looked', 'look', 'took', 'take', 'time', 'away', 'onto', 'upon', 'also', 'hers', 'ours', 'yours', 'theirs', 'having', 'doing', 'under', 'across', 'behind', 'above', 'below', 'along', 'once', 'ever', 'always', 'enough', 'almost', 'right', 'left', 'hand', 'hands', 'eyes', 'head', 'face']);

// blank out notes so they are never analysed, keeping every offset intact
const mask = maskMarkup;

export function analyze(text, on) {
  const src = mask(text);
  const ranges = [], counts = { filter: 0, adverb: 0, repeat: 0, long: 0, mech: 0 };
  const push = (kind, from, to, msg) => { ranges.push({ kind, from, to, msg }); counts[kind] = (counts[kind] || 0) + 1; };
  let m;

  if (on.filter) { FILTER_RX.lastIndex = 0; while ((m = FILTER_RX.exec(src))) push('filter', m.index, m.index + m[0].length, 'Filter word'); }
  if (on.adverb) {
    const rx = /\b[A-Za-z]{3,}ly\b/g;
    while ((m = rx.exec(src))) if (!NOT_ADVERB.has(m[0].toLowerCase())) push('adverb', m.index, m.index + m[0].length, 'Adverb');
  }

  // word list with positions, used for repeats and the frequency table
  const words = [];
  const wrx = /[\p{L}]+(?:[’'][\p{L}]+)*/gu;
  while ((m = wrx.exec(src))) words.push({ w: m[0].toLowerCase(), raw: m[0], from: m.index, to: m.index + m[0].length });
  const freq = {};
  const key = w => w.replace(/(’|')s$/, '').replace(/(?<=\w{4})(s|ed|ing)$/, '');
  words.forEach((x, i) => {
    x.cap = /^\p{Lu}/u.test(x.raw) && i > 0 && !/[.!?“"‘'\n]\s*$/.test(src.slice(Math.max(0, x.from - 3), x.from));
    x.k = x.w.length >= 4 && !STOP.has(x.w) && !x.cap ? key(x.w) : null;
    if (x.k) freq[x.k] = (freq[x.k] || 0) + 1;
  });
  if (on.repeat) {
    const last = {}, marked = new Set();
    words.forEach((x, i) => {
      if (!x.k) return;
      const j = last[x.k];
      if (j !== undefined && i - j <= 35) {
        if (!marked.has(j)) { marked.add(j); push('repeat', words[j].from, words[j].to, `“${words[j].raw}” repeats nearby`); }
        marked.add(i);
        push('repeat', x.from, x.to, `“${x.raw}” repeats nearby`);
      }
      last[x.k] = i;
    });
  }
  if (on.long) {
    const srx = /[^.!?…\n]+[.!?…]+["”’']*|[^.!?…\n]+$/gm;
    while ((m = srx.exec(src))) {
      const n = (m[0].match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;
      if (n > 35) { const lead = m[0].length - m[0].trimStart().length; push('long', m.index + lead, m.index + m[0].length, `Long sentence: ${n} words`); }
    }
  }
  if (on.dialogue) {
    const drx = /“[^”\n]*”?|"[^"\n]*"?/g;
    while ((m = drx.exec(src))) ranges.push({ kind: 'dialogue', from: m.index, to: m.index + m[0].length });
  }
  if (on.mech) {
    const d = /\b([\p{L}]+)\s+\1\b/giu;
    while ((m = d.exec(src))) if (!/^(had|that|her|very)$/i.test(m[1])) push('mech', m.index, m.index + m[0].length, 'Doubled word');
    const sp = /(?<=\S) {2,}(?=\S)/g;
    while ((m = sp.exec(src))) push('mech', m.index, m.index + m[0].length, 'Extra spaces');
    const bp = /(?<=[\p{L}\p{N}]) +[,.;:!?](?!\.)/gu;
    while ((m = bp.exec(src))) push('mech', m.index, m.index + m[0].length, 'Space before punctuation');
    let pos = 0;
    for (const line of src.split('\n')) {
      const o = (line.match(/“/g) || []).length, c = (line.match(/”/g) || []).length;
      if (o > c) { const i = line.lastIndexOf('“'); push('mech', pos + i, pos + i + 1, 'Quote never closes in this paragraph'); }
      const st = (line.match(/"/g) || []).length;
      if (st % 2) { const i = line.lastIndexOf('"'); push('mech', pos + i, pos + i + 1, 'Unpaired quote mark'); }
      pos += line.length + 1;
    }
  }
  const top = Object.entries(freq).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word, n]) => ({ word, n }));
  return { ranges, counts, top };
}

// ---------- grammar via LanguageTool ----------
// Markdown markers go in as "markup" so offsets in the answer still point into our text.
function annotate(text) {
  const parts = [];
  const rx = /%%.*?%%|<\/?span(?: style="color:#[0-9a-fA-F]{6}")?>|(?<===)\{[rgbyp]\}|==|\*\*|(?<![\p{L}\p{N}])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}])|^#{1,3} |^> ?/gmu;
  let last = 0, m;
  while ((m = rx.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ markup: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export async function checkGrammar(text, prefs) {
  const base = (prefs.ltUrl || 'https://api.languagetool.org/v2').replace(/\/+$/, '');
  // stay under the public server's size limit: check a few paragraphs at a time
  const chunks = [];
  let start = 0, pos = 0;
  for (const line of text.split('\n')) {
    pos += line.length + 1;
    if (pos - start > 9000) { chunks.push([start, pos]); start = pos; }
  }
  if (start < text.length) chunks.push([start, text.length]);
  const out = [];
  for (const [a, b] of chunks) {
    const piece = text.slice(a, b);
    if (!piece.trim()) continue;
    const body = new URLSearchParams({ data: JSON.stringify({ annotation: annotate(piece) }), language: prefs.ltLang || 'en-US' });
    const res = await fetch(base + '/check', { method: 'POST', body });
    if (!res.ok) throw new Error(res.status === 429 ? 'The grammar server is busy. Wait a minute and try again.' : `The grammar server answered with an error (${res.status}).`);
    const data = await res.json();
    const markupLen = piece.length - annotate(piece).reduce((n, x) => n + (x.text ? x.text.length : 0), 0);
    for (const m of data.matches || []) {
      // make sure the offset really points at the flagged words, whichever way the server counts markup
      const want = m.context ? m.context.text.substr(m.context.offset, m.context.length) : '';
      if (want && piece.substr(m.offset, m.length) !== want) {
        const i = piece.indexOf(want, m.offset);
        if (i < 0 || i - m.offset > markupLen) continue;
        m.offset = i;
      }
      const type = m.rule?.issueType === 'misspelling' ? 'spell' : /style|typograph|redundan/i.test(m.rule?.issueType || m.rule?.category?.id || '') ? 'style' : 'g';
      out.push({
        from: a + m.offset, to: a + m.offset + m.length, msg: m.message, short: m.shortMessage || m.rule?.category?.name || 'Grammar',
        reps: (m.replacements || []).slice(0, 4).map(r => r.value), type,
      });
    }
  }
  return out;
}
