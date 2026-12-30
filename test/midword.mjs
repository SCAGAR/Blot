// A word the on-screen keyboard has not finished when another scene opens: the editor used to stop with
// "This part of Blot hit a problem ... reading 'nodeType'". Also: an editor that does fail starts again by itself.
import { open, check, failCount } from './lib.mjs';
// (a big Android tablet asks for desktop pages, so the page sees a desktop browser with touch)
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 750 }, ctx: { hasTouch: true, isMobile: true, userAgent: UA } });
const cdp = await page.context().newCDPSession(page);
const guard = () => page.locator('.guard').count();

const ids = await page.evaluate(() => {
  const { S, store } = __blot, par = S.p.nodes[S.sel].parent;
  const a = store.addNode(par, 'doc', { title: 'Long', text: ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.', ''].join('\n') });
  const b = store.addNode(par, 'doc', { title: 'Short', text: 'Only one line.' });
  return { a, b };
});
const show = id => page.evaluate(async id => { __blot.store.select(id); await new Promise(r => setTimeout(r, 200)); }, id);

// a cursor place that the next scene does not have, with the keyboard still mid-word
for (const [name, outside] of [['a line the next scene does not have', false], ['a place outside the editor', true]]) {
  await show(ids.b);
  await page.evaluate(() => __blot.ed.api.goto(5, 5));
  await show(ids.a);
  await page.evaluate(outside => {
    // as recorded when it failed: the text is swapped, the place CodeMirror remembers is still the old one
    const v = __blot.ed.api.view, swap = v.setState, n = outside ? document.querySelector('.row') : v.contentDOM, at = outside ? 1 : 6;
    v.contentDOM.blur();
    v.setState = st => { delete v.setState; swap.call(v, st); v.inputState.composing = 2; v.observer.selectionRange.set(n, at, n, at); };
  }, outside);
  await show(ids.b);
  check(`mid-word, cursor at ${name}: the next scene opens`, await guard() === 0 && await page.evaluate(() => __blot.ed.api.text()) === 'Only one line.');
  check('  and nothing failed on the way', !errs.length, errs[0]);
  errs.length = 0;
}

// the same place read while staying in one scene (underlines or pen marks redrawn after the cursor left)
const drew = await page.evaluate(() => { const v = __blot.ed.api.view; v.inputState.composing = 2; v.observer.selectionRange.set(v.contentDOM, 9, v.contentDOM, 9); try { __blot.ed.api.setLens([]); return ''; } catch (e) { return e.message; } });
check('redrawing the underlines then is fine too', !drew && !errs.length, drew || errs[0]);

// a real unfinished word: it stays in its own scene, whole, and the next scene is untouched
await show(ids.a);
await page.evaluate(() => { const t = __blot.ed.api.text(); __blot.ed.api.goto(t.length, t.length); });
await page.waitForTimeout(100);
await cdp.send('Input.imeSetComposition', { text: 'unfin', selectionStart: 5, selectionEnd: 5 });
await show(ids.b);
const t = await page.evaluate(({ a, b }) => [__blot.S.texts[a], __blot.S.texts[b]], ids);
check('the unfinished word is kept in its scene', t[0].endsWith('Six.\nunfin'), JSON.stringify(t));
check('and does not appear in the next one', t[1] === 'Only one line.', JSON.stringify(t));
// typing a word letter by letter still works and is not cut short
await show(ids.a);
await page.evaluate(() => { const t = __blot.ed.api.text(); __blot.ed.api.goto(t.length, t.length); });
for (const w of ['s', 'so', 'soo', 'soon']) { await cdp.send('Input.imeSetComposition', { text: w, selectionStart: w.length, selectionEnd: w.length }); await page.waitForTimeout(40); }
await cdp.send('Input.insertText', { text: 'soon ' });
await page.waitForTimeout(100);
check('typing a word still goes in once', (await page.evaluate(a => __blot.S.texts[a], ids.a)).endsWith('unfinsoon '), await page.evaluate(a => __blot.S.texts[a], ids.a));

// if the editor ever fails for another reason
errs.length = 0;
const breakIt = () => page.evaluate(async () => {
  const { ed, store } = __blot;
  Object.defineProperty(ed.api, 'open', { value: () => { throw new Error('made to fail'); } });
  ed.id = null; store.emit();
  await new Promise(r => setTimeout(r, 350));
});
await breakIt();
check('a failed editor starts again by itself', await guard() === 0 && await page.evaluate(() => __blot.ed.api?.text() === __blot.S.texts[__blot.S.sel]));
check('and says so', /started again/.test(await page.locator('.toasts, .toast').first().innerText().catch(() => '')));
await breakIt();
check('a second failure right after shows the message', await guard() === 1);
await show(ids.b);
check('picking another scene clears it', await guard() === 0 && await page.evaluate(() => __blot.ed.api?.text()) === 'Only one line.');
check('no text was changed', await page.evaluate(b => __blot.S.texts[b], ids.b) === 'Only one line.');
await browser.close();
console.log(failCount() ? failCount() + ' FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
