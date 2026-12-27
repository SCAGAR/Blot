import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
const { browser, ctx, page, errs } = await open({ ctx: { hasTouch: true } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const cdp = await ctx.newCDPSession(page);
await ev(() => { delete window.showSaveFilePicker; const { store, S } = __blot; const ch1 = S.p.nodes.manuscript.children[0]; store.setText(S.p.nodes[ch1].children[0], 'Mira opened the gate.', 'import'); const ch2 = store.addNode('manuscript', 'folder', { title: 'Chapter 2' }); store.addNode(ch2, 'doc', { text: 'Later.' }); });
await wait(200);

// ---------- touch: hold and release opens the menu; the browser's own long-press menu is ignored ----------
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const row = await page.locator('.row:has-text("Chapter 2")').boundingBox();
await touch('touchStart', row.x + 80, row.y + row.height / 2);
await ev(() => document.querySelector('.row[data-nid] .r-title').closest('.row').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })));
await wait(80);
check('long-press browser menu ignored on touch', await page.locator('.menu').count() === 0);
await wait(450);
await touch('touchEnd');
await wait(200);
check('hold and release (no movement) opens the item menu', await page.locator('.menu').count() === 1 && (await page.textContent('.menu')).includes('Rename'));
check('menu offers imports', (await page.textContent('.menu')).includes('Import files into this folder') && (await page.textContent('.menu')).includes('Import a whole folder into this'));
await page.mouse.click(5, 800); await wait(100);

// ---------- top bar: no day/night toggle ----------
check('day/night button removed', await page.locator('.top button[title^="Switch to"]').count() === 0);

// ---------- focus mode bar ----------
await page.click('.row:has-text("Scene 1")');
await page.click('.top button[title="Focus mode"]');
await wait(200);
check('focus bar shown, no blur until typewriter is on', (await page.click('.focus-blot'), await page.waitForTimeout(150), await page.locator('.focus-bar').count() === 1) && await page.locator('.focus-blur').count() === 0);
const s0 = await ev(() => __blot.S.prefs.size);
await page.click('.focus-bar button[title="Larger text"]');
await page.click('.focus-bar button:has-text("Typewriter")');
await page.click('.focus-bar .seg button:has-text("Sans")');
const pf = await ev(() => ({ size: __blot.S.prefs.size, tw: __blot.S.prefs.typewriter, font: __blot.S.prefs.font }));
check('focus bar changes size, typewriter, font; typewriter brings the blur', pf.size === s0 + 1 && pf.tw === true && pf.font === 'sans' && await page.locator('.focus-blur').count() === 1 && await page.locator('.focus-bar button:has-text("Blur")').count() === 0, JSON.stringify(pf));
await page.screenshot({ path: 'test/focus.png' });
await page.keyboard.press('Escape'); await wait(150);

// ---------- rename project ----------
await page.click('.proj');
await page.click('.dialog .l-row button[title="Rename project"]');
await page.fill('.dialog.small input', 'Shattering');
await page.click('.dialog.small .btn.primary');
await wait(150);
check('project renamed from the Projects dialog', await ev(() => __blot.S.p.name) === 'Shattering' && (await page.textContent('.proj')).includes('Shattering'));
await page.click('.d-head button[title="Close"]');

// ---------- outline: typed rows, notes, links, map ----------
await page.click('.b-tools button[title="Outline"]');
await page.click('.ol-foot button:has-text("Add arcs from a template")');
await page.click('.menu button:has-text("Three acts")');
await wait(200);
check('template adds three acts around the chapters', await page.locator('.orow.l1').count() === 3 && await ev(() => __blot.S.p.rows[0].level === 1 && __blot.S.p.rows[1].level === 2));
await page.click('.orow.l2 >> nth=0 >> .otext');
await page.keyboard.type('Mira reaches the gate.');
await page.keyboard.press('Enter');
await page.keyboard.type('She goes inside.');
await page.keyboard.press('Tab');
await wait(200);
let rows = await ev(() => __blot.S.p.rows.slice(0, 4).map(r => r.level + ':' + r.text));
check('Enter adds a row, Tab makes it a beat', rows[1] === '2:Mira reaches the gate.' && rows[2] === '3:She goes inside.', JSON.stringify(rows));
// link the beat to the scene in chapter 2
await page.click('.orow.l3 >> nth=0 >> button[title="More"]');
await page.click('.menu button:has-text("Link to an existing one")');
await page.click('.link-pick .lp-opt >> nth=0');
await wait(150);
check('a beat links to a scene in its chapter', await page.locator('.orow.l3 >> nth=0 >> .chip:not(.add)').count() === 1);
// notes under a row
await page.click('.orow.l2 >> nth=0 >> button[title="Notes"]');
await page.keyboard.type('Rain all day.');
await wait(150);
check('rows take notes', await ev(() => __blot.S.p.rows[1].notes) === 'Rain all day.');
// Backspace on an empty row removes it
await page.click('.orow.l3 >> nth=0 >> .otext');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await wait(150);
const n0 = await ev(() => __blot.S.p.rows.length);
await page.keyboard.press('Backspace');
await wait(150);
check('Backspace on an empty row removes it', await ev(() => __blot.S.p.rows.length) === n0 - 1);
await page.screenshot({ path: 'test/page.png' });
await page.click('.dialog .seg button:has-text("Map")');
await wait(300);
check('map shows the outline chapters on the timeline', await page.locator('.map-node.ch, .map-node.plan').count() === 2, String(await page.locator('.map-node.ch, .map-node.plan').count()));
await page.screenshot({ path: 'test/threads-beats.png' });
await page.click('.map-node.ch >> nth=0');
await page.click('.map-sel button:has-text("In the outline")');
await wait(200);
check('a chapter on the map opens its row in the outline', await ev(() => __blot.S.ui.olview) === 'outline' && await page.locator('.ol-ed').count() === 1);
await page.click('.d-head button[title="Close"]');
// inspector shows the outline rows for the chapter
await page.click('.row:has-text("Chapter 1")');
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'info'; __blot.store.emit(); });
await wait(150);
check('inspector lists outline rows for a chapter', (await page.textContent('.insp')).includes('Mira reaches the gate.'));

// ---------- import: RTF with Scrivener comment, Word, folder zip, Scrivener project ----------
const rtf = String.raw`{\rtf1\ansi\ansicpg1252\uc1{\fonttbl{\f0 Times;}}{\colortbl;\red0\green0\blue0;}{\*\generator x;}\pard\f0 The {\i quiet} gate 舒? {\b old} and caf\'e9.\par
{\field{\*\fldinst{HYPERLINK "scrivcmt://C1"}}{\fldrslt marked words}} end.\par}`;
await ev(() => { window.__imp = __blot.store.addNode('manuscript', 'folder', { title: 'Imp' }); });
// use the menu path: intercept the dynamically created input
const pickFiles = async (label, files) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), (async () => { await page.click('.row:has-text("Imp")', { button: 'right' }); await page.click(`.menu button:has-text("${label}")`); })()]);
  await chooser.setFiles(files);
  await wait(800);
};
fs.mkdirSync('/tmp/imp2', { recursive: true });
fs.writeFileSync('/tmp/imp2/One.rtf', rtf.replace('舒?', String.fromCharCode(92) + 'u8212?'));
await page.mouse.move(100, 100);
await ev(() => { __blot.S.ui.insp = false; __blot.store.emit(); });
await page.waitForSelector('.row:has-text("Imp")');
// a mouse right-click is needed for the desktop menu path; switch pointer type first
await page.mouse.click(150, 600);
await pickFiles('Import files into this folder', ['/tmp/imp2/One.rtf']);
let t = await ev(() => { const p = __blot.S.p; const id = p.nodes[__imp].children[0]; return id ? p.nodes[id].title + '=' + __blot.S.texts[id] : 'none'; });
console.log(t);
check('RTF imports with italics, bold, unicode and accents', t.startsWith('One=The *quiet* gate — **old** and café.'), t);

// round trips through Blot's own exporters: Word and Scrivener
await page.click('.b-tools button[title="Compile and export"]');
await page.selectOption('.dialog select:not([aria-label="Saved compile setups"]) >> nth=0', 'docx');
let [dl] = await Promise.all([page.waitForEvent('download'), page.click('.d-foot .btn.primary')]);
await dl.saveAs('/tmp/imp2/Book.docx');
await page.selectOption('.dialog select:not([aria-label="Saved compile setups"]) >> nth=0', 'scriv');
[dl] = await Promise.all([page.waitForEvent('download'), page.click('.d-foot .btn.primary')]);
await dl.saveAs('/tmp/imp2/Book.scriv.zip');
await page.click('.d-head button[title="Close"]');
await pickFiles('Import files into this folder', ['/tmp/imp2/Book.docx']);
t = await ev(() => { const p = __blot.S.p; return p.nodes[__imp].children.map(c => p.nodes[c].title + (p.nodes[c].children ? '[' + p.nodes[c].children.map(x => p.nodes[x].title + '=' + __blot.S.texts[x]).join(';') + ']' : '')).join(' | '); });
console.log(t);
check('Word file imports with chapters as folders', t.includes('Chapter 1[Chapter 1=Mira opened the gate.]') && t.includes('Chapter 2[Chapter 2=Later.]'), t);
await pickFiles('Import files into this folder', ['/tmp/imp2/Book.scriv.zip']);
t = await ev(() => { const p = __blot.S.p; const dump = id => { const n = p.nodes[id]; return n.type === 'doc' ? `${n.title}=${__blot.S.texts[id]}` : `${n.title}(${n.children.map(dump).join(';')})`; }; return { ms: dump(__imp), notes: p.nodes.notes.children.map(c => p.nodes[c].title) }; });
console.log(JSON.stringify(t));
check('Scrivener project (zipped) round-trips: chapters, scenes, text', t.ms.includes('Chapter 1(Scene 1=Mira opened the gate.)') && t.ms.includes('Chapter 2(Scene 1=Later.)'), t.ms);
check('Scrivener research folder goes to Notes', t.notes.some(x => x.startsWith('From Scrivener')), JSON.stringify(t.notes));

// a whole folder, as Scrivener's "Export Files" makes it, picked with the folder picker
await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('export', { recursive: true }); } catch {}
  const d = await root.getDirectoryHandle('export', { create: true });
  const w = async (path, text) => { const parts = path.split('/'); let h = d; for (const seg of parts.slice(0, -1)) h = await h.getDirectoryHandle(seg, { create: true }); const f = await (await h.getFileHandle(parts.pop(), { create: true })).createWritable(); await f.write(text); await f.close(); };
  await w('Draft/Chapter 10/The Return.md', 'Back home.');
  await w('Draft/Chapter 2/Second.md', 'Two.');
  await w('Draft/Chapter 2.md', 'Chapter two opening.');
  await w('Draft/Prologue.md', 'Before it all.');
  await w('Research/Magic system.md', 'Kinetic cores.');
  await w('Research/map.png', 'not text');
  window.showDirectoryPicker = async () => d;
});
await page.click('.row:has-text("Imp")', { button: 'right' });
await page.click('.menu button:has-text("Import a whole folder into this")');
await wait(800);
t = await ev(() => { const p = __blot.S.p; const dump = id => { const n = p.nodes[id]; return n.type === 'doc' ? `${n.title}=${__blot.S.texts[id]}` : `${n.title}(${n.children.map(dump).join(';')})`; }; const imp = p.nodes[__imp].children.slice(-3).map(dump); const notes = p.nodes.notes.children.map(dump).filter(x => x.startsWith('Imported from')); return { imp, notes }; });
console.log(JSON.stringify(t));
check('folder import: Draft becomes the book, in natural order, folder text first', JSON.stringify(t.imp) === JSON.stringify(['Chapter 2(Chapter 2=Chapter two opening.;Second=Two.)', 'Chapter 10(The Return=Back home.)', 'Prologue=Before it all.']), JSON.stringify(t.imp));
check('folder import: research goes to Notes, images skipped', t.notes.length === 1 && t.notes[0].includes('Magic system=Kinetic cores.') && !t.notes[0].includes('map'), JSON.stringify(t.notes));
const tt = await page.textContent('.toasts');
check('import reports what it did', tt.includes('Left out 1 item that is not text'), tt);

console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
