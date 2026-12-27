// the second scene and the manuscript view's editor have spell check, wiki underlines and working notes
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const a = S.p.nodes[ch].children[0];
  store.setText(a, 'Mira met Kael at the ford.', 'import');
  const b = store.addNode(ch, 'doc', { title: 'Second', text: 'Kael wiated by the ==river==%%make this colder%% bank.' });
  store.addNode('notes', 'doc', { title: 'Kael', meta: { kind: 'Character' } });
  store.select(a);
  return { a, b };
});
await wait(500);
await page.click('.top .seg button[title="Two scenes side by side"]'); await wait(400);
await page.selectOption('.side-pane select', ids.b); await wait(900);
check('the second scene underlines spelling mistakes', await page.locator('.side-pane .lens-spell:has-text("wiated")').count() === 1);
check('and wiki names', await page.locator('.side-pane .lens-wiki').count() >= 1);
await page.click('.side-pane .cm-note'); await wait(300);
check('a note chip in the second scene opens the note', await page.locator('.note-pop textarea').inputValue() === 'make this colder');
await page.fill('.note-pop textarea', 'colder, and grey');
await page.click('.note-pop button:has-text("Save note")'); await wait(300);
check('saving it changes that scene', (await ev(id => __blot.S.texts[id], ids.b)).includes('%%colder, and grey%%'), await ev(id => __blot.S.texts[id], ids.b));
await page.click('.side-pane button[title="Close the right-hand side"]');
// manuscript view
await ev(() => __blot.store.select('manuscript')); await page.click('.top .seg button[title^="Manuscript"]'); await wait(300);
await page.click('.ms-text p:has-text("wiated")'); await wait(900);
check('the manuscript view editor underlines spelling', await page.locator('.ms-slot .lens-spell:has-text("wiated")').count() === 1);
await page.click('.ms-slot .cm-note'); await wait(300);
check('and its notes open', await page.locator('.note-pop textarea').inputValue() === 'colder, and grey');
await page.click('.note-pop button:has-text("Delete note")'); await wait(300);
check('deleting the note there keeps the words and their highlight', (await ev(id => __blot.S.texts[id], ids.b)) === 'Kael wiated by the ==river== bank.', await ev(id => __blot.S.texts[id], ids.b));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
