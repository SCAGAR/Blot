// Getting text in (Markdown import) and out (compile to Markdown, Word, HTML, plain text).
import { zipSync, strToU8 } from 'fflate';
import { S, N, addNode, touch, docsUnder, chaptersIn, partsAbove } from './store.js';
import { parseFM, mdBlocks, inlineHtml, inlinePlain, stripMarks, escapeHtml, countWords, unwiki, stripTags, picOf } from './util.js';

// ---------- import lives in convert.js ----------
export { importFiles, importFolder } from './convert.js';

// ---------- compile ----------
// Chapters in reading order, numbered through the whole book. With part titles on, an arc or section gets its own
// heading (an item with no scenes) before its first chapter.
export function compileItems(only, o = {}) {
  const out = [], seenParts = new Set();
  let num = 0;
  for (const id of chaptersIn()) {
    const n = N(id);
    if (n.include === false) continue;
    const ups = partsAbove(id);
    if (ups.some(u => N(u).include === false)) continue;
    const scenes = (n.type === 'doc' ? [id] : docsUnder(id))
      .filter(d => N(d).include !== false && (S.texts[d] || '').trim())
      .map(d => ({ id: d, title: N(d).title, text: S.texts[d] }));
    if (!scenes.length) continue; // an empty chapter takes no number
    num++;
    if (only && !only.has(id) && !ups.some(u => only.has(u))) continue;
    if (o.partTitles) for (const u of ups) if (!seenParts.has(u)) { seenParts.add(u); out.push({ id: u, part: true, num: 0, title: N(u).title, scenes: [] }); }
    out.push({ id, num, title: n.title, scenes });
  }
  return out;
}
function heading(ch, o) {
  if (ch.part) return ch.title;
  if (o.heading === 'none') return '';
  const numbered = /^\d+$/.test((ch.title || '').trim()); // a chapter titled just "4"
  if (o.heading === 'num' || (numbered && o.heading === 'both')) return 'Chapter ' + ch.num;
  if (o.heading === 'both') return /^chapter\s+\d+/i.test(ch.title) ? ch.title : `Chapter ${ch.num}: ${ch.title}`;
  return numbered ? 'Chapter ' + ch.title.trim() : ch.title;
}
const sepText = o => (o.sep === 'blank' ? '' : o.sep);

export function toMarkdown(items, o) {
  const parts = [];
  for (const ch of items) {
    const h = heading(ch, o);
    if (h) parts.push('# ' + h);
    ch.scenes.forEach((sc, i) => {
      if (i > 0) parts.push(sepText(o) || '&nbsp;');
      if (o.sceneTitles) parts.push('## ' + sc.title);
      for (const b of mdBlocks(sc.text, true)) {
        const t = (o.keepMarks ? unwiki(b.text) : stripMarks(b.text)).replace(/!\[([^\]\n]*)\]\(blot:[\w-]+\)/g, (_, a) => `*[Picture${a ? ': ' + a : ''}]*`).replace(/\n/g, '\\\n');
        if (b.type === 'h') parts.push('#'.repeat(Math.min(6, b.level + 1)) + ' ' + t);
        else if (b.type === 'quote') parts.push('> ' + t);
        else if (b.type === 'break') parts.push(sepText(o) || '&nbsp;');
        else if (b.type === 'blank') parts.push('&nbsp;');
        else if (t.trim()) parts.push(t);
      }
    });
  }
  return parts.join('\n\n') + '\n';
}

export function toText(items, o) {
  const parts = [];
  for (const ch of items) {
    const h = heading(ch, o);
    if (h) parts.push(h.toUpperCase());
    ch.scenes.forEach((sc, i) => {
      if (i > 0) parts.push(sepText(o));
      if (o.sceneTitles) parts.push(sc.title);
      for (const b of mdBlocks(sc.text, true)) {
        if (b.type === 'break') parts.push(sepText(o));
        else if (b.type === 'blank') parts.push('');
        else { const t = inlinePlain(b.text); if (t.trim()) parts.push(t); }
      }
    });
  }
  return parts.join('\n\n') + '\n';
}

export function toHtml(items, o, bare) {
  const parts = [];
  const sep = `<p style="text-align:center">${escapeHtml(sepText(o) || ' ')}</p>`;
  for (const ch of items) {
    const h = heading(ch, o);
    if (h && !bare) parts.push(`<h1>${escapeHtml(h)}</h1>`);
    ch.scenes.forEach((sc, i) => {
      if (i > 0) parts.push(sep);
      if (o.sceneTitles) parts.push(`<h2>${escapeHtml(sc.title)}</h2>`);
      for (const b of mdBlocks(sc.text, true)) {
        const t = inlineHtml(b.text, o.keepMarks);
        if (b.type === 'h') parts.push(`<h${Math.min(6, b.level + 1)}>${t}</h${Math.min(6, b.level + 1)}>`);
        else if (b.type === 'quote') parts.push(`<blockquote><p>${t}</p></blockquote>`);
        else if (b.type === 'break') parts.push(sep);
        else if (b.type === 'blank') parts.push('<p>&nbsp;</p>');
        else if (t.trim()) parts.push(`<p>${t}</p>`);
      }
    });
  }
  return parts.join('\n');
}
export function htmlDocument(items, o, title) {
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>\n<style>body{max-width:40em;margin:3em auto;padding:0 1em;font:1.1em/1.7 Georgia,serif}h1{margin-top:3em}blockquote{border-left:3px solid #999;margin-left:0;padding-left:1em}</style></head><body>\n${toHtml(items, o)}\n</body></html>\n`;
}

// put rich text on the clipboard so it pastes into Royal Road's editor with formatting intact
export async function copyRich(html, plain) {
  if (navigator.clipboard?.write && window.ClipboardItem) {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
  } else await navigator.clipboard.writeText(plain);
}

// ---------- Word (.docx) ----------
const RX = /%%(.*?)%%|(==)(?=\S)(.+?)(?<=\S)==|(\*\*)(?=\S)(.+?)(?<=\S)\*\*|(?<![*\w])(\*)(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\w])|(?<![_\w])(_)(?=[^\s_])(.+?)(?<=[^\s_])_(?![_\w])/g;
function runs(s, st = {}) {
  s = stripTags(unwiki(s));
  const out = [];
  let last = 0;
  for (const m of s.matchAll(RX)) {
    if (m.index > last) out.push({ t: s.slice(last, m.index), ...st });
    if (m[1] === undefined) {
      const mk = m[2] || m[4] || m[6] || m[8];
      out.push(...runs(m[3] ?? m[5] ?? m[7] ?? m[9], { ...st, [mk === '==' ? 'hl' : mk === '**' ? 'b' : 'i']: true }));
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: s.slice(last), ...st });
  return out;
}
const x = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Word: links become real hyperlinks and pictures are embedded (collected here while the document is built)
let wx = { rels: [], media: {}, n: 0 };
const LINK_OR_PIC = /!\[([^\]\n]*)\]\(blot:([\w-]+)\)|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g;
function wLink(t, href) {
  const id = `rIdL${++wx.n}`;
  wx.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(href).replace(/"/g, '&quot;')}" TargetMode="External"/>`);
  return `<w:hyperlink r:id="${id}"><w:r><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${x(inlinePlain(t))}</w:t></w:r></w:hyperlink>`;
}
function wPic(pid, alt) {
  const pic = picOf(pid), m = pic && /^data:image\/(png|jpeg|jpg|gif);base64,(.*)$/.exec(pic.d);
  if (!m) return '';
  const n = ++wx.n, ext = m[1] === 'jpg' ? 'jpeg' : m[1], id = `rIdP${n}`, name = `p${n}.${ext}`;
  const bin = atob(m[2]), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  wx.media[name] = u8;
  wx.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
  const w = pic.w || 800, h = pic.h || 600, cx = Math.min(w * 9525, 5486400), cy = Math.round(cx * h / w);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${x(alt || '')}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}
function wRuns(text, keep) {
  if (text.includes('\n')) return text.split('\n').map(t => wRuns(t, keep)).join('<w:r><w:br/></w:r>');
  const lp = [...text.matchAll(LINK_OR_PIC)];
  if (lp.length) {
    let out = '', last = 0;
    for (const m of lp) { out += wRuns(text.slice(last, m.index), keep) + (m[2] ? wPic(m[2], m[1]) : wLink(m[3], m[4])); last = m.index + m[0].length; }
    return out + wRuns(text.slice(last), keep);
  }
  return runs(text).map(r => {
    const pr = (r.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + (r.hl && keep ? '<w:highlight w:val="yellow"/>' : '');
    return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${x(r.t)}</w:t></w:r>`;
  }).join('');
}
const wp = (style, inner, extra = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${inner}</w:p>`;
const wt = t => `<w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;

export function toDocx(items, o, { title, author }) {
  wx = { rels: [], media: {}, n: 0 };
  const ms = o.manuscript;
  const body = [];
  const words = items.reduce((s, ch) => s + ch.scenes.reduce((a, sc) => a + countWords(sc.text), 0), 0);
  body.push(wp('Title', wt(title)));
  if (author) body.push(wp('Byline', wt('by ' + author)));
  if (ms) body.push(wp('Byline', wt(`About ${(words < 1000 ? Math.round(words / 10) * 10 : Math.round(words / 100) * 100).toLocaleString()} words`)));
  const sep = ms ? '#' : sepText(o);
  items.forEach(ch => {
    const h = heading(ch, o);
    body.push(wp('Chapter', wt(h || ''), '<w:pageBreakBefore/>'));
    ch.scenes.forEach((sc, i) => {
      if (i > 0) body.push(wp('Break', wt(sep)));
      if (o.sceneTitles) body.push(wp('Scene', wt(sc.title)));
      let first = true;
      for (const b of mdBlocks(sc.text, true)) {
        if (b.type === 'break') { body.push(wp('Break', wt(sep))); first = true; continue; }
        if (b.type === 'blank') { body.push('<w:p><w:pPr><w:pStyle w:val="Body"/></w:pPr></w:p>'); continue; }
        const inner = wRuns(b.text, o.keepMarks);
        if (!inner) continue;
        if (b.type === 'h') body.push(wp('Scene', inner));
        else if (b.type === 'quote') body.push(wp('Quote', inner));
        else body.push(wp(first && !ms ? 'First' : 'Body', inner));
        first = false;
      }
    });
  });
  const font = ms ? 'Times New Roman' : 'Georgia';
  const line = ms ? 480 : 300;
  const sect = `<w:sectPr>${ms ? '<w:headerReference w:type="default" r:id="rId2"/>' : ''}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>${ms ? '<w:titlePg/>' : ''}</w:sectPr>`;
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const style = (id, name, ppr, rpr = '', based = 'Normal') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const styles = `${head}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + style('Body', 'Body Text', ms ? '<w:ind w:firstLine="720"/>' : '<w:spacing w:after="0"/><w:ind w:firstLine="360"/>')
    + style('First', 'First Paragraph', '<w:ind w:firstLine="0"/>')
    + style('Title', 'Title', `<w:spacing w:before="${ms ? 4800 : 3600}" w:after="240"/><w:jc w:val="center"/>`, ms ? '' : '<w:b/><w:sz w:val="52"/>')
    + style('Byline', 'Byline', '<w:jc w:val="center"/>')
    + style('Chapter', 'Chapter Heading', `<w:keepNext/><w:spacing w:before="${ms ? 2400 : 1200}" w:after="${ms ? 480 : 360}"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>`, ms ? '' : '<w:b/><w:sz w:val="34"/>')
    + style('Scene', 'Scene Heading', '<w:keepNext/><w:spacing w:before="240" w:after="120"/>', '<w:b/>')
    + style('Break', 'Scene Break', '<w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>')
    + style('Quote', 'Block Quote', '<w:spacing w:before="120" w:after="120"/><w:ind w:left="720" w:right="720"/>', '<w:i/>')
    + `</w:styles>`;
  const surname = (author || '').trim().split(/\s+/).pop() || '';
  const header = `${head}<w:hdr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${wt(`${surname ? surname + ' / ' : ''}${title} / `)}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:hdr>`;
  const doc = `${head}<w:document ${NS}><w:body>${body.join('')}${sect}</w:body></w:document>`;
  const types = `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${ms ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}</Types>`;
  const rels = `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${ms ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}${wx.rels.join('')}</Relationships>`;
  const zip = { '[Content_Types].xml': strToU8(types), '_rels/.rels': strToU8(rels), 'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/_rels/document.xml.rels': strToU8(docRels) };
  if (ms) zip['word/header1.xml'] = strToU8(header);
  for (const [name, u8] of Object.entries(wx.media)) zip['word/media/' + name] = u8;
  return new Blob([zipSync(zip, { level: 6 })], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// ---------- EPUB, for reading a draft on an e-reader ----------
export function toEpub(items, o, { title, author }) {
  const uid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const xh = (t, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><meta charset="utf-8"/><title>${x(t)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>\n${body}\n</body></html>`;
  const files = { mimetype: [strToU8('application/epub+zip'), { level: 0 }] };
  files['META-INF/container.xml'] = strToU8('<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  files['OEBPS/style.css'] = strToU8('body{font-family:serif;line-height:1.5;margin:1em}img{max-width:100%;height:auto}h1{text-align:center;margin:2em 0 1.5em;font-size:1.5em}h2{font-size:1.15em;margin:1.5em 0 .5em}p{margin:0;text-indent:1.4em}h1+p,h2+p,p.c+p,blockquote+p{text-indent:0}p.c{text-align:center;text-indent:0;margin:1em 0}blockquote{margin:1em 1.5em;font-style:italic}blockquote p{text-indent:0}');
  const pics = [];
  const chapters = items.map((ch, i) => {
    const h = heading(ch, o) || ch.title;
    // pictures go into the book as files of their own
    const body = toHtml([ch], o, true).replace(/<p style="text-align:center">/g, '<p class="c">').replace(/ style="max-width:100%;height:auto"/g, '')
      .replace(/src="data:image\/(png|jpeg|jpg|gif);base64,([^"]*)"/g, (_, t, b64) => {
        const ext = t === 'jpg' ? 'jpeg' : t, name = `img/p${pics.length + 1}.${ext}`, bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        files['OEBPS/' + name] = u8;
        pics.push({ id: `p${pics.length + 1}`, name, type: 'image/' + ext });
        return `src="${name}"`;
      });
    files[`OEBPS/c${i + 1}.xhtml`] = strToU8(xh(h, `<h1>${x(h)}</h1>\n${body}`));
    return { id: `c${i + 1}`, h };
  });
  files['OEBPS/title.xhtml'] = strToU8(xh(title, `<h1>${x(title)}</h1>${author ? `<p class="c">${x(author)}</p>` : ''}`));
  files['OEBPS/nav.xhtml'] = strToU8(xh(title, `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${chapters.map(c => `<li><a href="${c.id}.xhtml">${x(c.h)}</a></li>`).join('')}</ol></nav>`));
  files['OEBPS/toc.ncx'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:${uid}"/></head><docTitle><text>${x(title)}</text></docTitle><navMap>${chapters.map((c, i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${x(c.h)}</text></navLabel><content src="${c.id}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`);
  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">urn:uuid:${uid}</dc:identifier><dc:title>${x(title)}</dc:title><dc:language>en</dc:language>${author ? `<dc:creator>${x(author)}</dc:creator>` : ''}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>${pics.map(q => `<item id="${q.id}" href="${q.name}" media-type="${q.type}"/>`).join('')}${chapters.map(c => `<item id="${c.id}" href="${c.id}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx"><itemref idref="title"/>${chapters.map(c => `<itemref idref="${c.id}"/>`).join('')}</spine></package>`);
  return new Blob([zipSync(files, { level: 6 })], { type: 'application/epub+zip' });
}
