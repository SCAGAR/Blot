// status in the row menu, Space for a floating window, scratchpad window, choosing the half in split view
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const kids = S.p.nodes[ch].children;
  store.setText(kids[0], 'First scene words.', 'import');
  const b = store.addNode(ch, 'doc', { title: 'Second', text: 'Second scene words.' });
  const c = store.addNode(ch, 'doc', { title: 'Third', text: 'Third scene words.' });
  store.select(kids[0]);
  return { a: kids[0], b, c, ch };
});
await wait(500);
// status from the row menu (chapter folder)
await ev(id => __blot.store.select(id), ids.ch); await wait(200);
await page.click(`.row[data-nid="${ids.ch}"] .r-more`); await wait(200);
check('the chapter menu has a status dropdown', await page.locator('.menu .menu-sel:has-text("Status") option:has-text("Revised")').count() === 1);
await page.selectOption('.menu .menu-sel:has-text("Status") select', 'Revised'); await wait(200);
check('picking one sets the chapter status', await ev(id => __blot.S.p.nodes[id].status, ids.ch) === 'Revised');
// space opens a floating window for the chapter
await page.mouse.click(700, 500); await ev(id => { __blot.store.select(id); document.activeElement.blur(); }, ids.ch); await wait(200);
await page.keyboard.press('Space'); await wait(200);
check('Space opens the chapter in a floating window', await page.locator('.pop').count() === 1 && (await page.locator('.pop-body').innerText()).includes('Third scene words'));
await page.keyboard.press('Space'); await wait(200);
check('and Space again closes it', await page.locator('.pop').count() === 0);
// scratchpad window from the binder
await page.click('.row.scratch'); await wait(200);
check('the binder has a scratchpad row that opens its window', await page.locator('.pop textarea').count() === 1);
await page.fill('.pop textarea', 'names: Kael, Mira'); await wait(1100); // text boxes save a moment after you stop typing
check('typing there saves to the project', await ev(() => __blot.S.p.scratch) === 'names: Kael, Mira');
await page.click('.pop button[title^="Close"]');
// split view: choose the half
await ev(id => __blot.store.select(id), ids.a); await wait(200);
await page.click('.top .seg button[title="Two scenes side by side"]'); await wait(400);
await page.selectOption('.side-pane select', ids.b); await wait(500);
await page.click('.side-pane .ed-host'); await wait(200);
await page.screenshot({path:'/tmp/v.png'}); await page.click(`.row[data-nid="${ids.c}"]`, {timeout:3000}); await wait(300);
check('with the right half active, a binder click fills the right half', await ev(() => __blot.S.ui.side) === ids.c && await ev(() => __blot.S.sel) === ids.a, await ev(() => __blot.S.ui.side));
await page.click('.main-pane .ed-host'); await wait(200);
await page.click(`.row[data-nid="${ids.b}"]`); await wait(300);
check('with the left half active, it opens on the left', await ev(() => __blot.S.sel) === ids.b);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
