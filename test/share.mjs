// 2026.11.29: sharing a project never fails silently: if the second "Share it" tap is refused, the zip is saved instead.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1000, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
await page.waitForTimeout(400);
await ev(() => {
  window.__shares = 0; window.__saved = [];
  navigator.canShare = () => true;
  navigator.share = async () => { window.__shares++; const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; };
  window.showSaveFilePicker = undefined;
  const a = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved.push(this.download); else a.call(this); };
});
const r = await ev(() => __blot.sync.shareProject());
check('a refused first share says the project is ready, with a Share it button', r === 'ready' && await page.locator('.toast button:has-text("Share it")').count() === 1, r);
await page.click('.toast button:has-text("Share it")');
await page.waitForTimeout(800);
const saved = await ev(() => window.__saved);
check('if the second tap is refused too, the zip is saved instead', saved.length === 1 && /\.zip$/.test(saved[0]), JSON.stringify(saved));
check('…and a message says where it went', await page.locator('.toast:has-text("saved to your downloads")').count() === 1);
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
