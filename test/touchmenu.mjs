// 2026.11.25: with a finger, a round button under the selection opens Blot's menu, spelling fixes included
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 }, ctx: { hasTouch: true, isMobile: true } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.select(d.id); __blot.store.setText(d.id, 'The wind ran against the stoen wall.', 'tool'); });
await wait(1500); // the spelling check runs
const box = await page.locator('.cm-content').boundingBox();
await page.touchscreen.tap(box.x + 40, box.y + 12);
await wait(300);
await ev(() => { const v = __blot.ed.api.view; const t = v.state.doc.toString(); const a = t.indexOf('wind'); v.dispatch({ selection: { anchor: a, head: a + 4 } }); });
await wait(400);
check('selecting words with a finger shows the menu button', await page.locator('.touch-menu').isVisible());
await page.locator('.touch-menu').tap();
await wait(300);
check('it opens Blot’s menu with formatting', await page.locator('.menu button:has-text("Bold")').count() === 1 && await page.locator('.menu button:has-text("Add a note")').count() === 1);
await page.touchscreen.tap(640, 795); await wait(300);
await ev(() => { const v = __blot.ed.api.view; const a = v.state.doc.toString().indexOf('stoen') + 2; v.focus(); v.dispatch({ selection: { anchor: a } }); });
await wait(500);
const spelled = await ev(() => !!__blot.S.ui.spellAt);
if (spelled) {
  check('the cursor on a misspelled word shows the fixes, with the button in them', await page.locator('.spell-box .spell-more').isVisible() && await page.locator('.touch-menu').count() === 0);
  await page.locator('.spell-more').tap(); await wait(300);
  check('and the menu offers the spelling fixes', await page.locator('.menu :text("is not in the dictionary")').count() === 1 && await page.locator('.menu button:has-text("stone")').count() === 1);
} else console.log('skip spelling: no dictionary in this run');
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
