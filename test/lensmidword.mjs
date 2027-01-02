// The prose lens still draws while an on-screen keyboard has a word unfinished (Android holds one for as long as
// the cursor rests in it, so waiting for it to end meant the marks never came).
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 750 } });
const cdp = await page.context().newCDPSession(page);
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => {
  const { S, store } = __blot, d = Object.values(S.p.nodes).find(n => n.type === 'doc' && store.rootOf(n.id) === 'manuscript');
  store.select(d.id); store.setText(d.id, 'She just stood there.\nHe spoke slowly.\n', 'tool');
  store.setPref('lensOn', false); store.setPref('lens', { ...S.prefs.lens, filter: true, adverb: true });
});
await wait(400);
await ev(() => { const t = __blot.ed.api.text(); __blot.ed.api.goto(t.length, t.length); });
await wait(100);
await cdp.send('Input.imeSetComposition', { text: 'really', selectionStart: 6, selectionEnd: 6 });
await wait(100);
check('the keyboard is mid-word', await ev(() => __blot.ed.api.view.composing));
await page.click('.fmt button[title="Prose lens"]'); // keeps the keyboard up, like a tap on the phone
await wait(2500);
const n = s => page.locator('.ed-host .cm-content ' + s).count();
check('the earlier words are marked all the same', await n('.lens-filter') >= 1 && await n('.lens-adverb') === 1, `${await n('.lens-filter')} ${await n('.lens-adverb')}`);
check('the panel shows its counts', await page.locator('.lens-row b').count() > 0);
check('the word being typed is left alone', await n('.lens-filter') === 1);
await cdp.send('Input.insertText', { text: 'really ' });
await wait(2500);
check('and is marked once finished, going in only once', await n('.lens-filter') === 2 && await ev(() => __blot.ed.api.text().endsWith('\nreally ')), await ev(() => JSON.stringify(__blot.ed.api.text())));
check('no errors', !errs.length, errs[0]);
await browser.close();
console.log(failCount() ? failCount() + ' FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
