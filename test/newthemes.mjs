// The still themes of 2027.01.02b: they can be picked, the text reads clearly, and the page is still usable.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1300, height: 820 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.select(d.id); __blot.store.setText(d.id, '# The gate\n\nHeavy boots thumped against the creaky floor as he stepped into the crowded roro.\n\n“And the beast?” Gasterion asked.\n\n“Taken care of.”', 'tool'); __blot.S.ui.insp = true; __blot.store.emit(); });
await wait(1500);
const contrast = () => ev(() => {
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const probe = (el, v) => { const d = document.createElement('i'); d.style.color = `var(${v})`; el.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
  return ['.main', '.binder', '.insp'].map(s => { const el = document.querySelector(s), a = lum(probe(el, '--ink')), b = lum(probe(el, s === '.main' ? '--paper' : '--side')); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); });
});
for (const t of ['comicnight', 'manga', 'mangaink', 'kintsugi']) {
  await ev(t => __blot.store.setPref('theme', t), t); await wait(400);
  const c = await contrast();
  check(`${t}: text reads clearly on the page and both side panels`, c.every(x => x > 7), c.map(x => x.toFixed(1)).join(' '));
  await page.click('.cm-content'); await wait(100);
  await page.screenshot({ path: `test/theme-${t}.png` });
}
await page.click('button[title^="Settings"]'); await wait(500);
check('all four are in Settings', (await page.locator('.theme').allInnerTexts()).filter(x => /^(Comic book, night|Manga|Manga, night|Kintsugi)$/.test(x.trim())).length === 4);
check('no errors', !errs.length, errs[0]);
await browser.close();
console.log(failCount() ? failCount() + ' FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
