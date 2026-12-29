// Drop-down boxes: a second tap closes the list, by touch and by mouse, and choosing still works.
import { open, check, failCount } from './lib.mjs';
for (const touch of [true, false]) {
  const { browser, page, errs } = await open({ viewport: { width: 1280, height: 1100 }, ctx: touch ? { hasTouch: true } : {} });
  page.setDefaultTimeout(5000);
  const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms), w = touch ? 'touch: ' : 'mouse: ';
  const tap = async l => { touch ? await l.tap() : await l.click(); await wait(120); };
  const list = () => page.locator('.picker').count();
  await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.toasts = []; __blot.store.emit(); }); await wait(300);
  const status = page.locator('.insp select').nth(0), label = page.locator('.insp select').nth(1);
  const seen = [];
  for (let i = 0; i < 6; i++) { await tap(status); seen.push(await list()); }
  check(w + 'each tap on the box opens the list, then closes it', seen.join() === '1,0,1,0,1,0', seen.join());
  await tap(label); await tap(status);
  check(w + 'a tap on another box moves the list there', await list() === 1 && await status.getAttribute('aria-expanded') === 'true' && await label.getAttribute('aria-expanded') === null);
  await tap(page.locator('.picker button', { hasText: 'First draft' }));
  check(w + 'choosing sets it and closes the list', await list() === 0 && await status.inputValue() === 'First draft' && await ev(() => __blot.S.p.nodes[__blot.S.sel].status) === 'First draft');
  await tap(status);
  const b = await page.locator('.picker').boundingBox();
  check(w + 'the list is on the screen, with the present choice marked', b.y >= 0 && b.y + b.height <= 1100 && b.x + b.width <= 1280 && await page.locator('.picker .on').innerText() === 'First draft', JSON.stringify(b));
  await tap(page.locator('.cm-content').first());
  check(w + 'a tap on the page closes it', await list() === 0);
  await status.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await wait(100);
  check(w + 'it works from the keyboard', await list() === 0 && await status.inputValue() === 'Needs revision', await status.inputValue());
  await page.keyboard.press('Space'); await wait(50); const on = await list(); await page.keyboard.press('Escape'); await wait(50);
  check(w + 'Esc closes only the list', on === 1 && await list() === 0 && await page.locator('.insp').isVisible());
  // in a window
  await ev(() => __blot.store.openDialog('compile')); await wait(400);
  const fmt = page.locator('.dialog select').nth(1);
  await tap(fmt); const inWin = await list();
  touch ? await page.touchscreen.tap(6, 400) : await page.mouse.click(6, 400); await wait(150);
  check(w + 'a tap beside a window closes the list and leaves the window', inWin === 1 && await list() === 0 && await page.locator('.dialog').count() === 1);
  await tap(fmt); await ev(() => history.back()); await wait(300);
  check(w + 'Back closes the list first', await list() === 0 && await page.locator('.dialog').count() === 1);
  await ev(() => { __blot.S.ui.dialog = null; __blot.store.emit(); });
  // in a menu
  await ev(() => { window.__got = ''; __blot.S.ui.menu = { x: 200, y: 200, items: [{ select: 'Status', value: 'a', options: [['a', 'One'], ['b', 'Two']], fn: v => { window.__got = v; } }] }; __blot.store.emit(); }); await wait(200);
  await tap(page.locator('.menu select')); await tap(page.locator('.menu select'));
  const stays = await list() === 0 && await page.locator('.menu').count() === 1;
  await tap(page.locator('.menu select')); await tap(page.locator('.picker button', { hasText: 'Two' }));
  check(w + 'and in a menu', stays && await ev(() => window.__got) === 'b' && await page.locator('.menu').count() === 0);
  await tap(page.locator('.insp label, .insp .f-lab').filter({ hasText: 'Label' }).first().locator('span').first());
  check(w + 'a tap on the name of a box opens nothing', await list() === 0);
  if (touch) { await tap(status); await page.screenshot({ path: 'test/picker.png' }); }
  check(w + 'no page errors', !errs.length, errs.join(' | '));
  await browser.close();
}
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
