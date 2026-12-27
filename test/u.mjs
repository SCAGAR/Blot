// colour highlights, coloured type, raised note marks, scene break
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const a = S.p.nodes[ch].children[0];
  store.setText(a, 'Mira met Kael at the ford. Rain fell hard. The ford was cold.', 'import');
  store.select(a);
  return { a, ch };
});
await wait(600);
const sel = (from, to) => ev(([f, t]) => __blot.ed.api.goto(f, t), [from, to]);
const txt = () => ev(id => __blot.S.texts[id], ids.a);
const word = async w => { const t = await txt(); const i = t.indexOf(w); await sel(i, i + w.length); };
// highlight in green
await page.click('.fmt-wrap .sw-open'); await wait(100);
await sel(0, 4);
await page.click('.fmt-pop button[title="Green"]'); await wait(300);
check('a green highlight is stored with a colour tag', (await txt()).startsWith('=={g}Mira=='), await txt());
check('and drawn green', await page.locator('.cm-hl.hl-g').count() === 1);
// hotkey applies the last colour
await word('Kael');
await page.keyboard.press('Control+h'); await wait(200);
check('Ctrl+H uses the last colour', (await txt()).includes('=={g}Kael=='), await txt());
// change colour of an existing highlight
await sel(2, 2);
await page.click('.fmt-wrap .sw-open'); await page.click('.fmt-pop button[title="Red"]'); await wait(200);
check('picking another colour changes the highlight', (await txt()).startsWith('=={r}Mira=='), await txt());
check('word count ignores the tags', await ev(id => __blot.S.p.nodes[id].wc, ids.a) === 13, await ev(id => __blot.S.p.nodes[id].wc, ids.a));
// text colour
await word('Rain');
await page.click('.fmt button[title^="Text colour"]'); await page.click('.fmt-pop button[title="Yellow"]'); await wait(200);
check('text colour wraps the words', (await txt()).includes('<span style="color:#c99a1a">Rain</span>'), await txt());
check('and drawn in that colour', await page.locator('.cm-tc.tc-y').count() === 1);
const wc = await ev(id => __blot.S.p.nodes[id].wc, ids.a);
check('tags are not counted as words', wc === 13, wc);
// note chip takes colour and is a big target
await word('Kael');
await page.keyboard.press('Control+m'); await wait(300);
await page.fill('.note-pop textarea', 'check his eyes');
await page.click('.note-pop button:has-text("Save note")'); await wait(300);
check('Ctrl+M adds a note', (await txt()).includes('%%check his eyes%%'), await txt());
const chip = page.locator('.cm-note').first();
const bb = await chip.boundingBox();
check('the note chip is easy to hit', bb && bb.height >= 16, JSON.stringify(bb));
check('and takes its highlight colour', await page.locator('.cm-note.c-g').count() === 1);
const cs = await chip.evaluate(el => getComputedStyle(el).top);
check('and sits above the line', parseFloat(cs) < 0, cs);
// export strips them
// scene break
const ci = (await txt()).indexOf('Rain'); await sel(ci - 0, ci);
await page.keyboard.press('Control+Shift+Enter'); await wait(500);
const after = await ev(ids => { const { S } = __blot; const c = S.p.nodes[ids.ch].children; return { n: c.length, sel: S.sel, first: S.texts[c[0]], second: S.texts[c[1]], isSecond: S.sel === c[1] }; }, ids);
check('Ctrl+Shift+Enter makes the next scene', after.n >= 2 && after.isSecond, JSON.stringify(after));
check('the text after the cursor moved there', after.second.startsWith('Rain') || after.second.includes('Rain fell'), after.second);
check('and the first scene kept the rest', after.first.includes('ford.') && !after.first.includes('Rain'), after.first);
// labels
await ev(() => { __blot.S.ui.insp = true; __blot.store.emit(); }); await wait(200);
const tools = await page.evaluate(() => { const n = document.querySelector('.b-tools'); return { fits: n.scrollWidth <= n.clientWidth + 1, settings: n.lastElementChild.getBoundingClientRect().right <= n.getBoundingClientRect().right + 1 }; });
check('at the standard width every binder button fits, Settings included', tools.fits && tools.settings, JSON.stringify(tools));
await ev(() => __blot.store.setPref('bw', 400)); await wait(200);
check('a wider binder shows the captions', await page.locator('.b-tools .cap:visible').count() >= 6);
check('inspector buttons are captioned', await page.locator('.insp .seg .cap:visible').count() >= 5);
await ev(() => __blot.store.setPref('labels', false)); await wait(100);
check('captions can be switched off', await page.locator('.b-tools .cap:visible').count() === 0);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
