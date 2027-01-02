// 2026.11.28: spelling suggestions never clipped by side panels, a short wait before marks appear in the
// sentence you are typing, focus mode settings behind a Blot button, focus mode margins/line spacing/width.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1180, height: 820 }, ctx: { hasTouch: true } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);
const id = await ev(() => {
  const { store, S } = __blot;
  const d = Object.values(S.p.nodes).find(n => n.type === 'doc' && store.rootOf(n.id) === 'manuscript');
  store.select(d.id);
  store.setText(d.id, 'The gate was open.', 'tool');
  return d.id;
});
await wait(500);

// ---------- marks wait while you type ----------
await ev(() => { __blot.store.setPref('markWait', 1.5); const v = __blot.ed.api.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
await page.keyboard.type(' She ran thruogh the yard');
await wait(900);
check('a misspelling in the sentence you are typing is not marked straight away', await page.locator('.cm-content .lens-spell').count() === 0, await page.locator('.cm-content .lens-spell').count());
await wait(1500);
check('…it is marked once you pause', await page.locator('.cm-content .lens-spell:has-text("thruogh")').count() === 1);
await page.keyboard.type(' quickly');
await wait(700);
check('typing in that sentence again takes its marks off (until the next pause)', await page.locator('.cm-content .lens-spell').count() === 0);
await page.keyboard.type('. Next sentense here');
await wait(900);
check('a mark in an earlier sentence comes back while you type in the next one', await page.locator('.cm-content .lens-spell:has-text("thruogh")').count() === 1 && await page.locator('.cm-content .lens-spell:has-text("sentense")').count() === 0);
await ev(() => __blot.store.setPref('markWait', 0));
await page.keyboard.type(' wrogn');
await wait(800);
check('with the wait set to 0, marks come at once', await page.locator('.cm-content .lens-spell:has-text("wrogn")').count() === 1);
check('the wait is a setting', await ev(() => { __blot.store.openDialog('settings', { tab: 'writing' }); return true; }) && (await wait(300), await page.locator('.dialog :text("Wait before marking")').count()) === 1);
await page.keyboard.press('Escape'); await wait(200);

// ---------- spelling suggestions with both side panels open ----------
await ev(() => { const { S, store } = __blot; S.ui.binder = true; S.ui.insp = true; store.emit(); });
await wait(300);
await ev(() => { const v = __blot.ed.api.view; const t = v.state.doc.toString(); const a = t.indexOf('thruogh'); v.dispatch({ selection: { anchor: a + 3 } }); v.focus(); });
await wait(500);
const fit = await ev(() => {
  const f = document.querySelector('.main-pane .ed-pane') || document.querySelector('.main-pane'), s = f?.querySelector('.spell-box');
  if (!s) return { none: true };
  const fr = f.getBoundingClientRect();
  return { all: [...s.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.left >= fr.left - 1 && r.right <= fr.right + 1; }), n: s.querySelectorAll('button').length, w: fr.width };
});
check('with both panels open, every spelling suggestion is fully on screen', fit.all && fit.n >= 2, JSON.stringify(fit));
await page.screenshot({ path: '/tmp/sugg.png' });
// name suggestions (wiki) live on the page, so panes can't clip them
await ev(() => { __blot.story?.createEntry?.('Miraculous', 'Character'); });
await ev(() => { const v = __blot.ed.api.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
await page.keyboard.type(' [[Mir');
await wait(600);
const tip = await ev(() => { const t = document.querySelector('.cm-tooltip-autocomplete'); return t ? t.closest('.cm-editor') ? 'inside' : 'page' : 'none'; });
check('name suggestions are drawn on the page, not inside the pane', tip === 'page', tip);
await page.keyboard.press('Escape');

// ---------- focus mode ----------
await ev(() => { const { S, store } = __blot; S.ui.binder = false; S.ui.insp = false; S.ui.focus = true; store.emit(); });
await wait(400);
check('focus mode shows only a small Blot button, not the settings box', await page.locator('.focus-blot').count() === 1 && await page.locator('.focus-bar').count() === 0);
await page.click('.focus-blot'); await wait(200);
check('tapping the Blot shows the settings', await page.locator('.focus-bar').count() === 1);
const pad0 = await ev(() => parseFloat(getComputedStyle(document.querySelector('.ed-host .cm-content')).paddingLeft));
await page.locator('.num-row input[type=range]').nth(0).fill('8'); await wait(200);
const pad1 = await ev(() => parseFloat(getComputedStyle(document.querySelector('.ed-host .cm-content')).paddingLeft));
check('the Margins slider changes the space beside the text', pad0 === 28 && pad1 === 8, pad0 + ' → ' + pad1);
await page.locator('.num-row input[type=range]').nth(1).fill('1.3'); await wait(200);
const lh = await ev(() => { const c = getComputedStyle(document.querySelector('.ed-host .cm-scroller')); return parseFloat(c.lineHeight) / parseFloat(c.fontSize); });
check('the Line spacing slider changes the gap between lines', Math.abs(lh - 1.3) < 0.02, lh);
await page.locator('.num-row input[type=range]').nth(2).fill('1200'); await wait(200);
check('the Page width slider lets the text get wider', await ev(() => document.querySelector('.ed-host .cm-content').getBoundingClientRect().width) > 1000);
check('these are focus mode only: out of focus mode the usual spacing is back', await ev(() => { __blot.S.ui.focus = false; __blot.store.emit(); return new Promise(r => setTimeout(() => r(parseFloat(getComputedStyle(document.querySelector('.ed-host .cm-content')).paddingLeft)), 200)); }) === 28);
await ev(() => { __blot.S.ui.focus = true; __blot.store.emit(); }); await wait(200);
await page.click('.focus-bar button:has-text("Reset")'); await wait(200);
check('Reset puts focus mode back to the usual spacing', await ev(() => parseFloat(getComputedStyle(document.querySelector('.ed-host .cm-content')).paddingLeft)) === 28);
await page.click('.focus-blot'); await wait(200);
check('tapping the Blot again hides them', await page.locator('.focus-bar').count() === 0);
await page.setViewportSize({ width: 400, height: 820 }); await wait(300);
await page.screenshot({ path: '/tmp/focus-phone.png' });
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
