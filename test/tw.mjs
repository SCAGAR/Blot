import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await page.click('.row:has-text("Scene 1")');
await page.click('.top button[title="Focus mode"]');
await page.click('.cm-content');
await page.click('.focus-blot'); await page.waitForTimeout(150); await page.click('.focus-bar button:has-text("Typewriter")');
await wait(200);
const pos = () => ev(() => { const v = __blot.ed.api.view; const c = v.coordsAtPos(v.state.selection.main.head); const r = v.scrollDOM.getBoundingClientRect(); return { y: Math.round((c.top + c.bottom) / 2), target: Math.round(r.top + r.height * 0.42), top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
const ys = [];
for (let i = 0; i < 30; i++) {
  await page.keyboard.type(`Line ${i + 1} of the scene, with enough words to make it wrap now and then when the column is narrow enough to wrap it.`);
  await page.keyboard.press('Enter');
  if (i % 5 === 4) { await wait(120); ys.push(await pos()); }
}
console.log(JSON.stringify(ys));
check('typewriter keeps the caret near the middle as text grows', ys.every(p => Math.abs(p.y - p.target) < 30), JSON.stringify(ys));
// caret moved up by the arrow keys also recentres
for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
await wait(150);
const up = await pos();
check('moving up recentres too', Math.abs(up.y - up.target) < 30, JSON.stringify(up));
// a smaller visible area (like an on-screen keyboard) still centres within what is visible
await page.setViewportSize({ width: 1280, height: 480 });
await wait(250);
await page.keyboard.type('x');
await wait(150);
const small = await pos();
check('centres within a smaller visible area', small.y > small.top && small.y < small.bottom && Math.abs(small.y - small.target) < 30, JSON.stringify(small));
await page.screenshot({ path: 'test/typewriter.png' });
console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
