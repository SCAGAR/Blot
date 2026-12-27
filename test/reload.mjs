import { open } from './lib.mjs';
const { browser, page, errs } = await open({ sw: true });
let bad = 0;
for (let i = 0; i < 30; i++) {
  await page.evaluate(() => __blot.store.setText(__blot.S.sel, 'x'.repeat(50) + Math.random(), 'user')).catch(() => {});
  if (i % 2) await page.waitForTimeout(600);
  const t = Date.now();
  await page.reload();
  const ok = await page.waitForSelector('.app', { timeout: 9000 }).then(() => true, () => false);
  const ms = Date.now() - t;
  if (!ok) { bad++; console.log(`reload ${i}: FAILED after ${ms}ms. body: ${(await page.evaluate(() => document.body.innerText)).slice(0, 120)} | stage: ${await page.evaluate(() => window.__stage)} | held: ${JSON.stringify(await page.evaluate(async () => (await navigator.locks.query()).held.map(l => l.name)))}`); }
  else if (ms > 1500) console.log(`reload ${i}: slow ${ms}ms`);
}
console.log(bad ? `${bad} bad reloads` : 'all reloads fine', errs.join(' | '));
await browser.close();
