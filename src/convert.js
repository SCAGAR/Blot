// Bringing other work in, and Scrivener out.
// In: Markdown, text, RTF, Word, whole folders (or zips) of those, and Scrivener projects (.scriv folder or zipped).
// Out: a zipped .scriv project (experimental: built from the published layout, not tested against Scrivener here).
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { S, N, addNode, touch, rootOf, toast, select, on, setText, addSnap, putPictures } from './store.js';
import { parseFM, safeName, unwiki, fileToText, uid, picOf, noteParts } from './util.js';

const TEXT_EXT = /\.(md|markdown|mdown|txt|text|rtf|docx|fountain)$/i;
const latin1 = u8 => new TextDecoder('windows-1252').decode(u8);
const utf8 = u8 => new TextDecoder('utf-8').decode(u8);
const naturally = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// ---------- RTF → Markdown ----------
// Keeps bold, italic and highlights; list bullets and numbers; Scrivener's headings and block quotes; table cells.
// Comments, footnotes (linked or inline) and inline annotations become Blot notes, and a picture leaves a note saying
// it was not brought over. Text written in another code page (the file's \ansicpg, or a font's \fcharset, such as
// Japanese in Shift-JIS) is decoded with that code page.
const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
const SYM = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', tab: ' ', emspace: ' ', enspace: ' ', qmspace: ' ', cell: '\u000B', zwj: '‍', zwnj: '‌' };
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'filetbl', 'revtbl', 'pgdsctbl', 'nonshppict', 'atnid', 'atnauthor', 'atndate', 'atnref', 'expandedcolortbl', 'shppict', 'mmathPr', 'wgrffmtfilter', 'fchars', 'lchars', 'bkmkstart', 'bkmkend', 'xe', 'tc', 'NeXTGraphic']);
// destinations behind \* that are read rather than skipped
const STARRED = new Set(['fldinst', 'Scrv_annot', 'annotation', 'shppict']);
// code pages: by \ansicpgN, and by a font's \fcharsetN
const CPG = { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252', 1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255', 1256: 'windows-1256', 1257: 'windows-1257', 1258: 'windows-1258', 10000: 'macintosh' };
const CHARSET = { 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 130: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const decoders = {};
const decode = (bytes, label) => {
  if (!label || label === 'windows-1252') return bytes.map(c => CP1252[c] || String.fromCharCode(c)).join('');
  try { return (decoders[label] ||= new TextDecoder(label)).decode(new Uint8Array(bytes)); } catch { return bytes.map(c => CP1252[c] || String.fromCharCode(c)).join(''); }
};
// the text of the group that starts at rtf[from] ('{'), and where it ends
const groupAt = (rtf, from) => {
  let d = 0;
  for (let j = from; j < rtf.length; j++) {
    const c = rtf[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') d++;
    else if (c === '}' && --d === 0) return rtf.slice(from, j + 1);
  }
  return rtf.slice(from);
};
const tableIn = (rtf, word) => { const k = rtf.indexOf('{\\' + word); return k < 0 ? '' : groupAt(rtf, k); };
function rtfTables(rtf) {
  const fonts = {}, colors = [], sheet = {};
  for (const m of tableIn(rtf, 'fonttbl').matchAll(/\\f(\d+)\b[^;{}]*?\\fcharset(\d+)/g)) fonts[m[1]] = CHARSET[+m[2]] || (m[2] === '2' ? 'symbol' : null);
  const ct = tableIn(rtf, 'colortbl').replace(/^\{\\colortbl/, '').replace(/\}$/, '');
  for (const e of ct.split(';').slice(0, -1)) { const r = /\\red(\d+)/.exec(e), g = /\\green(\d+)/.exec(e), b = /\\blue(\d+)/.exec(e); colors.push(r && g && b ? [+r[1], +g[1], +b[1]] : null); }
  for (const m of tableIn(rtf, 'stylesheet').matchAll(/\{[^{}]*?\\s(\d+)\b[^{};]*?\s([^\\{};][^{};]*?);?\}/g)) sheet[m[1]] = m[2].trim();
  const cp = /\\ansicpg(\d+)/.exec(rtf.slice(0, 400));
  return { fonts, colors, sheet, cp: cp ? CPG[+cp[1]] || null : null };
}
// a background colour Scrivener or Word used as a highlight, as one of Blot's five highlight colours (none for white and greys)
export function hlColour(rgb) {
  if (!rgb) return null;
  const [r, g, b] = rgb, max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 28) return null;
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return h < 20 || h >= 335 ? 'r' : h < 75 ? 'y' : h < 165 ? 'g' : h < 255 ? 'b' : 'p';
}
const tcColour = rgb => {
  if (!rgb) return null;
  const max = Math.max(...rgb), min = Math.min(...rgb);
  return max - min < 40 || max < 60 ? null : '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
};
const HEADING = /^(?:heading|title|chapter heading|chapter title)\s*([1-6])?$/i, QUOTE = /quot|epigraph/i;
// Scrivener's own markers: <$Scr_Ps::n> (paragraph style), <$Scr_H::n> (heading level), <$Scr_Cs::n> (character style)
const SCRIV_TAG = /<!?\$Scr_[A-Za-z]+::[^>\n]*>|<\$ScrKeepWithNext>/g;
const SCR_PART = /(<!?\$Scr_[A-Za-z]+::[^>\n]*>|<\$ScrKeepWithNext>)/;
export const stripScrivTags = s => (s.includes('$Scr') ? s.replace(SCRIV_TAG, '') : s);
// literal characters that would otherwise read as Blot's own marks: %% (a note), == (a highlight)
const guardText = t => t.replace(/([%=])(?=\1)/g, '$1\u2060');
const NOTE = (t, prefix = '') => { const s = oneLine(t); return s ? `\u000E${prefix}${s}\u000F` : ''; };
// formatting marks taken off, pair by pair (for headings and notes, which hold plain words)
const unmark = s => {
  for (let p = null; p !== s;) {
    p = s;
    s = s.replace(/<span style="color:#[0-9a-fA-F]{6}">(.*?)<\/span>/g, '$1').replace(/==(?:\{[rgbyp]\})?(?=\S)(.+?)(?<=\S)==/g, '$1').replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '$1')
      .replace(/(?<![*\w])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\w])/g, '$1').replace(/(?<![_\w])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![_\w])/g, '$1');
  }
  return s;
};
const oneLine = s => stripScrivTags(s).replace(/[\u0001-\u000F]/g, ' ').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();

// Italic marks only work with a space, punctuation or the line's edge on both sides (Blot's rule, as in Markdown):
// italic inside a word ("un*believ*able") cannot be written, so it is left plain rather than shown as stray marks.
function fixItalic(runs) {
  const W = /[_\w]/;
  const lastChar = k => { for (let j = k; j >= 0; j--) if (runs[j].t) return runs[j].t.slice(-1); return ''; };
  const firstChar = k => { for (let j = k; j < runs.length; j++) if (runs[j].t) return runs[j].t[0]; return ''; };
  for (let k = 0; k < runs.length;) {
    if (runs[k].x || !runs[k].i || !runs[k].t.trim()) { k++; continue; }
    let e = k;
    for (let j = k + 1; j < runs.length; j++) { const r = runs[j]; if (r.x || !r.t.trim()) continue; if (!r.i) break; e = j; }
    const span = runs.slice(k, e + 1).map(r => r.t).join('');
    const before = lastChar(k - 1), after = firstChar(e + 1);
    if ((!/^\s/.test(span) && W.test(before)) || (!/\s$/.test(span) && W.test(after))) for (let j = k; j <= e; j++) runs[j] = { ...runs[j], i: false };
    k = e + 1;
  }
  return runs;
}

// Bold, italic, a highlight and a text colour per run, written with as few marks as possible. Italic is *, as Blot
// writes it, except where that would touch a bold mark ("***" reads ambiguously): there it is _. Runs flagged x (notes
// and other markers) do not touch the formatting around them.
export function renderRuns(runs) {
  runs = fixItalic(runs);
  let out = '', pend = '', stack = [], ik = 0;
  const same = (a, b) => a.k === b.k && a.c === b.c;
  const open = m => (m.k === 'tc' ? `<span style="color:${m.c}">` : m.k === 'hl' ? (m.c === 'y' ? '==' : `=={${m.c}}`) : m.k === 'b' ? '**' : `\u0010${(m.n = ik++)}\u0011`);
  const shut = m => (m.k === 'tc' ? '</span>' : m.k === 'hl' ? '==' : m.k === 'b' ? '**' : `\u0012${m.n}\u0013`);
  for (const r of runs) {
    if (r.x) { out += pend + r.t; pend = ''; continue; }
    if (!r.t.trim()) { pend += r.t; continue; }
    const lead = r.t.match(/^\s*/)[0], core = r.t.trim(), trail = r.t.match(/\s*$/)[0];
    const want = [r.tc ? { k: 'tc', c: r.tc } : null, r.hl ? { k: 'hl', c: r.hl } : null, r.i ? { k: 'i' } : null, r.b ? { k: 'b' } : null].filter(Boolean);
    let keep = 0;
    while (keep < stack.length && want.some(w => same(w, stack[keep]))) keep++;
    let s = '';
    for (let j = stack.length - 1; j >= keep; j--) s += shut(stack[j]);
    stack = stack.slice(0, keep);
    out += s + pend + lead;
    let o = '';
    for (const w of want) if (!stack.some(m => same(m, w))) { stack.push(w); o += open(w); }
    out += o + core;
    pend = trail;
  }
  for (let j = stack.length - 1; j >= 0; j--) out += shut(stack[j]);
  out += pend;
  if (!ik) return out;
  // each italic pair: * unless an asterisk sits on either side of either mark (then _, unless an underscore does too)
  const ph = /\u0010(\d+)\u0011|\u0012(\d+)\u0013/g, star = {}, und = {};
  for (const m of out.matchAll(ph)) {
    const k = m[1] ?? m[2], a = out[m.index - 1], b = out[m.index + m[0].length];
    if (a === '*' || b === '*') star[k] = true;
    if (a === '_' || b === '_') und[k] = true;
  }
  return out.replace(ph, (_, o, c) => (star[o ?? c] && !und[o ?? c] ? '_' : '*'));
}

// Text inside Scrivener's inline footnotes and annotations is written without formatting marks: a note in Blot is plain
// words, and marks the writer typed into the note themselves (Markdown, for instance) are kept as typed.
// st.in carries over from one paragraph to the next, since a note can run across paragraphs.
const NOTE_EDGE = /\{\\Scrv_(?:fn|annot)|\\end_Scrv_(?:fn|annot)\}/g;
function plainInNotes(runs, st) {
  const out = [];
  for (const r of runs) {
    if (r.x) {
      if (r.t.startsWith('{\\Scrv_')) st.in = true;
      else if (r.t.startsWith('\\end_Scrv_')) st.in = false;
      out.push(r);
      continue;
    }
    let pos = 0;
    for (const m of r.t.matchAll(NOTE_EDGE)) {
      const before = r.t.slice(pos, m.index);
      if (before) out.push(st.in ? { t: before } : { ...r, t: before });
      out.push({ t: m[0] });
      st.in = m[0][0] === '{';
      pos = m.index + m[0].length;
    }
    const rest = r.t.slice(pos);
    if (rest) out.push(st.in ? { t: rest } : { ...r, t: rest });
  }
  return out;
}

// opts.comments { id: { text, footnote } } from a Scrivener content.comments file; opts.styles: Scrivener paragraph
// style names by index (from content.styles and styles.xml); opts.plain: no formatting marks (for notes fields)
export function rtfToMd(rtf, opts = {}) {
  if (opts && !['comments', 'styles', 'plain', 'links', 'pics'].some(k => k in opts) && Object.keys(opts).length) opts = { comments: opts }; // older callers passed comments alone
  const comments = opts.comments || {}, styles = opts.styles || [], plain = !!opts.plain, links = opts.links || {};
  const T = rtfTables(rtf);
  const deff = /\\deff(\d+)/.exec(rtf.slice(0, 300));
  const paras = [];
  let runs = [];
  let st = { b: false, i: false, hl: null, tc: null, skip: false, hidden: false, uc: 1, dest: null, field: null, own: false, star: false, f: deff ? +deff[1] : null, ps: 0, col: null, colOwn: false };
  const stack = [];
  let pending = 0, bytes = [], bytesEnc = null;
  const push = (t, x) => {
    if (st.skip || !t) return;
    if (st.col && !x) { st.col.t += t; return; }
    if (x) { runs.push({ t, x: true }); return; }
    const b = !plain && st.b, i = !plain && st.i, hl = plain ? null : st.hl, tc = plain ? null : st.tc, last = runs[runs.length - 1];
    // "=" then "=" (or "%" then "%") arriving in two pieces would still read as a mark
    if (!plain && last && !last.x && /[%=]/.test(t[0]) && last.t.endsWith(t[0])) t = '\u2060' + t;
    if (last && !last.x && last.b === b && last.i === i && last.hl === hl && last.tc === tc) last.t += t;
    else runs.push({ t, b, i, hl, tc });
  };
  const emit = t => {
    if (st.skip || st.hidden || !t) return;
    if (t.includes('\t')) t = t.replace(/\t/g, ' '); // a literal tab, as between a list's number and its text
    if (st.dest === 'inst') { st.field.inst += t; return; }
    push(st.col || plain ? t : guardText(t));
  };
  const flush = () => { if (bytes.length) { const t = decode(bytes, bytesEnc); bytes = []; emit(t); } };
  const para = soft => {
    if (st.skip) return;
    if (st.col) { st.col.t += '\n'; return; }
    paras.push({ runs, ps: st.ps, soft });
    runs = [];
  };
  const picture = at => {
    const nm = /\\nisusfilename ([^}\\]+)/.exec(rtf.slice(at, at + 400)) || /\\NeXTGraphic ([^\\}]+?)\s*\\width/.exec(rtf.slice(at, at + 400));
    // a PNG or JPEG kept inside the RTF comes in as a picture in the text
    if (opts.pics) {
      const k = rtf.indexOf('\\pict', at), b = k < 0 || k - at > 600 ? -1 : rtf.lastIndexOf('{', k);
      const g = b >= 0 ? groupAt(rtf, b) : '', type = /\\(pngblip|jpegblip)/.exec(g);
      if (type) {
        const hex = g.slice(1, -1).replace(/\{[^{}]*\}/g, '').replace(/\\[a-zA-Z]+-?\d* ?/g, '').replace(/[^0-9a-fA-F]/g, '');
        if (hex.length > 64 && hex.length % 2 === 0) {
          let bin = '';
          for (let j = 0; j < hex.length; j += 2) bin += String.fromCharCode(parseInt(hex.substr(j, 2), 16));
          const num = rx => { const m = rx.exec(g); return m ? +m[1] : 0; };
          const w = Math.round(num(/\\picwgoal(\d+)/) / 15) || num(/\\picw(\d+)/) || 0, h = Math.round(num(/\\pichgoal(\d+)/) / 15) || num(/\\pich(\d+)/) || 0;
          const id = uid();
          opts.pics.push({ id, d: `data:image/${type[1] === 'pngblip' ? 'png' : 'jpeg'};base64,${btoa(bin)}`, w, h });
          push(`![${nm ? nm[1].trim().replace(/\.[a-z0-9]+$/i, '').replace(/[\[\]]/g, '') : ''}](blot:${id})`, true);
          return;
        }
      }
    }
    push(NOTE(`Picture not brought over${nm ? ': ' + nm[1].trim() : ''}`), true);
  };
  const tail = k => runs.map(r => r.t).join('').slice(-k);
  const n = rtf.length;
  let i = 0;
  while (i < n) {
    const c = rtf[i];
    if (bytes.length && !(c === '\\' && rtf[i + 1] === "'")) flush();
    if (c === '{') { stack.push(st); st = { ...st, own: false, star: false, colOwn: false }; i++; continue; }
    if (c === '}') {
      const was = st;
      st = stack.pop() || st;
      if (was.own && was.field && was.field.started && !st.skip) push('\u0002' + (was.field.id || '') + '\u0003', true);
      if (was.colOwn && was.col && !st.skip) {
        const t = was.col.t;
        if (st.col) st.col.t += t; else push(NOTE(t, was.col.kind === 'fn' ? 'Footnote: ' : ''), true);
      }
      i++;
      continue;
    }
    if (c === '\\') {
      const nx = rtf[i + 1];
      if (nx === '\\' || nx === '{' || nx === '}') { if (pending) pending--; else emit(nx); i += 2; continue; }
      if (nx === "'") {
        const code = parseInt(rtf.substr(i + 2, 2), 16);
        i += 4;
        if (pending) { pending--; continue; }
        if (isNaN(code) || st.skip || st.hidden) continue;
        const enc = (st.f != null && T.fonts[st.f]) || T.cp;
        if (enc === 'symbol') { emit(code === 0xb7 ? '•' : CP1252[code] || String.fromCharCode(code)); continue; }
        if (bytes.length && bytesEnc !== enc) flush();
        bytesEnc = enc;
        bytes.push(code);
        continue;
      }
      if (nx === '*') { st.star = true; i += 2; continue; }
      if (nx === '~') { emit(' '); i += 2; continue; }
      if (nx === '-') { i += 2; continue; }
      if (nx === '_') { emit('‑'); i += 2; continue; }
      if (nx === '\n' || nx === '\r') { para(); i += 2; continue; }
      const m = /^([a-zA-Z_]+)(-?\d+)? ?/.exec(rtf.slice(i + 1, i + 48));
      if (!m) { i += 2; continue; }
      const at = i;
      i += 1 + m[0].length;
      const w = m[1], arg = m[2] !== undefined ? parseInt(m[2], 10) : null;
      if (st.star) {
        st.star = false;
        if (!STARRED.has(w)) { st.skip = true; continue; }
      }
      if (w === 'shppict' || w === 'NeXTGraphic' || (w === 'pict' && !st.skip)) { if (!st.skip) picture(at); st.skip = true; continue; }
      if (SKIP.has(w)) { st.skip = true; continue; }
      switch (w) {
        case 'par': case 'sect': case 'page': case 'row': para(); break;
        case 'line': para(true); break;
        case 'pard': st.ps = 0; break;
        case 's': st.ps = arg ?? 0; break;
        case 'f': st.f = arg; break;
        case 'b': st.b = arg !== 0; break;
        case 'i': st.i = arg !== 0; break;
        case 'cb': case 'highlight': case 'chcbpat': st.hl = arg ? hlColour(T.colors[arg]) : null; break;
        case 'cf': st.tc = arg ? tcColour(T.colors[arg]) : null; break;
        case 'plain': st.b = false; st.i = false; st.hidden = false; st.hl = null; st.tc = null; break;
        case 'v': st.hidden = arg !== 0; break; // hidden text
        case 'u': {
          let code = arg;
          if (code < 0) code += 65536;
          pending = st.uc;
          if (code === 0x2028) para(true); // a line break inside a paragraph (Shift+Return on a Mac)
          else if (code === 0x2029) para();
          else emit(String.fromCharCode(code));
          break;
        }
        case 'uc': st.uc = arg ?? 1; break;
        case 'field': st.field = { inst: '', started: false, id: '' }; st.own = true; break;
        case 'fldinst': if (st.field) st.dest = 'inst'; else st.skip = true; break;
        case 'fldrslt':
          st.dest = null;
          if (st.field && !st.field.started) {
            st.field.started = true;
            const cmt = /scrivcmt:\/\/([^"\s}]+)/i.exec(st.field.inst), lnk = /scrivlnk:\/\/([^"\s}]+)/i.exec(st.field.inst), web = /HYPERLINK\s+"((?:https?:\/\/|mailto:)[^"\s]+)"/i.exec(st.field.inst);
            st.field.id = cmt ? cmt[1] : lnk ? 'L:' + lnk[1] : web && !plain ? 'W:' + web[1] : '';
            push('\u0001', true);
          }
          break;
        // a standard RTF footnote, or a Word comment: kept as a note at that spot
        case 'footnote': st.col = { t: '', kind: 'fn' }; st.colOwn = true; break;
        case 'annotation': st.col = { t: '', kind: 'cmt' }; st.colOwn = true; break;
        // Scrivener inline annotations and footnotes written as real control words (the usual form is escaped text, below)
        case 'Scrv_annot': push('{\\Scrv_annot', true); break;
        case 'end_Scrv_annot': push('\\end_Scrv_annot}', true); break;
        case 'Scrv_fn': push('{\\Scrv_fn', true); break;
        case 'end_Scrv_fn': push('\\end_Scrv_fn}', true); break;
        case 'text': case 'color': if (/\{\\Scrv_annot(?:(?!\\end_Scrv_annot)[\s\S])*$/.test(tail(300))) push('\\' + w, true); break;
        default: if (SYM[w]) emit(SYM[w]);
      }
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    let j = i;
    while (j < n && rtf[j] !== '\\' && rtf[j] !== '{' && rtf[j] !== '}' && rtf[j] !== '\r' && rtf[j] !== '\n') j++;
    let t = rtf.slice(i, j);
    i = j;
    if (pending) { const k = Math.min(pending, t.length); t = t.slice(k); pending -= k; }
    emit(t);
  }
  flush();
  paras.push({ runs, ps: st.ps });

  // each paragraph: its Scrivener paragraph style (open at its first visible character) or RTF style decides
  // whether it is a heading or a block quote
  // (style markers inside an inline note style the note, not the paragraph)
  let curPs = null, curH = null, inNote = false;
  const noteSt = { in: false };
  const lines = [];
  for (const p of paras) {
    let ps = null, h = null, seen = false;
    for (const part of p.runs.map(r => r.t).join('').split(SCR_PART)) {
      const tm = /^<(!?)\$Scr_(Ps|H)::(\d+)>$/.exec(part);
      if (tm) {
        if (inNote) continue;
        const v = +tm[3];
        if (tm[2] === 'Ps') curPs = tm[1] ? (curPs === v ? null : curPs) : v;
        else curH = tm[1] ? (curH === v ? null : curH) : v;
        continue;
      }
      if (!seen && !inNote && part.replace(/[\u0001-\u000F]/g, '').trim()) { seen = true; ps = curPs; h = curH; }
      const o = part.lastIndexOf('{\\Scrv_'), e = part.lastIndexOf('\\end_Scrv_');
      if (o > e) inNote = true; else if (e > o) inNote = false;
    }
    // the markers go before the marks are written, so nothing is left wrapped around an empty marker
    let s = renderRuns(plainInNotes(p.runs, noteSt).map(r => (r.x ? r : { ...r, t: stripScrivTags(r.t) })).filter(r => r.x || r.t));
    const name = (ps != null && styles[ps]) || T.sheet[p.ps] || '';
    const hm = HEADING.exec(name.trim());
    const level = h || (hm ? +(hm[1] || 1) : 0);
    s = s.replace(/\u000B\s*$/, '').replace(/\u000B/g, ' | ').replace(/[  ]+$/, '').replace(/^[  ]+/, '');
    if (!s.replace(/[\u0001-\u000F]/g, '').trim()) { if (/[\u000E\u0001\u0002{\\]/.test(s)) lines.push(s); else if (plain) lines.push(''); continue; }
    if (!plain) {
      if (level && level <= 6) s = '#'.repeat(level) + ' ' + unmark(s);
      else if (QUOTE.test(name)) s = '> ' + s;
      if (/(^|[^\\])\\$/.test(s)) s += '\u2060'; // a literal backslash at the end is not a line break
      if (p.soft) s += '\\';
    }
    lines.push(s);
  }
  let out = lines.join('\n').replace(/\\$/, '');
  // Scrivener's inline footnotes and annotations, as stored in its files (escaped text) or as control words
  out = out.replace(/\{\\Scrv_fn\s*=?([\s\S]*?)\\end_Scrv_fn\}/g, (_, t) => NOTE(t, 'Footnote: '));
  out = out.replace(/\{\\Scrv_annot([\s\S]*?)\\end_Scrv_annot\}/g, (_, t) => {
    t = /\\text\s*=/.test(t) ? t.replace(/^[\s\S]*?\\text\s*=/, '') : t.replace(/^\s*\\color\s*=\s*(\{[^}]*\}|[=\d.\s]*)/, '');
    return NOTE(t);
  });
  // linked comments and footnotes: the words they are attached to, then the note
  out = out.replace(/\u0001([\s\S]*?)\u0002([^\u0003]*)\u0003/g, (_, t, id) => {
    // a link to another document: kept as a wiki link when that document is a wiki entry
    if (id.startsWith('W:')) return t.trim() && !/[\n\[\]]/.test(t) ? `[${unmark(t).trim()}](${id.slice(2)})` : t;
    if (id.startsWith('L:')) {
      const to = links[id.slice(2).toLowerCase()];
      return to && t.trim() && !/[\n\[\]|]/.test(t) && !plain ? (unmark(t).trim() === to ? `[[${to}]]` : `[[${to}|${unmark(t).trim()}]]`) : t;
    }
    const c = id && comments[id];
    const body = c ? oneLine(typeof c === 'string' ? c : c.text || '') : '';
    if (!body) return t;
    if (c.footnote) return `${t}\u000EFootnote: ${body}\u000F`;
    const tag = c.color && c.color !== 'y' ? `{${c.color}}` : '';
    return t.trim() && !plain && !/\n|==/.test(t) ? `==${tag}${t}==\u000E${body}\u000F` : `${t}\u000E${body}\u000F`;
  });
  out = out.replace(/(\u000EPicture not brought over[^\u000F]*\u000F)\s*¬/g, '$1');
  out = out.replace(/\u000E([\s\S]*?)\u000F/g, (_, t) => (!t.trim() ? '' : plain ? ` (${t})` : `%%${t}%%`));
  out = out.replace(/[\u0001-\u0003\u000B\u000E\u000F]/g, '');
  return (plain ? out.replace(/\n{3,}/g, '\n\n') : out.replace(/^\s*\n/, '')).trim();
}

// ---------- Word (.docx) → Markdown ----------
export function docxToMd(u8) {
  const z = unzipSync(u8, { filter: f => f.name === 'word/document.xml' || f.name === 'word/footnotes.xml' });
  if (!z['word/document.xml']) throw new Error('That Word file could not be read.');
  const doc = new DOMParser().parseFromString(utf8(z['word/document.xml']), 'application/xml');
  // footnotes come in as notes where their number was
  const notes = {};
  if (z['word/footnotes.xml']) {
    const fx = new DOMParser().parseFromString(utf8(z['word/footnotes.xml']), 'application/xml');
    for (const f of fx.getElementsByTagName('w:footnote')) notes[f.getAttribute('w:id')] = [...f.getElementsByTagName('w:t')].map(t => t.textContent).join('');
  }
  const on = (rpr, tag) => { const e = rpr && rpr.getElementsByTagName(tag)[0]; if (!e) return false; const v = e.getAttribute('w:val'); return v !== '0' && v !== 'false' && v !== 'none'; };
  const hlOf = rpr => { const e = rpr && rpr.getElementsByTagName('w:highlight')[0]; const v = e && e.getAttribute('w:val'); return !v || v === 'none' ? null : { yellow: 'y', red: 'r', green: 'g', brightGreen: 'g', blue: 'b', cyan: 'b', magenta: 'p', darkMagenta: 'p', darkYellow: 'y' }[v] || 'y'; };
  const lines = [];
  for (const p of doc.getElementsByTagName('w:p')) {
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
    if (/^(Title|Byline|Subtitle)$/i.test(style)) continue;
    const runs = [];
    const walk = el => {
      for (const ch of el.childNodes) {
        if (ch.nodeType !== 1) continue;
        const tag = ch.nodeName;
        if (tag === 'w:del' || tag === 'w:pPr') continue;
        if (tag === 'w:r') {
          const rpr = ch.getElementsByTagName('w:rPr')[0];
          let t = '';
          for (const k of ch.childNodes) {
            if (k.nodeName === 'w:t') t += k.textContent;
            else if (k.nodeName === 'w:tab' || k.nodeName === 'w:br') t += ' ';
            else if (k.nodeName === 'w:noBreakHyphen') t += '‑';
            else if (k.nodeName === 'w:footnoteReference') { const fid = k.getAttribute('w:id'); if (t) { runs.push({ t: guardText(t), b: on(rpr, 'w:b'), i: on(rpr, 'w:i'), hl: hlOf(rpr) }); t = ''; } if (notes[fid]?.trim()) runs.push({ t: `%%Footnote: ${oneLine(notes[fid])}%%`, x: true }); }
          }
          if (t) runs.push({ t: guardText(t), b: on(rpr, 'w:b'), i: on(rpr, 'w:i'), hl: hlOf(rpr) });
        } else walk(ch);
      }
    };
    walk(p);
    let text = renderRuns(runs).trim();
    if (!text) continue;
    if (p.getElementsByTagName('w:numPr').length && !/^\d+\.|^[•\-]/.test(text)) text = '• ' + text;
    if (/^(Heading ?1|heading1|Chapter|ChapterHeading)$/i.test(style)) text = '# ' + text.replace(/\*\*|(?<![\w_])_(?=\S)|(?<=\S)_(?![\w_])/g, '');
    else if (/^(Heading ?2|heading2|Scene|SceneHeading)$/i.test(style)) text = '## ' + text.replace(/\*\*|(?<![\w_])_(?=\S)|(?<=\S)_(?![\w_])/g, '');
    else if (/^(Quote|Block ?Quote|IntenseQuote)$/i.test(style)) text = '> ' + text;
    lines.push(text);
  }
  return lines.join('\n');
}

// any supported file → Markdown text (null when the type is not supported)
export function toMarkdownText(name, u8) {
  if (/\.docx$/i.test(name)) return stripScrivTags(docxToMd(u8));
  if (/\.rtf$/i.test(name)) return rtfToMd(latin1(u8));
  if (TEXT_EXT.test(name)) return stripScrivTags(utf8(u8).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'));
  return null;
}

// Scenes imported before this fix still carry the tags: remove them once when the project opens.
// Each changed scene keeps its old text in History, and the change does not count as writing.
on('project-loaded', p => {
  if (p.settings.scrivTagsCleaned) return;
  setTimeout(() => {
    if (S.p !== p) return;
    let n = 0;
    for (const [id, t] of Object.entries(S.texts)) {
      if (typeof t !== 'string' || !t.includes('$Scr_') || !N(id)) continue;
      const clean = t.replace(SCRIV_TAG, '').replace(/^[ \t]+|[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim();
      if (clean !== t) { addSnap(id, t, 'Before removing Scrivener style tags'); setText(id, clean, 'tool'); n++; }
    }
    p.settings.scrivTagsCleaned = true;
    touch('light');
    if (n) toast(`Removed Scrivener's hidden style tags from ${n} scene${n > 1 ? 's' : ''}. The old text is in each scene's History.`);
  }, 800);
});

// ---------- one file at a time (the original import rules) ----------
const pretty = s => { s = s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
const titleOf = name => name.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+(?=\S)/, '').trim() || 'Untitled';

function importText(name, raw, target, chapters, counts) {
  const { meta, body } = parseFM(raw);
  const text = fileToText(body.replace(/\r\n?/g, '\n')).trim(); // a blank line between paragraphs is just the break between them
  const base = name.replace(/\.[^.]+$/, '');
  const m = /^ch(?:apter)?[\s._-]*(\d+)(?:[\s._-]*s(?:cene)?[\s._-]*(\d+))?[\s._-]*(.*)$/i.exec(base);
  const h1 = (text.match(/^# .+$/gm) || []).length;
  if (m) {
    const num = parseInt(m[1], 10);
    const ch = (chapters[num] ||= addNode(target, 'folder', { title: 'Chapter ' + num, quiet: true }));
    addNode(ch, 'doc', { title: pretty(m[3]) || (m[2] ? 'Scene ' + parseInt(m[2], 10) : 'Chapter ' + num), text, quiet: true });
    counts.scenes++;
  } else if (h1 >= 2) {
    // one long file: each "# Heading" becomes a chapter, each "## Heading" a scene
    for (const part of text.split(/^(?=# )/m)) {
      const hm = /^# (.+)\n?/.exec(part);
      if (!hm) { if (part.trim()) { addNode(target, 'doc', { title: pretty(base), text: part.trim(), quiet: true }); counts.scenes++; } continue; }
      const ch = addNode(target, 'folder', { title: hm[1].trim(), quiet: true });
      counts.folders++;
      const subs = part.slice(hm[0].length).split(/^(?=## )/m).filter(x => x.trim());
      subs.forEach((sub, i) => {
        const sm = /^## (.+)\n?/.exec(sub);
        addNode(ch, 'doc', { title: sm ? sm[1].trim() : subs.length > 1 ? 'Scene ' + (i + 1) : hm[1].trim(), text: (sm ? sub.slice(sm[0].length) : sub).trim(), quiet: true });
        counts.scenes++;
      });
    }
  } else {
    addNode(target, 'doc', { title: (typeof meta.title === 'string' && meta.title) || titleOf(name), text, quiet: true, meta: pickMeta(meta) });
    counts.scenes++;
  }
}
const pickMeta = meta => {
  const out = {};
  for (const k of ['status', 'label', 'pov', 'synopsis']) if (typeof meta[k] === 'string' && meta[k]) out[k] = meta[k];
  return out;
};

// ---------- a whole folder (picked, or zipped): subfolders become folders, files become scenes ----------
// entries: [{ path: 'Draft/Chapter 1/Scene.md', read: () => Promise<Uint8Array> }]
async function importTree(entries, target, label, counts) {
  entries = entries.filter(e => !e.path.split('/').some(seg => seg.startsWith('.') || seg === '_blot' || seg === '__MACOSX'));
  // drop one shared top folder (zips usually have one)
  const firsts = new Set(entries.map(e => e.path.split('/')[0]));
  if (firsts.size === 1 && entries.every(e => e.path.includes('/'))) {
    label = [...firsts][0] || label;
    entries = entries.map(e => ({ ...e, path: e.path.slice(e.path.indexOf('/') + 1) }));
  }
  const root = { dirs: new Map(), files: [] };
  for (const e of entries) {
    const parts = e.path.split('/');
    let d = root;
    for (const seg of parts.slice(0, -1)) { if (!d.dirs.has(seg)) d.dirs.set(seg, { dirs: new Map(), files: [] }); d = d.dirs.get(seg); }
    d.files.push({ name: parts[parts.length - 1], read: e.read });
  }
  const inNotes = rootOf(target) === 'notes';
  // a "Draft" or "Manuscript" folder at the top holds the book; anything beside it is research and notes
  const draftKey = !inNotes && [...root.dirs.keys()].find(k => /^(draft|manuscript)$/i.test(k));
  const build = async (dir, parent) => {
    const fileByTitle = new Map(dir.files.filter(f => TEXT_EXT.test(f.name)).map(f => [titleOf(f.name).toLowerCase(), f]));
    const items = [
      ...[...dir.dirs.keys()].map(k => ({ kind: 'dir', key: k })),
      ...dir.files.map(f => ({ kind: 'file', key: f.name, f })),
    ].sort((a, b) => naturally(a.key.replace(/\.[^.]+$/, ''), b.key.replace(/\.[^.]+$/, '')) || (a.kind === 'dir' ? -1 : 1));
    const used = new Set();
    for (const it of items) {
      if (it.kind === 'dir') {
        const fid = addNode(parent, 'folder', { title: titleOf(it.key + '.x'), quiet: true });
        counts.folders++;
        // "Chapter 1.md" next to a "Chapter 1" folder is that folder's own text: it goes inside, first
        const own = fileByTitle.get(titleOf(it.key + '.x').toLowerCase());
        if (own) { used.add(own); await addFile(own, fid); }
        await build(dir.dirs.get(it.key), fid);
      } else if (!used.has(it.f)) await addFile(it.f, parent);
    }
  };
  const addFile = async (f, parent) => {
    if (!TEXT_EXT.test(f.name)) { counts.skipped++; return; }
    const md = toMarkdownText(f.name, await f.read());
    if (md == null) { counts.skipped++; return; }
    const { meta, body } = parseFM(md);
    addNode(parent, 'doc', { title: (typeof meta.title === 'string' && meta.title) || titleOf(f.name), text: body.trim(), quiet: true, meta: pickMeta(meta) });
    counts.scenes++;
  };
  if (draftKey) {
    await build(root.dirs.get(draftKey), target);
    root.dirs.delete(draftKey);
    if (root.dirs.size || root.files.length) {
      const nid = addNode('notes', 'folder', { title: `Imported from ${label}`, quiet: true });
      await build(root, nid);
    }
  } else await build(root, target);
}

// ---------- Scrivener projects (.scriv) ----------
const rgbHex = s => {
  const v = (s || '').trim().split(/\s+/).map(Number);
  if (v.length < 3 || v.some(isNaN)) return '#8b94a8';
  return '#' + v.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
};
const normPath = p => p.replace(/\\/g, '/');
// files a Mac adds to zips (__MACOSX, ._name) and hidden files
const junk = p => normPath(p).split('/').some(seg => seg === '__MACOSX' || (seg.startsWith('.') && seg !== '.' && seg !== '..'));
// Each document's files, found by name wherever the project sits inside the folder or zip
// (and whichever way the zip wrote its slashes).
function scrivIndex(entries) {
  const data = new Map(), docs = new Map(), snaps = new Map();
  for (const e of entries) {
    const p = normPath(e.path);
    let m = /(?:^|\/)files\/data\/([^/]+)\/([^/]+)$/i.exec(p);
    if (m) { const k = m[1].toLowerCase(); if (!data.has(k)) data.set(k, {}); data.get(k)[m[2].toLowerCase()] = e; continue; }
    m = /(?:^|\/)files\/docs\/([^/]+)$/i.exec(p);
    if (m) { docs.set(m[1].toLowerCase(), e); continue; }
    m = /(?:^|\/)snapshots\/([^/]+)\.snapshots\/([^/]+)$/i.exec(p);
    if (m) { const k = m[1].toLowerCase(); if (!snaps.has(k)) snaps.set(k, {}); snaps.get(k)[m[2].toLowerCase()] = e; }
  }
  return { data, docs, snaps, size: data.size + docs.size };
}
// the project file to read: "Name.scriv/Name.scrivx" first; never a stray copy inside Files or a Mac's __MACOSX folder
export function pickScrivx(paths) {
  const score = p => {
    const segs = normPath(p).split('/'), file = segs[segs.length - 1], dir = segs[segs.length - 2] || '';
    let s = 0;
    if (dir.toLowerCase() === file.toLowerCase().replace(/\.scrivx$/, '.scriv')) s += 100;
    else if (/\.scriv$/i.test(dir)) s += 50;
    if (segs.some(x => /^files$/i.test(x))) s -= 200;
    return s - segs.length;
  };
  const c = paths.filter(p => /\.scrivx$/i.test(p) && !junk(p)).sort((a, b) => score(b) - score(a) || a.length - b.length);
  return c;
}
// a PNG's, GIF's or JPEG's width and height, read from its first bytes
export function picSize(u8) {
  if (u8[0] === 0x89 && u8[1] === 0x50) return [(u8[16] << 24 | u8[17] << 16 | u8[18] << 8 | u8[19]) >>> 0, (u8[20] << 24 | u8[21] << 16 | u8[22] << 8 | u8[23]) >>> 0];
  if (u8[0] === 0x47 && u8[1] === 0x49) return [u8[6] | u8[7] << 8, u8[8] | u8[9] << 8];
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    for (let i = 2; i < u8.length - 9;) {
      if (u8[i] !== 0xff) { i++; continue; }
      const mk = u8[i + 1], len = u8[i + 2] << 8 | u8[i + 3];
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return [u8[i + 7] << 8 | u8[i + 8], u8[i + 5] << 8 | u8[i + 6]];
      i += 2 + len;
    }
  }
  return [0, 0];
}
// "2024-11-25 20:54:07 -0300" → milliseconds
const scrivDate = s => {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?\s*([+-])(\d\d):?(\d\d)/.exec((s || '').trim());
  const t = m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${m[7]}${m[8]}:${m[9]}`) : Date.parse(s);
  return isNaN(t) ? null : t;
};
const POV_FIELD = /^(pov|p\.o\.v\.?|point of view|viewpoint|pov character|viewpoint character)$/i;

async function importScrivener(entries, target, counts) {
  entries = entries.filter(e => !junk(e.path));
  const cands = pickScrivx(entries.map(e => e.path));
  const sx = entries.find(e => e.path === cands[0]);
  const sxPath = normPath(sx.path);
  const base = sxPath.includes('/') ? sxPath.slice(0, sxPath.lastIndexOf('/') + 1).toLowerCase() : '';
  // other projects in the same zip or folder (stray copies inside a project do not count)
  const others = new Set(cands.slice(1).filter(p => !normPath(p).toLowerCase().startsWith(base) && /\.scriv\/[^/]+$/i.test(normPath(p))).map(p => normPath(p).split('/').slice(-2, -1)[0]));
  // prefer this project's own files when the folder holds more than one project
  const mine = entries.filter(e => normPath(e.path).toLowerCase().startsWith(base));
  let index = scrivIndex(mine);
  if (!index.size) index = scrivIndex(entries);
  const stats = { found: 0, empty: 0, failed: 0, blank: 0, snaps: 0, pictures: 0 };
  const rd = async e => {
    if (!e) return null;
    try { const u = await e.read(); if (!u || !u.length) { stats.empty++; return null; } return u; }
    catch { stats.failed++; return null; }
  };
  const xml = new DOMParser().parseFromString(utf8(await sx.read()), 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) throw new Error('The Scrivener project file could not be read.');
  const filesOf = item => {
    const uuid = (item.getAttribute('UUID') || '').toLowerCase(), id = (item.getAttribute('ID') || '').toLowerCase();
    const d = (uuid && index.data.get(uuid)) || {};
    const dk = n => (id && index.docs.get(id + n)) || (uuid && index.docs.get(uuid + n));
    return {
      content: d['content.rtf'] || dk('.rtf'), plain: d['content.txt'] || d['content.md'] || dk('.txt'),
      synopsis: d['synopsis.txt'] || dk('_synopsis.txt'), notes: d['notes.rtf'] || dk('_notes.rtf'), comments: d['content.comments'] || dk('.comments'),
      styles: d['content.styles'], snaps: index.snaps.get(uuid) || index.snaps.get(id) || null, image: d['content.png'] || d['content.jpg'] || d['content.jpeg'] || d['content.gif'],
    };
  };
  // nothing to read: stop before adding an empty copy of the binder
  const texts = [...xml.getElementsByTagName('BinderItem')].filter(b => (b.getAttribute('Type') || 'Text') === 'Text');
  if (texts.length && !texts.some(b => { const f = filesOf(b); return f.content || f.plain; })) {
    const name = sxPath.split('/').pop().replace(/\.scrivx$/i, '');
    const sawData = entries.some(e => /(^|\/)files\/(data|docs)\//i.test(normPath(e.path)));
    throw new Error(`Found the Scrivener project “${name}” and its ${texts.length} documents, but ${sawData ? 'none of their text files matched' : 'not the folder inside it that holds the text (Files > Data)'}. Nothing was imported. `
      + (sawData ? 'Try exporting from Scrivener instead (File > Export > Files, as RTF or Markdown) and import that folder.'
        : 'On the tablet the folder picker sometimes cannot see inside a project’s subfolders. Zip the .scriv folder (in My Files, press and hold it, then Compress) and import the zip with “Import files”.'));
  }
  const kids = (el, tag) => [...el.children].filter(c => c.nodeName === tag);
  const kid = (el, tag) => kids(el, tag)[0];
  const txt = (el, tag) => (el && kid(el, tag)?.textContent.trim()) || '';

  // paragraph style names by ID (Files/styles.xml); each document lists the IDs it uses in content.styles
  const styleNames = {};
  const sxml = mine.find(e => /(^|\/)files\/styles\.xml$/i.test(normPath(e.path)));
  if (sxml) {
    const u = await rd(sxml);
    if (u) for (const m of utf8(u).matchAll(/<Style\b([^>]*)>/g)) {
      const nm = /\bName="([^"]*)"/.exec(m[1]), id = /\bID="([^"]*)"/.exec(m[1]);
      if (nm && id) styleNames[id[1]] = nm[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    }
  }
  const stylesFrom = list => (list || '').split(',').map(x => styleNames[x.trim()] || '');

  // labels and statuses: matched to Blot's own by name (ignoring case); only the ones in use are added
  const set = S.p.settings;
  const labelDefs = {}, statusDefs = {};
  for (const l of xml.querySelectorAll('LabelSettings Labels Label')) {
    const id = l.getAttribute('ID'), name = l.textContent.trim();
    if (id !== '-1' && name && !/^no label$/i.test(name)) labelDefs[id] = { name, color: rgbHex(l.getAttribute('Color')) };
  }
  for (const s of xml.querySelectorAll('StatusSettings StatusItems Status')) {
    const id = s.getAttribute('ID'), name = s.textContent.trim();
    if (id !== '-1' && name && !/^no status$/i.test(name)) statusDefs[id] = { name, color: '#8b94a8' };
  }
  const useDef = (list, def, add) => {
    if (!def) return '';
    const have = list.find(x => x.name.trim().toLowerCase() === def.name.toLowerCase());
    if (have) return have.name;
    if (add) list.push({ name: def.name, color: def.color });
    return def.name;
  };
  // custom metadata fields (List fields store an option's ID) and keywords (nested, by ID)
  const fields = {};
  for (const f of xml.querySelectorAll('CustomMetaDataSettings MetaDataField')) {
    const options = {};
    for (const o of f.getElementsByTagName('Option')) options[o.getAttribute('ID')] = o.textContent.trim();
    fields[f.getAttribute('ID')] = { title: txt(f, 'Title') || f.getAttribute('ID'), type: f.getAttribute('Type') || 'Text', options };
  }
  const keywords = {};
  for (const k of kids(xml.documentElement, 'Keywords')) for (const w of k.getElementsByTagName('Keyword')) keywords[w.getAttribute('ID')] = txt(w, 'Title');

  const pics = []; // pictures found in the text and picture documents, saved together at the end
  // documents exported from Blot's wiki: links to them come back as wiki links
  const links = {};
  {
    const titles = new Map([...xml.getElementsByTagName('BinderItem')].map(b => [(b.getAttribute('UUID') || '').toLowerCase(), kid(b, 'Title')?.textContent.trim() || '']));
    for (const [uuid, f] of index.data) {
      if (!f['notes.rtf'] || !titles.get(uuid)) continue;
      const u = await rd(f['notes.rtf']);
      if (u && latin1(u).includes('Blot wiki: ')) links[uuid] = titles.get(uuid);
    }
  }
  const readComments = u => {
    const out = {};
    const add = (id, attrs, body) => {
      body = body.trim();
      const text = body.startsWith('{\\rtf') ? rtfToMd(body, { plain: true }) : body.replace(/<[^>]+>/g, '');
      const rgb = (attrs.color || '').trim().split(/\s+/).map(Number);
      out[id] = { text, footnote: /^yes$/i.test(attrs.footnote || ''), color: rgb.length >= 3 && !rgb.some(isNaN) ? hlColour(rgb.slice(0, 3).map(v => Math.round(v * 255))) : null };
    };
    const src = utf8(u);
    const doc = new DOMParser().parseFromString(src, 'application/xml');
    if (!doc.getElementsByTagName('parsererror').length) {
      for (const c of doc.getElementsByTagName('Comment')) add(c.getAttribute('ID'), { footnote: c.getAttribute('Footnote'), color: c.getAttribute('Color') }, c.textContent);
    } else {
      for (const c of src.matchAll(/<Comment\b([^>]*)>([\s\S]*?)<\/Comment>/g)) {
        const id = /\bID="([^"]+)"/.exec(c[1]);
        if (id) add(id[1], { footnote: (/\bFootnote="([^"]*)"/.exec(c[1]) || [])[1], color: (/\bColor="([^"]*)"/.exec(c[1]) || [])[1] }, c[2].replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, ''));
      }
    }
    return out;
  };
  const readDoc = async item => {
    const f = filesOf(item);
    if (f.content || f.plain) stats.found++;
    const rtf = await rd(f.content), plain = rtf ? null : await rd(f.plain);
    const syn = await rd(f.synopsis), notes = await rd(f.notes), cm = await rd(f.comments), sty = await rd(f.styles);
    const opts = { comments: cm ? readComments(cm) : {}, styles: sty ? stylesFrom(utf8(sty)) : [], links, pics };
    const text = rtf ? rtfToMd(latin1(rtf), opts) : plain ? utf8(plain).replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').trim() : '';
    if ((rtf || plain) && !text.trim() && (rtf || plain).length > 400) stats.blank++; // a real file came out empty: the converter missed it
    return {
      text, snaps: f.snaps,
      synopsis: syn ? utf8(syn).replace(/\r\n?/g, '\n').trim() : '',
      notes: notes ? rtfToMd(latin1(notes), { plain: true }) : '',
    };
  };
  // add: put a label or status that Blot does not have yet into the project's lists
  const metaOf = (item, d, add = true) => {
    const md = kid(item, 'MetaData');
    const out = {}, extra = [];
    const lab = txt(md, 'LabelID') || item.getAttribute('LabelID'), st = txt(md, 'StatusID') || item.getAttribute('StatusID');
    if (lab && labelDefs[lab]) out.label = useDef(set.labels, labelDefs[lab], add);
    if (st && statusDefs[st]) out.status = useDef(set.statuses, statusDefs[st], add);
    if (/^no$/i.test(txt(md, 'IncludeInCompile') || item.getAttribute('IncludeInCompile') || '')) out.include = false;
    const cmd = md && kid(md, 'CustomMetaData');
    for (const it of cmd ? kids(cmd, 'MetaDataItem') : []) {
      const fid = txt(it, 'FieldID'), f = fields[fid] || { title: fid, type: 'Text', options: {} };
      let v = (kid(it, 'Value')?.textContent || '').trim();
      if (f.type === 'List') v = f.options[v] ?? v;
      else if (f.type === 'Checkbox') v = /^(yes|true|1)$/i.test(v) ? 'Yes' : '';
      else if (/^date$/i.test(f.type) && scrivDate(v)) v = new Date(scrivDate(v)).toLocaleDateString();
      if (!v) continue;
      if (POV_FIELD.test(f.title) && !out.pov) out.pov = v.replace(/\s+/g, ' ');
      else extra.push(`${f.title}: ${v.replace(/\s+/g, ' ')}`);
    }
    // a Blot wiki entry exported earlier: its kind, other names, part and details
    let notesText = d.notes;
    const wk = /(?:^|\n)Blot wiki: ([^\n]+)((?:\n[^\n]+)*)/.exec(notesText);
    if (wk) {
      out.kind = wk[1].trim();
      const facts = {};
      for (const ln of wk[2].split('\n').filter(Boolean)) {
        const m = /^([^:]+):\s*(.*)$/.exec(ln);
        if (!m) continue;
        if (m[1] === 'Also called') out.aliases = m[2].split(',').map(x => x.trim()).filter(Boolean);
        else if (m[1] === 'Part') out.role = m[2].trim();
        else facts[m[1].trim()] = m[2].trim();
      }
      if (Object.keys(facts).length) out.facts = facts;
      notesText = (notesText.slice(0, wk.index) + notesText.slice(wk.index + wk[0].length)).replace(/\n{3,}/g, '\n\n').trim();
    }
    const kw = kid(item, 'Keywords');
    const kws = kw ? kids(kw, 'KeywordID').map(k => keywords[k.textContent.trim()]).filter(Boolean) : [];
    if (kws.length) extra.unshift(`Keywords: ${kws.join(', ')}`);
    out.synopsis = d.synopsis;
    out.notes = [notesText, extra.join('\n')].filter(Boolean).join('\n\n');
    return out;
  };
  // Scrivener's snapshots of a document become versions in its History
  const addSnaps = async (id, sn) => {
    const ix = sn && sn['index.xml'] && await rd(sn['index.xml']);
    if (!ix) return;
    const doc = new DOMParser().parseFromString(utf8(ix), 'application/xml');
    const files = Object.entries(sn).filter(([k]) => /\.rtf$/.test(k));
    for (const s of doc.getElementsByTagName('Snapshot')) {
      const title = txt(s, 'Title'), date = txt(s, 'Date'), digits = date.replace(/\D/g, '');
      const hit = files.find(([k]) => k.replace(/\D/g, '') === digits);
      const u = hit && await rd(hit[1]);
      if (!u) continue;
      const text = rtfToMd(latin1(u), { styles: stylesFrom(txt(s, 'StyleIDs')), links, pics });
      await addSnap(id, text, `Scrivener snapshot${title && !/^untitled/i.test(title) ? ` “${title}”` : ''}`, scrivDate(date) || Date.now());
      stats.snaps++;
    }
  };
  const walk = async (item, parent) => {
    const type = item.getAttribute('Type') || 'Text';
    const title = kid(item, 'Title')?.textContent.trim() || 'Untitled';
    const children = kid(item, 'Children') ? kids(kid(item, 'Children'), 'BinderItem') : [];
    const d = await readDoc(item);
    // a picture, PDF, web page or other file: Blot keeps text only. Its synopsis and notes, and anything filed
    // under it, still come in.
    // a picture document comes in as a scene showing the picture
    const imgFile = /^image$/i.test(type) && filesOf(item).image;
    const imgBytes = imgFile && await rd(imgFile);
    if (imgBytes && !children.length) {
      const ext = /\.png$/i.test(imgFile.path) ? 'png' : /\.gif$/i.test(imgFile.path) ? 'gif' : 'jpeg', [w, h] = picSize(imgBytes);
      let bin = '';
      for (let j = 0; j < imgBytes.length; j += 32768) bin += String.fromCharCode.apply(null, imgBytes.subarray(j, j + 32768));
      const pid = uid();
      pics.push({ id: pid, d: `data:image/${ext};base64,${btoa(bin)}`, w, h });
      addNode(parent, 'doc', { title, text: `![](blot:${pid})`, meta: metaOf(item, d), quiet: true });
      counts.scenes++;
      stats.pictures++;
      return;
    }
    if (!/^(Text|Folder|DraftFolder|ResearchFolder|Root)$/.test(type)) {
      counts.skipped++;
      const peek = metaOf(item, d, false);
      if (!children.length && !peek.synopsis && !peek.notes) return;
      const meta = metaOf(item, d);
      const kind = /^image$/i.test(type) ? 'Picture' : /^pdf$/i.test(type) ? 'PDF' : /^webarchive$/i.test(type) ? 'Web page' : 'File';
      const ph = `%%${kind} not brought over from Scrivener: Blot keeps text only.%%`;
      if (!children.length) { addNode(parent, 'doc', { title, text: ph, meta, quiet: true }); counts.scenes++; return; }
      const fid = addNode(parent, 'folder', { title, meta, quiet: true });
      counts.folders++;
      for (const c of children) await walk(c, fid);
      return;
    }
    const meta = metaOf(item, d);
    if (type === 'Text' && !children.length) {
      const id = addNode(parent, 'doc', { title, text: d.text, meta, quiet: true });
      counts.scenes++;
      await addSnaps(id, d.snaps);
      return;
    }
    const fid = addNode(parent, 'folder', { title, meta, quiet: true });
    counts.folders++;
    if (d.text.trim()) { const id = addNode(fid, 'doc', { title, text: d.text, quiet: true }); counts.scenes++; await addSnaps(id, d.snaps); }
    for (const c of children) await walk(c, fid);
  };
  const binder = xml.getElementsByTagName('Binder')[0];
  const tops = binder ? kids(binder, 'BinderItem') : [];
  const projName = sxPath.split('/').pop().replace(/\.scrivx$/i, '');
  let notesHome = null;
  for (const top of tops) {
    const type = top.getAttribute('Type');
    if (type === 'TrashFolder') continue;
    if (type === 'DraftFolder' && rootOf(target) !== 'notes') {
      const ch = kid(top, 'Children');
      for (const c of ch ? kids(ch, 'BinderItem') : []) await walk(c, target);
    } else {
      notesHome ||= addNode(rootOf(target) === 'notes' ? target : 'notes', 'folder', { title: `From Scrivener: ${projName}`, quiet: true });
      await walk(top, notesHome);
    }
  }
  await putPictures(pics);
  counts.note = '';
  if (pics.length) counts.note += ` ${pics.length} picture${pics.length > 1 ? 's' : ''} came in with ${pics.length > 1 ? 'them' : 'it'}.`;
  if (stats.snaps) counts.note += stats.snaps > 1 ? ` Scrivener’s ${stats.snaps} snapshots are in each scene’s History tab.` : ' Scrivener’s snapshot is in its scene’s History tab.';
  if (others.size) counts.note += ` The zip also holds ${[...others].map(x => `“${x.replace(/\.scriv$/i, '')}”`).join(', ')}: import ${others.size > 1 ? 'each of those' : 'that one'} on its own.`;
  if (stats.blank) counts.note += ` ${stats.blank} document${stats.blank > 1 ? 's' : ''} had a text file Blot could not convert, so ${stats.blank > 1 ? 'they' : 'it'} came in blank. Tell Claude: this is a bug to fix.`;
  if (stats.empty || stats.failed) counts.note += ` ${stats.empty + stats.failed} text file${stats.empty + stats.failed > 1 ? 's were' : ' was'} empty or unreadable on this device, so those documents came in blank. If a sync app is still downloading the project, wait for it to finish and import again.`;
}

// ---------- entry points ----------
// keep text files, and the parts of a Scrivener project Blot reads
const KEEP = /\.(scrivx|comments|styles)$|(^|\/)files\/styles\.xml$|\.snapshots\/index\.xml$|(^|\/)files\/data\/[^/]+\/content\.(png|jpe?g|gif)$/i;
const fromZip = u8 => {
  const z = unzipSync(u8, { filter: f => !/[\\/]$/.test(f.name) && !junk(f.name) && (TEXT_EXT.test(f.name) || KEEP.test(normPath(f.name))) });
  return Object.entries(z).map(([path, data]) => ({ path: normPath(path), read: async () => data }));
};
async function fromDirectory(dir, base = '', out = [], depth = 0) {
  if (depth > 12 || out.length > 80000) return out;
  try {
    for await (const [name, h] of dir.entries()) {
      if (name.startsWith('.') || name === '__MACOSX') continue;
      const path = base ? base + '/' + name : name;
      if (h.kind === 'directory') await fromDirectory(h, path, out, depth + 1);
      else out.push({ path, read: async () => new Uint8Array(await (await h.getFile()).arrayBuffer()) }); // non-text files are counted as skipped later
    }
  } catch (e) { (out.unreadable ||= []).push(base || '(top)'); }
  return out;
}
async function importEntries(entries, target, label, counts) {
  if (pickScrivx(entries.map(e => e.path)).length) { await importScrivener(entries, target, counts); counts.scriv = true; }
  else await importTree(entries.filter(e => !KEEP.test(e.path) || TEXT_EXT.test(e.path)), target, label, counts);
}

const report = c => {
  if (!c.scenes && !c.folders) return `Nothing was imported: no text, Markdown, RTF, Word or Scrivener files were found.${c.skipped ? ` ${c.skipped} other file${c.skipped > 1 ? 's were' : ' was'} left out.` : ''}${c.note || ''}`;
  const parts = [];
  if (c.folders) parts.push(`${c.folders} folder${c.folders > 1 ? 's' : ''}`);
  parts.push(`${c.scenes} document${c.scenes === 1 ? '' : 's'}`);
  return `Imported ${parts.join(' and ')}${c.scriv ? ' from Scrivener' : ''}.${c.skipped ? ` Left out ${c.skipped} item${c.skipped > 1 ? 's' : ''} that ${c.skipped > 1 ? 'are' : 'is'} not text (pictures, PDFs and the like).` : ''}${c.note || ''}`;
};

// files from a file picker: text, Markdown, RTF, Word, or a zip of a folder or of a Scrivener project
export async function importFiles(fileList, target = 'manuscript') {
  const counts = { scenes: 0, folders: 0, skipped: 0 };
  const chapters = {};
  const files = [...fileList].sort((a, b) => naturally(a.name, b.name));
  for (const f of files) {
    const u8 = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) {
      let entries;
      try { entries = fromZip(u8); }
      catch { throw new Error(`“${f.name}” could not be opened as a zip. It may not have finished downloading or copying; if it came from a sync app, wait for that, or zip the folder again.`); }
      await importEntries(entries, target, f.name.replace(/\.zip$/i, ''), counts);
    }
    else if (/\.scrivx$/i.test(f.name)) throw new Error('Pick the whole Scrivener project instead: use “Import a whole folder” and choose the folder ending in .scriv, or zip that folder and import the zip.');
    else {
      const md = toMarkdownText(f.name, u8);
      if (md == null) { counts.skipped++; continue; }
      importText(f.name, md, target, chapters, counts);
    }
  }
  if (counts.scenes || counts.folders) touch();
  return { ...counts, message: report(counts) };
}

// a whole folder: an export from Scrivener or another app, a folder of notes, or a .scriv project
export async function importFolder(target = 'manuscript') {
  if (!window.showDirectoryPicker) throw new Error('This browser cannot open folders. Zip the folder and use “Import files” with the zip instead.');
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'blot-import', mode: 'read' }); }
  catch (e) { if (e.name === 'AbortError') return null; throw e; }
  const counts = { scenes: 0, folders: 0, skipped: 0 };
  const entries = await fromDirectory(dir);
  if (!entries.length) throw new Error('No text, Markdown, RTF, Word or Scrivener files were found in that folder.');
  await importEntries(entries, target, dir.name.replace(/\.scriv$/i, ''), counts);
  if (counts.scenes || counts.folders) touch();
  return { ...counts, message: report(counts) };
}

// buttons and menu items call these
const done = (r, target) => { if (!r) return; if (r.scenes || r.folders) select(target); toast(r.message, { ms: 8000 }); };
export function pickAndImportFiles(target = 'manuscript') {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.multiple = true; // no type filter: Android greys out .md files when one is set
  inp.onchange = async () => {
    try { done(await importFiles(inp.files, target), target); }
    catch (e) { toast(e.message || String(e), { kind: 'err', ms: 9000 }); }
  };
  inp.click();
}
export async function pickAndImportFolder(target = 'manuscript') {
  try { done(await importFolder(target), target); }
  catch (e) { toast(e.message || String(e), { kind: 'err', ms: 9000 }); }
}

// ---------- Scrivener export ----------
// A Scrivener 3 project, zipped: Name.scriv/Name.scrivx, Files/version.txt, Files/Data/<UUID>/content.rtf and friends.
// Notes become Scrivener comments (a note after a highlight is linked to the highlighted words, any other note to the
// word before it), "Footnote: …" notes become linked footnotes, highlights and coloured type keep their colours.
// Synopses, labels, statuses, "Include when compiling", POV (as a custom metadata field), the Inspector notes, wiki
// details and the versions saved in History (as snapshots) all go across, and come back when the project is
// imported into Blot again.
const guid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => ((Math.random() * 16) | (c === 'x' ? 0 : 8)).toString(16))).toUpperCase();
const xe = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// characters outside ASCII as \uN followed by a space, with \uc0 in the header (as Cocoa writes them; pandoc and
// others misread the \uN? form)
const rtfEsc = s => s.replace(/[\\{}]/g, m => '\\' + m).replace(/\t/g, '\\tab ').replace(/[^\x00-\x7f]/g, ch => `\\u${ch.charCodeAt(0)} `);
const HL_RGB = { y: [255, 236, 120], r: [255, 168, 168], g: [168, 228, 168], b: [166, 206, 255], p: [222, 186, 255] };
const rgbFloat = rgb => rgb.map(v => (v / 255).toFixed(6)).join(' ');
const FN_COLOR = '0.949769 0.949769 0.949769';
const stamp = (d = new Date()) => {
  const two = n => String(n).padStart(2, '0'), off = -d.getTimezoneOffset();
  const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  const tz = `${off >= 0 ? '+' : '-'}${two(Math.floor(Math.abs(off) / 60))}${two(Math.abs(off) % 60)}`;
  return { index: `${date} ${time} ${tz}`, file: `${date}-${time.replace(/:/g, '-')}${tz}` };
};
const fontTable = '{\\fonttbl\\f0\\froman\\fcharset0 TimesNewRomanPSMT;}';
const plainRtf = text => `{\\rtf1\\ansi\\ansicpg1252\\uc0\\deff0${fontTable}\n{\\colortbl;\\red0\\green0\\blue0;}\n` + text.split('\n').map(x => `\\pard\\f0\\fs24 ${rtfEsc(x)}\\par`).join('\n') + '\n}';

// a note's words, and whether it is a footnote
const noteKind = t => { const m = /^\s*footnote:\s*/i.exec(t); return m ? { text: t.slice(m[0].length).trim(), footnote: true } : { text: t.trim(), footnote: false }; };
// Notes in a line: one right after a highlight becomes a Scrivener comment linked to the highlighted words; any other
// note becomes an inline annotation (or inline footnote) at that spot, written the way Scrivener stores them.
// With no comments list (snapshots have no comments file), every note is inline.
function anchorNotes(line, cm, inl) {
  if (cm) line = line.replace(/==(?:\{([rgbyp])\})?(?=\S)((?:(?!==).)+?)(?<=\S)==%%(.*?)%%/g, (all, c, t, note) => {
    const k = noteKind(noteParts(note).text);
    if (!k.text) return `==${c ? `{${c}}` : ''}${t}==`;
    const id = guid();
    cm.push({ id, ...k, color: c || 'y' });
    return `\u0001${t}\u0002${id}\u0003`;
  });
  return line.replace(/%%(.*?)%%/g, (_, note) => {
    const k = noteKind(noteParts(note).text);
    if (!k.text) return '';
    inl.push(k);
    return `\u0005${inl.length - 1}\u0006`;
  });
}
// Scrivener's own markers for an inline note, as escaped text in the RTF (braces and backslashes in the note itself
// would end it early, so they are swapped for brackets and slashes)
const inlineNote = (k, color = HL_RGB.y) => {
  const t = rtfEsc(k.text.replace(/[{]/g, '(').replace(/[}]/g, ')').replace(/\\/g, '/'));
  if (k.footnote) return `\\{\\\\Scrv_fn=${t}\\\\end_Scrv_fn\\}`;
  const [r, g, b] = color.map(v => (v / 255).toFixed(6));
  return `\\{\\\\Scrv_annot \\\\color=\\{\\\\R=${r}\\\\G=${g}\\\\B=${b}\\} \\\\text=${t}\\\\end_Scrv_annot\\}`;
};
// Blot's inline marks as RTF groups
const INL = new RegExp([
  /\u0005(?<note>\d+)\u0006/.source,
  /\u0001(?<anchor>[^\u0001\u0002]*?)\u0002(?<cid>[^\u0003]*)\u0003/.source,
  /!\[(?<palt>[^\]\n]*)\]\(blot:(?<pid>[\w-]+)\)/.source,
  /\[(?<ltext>[^\]\n]+)\]\((?<href>(?:https?:\/\/|mailto:)[^\s)]+)\)/.source,
  /\[\[(?<wname>[^\]\n|]+?)(?:\|(?<wshow>[^\]\n]+?))?\]\]/.source,
  /==(?:\{(?<hc>[rgbyp])\})?(?=\S)(?<hl>.+?)(?<=\S)==/.source,
  /\*\*(?=\S)(?<b>.+?)(?<=\S)\*\*/.source,
  /(?<![*\w])\*(?=[^\s*])(?<i1>.+?)(?<=[^\s*])\*(?![*\w])/.source,
  /(?<![_\w])_(?=[^\s_])(?<i2>.+?)(?<=[^\s_])_(?![_\w])/.source,
  /<span style="color:(?<tc>#[0-9a-fA-F]{6})">(?<tt>.*?)<\/span>/.source,
].join('|'), 'g');
// a picture as Scrivener writes one in RTF (PNG or JPEG, as hex)
function rtfPict(pid) {
  const pic = picOf(pid), m = pic && /^data:image\/(png|jpeg|jpg);base64,(.*)$/.exec(pic.d);
  if (!m) return '';
  const bin = atob(m[2]);
  let hex = '';
  for (let i = 0; i < bin.length; i++) { hex += bin.charCodeAt(i).toString(16).padStart(2, '0'); if (i % 64 === 63) hex += '\n'; }
  const w = pic.w || 600, h = pic.h || 400, sc = Math.min(1, 450 / w); // fit the page: about 6 inches across at most
  return `{\\*\\shppict{\\pict${m[1] === 'png' ? '\\pngblip' : '\\jpegblip'}\\picw${w}\\pich${h}\\picwgoal${Math.round(w * sc * 15)}\\pichgoal${Math.round(h * sc * 15)}\n${hex}}}`;
}
function inlineRtf(s, x) {
  let out = '', last = 0;
  for (const m of s.matchAll(INL)) {
    const g = m.groups;
    out += rtfEsc(s.slice(last, m.index));
    if (g.note !== undefined) out += inlineNote(x.inl[+g.note]);
    else if (g.cid !== undefined) out += `{\\field{\\*\\fldinst{HYPERLINK "scrivcmt://${g.cid}"}}{\\fldrslt ${inlineRtf(g.anchor, x)}}}`;
    else if (g.pid !== undefined) out += rtfPict(g.pid);
    else if (g.href !== undefined) out += `{\\field{\\*\\fldinst{HYPERLINK "${g.href.replace(/["\\{}]/g, '')}"}}{\\fldrslt ${inlineRtf(g.ltext, x)}}}`;
    else if (g.wname !== undefined) {
      // a link to a wiki entry becomes a Scrivener link to that document; one to a name with no entry stays as typed
      const to = x.link && x.link(g.wname.trim());
      out += to ? `{\\field{\\*\\fldinst{HYPERLINK "scrivlnk://${to}"}}{\\fldrslt ${inlineRtf(g.wshow ?? g.wname, x)}}}` : rtfEsc(m[0]);
    }
    else if (g.hl !== undefined) out += `{\\cb${x.col(HL_RGB[g.hc || 'y'])} ${inlineRtf(g.hl, x)}}`;
    else if (g.b !== undefined) out += `{\\b ${inlineRtf(g.b, x)}}`;
    else if (g.i1 !== undefined || g.i2 !== undefined) out += `{\\i ${inlineRtf(g.i1 ?? g.i2, x)}}`;
    else if (g.tc !== undefined) { const h = g.tc.slice(1); out += `{\\cf${x.col([0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)))} ${inlineRtf(g.tt, x)}}`; }
    last = m.index + m[0].length;
  }
  return out + rtfEsc(s.slice(last));
}
// Scrivener's paragraph styles for headings and block quotes (the IDs are the ones Scrivener's own templates use),
// so headings and quotes keep their style in Scrivener and come back as headings and quotes
const STYLE = {
  1: ['AED88431-F12A-460E-8456-41F64DD28CA9', 'Heading 1'], 2: ['3562A70B-49C5-4612-9189-6F3422753C5E', 'Heading 2'],
  3: ['6B0E3C1A-9F4D-4B7E-A2C5-58D1E7F09B36', 'Heading 3'], q: ['1BBF9E37-D0E5-49E9-B7B3-82F8DDFDA371', 'Block Quote'],
};
const styleFormat = (para, run, h) => `{\\rtf1\\ansi\\ansicpg1252\\cocoartf2864
\\cocoatextscaling0\\cocoaplatform0{\\fonttbl\\f0\\fswiss\\fcharset0 Helvetica;\\f1\\froman\\fcharset0 TimesNewRomanPSMT;}
{\\colortbl;\\red255\\green255\\blue255;}
{\\*\\expandedcolortbl;;}
\\pard${para}\\pardirnatural\\partightenfactor0

\\f0\\fs24 \\cf0 ${h ? `<$Scr_H::${h}>\n` : ''}\\f1${run} Attributes${h ? `\n\\f0\\b0\\i0\\fs24 <!$Scr_H::${h}>` : ''}}`;
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Styles>
${[[1, '\\sl360\\slmult1\\sb280', '\\b\\fs30'], [2, '\\sl360\\slmult1\\sb240', '\\b\\fs26'], [3, '\\sl360\\slmult1\\sb240', '\\b\\i\\fs24'], ['q', '\\li720\\ri720\\sl360\\slmult1\\sb240\\sa240', '\\fs24']].map(([k, para, run]) => `    <Style Name="${STYLE[k][1]}" ID="${STYLE[k][0]}" Type="${k === 'q' ? 'Para' : 'Para+Char'}" FontChange="Size">
        <Format><![CDATA[${styleFormat(para, run, k === 'q' ? 0 : k)}]]></Format>
    </Style>`).join('\n')}
</Styles>
`;
// One scene as Scrivener's RTF. cm collects the notes linked to highlights (they go in content.comments; leave it out
// to write every note inline); link(name) gives the UUID of the wiki entry a [[link]] points to; info.styles receives
// the paragraph styles the scene uses (for content.styles).
export function mdToRtf(text, cm = null, link = null, info = {}) {
  const colors = [[0, 0, 0]];
  const col = rgb => { let k = colors.findIndex(c => c.join() === rgb.join()); if (k < 0) { colors.push(rgb); k = colors.length - 1; } return k + 1; };
  const used = [];
  const styleNo = key => { const id = STYLE[key][0]; let k = used.indexOf(id); if (k < 0) { used.push(id); k = used.length - 1; } return k; };
  const body = [];
  let close = '', blank = 0; // Scrivener ends a paragraph style at the start of the next paragraph
  text = text.replace(/(^|[^\\])\\\n/g, '$1\x04'); // soft line breaks
  for (const raw of text.split('\n')) {
    const inl = [], x = { col, inl, link };
    const t = anchorNotes(raw, cm, inl).trim();
    if (!t.replace(/\x04/g, '').trim()) { if (body.length) blank++; continue; }
    for (; blank > 0; blank--) body.push(`\\pard\\f0\\fs24 ${close}\\par`), (close = ''); // space left on purpose
    blank = 0;
    if (/^\s*(\*\s?\*\s?\*|-{3,}|_{3,}|#|~{3,})\s*$/.test(t)) { body.push(`\\pard\\qc\\f0\\fs24 ${close}${rtfEsc(t)}\\par`); close = ''; continue; }
    const h = /^(#{1,6}) +/.exec(t), q = /^> ?/.exec(t);
    if (h) {
      const lv = Math.min(3, h[1].length), k = styleNo(lv);
      body.push(`\\pard\\sl360\\slmult1\\sb240\\sa120\\f0\\fs24 ${close}<$Scr_H::${lv}><$Scr_Ps::${k}>\\fs${lv === 1 ? 30 : lv === 2 ? 26 : 24}\\b ${inlineRtf(t.slice(h[0].length), x)}\\b0\\fs24\\par`);
      close = `<!$Scr_H::${lv}><!$Scr_Ps::${k}>`;
    } else if (q) {
      const k = styleNo('q');
      body.push(`\\pard\\li720\\ri720\\sl360\\slmult1\\sb240\\sa240\\f0\\fs24 ${close}<$Scr_Ps::${k}>${inlineRtf(t.slice(q[0].length), x)}\\par`);
      close = `<!$Scr_Ps::${k}>`;
    } else { body.push(`\\pard\\fi360\\f0\\fs24 ${close}${inlineRtf(t, x)}\\par`); close = ''; }
  }
  info.styles = used;
  const ct = '{\\colortbl;' + colors.map(([r, g, b]) => `\\red${r}\\green${g}\\blue${b};`).join('') + '}';
  return `{\\rtf1\\ansi\\ansicpg1252\\uc0\\deff0${fontTable}\n${ct}\n` + body.join('\n').replace(/\x04/g, '\\line ') + (close ? `\n\\pard\\f0\\fs24 ${close}` : '') + '\n}';
}
const commentsXml = (cm, author) => `<?xml version="1.0" encoding="UTF-8"?>\n<Comments>\n${cm.map(c => `    <Comment ID="${c.id}" Author="${xe(author)}"${c.footnote ? ' Footnote="Yes"' : ''} Color="${c.footnote ? FN_COLOR : rgbFloat(HL_RGB[c.color] || HL_RGB.y)}"><![CDATA[${plainRtf(c.text).replace(/\]\]>/g, ']]\\\'3e')}]]></Comment>`).join('\n')}\n</Comments>\n`;
// a wiki entry's details, kept in Scrivener's notes so they come back on import
const WIKI_HEAD = 'Blot wiki: ';
function wikiLines(n) {
  if (!n.kind) return '';
  const out = [WIKI_HEAD + n.kind];
  if (n.aliases?.length) out.push('Also called: ' + n.aliases.join(', '));
  if (n.role) out.push('Part: ' + n.role);
  for (const [k, v] of Object.entries(n.facts || {})) if (v && String(v).trim()) out.push(`${k}: ${String(v).replace(/\s+/g, ' ').trim()}`);
  return out.join('\n');
}

export async function toScriv(p, opts = {}) {
  const textual = id => ['doc', 'folder'].includes(p.nodes[id]?.type); // card stacks and grids have no Scrivener equivalent
  const name = safeName(p.name);
  const root = `${name}.scriv/`;
  const files = { [root + 'Settings/']: new Uint8Array(0), [root + 'Files/version.txt']: strToU8('23'), [root + 'Files/styles.xml']: strToU8(STYLES_XML), [root + 'Files/Data/']: new Uint8Array(0) };
  const now = stamp().index, author = p.author || '';
  const st = p.settings;
  const labelId = l => st.labels.findIndex(x => x.name === l);
  const statusId = s => st.statuses.findIndex(x => x.name === s);
  const anyPov = Object.values(p.nodes).some(n => n.pov);
  // every item's UUID is fixed first, so a [[link]] can point to an entry written later
  const U = {}, uuidOf = id => (U[id] ||= guid());
  const wiki = new Map();
  for (const n of Object.values(p.nodes)) if (n.kind && n.type === 'doc' && rootOf(n.id) === 'notes') for (const nm of [n.title, ...(n.aliases || [])]) if (nm && !wiki.has(nm.toLowerCase())) wiki.set(nm.toLowerCase(), n.id);
  const link = nm => { const id = wiki.get(nm.toLowerCase()); return id ? uuidOf(id) : null; };
  const versions = opts.versions || (async () => []);
  let snapCount = 0;
  const item = async id => {
    const n = p.nodes[id], uuid = uuidOf(id);
    const meta = [];
    if (n.label && labelId(n.label) >= 0) meta.push(`<LabelID>${labelId(n.label)}</LabelID>`);
    if (n.status && statusId(n.status) >= 0) meta.push(`<StatusID>${statusId(n.status)}</StatusID>`);
    meta.push(`<IncludeInCompile>${n.include === false ? 'No' : 'Yes'}</IncludeInCompile>`);
    if (n.pov) meta.push(`<CustomMetaData><MetaDataItem><FieldID>pov</FieldID><Value>${xe(n.pov)}</Value></MetaDataItem></CustomMetaData>`);
    const dir = `${root}Files/Data/${uuid}/`;
    if (n.synopsis) files[dir + 'synopsis.txt'] = strToU8(n.synopsis);
    if (n.type === 'doc') {
      const cm = [];
      const info = {};
      files[dir + 'content.rtf'] = strToU8(mdToRtf(S.texts[id] ?? p.texts?.[id] ?? '', cm, link, info));
      if (info.styles.length) files[dir + 'content.styles'] = strToU8(info.styles.join(','));
      if (cm.length) files[dir + 'content.comments'] = strToU8(commentsXml(cm, author));
      // saved versions become snapshots
      const vs = (await versions(id)).filter(v => v.reason !== 'Automatic' && typeof v.text === 'string');
      if (vs.length) {
        const used = new Set(), idx = [];
        for (const v of vs.sort((a, b) => a.ts - b.ts)) {
          let s = stamp(new Date(v.ts));
          while (used.has(s.file)) s = stamp(new Date((v.ts += 1000)));
          used.add(s.file);
          const tm = /^Scrivener snapshot(?: “(.*)”)?$/.exec(v.reason || '');
          const title = tm ? tm[1] || 'Untitled' : v.reason || 'Saved in Blot';
          const info = {};
          files[`${root}Snapshots/${uuid}.snapshots/${s.file}.rtf`] = strToU8(mdToRtf(v.text, null, link, info));
          idx.push(`    <Snapshot>\n        <Title>${xe(title)}</Title>\n        <Date>${s.index}</Date>${info.styles.length ? `\n        <StyleIDs>${info.styles.join(',')}</StyleIDs>` : ''}\n    </Snapshot>`);
          snapCount++;
        }
        files[`${root}Snapshots/${uuid}.snapshots/index.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<Snapshots Version="1.0">\n${idx.join('\n')}\n</Snapshots>\n`);
      }
    }
    const noteText = [n.notes || '', wikiLines(n)].filter(x => x.trim()).join('\n\n');
    if (noteText) files[dir + 'notes.rtf'] = strToU8(plainRtf(noteText));
    const kids = n.type === 'folder' ? n.children.filter(textual) : [];
    let kidsXml = '';
    if (kids.length) { const parts = []; for (const k of kids) parts.push(await item(k)); kidsXml = `<Children>${parts.join('')}</Children>`; }
    const ts = n.type === 'doc' ? '<TextSettings><TextSelection>0,0</TextSelection></TextSettings>' : '';
    const made = stamp(new Date(n.created || Date.now())).index, mod = stamp(new Date(n.tmod || n.mod || Date.now())).index;
    return `<BinderItem UUID="${uuid}" Type="${n.type === 'folder' ? 'Folder' : 'Text'}" Created="${made}" Modified="${mod}"><Title>${xe(n.title)}</Title><MetaData>${meta.join('')}</MetaData>${ts}${kidsXml}</BinderItem>`;
  };
  const top = async (type, title, ids) => {
    const parts = [];
    for (const k of ids.filter(textual)) parts.push(await item(k));
    return `<BinderItem UUID="${guid()}" Type="${type}" Created="${now}" Modified="${now}"><Title>${xe(title)}</Title><MetaData><IncludeInCompile>Yes</IncludeInCompile></MetaData>${parts.length ? `<Children>${parts.join('')}</Children>` : ''}</BinderItem>`;
  };
  const labelsXml = st.labels.map((l, i) => `<Label ID="${i}" Color="${rgbFloat([0, 2, 4].map(k => parseInt((l.color || '#8b94a8').replace('#', '').slice(k, k + 2), 16) || 0))}">${xe(l.name)}</Label>`).join('');
  const statusXml = st.statuses.map((s, i) => `<Status ID="${i}">${xe(s.name)}</Status>`).join('');
  const custom = anyPov ? '<CustomMetaDataSettings><MetaDataField ID="pov" Type="Text" Wraps="No" Align="Left"><Title>POV</Title></MetaDataField></CustomMetaDataSettings>\n' : '';
  const binder = [await top('DraftFolder', 'Manuscript', p.nodes.manuscript.children), await top('ResearchFolder', 'Research', p.nodes.notes.children), await top('TrashFolder', 'Trash', p.nodes.trash?.children || [])];
  const scrivx = `<?xml version="1.0" encoding="UTF-8"?>\n<ScrivenerProject Identifier="${guid()}" Version="2.0" Creator="Blot" Device="Blot" Author="${xe(author)}" Modified="${now}" ModID="${guid()}">\n<Binder>\n${binder.join('\n')}\n</Binder>\n<LabelSettings><Title>Label</Title><DefaultLabelID>-1</DefaultLabelID><Labels><Label ID="-1">No Label</Label>${labelsXml}</Labels></LabelSettings>\n<StatusSettings><Title>Status</Title><DefaultStatusID>-1</DefaultStatusID><StatusItems><Status ID="-1">No Status</Status>${statusXml}</StatusItems></StatusSettings>\n${custom}</ScrivenerProject>\n`;
  files[root + name + '.scrivx'] = strToU8(scrivx);
  const blob = new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' });
  blob.snapshots = snapCount;
  return blob;
}

// for tests and for anyone curious
export const _internal = { importTree, importScrivener, fromZip, pickScrivx };
