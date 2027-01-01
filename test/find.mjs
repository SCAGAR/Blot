// The find bar: this chapter first, the whole book on a tap, replace only when asked for. And the binder's dots.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 850 } });
const ev = (f, x) => page.evaluate(f, x), wait = (ms = 250) => page.waitForTimeout(ms), press = k => page.keyboard.press(k);
const ids = await ev(() => {
  const { S, store } = __blot, mk = (c, t, x) => store.addNode(c, 'doc', { title: t, text: x }), F = t => store.addNode('manuscript', 'folder', { title: t });
  S.ui.toasts = []; const A = F('Landfall'), B = F('Harbour');
  const o = { A, B, a1: mk(A, 'Beach', 'The gate was shut. Mira’s hand found the gate.\nA closed gate%%{11}check this gate%%, she said.'), a2: mk(A, 'Dunes', 'No way in.\nAnother gate stood open. Gateway town.'), b1: mk(B, 'Docks', 'The Gate again, by the water.'), b2: mk(B, 'Inn', 'Nothing here.') };
  store.select(o.a1); return o;
});
await page.addStyleTag({ content: '.toasts { opacity: 0; }' }); await wait(500);
const bar = page.locator('.find-bar'), q = page.locator('.find-bar input[aria-label="Find"]'), n = () => page.innerText('.find-n');
const sel = () => ev(() => { return { sel: __blot.S.sel, on: document.querySelector('.main-pane .find-hit.on')?.textContent || '', hits: document.querySelectorAll('.main-pane .find-hit').length, foc: document.activeElement.getAttribute('aria-label') }; });
const T = id => ev(id => __blot.S.texts[id], id);

await page.click('.main-pane .cm-content'); await press('Control+Home'); await press('Control+f'); await wait();
check('Ctrl+F opens the find bar, with the cursor in it', await bar.count() === 1 && (await sel()).foc === 'Find');
check('it finds first: no replace box', await page.locator('[aria-label="Replace with"]').count() === 0);
check('and it starts on this chapter', await page.locator('.find-bar .seg button.on').innerText() === 'This chapter');
await page.keyboard.type('gate'); await wait(400);
let s = await sel();
check('it counts the whole chapter, both scenes', await n() === '1 of 6', await n());
check('matches are coloured, and you can go on typing', s.hits === 3 && s.on === 'gate' && s.foc === 'Find', JSON.stringify(s));
await press('Enter'); await press('Enter'); await wait(); check('Enter goes to the next', await n() === '3 of 6', await n());
await press('Enter'); await wait(); check('it says when a match is inside a note', await n() === '4 of 6, in a note', await n());
await press('Enter'); await wait(400); s = await sel();
check('and on into the next scene of the chapter, still in the box', s.sel === ids.a2 && await n() === '5 of 6' && s.on === 'gate' && s.foc === 'Find', JSON.stringify(s) + await n());
await press('Enter'); await press('Enter'); await wait(400); check('then round to the start of the chapter, not into the next one', (await sel()).sel === ids.a1 && await n() === '1 of 6', await n());
await press('Shift+Enter'); await wait(400); check('Shift+Enter goes back', (await sel()).sel === ids.a2 && await n() === '6 of 6', await n());
await page.screenshot({ path: 'test/find.png' });
await page.click('.find-bar .seg button:has-text("Whole book")'); await wait(300);
check('Whole book finds the rest, and lists the scenes', (await n()).endsWith('of 7') && await page.locator('.find-list button').count() === 3, await n());
await page.click('.find-list button:has-text("Docks")'); await wait(400); s = await sel(); check('a tap in the list goes there', s.sel === ids.b1 && s.on === 'Gate', JSON.stringify(s));
await page.screenshot({ path: 'test/find-book.png' });
await page.click('[aria-label="Match capitals"]'); await wait(300); check('Match capitals', (await n()).includes('5'), await n()); await page.click('[aria-label="Match capitals"]');
await page.click('[aria-label="Whole words only"]'); await wait(300); check('Whole word leaves out Gateway', (await n()).includes('6'), await n()); await page.click('[aria-label="Whole words only"]');
await q.fill("Mira's"); await wait(400); check('a straight apostrophe finds a curly one', (await n()).startsWith('1') && await page.locator('.find-list button').count() === 1, await n());
await q.fill('11'); await wait(300); check('Blot’s own codes are never found', await n() === 'No matches', await n());

// replace, second
await ev(id => __blot.store.select(id), ids.a1); await wait(); await page.click('.find-bar .seg button:has-text("This chapter")'); await q.fill('closed'); await wait(300);
await page.click('.find-bar button[aria-expanded]'); await page.fill('[aria-label="Replace with"]', 'wide open'); await page.click('.find-bar button:text-is("Replace")'); await wait(400);
check('Replace changes the one you are on, and the note stays on its words', (await T(ids.a1)).includes('A wide open gate%%{14}check'), await T(ids.a1));
await press('Escape'); await wait(); check('Esc closes it and gives the text back the cursor', await bar.count() === 0 && (await sel()).foc === 'Scene text' && (await sel()).hits === 0);
await press('Control+z'); await wait(300); check('Ctrl+Z takes the replace back', (await T(ids.a1)).includes('A closed gate%%{11}check'), await T(ids.a1));
const was = await ev(o => [o.a1, o.a2, o.b1].map(i => __blot.S.texts[i]), ids);
await press('Control+f'); await wait(); check('the next time it starts as a search again, with your last words', await page.locator('[aria-label="Replace with"]').count() === 0 && await q.inputValue() === 'closed');
await q.fill('gate'); await page.click('.find-bar button[aria-expanded]'); await page.fill('[aria-label="Replace with"]', 'doorway'); await page.click('.find-bar button:text-is("Replace all")'); await wait(600);
check('Replace all does this chapter only', !/gate/i.test(await T(ids.a1) + await T(ids.a2)) && await T(ids.b1) === was[2] && (await T(ids.a1)).includes('A closed doorway%%{14}check this doorway%%'), await T(ids.a1));
await ev(() => [...document.querySelectorAll('.toast button')].find(b => b.textContent === 'Undo').click()); await wait(400);
check('Undo puts every scene back', JSON.stringify(await ev(o => [o.a1, o.a2, o.b1].map(i => __blot.S.texts[i]), ids)) === JSON.stringify(was));
await page.click('.find-bar .seg button:has-text("Whole book")'); await wait(); await page.click('.find-bar button:text-is("Replace all")'); await wait(300);
check('in the whole book it asks first', await page.locator('button:text-is("Replace all")').count() === 2 && await T(ids.b1) === was[2]);
await press('Escape'); await wait(); check('Esc there only closes the question', await bar.count() === 1 && await T(ids.b1) === was[2]); await q.focus(); await press('Escape'); await wait();

// focus mode, the words you have selected, F3
await ev(id => { __blot.store.select(id); __blot.S.ui.focus = true; __blot.store.emit(); }, ids.a2); await wait(400);
await page.click('.main-pane .cm-line >> nth=0'); await press('Home'); await press('Control+Shift+ArrowRight'); await press('Control+f'); await wait(300);
check('in focus mode too, starting with the words you selected', (await q.inputValue()).trim() === 'No', await q.inputValue());
await q.fill('gate'); await wait(300); await page.click('.main-pane .cm-line >> nth=0'); await press('F3'); await wait(300); check('F3 goes on from the text', (await sel()).on === 'gate');
await page.click('.main-pane .cm-line >> nth=0'); await press('Escape'); await wait(); check('Esc in the text closes the bar and stays in focus mode', await bar.count() === 0 && await ev(() => __blot.S.ui.focus));
await ev(() => { __blot.S.ui.focus = false; __blot.store.emit(); });

// the right-hand half, a phone, other places
await ev(o => { __blot.store.select(o.a1); __blot.S.view = 'side'; __blot.S.ui.side = o.b1; __blot.store.emit(); }, ids); await wait(500);
await page.click('.side-pane .cm-content'); await press('Control+f'); await q.fill('water'); await wait(400);
check('from the right-hand scene it searches that one, and leaves the left alone', await n() === '1 of 1' && await page.locator('.side-pane .find-hit.on').count() === 1 && (await sel()).sel === ids.a1, await n());
await q.fill('nothing'); await press('Enter'); await wait(400); check('and opens the next scene on the right', await ev(() => __blot.S.ui.side) === ids.b2 && (await sel()).sel === ids.a1 && await page.locator('.side-pane .find-hit.on').count() === 1, JSON.stringify([await n(), await ev(o => [__blot.S.ui.side === o.b2, __blot.S.sel === o.a1, document.querySelector('.side-pane .cm-content').innerHTML.slice(0, 300)], ids)]));
await press('Escape'); await ev(o => { __blot.S.view = 'edit'; __blot.store.select(o.A); }, ids); await wait(300);
await press('Control+f'); await q.fill('gate'); await wait(300); check('it works from a chapter’s cards', await n() === '6 matches', await n()); await press('Enter'); await wait(400); check('Enter opens the scene at the match', (await sel()).sel === ids.a1 && (await sel()).on === 'gate');
await page.setViewportSize({ width: 412, height: 860 }); await ev(() => { __blot.S.ui.binder = __blot.S.ui.insp = false; __blot.store.emit(); }); await wait(300);
check('it fits on a phone', await ev(() => { const b = document.querySelector('.find-bar'); return b.scrollWidth <= b.clientWidth && [...b.querySelectorAll('button, input')].every(x => x.getBoundingClientRect().right <= innerWidth) && new Set([...b.querySelectorAll('.find-row:nth-child(2) > *')].map(x => Math.round(x.getBoundingClientRect().top))).size <= 2 && b.offsetHeight < 110; }), String(await ev(() => document.querySelector('.find-bar').offsetHeight)));
await page.screenshot({ path: 'test/find-phone.png' }); await q.focus(); await press('Escape'); await page.setViewportSize({ width: 1280, height: 850 });

// the binder's dots while editing
await ev(o => { const { S, store } = __blot; store.setMode('edit'); store.setMeta(o.a2, { status: 'Edited' }); store.passDone(o.a2, true); S.ui.binder = true; for (const k of ['manuscript', o.A, o.B]) S.p.local.open[k] = true; store.select(o.a1); store.emit(); }, ids); await wait(400);
const row = id => page.locator(`.binder [data-nid="${id}"]`);
check('a scene’s dot shows its status while editing', await row(ids.a2).locator('.r-stat').getAttribute('title') === 'Status: Edited');
check('a scene read to the end has a tick, not a green dot', await row(ids.a2).locator('.r-done').count() === 1 && await row(ids.a2).locator('.r-prog').count() === 0);
check('one not started has neither', await row(ids.b2).locator('.r-done, .r-prog').count() === 0);
await page.screenshot({ path: 'test/find-dots.png' });
await ev(() => { __blot.S.p.pass.scenes = {}; __blot.store.emit(); }); await press('Control+f'); await q.fill('this'); await wait(400);
check('a search going by does not count as editing up to there', !(await ev(id => __blot.S.p.pass.scenes[id]?.pos, ids.a1)), String(await ev(id => __blot.S.p.pass.scenes[id]?.pos, ids.a1)));
check('no errors', !errs.length, errs.join('; '));
await browser.close();
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
