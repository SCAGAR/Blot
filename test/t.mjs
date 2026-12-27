// after an update Blot says so once, with what changed
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(1800);
check('a first run does not announce an update', !(await page.locator('.toast').allInnerTexts()).some(t => t.includes('is updated')));
await ev(() => { __blot.store.setPref('seenVersion', '2026.01.01'); }); await wait(600);
await page.reload(); await page.waitForSelector('.cm-content');
const saw = await page.waitForSelector('.toast:has-text("is updated")', { timeout: 6000 }).then(() => true, () => false);
check('after an update it says so', saw);
await page.click('.toast button:has-text("What’s new")'); await wait(200);
check('and lists what changed', await page.locator('.news li').count() >= 5);
await page.click('button:has-text("Got it")');
await page.reload(); await page.waitForSelector('.cm-content'); await wait(2500);
check('only once', !(await page.locator('.toast').allInnerTexts()).some(t => t.includes('is updated')));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
