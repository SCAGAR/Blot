// cast map, present vs mentioned, add to wiki from a selection
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot;
  const ms = S.p.nodes.manuscript;
  for (const c of [...ms.children]) store.purgeNode(c);
  const ch1 = store.addNode('manuscript', 'folder', { title: '1' });
  const s1 = store.addNode(ch1, 'doc', { title: 'A', text: 'Kael met Mira at the Gate.' });
  const s1b = store.addNode(ch1, 'doc', { title: 'B', text: 'Nothing here but Kael.' });
  const ch2 = store.addNode('manuscript', 'folder', { title: '2' });
  const s2 = store.addNode(ch2, 'doc', { title: 'A', text: 'Everyone talked about Kael all night.' });
  const k = store.addNode('notes', 'doc', { title: 'Kael', meta: { kind: 'Character', role: 'main' } });
  const m = store.addNode('notes', 'doc', { title: 'Mira', meta: { kind: 'Character', role: 'side' } });
  const g = store.addNode('notes', 'doc', { title: 'Gate', meta: { kind: 'Place' } });
  store.select(s2);
  return { ch1, s1, s1b, ch2, s2, k, m, g };
});
await wait(500);
// mark Kael as only mentioned in chapter 2's scene, from the Wiki tab
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'wiki'; __blot.store.emit(); }); await wait(300);
await page.click('.we .m-main'); await wait(100);
await page.click('.presence button:has-text("Mentioned only")'); await wait(300);
check('a name can be marked as only mentioned', await ev(id => __blot.S.p.nodes[id].cast?.[__blot.S.p.nodes && Object.keys(__blot.S.p.nodes).find(k => __blot.S.p.nodes[k].title === 'Kael')], ids.s2) === 'm');
// someone there without being named
await page.selectOption('.cast-add select', { label: 'Mira (Character)' }); await wait(300);
check('someone not named can be added to a scene', await ev(([s, m]) => __blot.S.p.nodes[s].cast?.[m], [ids.s2, ids.m]) === 'p');
await page.keyboard.press('Escape');
// cast tab
await page.click('.b-tools button[title="Outline"]'); await wait(300);
await page.click('.dialog .seg button:has-text("Cast")'); await wait(400);
check('the cast tab lists characters and places', await page.locator('.cast-row').count() === 3);
const first = await page.locator('.cast-row >> nth=0 >> .cast-name b').innerText();
check('main characters come first', first === 'Kael', first);
const kaelCells = await page.locator('.cast-row:has-text("Kael") .cast-cell').evaluateAll(els => els.map(e => e.className));
check('Kael is there in chapter 1 and only mentioned in chapter 2', /\bp\b/.test(kaelCells[0]) && /\bm\b/.test(kaelCells[1]), JSON.stringify(kaelCells));
const miraCells = await page.locator('.cast-row:has-text("Mira") .cast-cell').evaluateAll(els => els.map(e => e.className));
check('Mira, added by hand, is there in chapter 2', /\bp\b/.test(miraCells[1]), JSON.stringify(miraCells));
const h = await page.locator('.cast-row:has-text("Kael") .cast-cell >> nth=0 >> i').evaluate(el => el.style.height);
check('the bar shows how much of the chapter: both scenes', parseFloat(h) === 100, h);
const hm = await page.locator('.cast-row:has-text("Mira") .cast-cell >> nth=0 >> i').evaluate(el => el.style.height);
check('Mira is in one of two scenes of chapter 1', Math.abs(parseFloat(hm) - 50) < 1, hm);
const col = await page.locator('.cast-row:has-text("Kael") .cast-cell i >> nth=0').evaluate(el => getComputedStyle(el).backgroundColor);
check('colour follows the part in the story', col === 'rgb(231, 169, 42)', col);
await page.keyboard.press('Escape');
await page.click('.d-head button[title="Close"]').catch(() => {});
// add to wiki from a selection
await ev(id => __blot.store.select(id), ids.s1b); await wait(300);
await ev(() => { const a = __blot.ed.api; const t = a.text(); a.goto(t.indexOf('here'), t.indexOf('here') + 4); }); await wait(200);
await page.click('.fmt button[title^="Add the selected name"]'); await wait(200);
await page.click('.menu button:has-text("Place")'); await wait(300);
check('the toolbar adds the selected word to the wiki', await ev(() => Object.values(__blot.S.p.nodes).some(n => n.title === 'here' && n.kind === 'Place')));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
