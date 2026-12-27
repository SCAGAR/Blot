// outline: title + summary, scene button, arc/sub-arc labels, scene versions, outline beside the scene
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot;
  const ms = S.p.nodes.manuscript;
  for (const c of [...ms.children]) store.purgeNode(c);
  const arc = store.addNode('manuscript', 'folder', { title: 'Arc A' });
  const sub = store.addNode(arc, 'folder', { title: 'The Gate' });
  const ch = store.addNode(sub, 'folder', { title: '1' });
  const s1 = store.addNode(ch, 'doc', { title: 'Scene 1', text: 'Mira reached the gate and waited there.' });
  const ch2 = store.addNode(sub, 'folder', { title: '2' });
  const s2 = store.addNode(ch2, 'doc', { title: 'Scene 1', text: 'Later that night.' });
  store.select(s1);
  return { arc, sub, ch, s1, ch2, s2 };
});
await wait(500);
// label folders from the binder menu
await ev(id => __blot.store.select(id), ids.arc); await wait(200);
await page.click(`.row[data-nid="${ids.arc}"] .r-more`); await page.selectOption('.menu .menu-sel select >> nth=0', 'arc'); await wait(200);
await ev(id => __blot.store.select(id), ids.sub); await wait(200);
await page.click(`.row[data-nid="${ids.sub}"] .r-more`); await page.selectOption('.menu .menu-sel select >> nth=0', 'subarc'); await wait(300);
check('folders carry labels in the binder', await page.locator('.r-tier').count() >= 2);
await page.click('.b-tools button[title="Outline"]'); await wait(400);
const acts = await ev(() => __blot.S.p.rows.filter(r => r.level === 1).map(r => r.text + ':' + (r.tier || 'arc')));
check('the outline has a row for the arc and the sub-arc', JSON.stringify(acts) === JSON.stringify(['Arc A:arc', 'The Gate:sub']), JSON.stringify(acts));
// renaming the row renames the folder
await page.fill('.orow.l1 >> nth=0 >> .otext', 'Arc One'); await wait(200);
check('renaming the arc row renames its folder', await ev(id => __blot.S.p.nodes[id].title, ids.arc) === 'Arc One');
// title and summary side by side
const t = await page.locator('.orow.l2 >> nth=0 >> .otext').boundingBox(), su = await page.locator('.orow.l2 >> nth=0 >> .osum').boundingBox();
check('title and summary share a line', t && su && Math.abs(t.y - su.y) < 8 && su.x > t.x + t.width - 2, JSON.stringify([t, su]));
await page.fill('.orow.l2 >> nth=0 >> .otext', 'The gate'); await page.fill('.orow.l2 >> nth=0 >> .osum', 'Mira reaches the gate and is stopped.'); await wait(200);
const r2 = await ev(() => __blot.S.p.rows.find(r => r.level === 2));
check('they are stored apart', r2.text === 'The gate' && r2.sum === 'Mira reaches the gate and is stopped.', JSON.stringify(r2));
// add a scene to a chapter
await page.click('.orow.l2 >> nth=0 >> .chip.add:has-text("Scene")'); await wait(200);
check('a chapter row has a button that adds a scene row', await ev(() => __blot.S.p.rows.filter(r => r.level === 3).length) === 1);
await page.keyboard.type('Mira at the gate'); await wait(100);
await page.click('.orow.l3 >> nth=0 >> .chip.add'); await wait(300);
check('and scene rows have Start writing', await ev(() => { const r = __blot.S.p.rows.find(x => x.level === 3); return !!(r && r.link && __blot.S.p.nodes[r.link]); }));
// versions
const beat = await ev(() => __blot.S.p.rows.find(x => x.level === 3));
await ev(([b, s]) => { const r = __blot.S.p.rows.find(x => x.id === b.id); r.link = s; __blot.store.touch(); }, [beat, ids.s1]);
await wait(200);
await page.click('.orow.l3 >> nth=0 >> button[title="More"]'); await page.click('.menu button:has-text("Versions of this scene")'); await wait(150);
await page.click('.menu button:has-text("Start another version")'); await wait(300);
const v = await ev(() => { const { S, store } = __blot; const r = S.p.rows.find(x => x.level === 3); return { alts: r.alts, flagged: Object.values(S.p.nodes).filter(n => n.alt).length, book: store.wcOf('manuscript'), docs: store.docsUnder('manuscript').length }; });
check('a copy is kept as an alternate version', v.alts.length === 1 && v.flagged === 1, JSON.stringify(v));
check('the alternate is not counted in the book', v.docs === 3 && v.book === 10, JSON.stringify(v));
check('the row shows it has versions', await page.locator('.orow.l3 >> nth=0 >> .chip.ver').count() === 1);
const alt = v.alts[0];
await page.click('.orow.l3 >> nth=0 >> .chip.ver'); await page.click('.menu button:has-text("Make active")'); await wait(300);
const sw = await ev(([a, s1]) => { const { S, store } = __blot; const r = S.p.rows.find(x => x.level === 3); return { link: r.link === a, oldAlt: !!S.p.nodes[s1].alt, newAlt: !!S.p.nodes[a].alt }; }, [alt, ids.s1]);
check('making a version active swaps it into the book', sw.link && sw.oldAlt && !sw.newAlt, JSON.stringify(sw));
await page.keyboard.press('Escape'); await page.click('.d-head button[title="Close"]').catch(() => {});
// outline beside the scene
await ev(id => __blot.store.select(id), ids.s2); await wait(200);
await page.click('.top .seg button[title="Two scenes side by side"]'); await wait(400);
await page.selectOption('.side-pane select', '@outline'); await wait(400);
check('the outline opens in the side-by-side view', await page.locator('.side-outline .orow').count() >= 3);
await page.fill('.side-outline .orow.l2 >> nth=0 >> .osum', 'changed from the side'); await wait(200);
check('and edits there change the outline', await ev(() => __blot.S.p.rows.find(r => r.level === 2).sum) === 'changed from the side');
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
