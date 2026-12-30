// markup has no focus mode, typewriter shading, done goes to the binder, stats editing, release counts
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const a = S.p.nodes[ch].children[0];
  store.setText(a, 'Some words to read through.', 'import');
  const b = store.addNode(ch, 'doc', { title: 'Second', text: 'More words here.' });
  store.select(a);
  S.p.sessions.push({ id: 'old1', type: 'edit', start: Date.now() - 86400000, end: Date.now() - 80000000, active: 5 * 3600e3, added: 0, cut: 0, words: 0, scenes: 1, covered: 40 });
  S.p.sessions.push({ id: 'old2', type: 'write', start: Date.now() - 3600e3, end: Date.now(), active: 600000, added: 300, cut: 0, words: 300, scenes: 1 });
  store.touch();
  return { a, b, ch };
});
await wait(500);
// markup view: the focus button is off, and focus mode cannot stay on
await page.click('.top .seg button[title^="Markup"]'); await wait(300);
check('the focus button is disabled in markup', await page.locator('.top button[title^="Focus mode is for writing"]:disabled').count() === 1);
await ev(() => { __blot.S.ui.focus = true; __blot.store.emit(); }); await wait(300);
check('focus mode drops itself in markup', await ev(() => __blot.S.ui.focus) === false);
await page.click('.top .seg button[title="Write"]'); await wait(300);
// typewriter shade
await ev(() => { __blot.store.setPref('typewriter', true); __blot.S.ui.focus = true; __blot.store.emit(); }); await wait(400);
const bg = await page.locator('.focus-blur').evaluate(el => ({ bg: getComputedStyle(el).backgroundImage, m: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage }));
check('typewriter shades the top and bottom only', /linear-gradient/.test(bg.bg) && /linear-gradient/.test(bg.m) && !/radial/.test(bg.bg), JSON.stringify(bg));
check('and it is darker (black), not lighter', /rgba\(0, 0, 0/.test(bg.bg), bg.bg);
await ev(() => { __blot.S.ui.focus = false; __blot.store.emit(); });
// done goes to the binder
await ev(() => { __blot.store.setMode('edit'); __blot.S.ui.binder = false; __blot.store.emit(); }); await wait(300);
await page.click('.fmt button:has-text("Done, choose next")'); await wait(300);
check('Done opens the binder instead of jumping on', await ev(() => __blot.S.ui.binder) === true);
check('and stays on this scene', await ev(id => __blot.S.sel === id, ids.a));
await ev(() => __blot.store.setMode('write'));
await page.keyboard.press('Escape');
// stats: edit a session (clear the messages first: on a slow run one can still sit over the table)
await ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
await page.click('.b-tools button[title="Writing stats"]'); await wait(300);
check('sessions can be edited', await page.locator('.tbl button:has-text("Edit")').count() >= 2);
await page.locator('.tbl tr:has-text("Editing") button:has-text("Edit")').first().click(); await wait(100);
await page.fill('input[aria-label="Minutes"]', '12'); await ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); }); await wait(50); await page.click('.tbl button:has-text("Save")'); await wait(200);
check('saving changes the time', await ev(() => __blot.S.p.sessions.find(s => s.id === 'old1').active) === 12 * 60000);
await page.locator('.tbl tr:has-text("Writing") button:has-text("Edit")').first().click(); await wait(100);
await page.click('.tbl button:has-text("Remove")'); await wait(200);
await page.click('.dialog.small button:has-text("Remove it")'); await wait(200);
check('a session can be removed', await ev(() => __blot.S.p.sessions.some(s => s.id === 'old2')) === false);
await page.keyboard.press('Escape'); await wait(200);
// release tracker counts
await ev(() => { const { S } = __blot; const c = S.p.nodes.manuscript.children[0]; S.p.nodes[c].status = 'Final'; S.p.nodes[c].rel = { patDone: true }; __blot.store.touch(); });
await page.click('.b-tools button[title="Release tracker"]'); await wait(300);
const figs = await page.locator('.rl-sum').innerText();
check('release tracker shows the backlog', /in the backlog/.test(figs), figs);
check('and Patreon chapters', /Patreon has 1 chapter/.test(figs) && /ahead of Royal Road/.test(figs), figs);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
