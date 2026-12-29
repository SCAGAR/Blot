import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const wait = ms => page.waitForTimeout(ms);
await page.keyboard.press('Control+,'); await wait(300);
if (!await page.locator('.dialog').count()) await page.click('button[title^="Settings"]').catch(() => {});
await wait(300);
await page.click('.dialog .seg button:has-text("Guide")'); await wait(300);
check('the guide opens in Settings', await page.locator('.guide .gsec').count() >= 8);
check('the first section shows a picture', await page.locator('.guide figure img').count() >= 1);
await page.click('.guide .gh:has-text("Stats and releases")'); await wait(200);
check('another section opens with its picture', await page.locator('.guide figure img').count() === 1);
// the guide's own search
const find = async q => { await page.fill('.guide .g-find', q); await wait(150); };
await find('margins');
check('searching shows only the sections that mention it', await page.locator('.guide .gsec').count() < 10 && await page.locator('.guide .gh:has-text("Page, margins and themes")').count() === 1);
await find('royal copy');
check('all the words must match', (await page.locator('.guide .gb').allInnerTexts()).join(' ').includes('Copy for Royal Road') && await page.locator('.guide .gsec').count() <= 3);
await find('zzqq');
check('and it says so when nothing does', await page.locator('.guide [role=status]').count() === 1 && await page.locator('.guide .gsec').count() === 0);
await find('swipe'); await page.locator('.guide .gh:has-text("Side panels")').click(); await wait(200);
check('tapping a result opens the whole section', await page.inputValue('.guide .g-find') === '' && await page.locator('.guide .gsec.on').count() === 1 && (await page.locator('.guide .gsec.on').innerText()).includes('Pick several at once'));
check('the heading tapped is in sight', await page.evaluate(() => { const a = document.querySelector('.guide .gsec.on').getBoundingClientRect(), b = document.querySelector('.dialog .d-body').getBoundingClientRect(); return a.top >= b.top - 2 && a.top < b.bottom - 40; }));
const heads = await page.locator('.guide .gh').count();
let stray = '', pics = 0;
for (let i = 0; i < heads; i++) {
  const h = page.locator('.guide .gh').nth(i);
  if (await h.getAttribute('aria-expanded') !== 'true') { await h.click(); await wait(60); }
  const t = await page.locator('.guide .gb').innerText();
  if (t.includes('**') || t.trim().length < 80) stray += (await h.innerText()) + '; ';
  pics += await page.locator('.guide .gb figure img').count();
}
check('every section opens and reads cleanly', heads >= 20 && !stray, stray);
check('all eleven pictures are used', pics === 11, String(pics));
await page.setViewportSize({ width: 390, height: 800 }); await wait(200);
check('the guide fits a phone', await page.evaluate(() => { const g = document.querySelector('.guide'); return g.scrollWidth <= g.clientWidth + 1; }));
await page.setViewportSize({ width: 1400, height: 875 }); await wait(200);
await page.click('.dialog .seg button:has-text("Look")'); await wait(200);
await page.click('.theme.t-comic'); await wait(200);
check('a new theme applies', await page.evaluate(() => document.documentElement.dataset.theme) === 'comic');
await page.click('.theme.t-eink'); await wait(200);
check('e-ink applies', await page.evaluate(() => document.documentElement.dataset.theme) === 'eink');
await page.click('.dialog label:has-text("Names under buttons") input').catch(async () => { await page.click('text=Names under buttons'); }); await wait(200);
check('captions can be turned off', await page.evaluate(() => !document.documentElement.classList.contains('caps')));
await page.click('.dialog .seg button:has-text("Writing")'); await wait(200);
await page.click('text=Space opens a floating window'); await wait(200);
check('Space window can be turned off', await page.evaluate(() => __blot.S.prefs.spaceFloat) === false);
console.log(errs.length ? errs.join('\n') : 'no page errors'); console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
