// 2026.11.23: the binder menu scrolls and uses dropdowns for status, label and folder kind
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 640 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const ch = await ev(() => { const S = __blot.S; S.ui.toasts = []; const c = S.p.nodes.manuscript.children[0]; __blot.store.select(c); return c; });
await page.waitForTimeout(300);
await page.click(`.row[data-nid="${ch}"] .r-more`); await page.waitForTimeout(200);
const m = await page.locator('.menu').evaluate(el => ({ h: el.getBoundingClientRect().height, sh: el.scrollHeight, vh: innerHeight, sels: el.querySelectorAll('select').length }));
check('the menu fits the screen and scrolls if it must', m.h <= Math.min(m.vh * 0.7, 520) + 2, JSON.stringify(m));
check('status, label and folder kind are dropdowns', m.sels === 3, JSON.stringify(m));
await page.selectOption('.menu .menu-sel:has-text("Status") select', 'Final'); await page.waitForTimeout(200);
check('picking a status sets it', await ev(c => __blot.S.p.nodes[c].status, ch) === 'Final');
await page.click(`.row[data-nid="${ch}"] .r-more`); await page.waitForTimeout(150);
await page.selectOption('.menu .menu-sel:has-text("Label") select', 'Fight'); await page.waitForTimeout(200);
check('picking a label sets it', await ev(c => __blot.S.p.nodes[c].label, ch) === 'Fight');
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
