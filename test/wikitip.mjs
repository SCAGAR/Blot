// The small card for a wiki name floats beside the name, over the page, in and out of focus mode.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (f, x) => page.evaluate(f, x), wait = (ms = 250) => page.waitForTimeout(ms);
await ev(() => {
  const { S, store, story } = __blot, k = story.createEntry('Kael', 'Character'); store.setText(k, 'Ferryman of the lower docks.', 'ext');
  store.setText(S.sel, Array.from({ length: 30 }, (_, i) => `Line ${i}. Then ${i % 2 ? '[[Kael]]' : 'Kael'} knocked on the thin door and waited for it to open.`).join('\n'), 'ext');
});
await wait(500);
const card = page.locator('[role=dialog][aria-label^="Kael"]');
for (const [name, size, focus] of [['in the normal view', [1280, 800], false], ['in focus mode', [1280, 800], true], ['in focus mode on a phone', [412, 860], true], ['on a phone', [412, 860], false]]) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await ev(f => { __blot.S.ui.binder = false; __blot.S.ui.insp = false; __blot.S.ui.focus = f; __blot.store.emit(); }, focus); await wait(500);
  // a mouse rests on a plain name; a finger taps a link
  const link = page.locator(size[0] > 500 ? '.cm-line [data-wid]' : '.cm-wikilink').nth(size[0] > 500 ? 4 : 1), text = () => ev(() => { const b = document.querySelector('.main').getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(); });
  const was = await text(), l = await link.boundingBox();
  if (size[0] > 500) { await link.hover(); await wait(700); } else { await link.click(); await wait(); }
  const b = await card.count() ? await card.boundingBox() : null;
  check(`${name}: the card is a card, not a sliver`, b && b.width > 250 && b.width <= 340 && b.height < 400, JSON.stringify(b));
  check(`${name}: it is beside the name, on the screen`, b && b.x >= 0 && b.x + b.width <= size[0] && (Math.abs(b.y - l.y - l.height) < 20 || Math.abs(b.y + b.height - l.y) < 20), JSON.stringify([b, l]));
  check(`${name}: the page stays where it was`, await text() === was && await link.isVisible(), was + ' -> ' + await text());
  if (focus && size[0] > 500) await page.screenshot({ path: 'test/wikitip.png' });
  await page.mouse.move(5, 5); await page.keyboard.press('Escape'); await wait();
  check(`${name}: Esc closes it${focus ? ' and stays in focus mode' : ''}`, await card.count() === 0 && await ev(() => !!__blot.S.ui.focus) === focus);
}
check('no errors', !errs.length, errs.join('; '));
await browser.close();
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
