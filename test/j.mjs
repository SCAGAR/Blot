// outline rows drive the manuscript; manuscript view; two scenes; typewriter only in focus; pen marks over text
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { const { store, S } = __blot; const ch1 = S.p.nodes.manuscript.children[0]; store.setText(S.p.nodes[ch1].children[0], 'Mira opened the gate.\nThe wind pushed back.', 'import'); store.addNode('manuscript', 'folder', { title: 'Chapter 2' }); store.addNode('manuscript', 'folder', { title: 'Chapter 3' }); });
await page.click('.b-tools button[title="Outline"]');
await wait(200);
check('outline opens on the typed view', await page.locator('.ol-ed, .empty').count() > 0);
// every chapter already has a row (follow mode on by default)
let rows = await ev(() => __blot.S.p.rows.map(r => r.level + ':' + (r.link ? __blot.S.p.nodes[r.link].title : r.text)));
check('each chapter gets a row', rows.length === 3 && rows.every(r => r.startsWith('2:')), JSON.stringify(rows));
// add an act above everything: put cursor in first row, then type in a new act row via the + Act button and move it to the top
await page.click('.orow.l2 >> nth=0 >> button[title="More"]');
await page.click('.menu button:has-text("Start a new arc here")');
await page.keyboard.type('Act one');
await wait(150);
rows = await ev(() => __blot.S.p.rows.map(r => r.level + ':' + (r.link ? __blot.S.p.nodes[r.link].title : r.text)));
check('Start a new arc here puts an act above the chapter', rows[0] === '1:Act one' && rows[1] === '2:Chapter 1', JSON.stringify(rows));
// type a plan for chapter 1, press Enter for a new chapter-level row, Tab to make it a beat
await page.click('.orow.l2 >> nth=0 >> .otext');
await page.keyboard.type('Mira reaches the gate');
await page.keyboard.press('Enter');
await page.keyboard.type('The wind fights her');
await page.keyboard.press('Tab');
await wait(150);
rows = await ev(() => __blot.S.p.rows.map(r => r.level + ':' + (r.link ? __blot.S.p.nodes[r.link].title + '=' + r.text : r.text)));
check('Enter adds a row and Tab indents it', rows[1] === '2:Chapter 1=Mira reaches the gate' && rows[2] === '3:The wind fights her' && rows[3] === '2:Chapter 2=', JSON.stringify(rows));
// planned chapter between 2 and 3
await page.click('.orow.l2 >> nth=1 >> .otext');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('The ambush in the ravine');
await wait(150);
// move chapter 3 above chapter 2 with Alt+Up: manuscript order follows
await page.click('.orow.l2 >> nth=3 >> .otext');
await page.keyboard.press('Alt+ArrowUp');
await page.keyboard.press('Alt+ArrowUp');
await wait(200);
let ms = await ev(() => __blot.S.p.nodes.manuscript.children.map(c => __blot.S.p.nodes[c].title));
check('manuscript order follows the outline', JSON.stringify(ms) === JSON.stringify(['Chapter 1', 'Chapter 3', 'Chapter 2']), JSON.stringify(ms));
// board shows the same
await page.click('.dialog .seg button:has-text("Board")');
await wait(200);
const cards = await page.locator('.sb-card').count();
check('board shows every chapter row, planned ones too', cards === 4, String(cards));
check('board card for planned chapter offers Start writing', await page.locator('.sb-card.loose .chip.add').count() === 1);
await page.click('.dialog .seg button:has-text("Map")');
await wait(200);
check('map shows written and planned chapters on the timeline', await page.locator('.map-node.ch').count() === 3 && await page.locator('.map-node.plan').count() === 1, [await page.locator('.map-node.ch').count(), await page.locator('.map-node.plan').count()].join());
await page.click('.dialog .seg button:has-text("Outline")');
await wait(150);
// start writing the planned chapter
console.log(await ev(() => __blot.S.p.rows.map(r => r.level + ':' + (r.link ? __blot.S.p.nodes[r.link].title + '=' + r.text : r.text)).join(' | ')));
await page.click('.orow.l2.planned .chip.add');
await wait(250);
ms = await ev(() => __blot.S.p.nodes.manuscript.children.map(c => __blot.S.p.nodes[c].title));
check('Start writing creates the chapter in its place', JSON.stringify(ms) === JSON.stringify(['Chapter 1', 'Chapter 3', 'Chapter 2', 'The ambush in the ravine']) || ms.indexOf('The ambush in the ravine') === 3, JSON.stringify(ms));
await page.keyboard.press('Escape');
await wait(150);
// binder shows the act and chapters in outline order
const binder = await ev(() => [...document.querySelectorAll('.tree .row')].map(r => (r.classList.contains('act') ? 'ACT ' : '') + r.querySelector('.r-title')?.textContent).slice(0, 6));
check('binder shows the act divider', binder[1] === 'ACT Act one', JSON.stringify(binder));
// drag Chapter 2 in the binder above Chapter 1: outline follows
const ch2 = await ev(() => { const S = __blot.S; return S.p.nodes.manuscript.children.find(c => S.p.nodes[c].title === 'Chapter 2'); });
const ch1 = await ev(() => __blot.S.p.nodes.manuscript.children[0]);
const a = await page.locator(`.row[data-nid="${ch2}"]`).boundingBox(), b = await page.locator(`.row[data-nid="${ch1}"]`).boundingBox();
await page.mouse.move(a.x + 60, a.y + a.height / 2); await page.mouse.down();
await page.mouse.move(a.x + 60, a.y + a.height / 2 - 8, { steps: 3 });
await page.mouse.move(b.x + 60, b.y + 4, { steps: 8 });
await page.mouse.up(); await wait(250);
ms = await ev(() => __blot.S.p.nodes.manuscript.children.map(c => __blot.S.p.nodes[c].title));
rows = await ev(() => __blot.S.p.rows.filter(r => r.level === 2).map(r => r.link ? __blot.S.p.nodes[r.link].title : r.text));
check('binder drag reorders the outline too', ms[0] === 'Chapter 2' && rows[0] === 'Chapter 2', JSON.stringify(ms) + ' ' + JSON.stringify(rows));
// manuscript view
await page.click('.row[data-nid="manuscript"] .r-title');
await page.click('.top .seg button[title^="Manuscript"]');
await wait(250);
check('manuscript view shows the act and chapters', await page.locator('.ms-act').count() === 1 && await page.locator('.ms-ch').count() === 4);
await page.click('.ms-text p:has-text("Mira opened the gate.")');
await wait(250);
check('tapping a paragraph opens it for editing in place', await page.locator('.ms-slot .cm-editor').count() === 1);
await page.keyboard.press('End');
await page.keyboard.type(' It creaked.');
await wait(200);
const t = await ev(() => { const S = __blot.S; const c = S.p.nodes.manuscript.children.find(x => S.p.nodes[x].title === 'Chapter 1'); return S.texts[S.p.nodes[c].children[0]]; });
check('editing in the manuscript view saves the scene', t.startsWith('Mira opened the gate. It creaked.'), t);
// two scenes side by side
const sc = await ev(() => { const S = __blot.S; const c = S.p.nodes.manuscript.children.find(x => S.p.nodes[x].title === 'Chapter 1'); return S.p.nodes[c].children[0]; });
await page.click(`.row[data-nid="${sc}"]`);
await wait(150);
await page.click('.top .seg button[title="Two scenes side by side"]');
await wait(250);
check('side by side shows a second editor', await page.locator('.side-pane .cm-editor').count() === 1 && await page.locator('.stage .ed-pane:not(.hide)').count() === 2);
const sideSel = await page.locator('.side-pane select').inputValue();
check('the second scene is a different one', sideSel && sideSel !== sc, sideSel);
await page.click('.side-pane .cm-content');
await page.keyboard.type('Side note. ');
await wait(150);
const st = await ev(id => __blot.S.texts[id], sideSel);
check('typing on the right saves that scene', st.includes('Side note.'), st);
await page.click('.side-pane button[title="Close the right-hand side"]');
// typewriter only in focus mode
await ev(() => { __blot.store.setPref('typewriter', true); });
await wait(100);
check('typewriter does not apply outside focus mode', await page.locator('.ed-pane.typing-centred').count() === 0);
await page.click('.top button[title="Focus mode"]');
await wait(150);
check('typewriter applies in focus mode, with the blurred edges', await page.locator('.ed-pane.typing-centred').count() === 1 && await page.locator('.focus-blur').count() === 1);
check('no blur toggle in the focus bar', await page.locator('.focus-bar button:has-text("Blur")').count() === 0);
await page.click('.unfocus');
await wait(100);
check('leaving focus mode drops typewriter', await page.locator('.ed-pane.typing-centred').count() === 0);
// pen marks over the text
await ev(id => new Promise(res => { const S = __blot.S; const text = S.texts[id]; const first = text.split('\n')[0];
  let h = 0; for (let i = 0; i < first.length; i++) h = (h * 31 + first.charCodeAt(i)) | 0;
  const req = indexedDB.open('blot'); req.onsuccess = () => { const db = req.result; const tx = db.transaction('ink', 'readwrite'); tx.objectStore('ink').put({ k: S.p.id + '/' + id, pid: S.p.id, nid: id, mod: Date.now(), paras: [{ h: 'nomatch', i: 0, a: first.slice(0, 24), z: first.slice(-24), strokes: [{ c: '#d6453d', w: 2.2, o: 1, pts: [40, 10, 200, 12, 300, 14] }] }] }); tx.oncomplete = () => res(); }; }), sc);
await ev(() => __blot.store.fire ? __blot.store.fire('ink') : null);
await ev(() => __blot.store.select('notes')); await wait(100);
await ev(id => __blot.store.select(id), sc); await wait(300);
const hint = page.locator('.pen-hint');
check('editor offers to show pen marks', await hint.count() === 1, await hint.count());
if (await hint.count()) {
  await hint.click();
  await wait(500);
  check('pen marks are drawn over the text', await page.locator('.cm-ink-layer svg path').count() === 1);
  check('the text is set to match the markup page', await page.locator('.ed-pane.ink-on').count() === 1);
}
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
