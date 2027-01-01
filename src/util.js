// Small shared helpers: ids, word counts, hashing, dates, Markdown bits, file saving.

export const uid = () => {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, b => (b % 36).toString(36)).join('');
};

export function debounce(fn, ms) {
  let t = null, lastArgs = null;
  const run = () => { t = null; const a = lastArgs; lastArgs = null; fn(...(a || [])); };
  const d = (...args) => { lastArgs = args; clearTimeout(t); t = setTimeout(run, ms); };
  d.flush = () => { if (t) { clearTimeout(t); run(); } };
  d.cancel = () => { clearTimeout(t); t = null; lastArgs = null; };
  d.pending = () => t !== null;
  return d;
}

export function throttle(fn, ms) {
  let last = 0, t = null;
  return (...args) => {
    const now = Date.now();
    if (now - last >= ms) { last = now; fn(...args); }
    else if (!t) t = setTimeout(() => { t = null; last = Date.now(); fn(...args); }, ms - (now - last));
  };
}

const WORD_RE = /[\p{L}\p{N}]+(?:[’'\-][\p{L}\p{N}]+)*/gu;
// colour marks: ==text== is a yellow highlight, =={g}text== a coloured one, <span style="color:#hex">text</span> coloured type
export const HL_COLORS = ['y', 'r', 'g', 'b', 'p'];
export const TC_HEX = { r: '#d9473f', y: '#c99a1a', g: '#3a9a57' };
export const TC_KEY = Object.fromEntries(Object.entries(TC_HEX).map(([k, v]) => [v, k]));
const TAGS = /<\/?span(?: style="color:#[0-9a-fA-F]{6}")?>|(?<===)\{[rgbyp]\}/g;
export const stripTags = t => t.replace(TAGS, '');
// blank out notes and colour tags without moving any offsets
export const maskMarkup = t => t.replace(/%%.*?%%|<\/?span(?: style="color:#[0-9a-fA-F]{6}")?>|(?<===)\{[rgbyp]\}/g, m => ' '.repeat(m.length));
// Web links are Markdown's [words](https://…); pictures are ![caption](blot:id), the picture itself kept with the
// project (S.images) and found through picOf, which the store sets up.
export const RX_LINK = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g;
export const RX_PIC = /!\[([^\]\n]*)\]\(blot:([\w-]+)\)/g;
export let picOf = () => null;
export const setPicSource = f => { picOf = f; };
export const stripNotes = t => stripTags(t.replace(/%%.*?%%/g, '').replace(RX_PIC, '').replace(RX_LINK, '$1'));
export function countWords(t) {
  if (!t) return 0;
  const m = stripNotes(t).match(WORD_RE);
  return m ? m.length : 0;
}

// cyrb53: fast, good-enough content hash for change detection
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const p2 = n => String(n).padStart(2, '0');
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n).getTime());
}
export function fmtDate(key, opts = { month: 'short', day: 'numeric' }) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
export function fmtTime(ts) {
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function fmtDur(ms) {
  if (ms < 60000) return `${Math.round(ms / 1000)} sec`;
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${p2(m % 60)} min`;
}
// a short length of time: 0 min, 45 min, 2 h, 2 h 5 min
export function fmtHm(ms) {
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
export function fmtClock(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${m}:${p2(s % 60)}`;
}
// one number formatter, made once: toLocaleString() builds a new one on every call, which is slow with hundreds of rows
const NUM = typeof Intl !== 'undefined' ? new Intl.NumberFormat() : null;
export const fmtNum = n => (NUM ? NUM.format(n || 0) : String(n || 0));

export function safeName(s) {
  s = (s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '');
  if (s.length > 70) s = s.slice(0, 70).trim();
  return s || 'Untitled';
}

export const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- Markdown front matter (simple key: value, strings JSON-quoted) ----------
export function parseFM(raw) {
  raw = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const meta = {};
  if (!raw.startsWith('---\n')) return { meta, body: raw };
  const m = /\n---[ \t]*(\n|$)/.exec(raw.slice(3));
  if (!m) return { meta, body: raw };
  const head = raw.slice(4, 3 + m.index);
  let body = raw.slice(3 + m.index + m[0].length);
  if (body.startsWith('\n')) body = body.slice(1);
  for (const line of head.split('\n')) {
    const mm = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!mm) continue;
    let v = mm[2].trim();
    if (v.startsWith('"')) { try { v = JSON.parse(v); } catch { v = v.replace(/^"|"$/g, ''); } }
    else if (v.length > 1 && v.startsWith("'") && v.endsWith("'")) v = v.slice(1, -1).replace(/''/g, "'");
    else if (v.startsWith('[')) { try { v = JSON.parse(v); } catch { v = v.slice(1, -1).split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); } }
    else if (v === 'true') v = true;
    else if (v === 'false') v = false;
    meta[mm[1]] = v;
  }
  return { meta, body };
}
export function buildFM(meta) {
  const lines = [];
  for (const [k, v] of Object.entries(meta)) {
    if (v === '' || v == null || (Array.isArray(v) && !v.length)) continue;
    lines.push(`${k}: ${typeof v === 'string' || Array.isArray(v) ? JSON.stringify(v) : v}`);
  }
  return `---\n${lines.join('\n')}\n---\n\n`;
}

// ---------- Markdown → blocks / inline HTML ----------
const BREAK_RE = /^\s*(\*\s?\*\s?\*|-{3,}|_{3,}|#)\s*$/;
// A line ending in a single backslash is a line break inside its paragraph (Markdown's hard break, which Shift+Enter
// types): the next line belongs to the same block, joined with \n.
export const softEnd = line => /(^|[^\\])\\$/.test(line);
// In a file, paragraphs are separated by a blank line, as Markdown and Obsidian expect, and a blank line you left in
// a scene is an extra pair of line breaks. A soft line break (a backslash at the end of a line) stays a single break.
export const textToFile = text => text.replace(/\n/g, (m, at, all) => (all[at - 1] === '\\' && all[at - 2] !== '\\' ? m : '\n\n'));
export const fileToText = body => body.replace(/\n\n/g, '\n');
// blanks: empty lines you left between paragraphs come out as empty paragraphs (compile, copy for Royal Road);
// blank lines at the start or end of a scene never do
export function mdBlocks(text, blanks = false) {
  const out = [];
  let pos = 0, carry = null, gap = 0;
  for (const raw of text.split('\n')) {
    const from = pos;
    pos += raw.length + 1;
    const soft = softEnd(raw), line = soft ? raw.slice(0, -1) : raw;
    if (carry) {
      carry.text += '\n' + line;
      if (!soft) carry = null;
      continue;
    }
    if (!line.trim() && !soft) { if (out.length) gap++; continue; }
    if (blanks) for (; gap > 0; gap--) out.push({ type: 'blank', text: '', from });
    gap = 0;
    let m, b;
    if (BREAK_RE.test(line)) b = { type: 'break', text: line, from };
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) b = { type: 'h', level: m[1].length, text: m[2], from };
    else if ((m = /^>\s?(.*)$/.exec(line))) b = { type: 'quote', text: m[1], from };
    else b = { type: 'p', text: line, from };
    out.push(b);
    if (soft && b.type !== 'break' && b.type !== 'h') carry = b;
  }
  for (const b of out) if (b.text.includes('\n')) b.text = b.text.replace(/\n+$/, '');
  return out;
}

const RX_NOTE = /%%(.*?)%%/g;
const RX_WIKI = /\[\[([^\]\n|]+?)(?:\|([^\]\n]+?))?\]\]/g;
export const unwiki = s => s.replace(RX_WIKI, (_, a, b) => b || a);
const RX_HL = /==(?:\{([rgbyp])\})?(?=\S)(.+?)(?<=\S)==/g;
const RX_TC = /&lt;span style=&quot;color:(#[0-9a-fA-F]{6})&quot;&gt;(.+?)&lt;\/span&gt;/g;
const RX_TC_RAW = /<span style="color:#[0-9a-fA-F]{6}">(.*?)<\/span>/g;
const RX_B = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g;
const RX_I1 = /(?<![*\w])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\w])/g;
const RX_I2 = /(?<![_\w])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![_\w])/g; // like *italic*: a run of underscores (a blank to fill in) is not italic

// keep: show highlights and note markers (review views); otherwise strip them (compile)
export function inlineHtml(s, keep) {
  s = escapeHtml(unwiki(s));
  // pictures and link addresses are set aside so no mark inside an address is read as italics or a highlight
  const kept = [], put = h => `\u0007${kept.push(h) - 1}\u0007`;
  s = s.replace(RX_PIC, (_, alt, id) => { const pic = picOf(id); return pic ? put(`<img src="${pic.d}" alt="${alt}"${pic.w ? ` width="${pic.w}" height="${pic.h}"` : ''} style="max-width:100%;height:auto"/>`) : ''; });
  s = s.replace(RX_LINK, (_, t, href) => put(`<a href="${href}">`) + t + put('</a>'));
  s = s.replace(RX_NOTE, keep ? (_, t) => `<span class="r-note" title="${noteParts(t).text}">${noteParts(t).links.length ? '↗' : '✎'}</span>` : '');
  s = s.replace(RX_HL, (_, c, t) => (keep ? `<mark${c ? ` class="hl-${c}"` : ''}>${t}</mark>` : t));
  s = s.replace(RX_TC, (_, h, t) => (keep ? `<span class="tc-${TC_KEY[h.toLowerCase()] || 'r'}">${t}</span>` : t));
  s = s.replace(RX_B, '<strong>$1</strong>').replace(RX_I1, '<em>$1</em>').replace(RX_I2, '<em>$1</em>');
  if (kept.length) s = s.replace(/\u0007(\d+)\u0007/g, (_, i) => kept[+i]);
  return s.replace(/\n/g, '<br/>');
}
// plain text with all markup removed
export function inlinePlain(s) {
  return unwiki(s).replace(RX_PIC, '').replace(RX_LINK, '$1').replace(RX_NOTE, '').replace(RX_TC_RAW, '$1').replace(RX_HL, '$2').replace(RX_B, '$1').replace(RX_I1, '$1').replace(RX_I2, '$1');
}
// Markdown with only review marks removed
export function stripMarks(s) {
  return unwiki(s).replace(RX_NOTE, '').replace(RX_TC_RAW, '$1').replace(RX_HL, '$2');
}

// A note made on selected words remembers how many characters before it it is about: %%{42}the note%%. A note that
// links to other parts of the book carries their ids after that: %%{42}{>id1,id2}the note%%.
export function noteParts(s) {
  const m = /^(?:\{(\d+)\})?(?:\{>([\w-]+(?:,[\w-]+)*)\})?/.exec(s || '');
  return { span: +(m[1] || 0), links: m[2] ? m[2].split(',') : [], text: (s || '').slice(m[0].length) };
}
// highlights and notes in a text: ==highlight==%%note%% or a lone %%note%%. refFrom..refTo is what the note is about.
export function findMarks(text) {
  const out = [];
  const rx = /==(\{[rgbyp]\})?(?=\S)([^\n]+?)(?<=\S)==(?:%%([^\n]*?)%%)?|%%([^\n]*?)%%/g;
  let m;
  while ((m = rx.exec(text))) {
    const from = m.index, to = from + m[0].length;
    if (m[2] !== undefined) {
      const tag = m[1] || '', hlTo = from + tag.length + m[2].length + 4;
      const np = m[3] !== undefined ? noteParts(m[3]) : null;
      out.push({ from, to, hl: m[2], color: tag ? tag[1] : 'y', open: 2 + tag.length, note: np ? np.text : null, links: np ? np.links : [], span: np ? np.span : 0, hlTo, noteFrom: m[3] !== undefined ? hlTo : -1, refFrom: np && np.span > hlTo - from ? Math.max(0, hlTo - np.span) : from + 2 + tag.length, refTo: hlTo - 2 });
      // notes inside the highlight (==words%%note%%==). One with no {N} is about the highlight's words before it, or
      // after it when it comes first. within is the highlight it sits in.
      if (m[2].includes('%%')) {
        const a = from + 2 + tag.length;
        for (const k of m[2].matchAll(/%%([^\n]*?)%%/g)) {
          const p = noteParts(k[1]), at = a + k.index, end = at + k[0].length;
          const front = !p.span && at === a;
          let refFrom = front ? end : p.span ? Math.max(0, at - p.span) : a;
          if (refFrom >= from && refFrom < a) refFrom = a;
          out.push({ from: at, to: end, hl: null, color: null, open: 0, note: p.text, links: p.links, span: p.span, hlTo: at, noteFrom: at, refFrom, refTo: front ? hlTo - 2 : at, within: { from, open: 2 + tag.length, to: hlTo, color: tag ? tag[1] : 'y' } });
        }
      }
    } else {
      const np = noteParts(m[4]);
      out.push({ from, to, hl: null, color: null, open: 0, note: np.text, links: np.links, span: np.span, hlTo: from, noteFrom: from, refFrom: Math.max(0, from - np.span), refTo: from });
    }
  }
  return out;
}

// ---------- changing one note ----------
// Each of these gives the change to make to the text ({ from, to, insert }), so any editor, or a scene that is only
// being read, can use them. pos is where the note itself starts.
const noteAt = (text, pos) => findMarks(text).find(m => m.noteFrom === pos);
const cleanNote = t => (t || '').replace(/%%/g, '%').replace(/\s*\n\s*/g, ' ').trim();
const noteStr = (span, links, note) => `%%${span ? `{${span}}` : ''}${links.length ? `{>${links.join(',')}}` : ''}${note}%%`;
// new words or links for a note; with neither, the note goes
export function noteChange(text, pos, note, links) {
  const m = noteAt(text, pos);
  if (!m) return null;
  note = cleanNote(note ?? m.note);
  links = links || m.links;
  const insert = note || links.length ? noteStr(m.span, links, note) : '';
  return insert === text.slice(pos, m.to) ? null : { from: pos, to: m.to, insert };
}
// Highlight the words a note is about in a colour, change the colour, or (null) take the highlight off. Works for words
// over several paragraphs too, where each paragraph gets its own highlight. Also gives the note's new place.
export function noteColour(text, pos, colour) {
  const m = noteAt(text, pos);
  if (!m || m.refTo <= m.refFrom) return null;
  if (m.within) {
    // inside a highlight: that highlight changes colour, or comes off with the note remembering the words
    const h = m.within, open = colour ? '==' + (colour !== 'y' ? `{${colour}}` : '') : '', shift = open.length - h.open;
    let span = m.span && m.refFrom <= h.from ? m.span + shift : m.span;
    if (!colour && !m.span && m.refTo === pos) span = pos - m.refFrom;
    const insert = open + text.slice(h.from + h.open, pos) + noteStr(span, m.links, m.note) + text.slice(m.to, colour ? h.to : h.to - 2);
    return { from: h.from, to: h.to, insert, pos: pos + shift };
  }
  // the words before the note, whole highlights included
  let a = m.hl !== null ? Math.min(m.from, m.refFrom) : m.refFrom;
  for (const x of findMarks(text)) if (x.hl !== null && x.from < a && x.hlTo > a) a = x.from;
  let s = text.slice(a, pos), out = '', at = 0;
  for (const x of findMarks(s)) if (x.hl !== null) { out += s.slice(at, x.from) + x.hl; at = x.hlTo; }
  s = out + s.slice(at);
  const tag = colour && colour !== 'y' ? `{${colour}}` : '';
  if (colour) s = s.split(/(\n|%%[^\n]*?%%)/).map((p, i) => (i % 2 ? p : p.replace(/^(\s*(?:#{1,3} +|> ?)?)(.*?)(\s*\\?)$/, (_, x, w, y) => (w ? `${x}==${tag}${w}==${y}` : p)))).join('');
  const one = colour && !/\n|%%/.test(s) && s.startsWith('==' + tag) && s.endsWith('==');
  const insert = s + noteStr(one ? 0 : colour ? s.length : s.length, m.links, m.note);
  return { from: a, to: m.to, insert, pos: a + s.length };
}

// ---------- saving files to the device ----------
export async function saveBlob(blob, filename) {
  if (window.showSaveFilePicker) {
    try {
      const ext = filename.slice(filename.lastIndexOf('.'));
      const h = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: 'File', accept: { [blob.type.split(';')[0] || 'application/octet-stream']: [ext] } }] });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return true;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- find and replace ----------
// Straight and curly quotes find each other. Blot's own codes (a note's length and links, colours, a picture's file)
// are never part of a match.
const QUOTES = [[/['‘’]/g, "['‘’]"], [/["“”]/g, '["“”]']];
export function findRx(q, { matchCase, whole } = {}) {
  if (!q) return null;
  let s = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [a, b] of QUOTES) s = s.replace(a, b);
  return new RegExp((whole ? '(?<![\\p{L}\\p{N}])' : '') + s + (whole ? '(?![\\p{L}\\p{N}])' : ''), 'gu' + (matchCase ? '' : 'i'));
}
const RX_CODE = /%%(?:\{\d+\})?(?:\{>[\w,-]+\})?|==(?:\{[rgbyp]\})?|<\/?span[^>\n]*>|!\[[^\]\n]*\]\([^)\n]*\)/g;
export function matchesIn(text, rx) {
  if (!rx) return [];
  const hits = [...text.matchAll(rx)].filter(m => m[0]).map(m => ({ from: m.index, to: m.index + m[0].length }));
  if (!hits.length) return hits;
  const codes = [...text.matchAll(RX_CODE)].map(m => [m.index, m.index + m[0].length]);
  let k = 0;
  return hits.filter(h => { while (k < codes.length && codes[k][1] <= h.from) k++; return k >= codes.length || codes[k][0] >= h.to; });
}
// the text with those matches replaced; a note made on selected words still covers them when their length changes
export function swapIn(text, hits, w) {
  const edits = hits.map(h => ({ ...h, w }));
  for (const m of text.matchAll(/%%\{(\d+)\}/g)) {
    const grow = hits.reduce((n, h) => n + (h.from >= m.index - +m[1] && h.to <= m.index ? w.length - (h.to - h.from) : 0), 0);
    if (grow) edits.push({ from: m.index + 3, to: m.index + 3 + m[1].length, w: String(Math.max(0, +m[1] + grow)) });
  }
  let out = '', at = 0;
  for (const e of edits.sort((a, b) => a.from - b.from)) { out += text.slice(at, e.from) + e.w; at = e.to; }
  return out + text.slice(at);
}
