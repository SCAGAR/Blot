// 2026.11.25: keep one prose-lens flag as written; the Check tab lists kept flags for the chapter
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1300, height: 850 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const id = await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.select(d.id); __blot.store.setText(d.id, 'She just stood there. He just ran.', 'tool'); return d.id; });
await wait(400);
await ev(() => { __blot.store.setPref('lensOn', false); __blot.store.setPref('lens', { ...__blot.S.prefs.lens, filter: true }); });
await page.click('.fmt button[title="Prose lens"]'); await wait(900);
const flags = () => page.locator('.ed-host .cm-content .lens-filter').count();
check('the lens flags both “just”s', await flags() === 2, String(await flags()));
const first = page.locator('.ed-host .cm-content .lens-filter').first();
await first.click({ button: 'right' }); await wait(300);
const keep = page.locator('.menu button:has-text("Keep “just” here")');
check('right-clicking a flagged word offers Keep', await keep.count() === 1);
await keep.click(); await wait(700);
check('kept: that one is no longer flagged, the other still is', await flags() === 1, String(await flags()));
check('the Check tab lists it under kept flags', await page.locator('.kept summary:has-text("1")').count() === 1 && await page.locator('.kept :text("She just stood there.")').count() === 1);
await ev(id => { const t = __blot.S.texts[id]; __blot.ed.api.replace(t.length, t.length, ' A new line.'); }, id); await wait(900);
check('editing another sentence keeps it kept', await flags() === 1, String(await flags()));

await page.locator('.kept button:has-text("Flag again")').click(); await wait(700);
check('Flag again brings it back', await flags() === 2, String(await flags()));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
