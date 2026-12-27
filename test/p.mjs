// a book with parts: Arc > section > numbered chapter > scenes
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const A = (par, type, title, text) => store.addNode(par, type, { title, text, quiet: true });
  const arc = A('manuscript', 'folder', 'Arc 1'), open1 = A(arc, 'folder', 'Opening Scene/Inciting Incident');
  const c1 = A(open1, 'folder', '1'); const pub = A(c1, 'doc', 'The pub', 'Mira drank. ' .repeat(10)); A(c1, 'doc', 'Listening in', 'Trim listened. '.repeat(5));
  const tb = A(open1, 'folder', 'Trim and Bable come'); A(tb, 'doc', 'cages', 'Cages rattled. '.repeat(4));
  const sw = A(arc, 'folder', 'Spirit World'); const c4 = A(sw, 'folder', '4'); A(c4, 'doc', 'Untitled', 'Spirits rose. '.repeat(3));
  store.touch();
  return { arc, open1, c1, pub, tb, sw, c4, first: S.p.nodes.manuscript.children[0] };
});
await wait(300);
const names = await ev(() => { const { S } = __blot; const st = __blot.store; return st.chaptersIn().map(c => S.p.nodes[c].title); });
check('chapters are the folders that hold scenes', JSON.stringify(names) === JSON.stringify(['Chapter 1', '1', 'Trim and Bable come', '4']), JSON.stringify(names));
await ev(id => __blot.store.select(id), ids.pub); await wait(200);
const sb = await page.locator('footer.status').innerText();
check('the status bar counts the chapter, not the arc', /chapter\s*30\s*of/i.test(sb.replace(/,/g, '')), sb);
const rows = await ev(() => __blot.S.p.rows.filter(r => r.level === 2).map(r => r.link ? __blot.S.p.nodes[r.link].title : '(plan)'));
check('the outline has a row per chapter and none for arcs or sections', JSON.stringify(rows) === JSON.stringify(['Chapter 1', '1', 'Trim and Bable come', '4']), JSON.stringify(rows));
// the outline shows "Chapter 1" for a chapter titled "1"
await page.click('.b-tools button[title="Outline"]'); await wait(200);
check('number-only chapters read as "Chapter N"', await page.locator('.orow.l2 .chip:has-text("Chapter 1")').count() >= 1);
// move chapter 4 above "Trim and Bable come" in the outline: it moves into that section in the binder
await page.click('.orow.l2 >> nth=3 >> .otext');
await page.keyboard.press('Alt+ArrowUp'); await wait(200);
let where = await ev(id => __blot.S.p.nodes[__blot.S.p.nodes[id].parent].title, ids.c4);
let order = await ev(() => __blot.store.chaptersIn().map(c => __blot.S.p.nodes[c].title));
check('moving a chapter row moves the chapter into the right section', where === 'Opening Scene/Inciting Incident' && JSON.stringify(order) === JSON.stringify(['Chapter 1', '1', '4', 'Trim and Bable come']), where + ' ' + JSON.stringify(order));
check('sections keep their place', await ev(id => __blot.S.p.nodes[id].children.length, ids.sw) === 0 && await ev(() => __blot.store.isPartFolder(Object.values(__blot.S.p.nodes).find(n => n.title === 'Arc 1').id)));
await page.keyboard.press('Alt+ArrowDown'); await wait(200);
where = await ev(id => __blot.S.p.nodes[__blot.S.p.nodes[id].parent].title, ids.c4);
check('moving it back down leaves it at the end of that section', where === 'Opening Scene/Inciting Incident', where);
await ev(ids => __blot.store.moveNode(ids.c4, ids.sw), ids); await wait(200); // put it back in its own section, as a binder drag would
order = await ev(() => __blot.store.chaptersIn().map(c => __blot.S.p.nodes[c].title));
check('the outline follows a chapter moved back in the binder', JSON.stringify(await ev(() => __blot.S.p.rows.filter(r => r.level === 2 && r.link).map(r => __blot.S.p.nodes[r.link].title))) === JSON.stringify(order) && order[3] === '4', JSON.stringify(order));
// acts from folders
await page.click('.ol-foot button:has-text("Label my folders")'); await wait(300);
const acts = await ev(() => __blot.S.p.rows.filter(r => r.level === 1).map(r => r.text + (r.tier === 'sub' ? ' (sub)' : '')));
check('labelling the folders gives the outline an arc row and a sub-arc row for each', acts.length === 3 && acts[0] === 'Arc 1' && acts[1].includes('Opening Scene') && acts[1].includes('(sub)') && acts[2].includes('Spirit World'), JSON.stringify(acts));
// plan a chapter after chapter 4
await page.click('.orow.l2 >> nth=3 >> .otext'); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('The spirit market'); await wait(200);
await page.keyboard.press('Escape'); await wait(200);
await ev(id => { __blot.S.p.local.open[id] = true; __blot.store.emit(); }, ids.sw);
await ev(() => { for (const n of Object.values(__blot.S.p.nodes)) if (n.type === 'folder') __blot.S.p.local.open[n.id] = true; __blot.store.emit(); }); await wait(150);
const tree = await ev(() => [...document.querySelectorAll('.tree .row')].map(r => (r.classList.contains('ghost') ? 'GHOST ' : '') + r.querySelector('.r-title')?.textContent));
check('the binder keeps arcs and sections', tree.includes('Arc 1') && tree.includes('Spirit World') && !tree.some(t => t.startsWith('ACT')), JSON.stringify(tree));
check('a planned chapter waits after the chapter it follows', tree.indexOf('GHOST The spirit market') === tree.indexOf('Untitled') + 1, JSON.stringify(tree));
// drag the Spirit World section above the Opening section: the outline follows and the folders stay intact
const a = await page.locator(`.row[data-nid="${ids.sw}"]`).boundingBox(), b = await page.locator(`.row[data-nid="${ids.open1}"]`).boundingBox();
await page.mouse.move(a.x + 80, a.y + a.height / 2); await page.mouse.down();
await page.mouse.move(a.x + 80, a.y + a.height / 2 - 8, { steps: 3 }); await page.mouse.move(b.x + 80, b.y + 3, { steps: 10 }); await page.mouse.up(); await wait(300);
order = await ev(() => __blot.store.chaptersIn().map(c => __blot.S.p.nodes[c].title));
const rows2 = await ev(() => __blot.S.p.rows.filter(r => r.level === 2 && r.link).map(r => __blot.S.p.nodes[r.link].title));
check('dragging a whole section keeps it whole and the outline follows', JSON.stringify(order) === JSON.stringify(['Chapter 1', '4', '1', 'Trim and Bable come']) && JSON.stringify(rows2) === JSON.stringify(order) && await ev(id => __blot.S.p.nodes[id].children.length, ids.sw) === 1, JSON.stringify(order) + ' ' + JSON.stringify(rows2));
// compile: chapters numbered through the book, part titles optional
const md = await ev(() => { const o = { heading: 'title', sep: '* * *', partTitles: true }; return __blot.io.toMarkdown(__blot.io.compileItems(null, o), o); });
const hs = md.split('\n').filter(l => l.startsWith('# ')).map(l => l.slice(2));
check('compile numbers chapters through the book and can title the parts', JSON.stringify(hs) === JSON.stringify(['Arc 1', 'Spirit World', 'Chapter 4', 'Opening Scene/Inciting Incident', 'Chapter 1', 'Trim and Bable come']), JSON.stringify(hs));
const hs2 = await ev(() => { const o = { heading: 'both', sep: '* * *' }; return __blot.io.toMarkdown(__blot.io.compileItems(null, o), o).split('\n').filter(l => l.startsWith('# ')).map(l => l.slice(2)); });
check('"Chapter N: Title" skips a title that is only a number', JSON.stringify(hs2) === JSON.stringify(['Chapter 1', 'Chapter 2', 'Chapter 3: Trim and Bable come']), JSON.stringify(hs2));
await page.click('.b-tools button[title="Compile and export"]'); await wait(200);
check('compile lists chapters with their sections', (await page.locator('.dialog').innerText()).includes('Chapter 4') && (await page.locator('.dialog').innerText()).includes('Spirit World'));
check('compile offers part titles', await page.locator('.dialog label:has-text("Include part titles")').count() === 1);
await page.keyboard.press('Escape');
// manuscript view shows the parts as headings
await ev(() => __blot.store.select('manuscript')); await page.click('.top .seg button[title^="Manuscript"]'); await wait(300);
check('manuscript view shows arcs and sections as headings', await page.locator('.ms-part').count() === 3 && await page.locator('.ms-ch.planned').count() === 1, String(await page.locator('.ms-part').count()));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
