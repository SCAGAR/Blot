// A note inside a highlight (==words%%note%%==), as Scrivener imports and highlighting over a note leave it: it opens,
// is listed, and can be coloured, on a phone, in the scene and in the manuscript view.
import { open, check, failCount } from './lib.mjs';
import { findMarks, noteColour, noteChange } from '../src/util.js';
const put = (t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to);
{
  const t = 'Go. =={b}As a Shatter, he should%%fix this%%== End', ms = findMarks(t), n = ms.find(m => m.note === 'fix this');
  check('the inner note is found, with the words before it', n && t.slice(n.refFrom, n.refTo) === 'As a Shatter, he should', JSON.stringify(ms));
  if (n) {
    const c = noteColour(t, n.noteFrom, 'g'), g = put(t, c);
    check('its highlight changes colour', g === 'Go. =={g}As a Shatter, he should%%fix this%%== End' && findMarks(g).some(m => m.noteFrom === c.pos), g);
    const y = put(g, noteColour(g, c.pos, 'y'));
    check('and to yellow, which has no tag', y === 'Go. ==As a Shatter, he should%%fix this%%== End', y);
    const d = noteColour(t, n.noteFrom, null), o = put(t, d), k = findMarks(o)[0];
    check('and comes off, the note still knowing its words', k.noteFrom === d.pos && o.slice(k.refFrom, k.refTo) === 'As a Shatter, he should' && o.replace(/%%.*?%%/, '') === 'Go. As a Shatter, he should End', o);
    check('changing it leaves the highlight alone', put(t, noteChange(t, n.noteFrom, 'new')) === 'Go. =={b}As a Shatter, he should%%new%%== End' && put(t, noteChange(t, n.noteFrom, '', [])) === 'Go. =={b}As a Shatter, he should== End');
  }
  const w = 'One two =={b}three%%{17}n%%== x', wn = findMarks(w).find(m => m.note === 'n'), wd = noteColour(w, wn.noteFrom, null), wo = put(w, wd), wk = findMarks(wo)[0];
  check('a note about more than its highlight keeps its reach', wo.slice(wk.refFrom, wk.refTo) === w.slice(wn.refFrom, wn.refTo).replace('=={b}', ''), wo);
  const two = '==a%%1%% b%%2%% c==%%3%% d%%4%%', all = findMarks(two).filter(m => m.note !== null).sort((a, b) => a.noteFrom - b.noteFrom);
  check('several notes in and around one highlight', all.map(m => m.note).join('') === '1234' && all.every(m => two.startsWith('%%', m.noteFrom)));
  const s = '==%%first%%words after==', sn = findMarks(s).find(m => m.note === 'first');
  check('a note at the front of its highlight is about the rest of it', s.slice(sn.refFrom, sn.refTo) === 'words after');
}
const { browser, page, errs } = await open({ viewport: { width: 412, height: 780 }, ctx: { hasTouch: true, isMobile: true } });
const wait = ms => page.waitForTimeout(ms);
page.setDefaultTimeout(4000);
const ids = await page.evaluate(() => {
  const { S, store } = __blot, fill = 'The spiritual mass inside him spooled out and congealed into a small form.';
  const ch = store.addNode('manuscript', 'folder', { title: '11' });
  const id = store.addNode(ch, 'doc', { title: 'Fight', text: [...Array(6).fill(fill), '=={b}As a Shatter, he should be able to use mana to speed up his natural recovery, though he had not nearly enough of the former.%%make this clearer%%==', ...Array(12).fill(fill)].join('\n') });
  store.setPref('theme', 'comic'); S.ui.toasts = []; store.select(id); S.ui.binder = S.ui.insp = false; store.emit(); return { ch, id };
});
await wait(400);
for (const [name, focus] of [['with the cursor elsewhere', false], ['with the cursor in that paragraph', true]]) {
  if (focus) { await page.locator('.cm-line:has(.cm-hl)').tap({ position: { x: 60, y: 40 } }); await wait(300); }
  await page.locator('.cm-note').tap(); await wait(300);
  const b = await page.locator('.note-pop').boundingBox().catch(() => null);
  check(`phone, ${name}: tapping the pencil opens the note`, !!b && await page.inputValue('.note-pop textarea') === 'make this clearer');
  check('on the screen, and without the keyboard', !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 412 && b.y + b.height <= 780 && await page.evaluate(() => !document.activeElement.matches('textarea, .cm-content')), JSON.stringify(b));
  if (b && process.env.SHOT && !focus) await page.screenshot({ path: process.env.SHOT + '/phone-note.png' });
  if (b && !focus) { await page.locator('.np-head .btn').tap(); await wait(200); }
}
const txt = () => page.evaluate(id => __blot.S.texts[id], ids.id);
if (await page.locator('.note-pop').count()) {
  check('the pencil takes its highlight’s colour', await page.evaluate(() => /\bc-b\b/.test(document.querySelector('.cm-note').className)), await page.evaluate(() => document.querySelector('.cm-note').className));
  await page.locator('.note-pop [aria-label="Highlight Green"]').tap(); await wait(200);
  check('a colour in the box recolours it', (await txt()).includes('=={g}As a Shatter') && (await txt()).includes('%%make this clearer%%=='));
  await page.fill('.note-pop textarea', 'clearer now'); await page.locator('.note-pop .btn.primary').tap(); await wait(200);
  check('and new words are saved', (await txt()).includes('%%clearer now%%=='));
}
await page.evaluate(() => { const { S, store } = __blot; S.ui.toasts = []; S.ui.insp = true; S.ui.tab = 'notes'; store.emit(); }); await wait(300);
check('the Notes tab lists it', await page.locator('.scene-notes .mark').count() === 1 && (await page.locator('.scene-notes').innerText()).includes('As a Shatter'), await page.locator('.scene-notes').innerText());
await page.evaluate(ch => { const { S, store } = __blot; S.ui.insp = false; S.ui.fview = 'read'; store.select(ch); }, ids.ch); await wait(500);
await page.locator('.r-note').first().tap(); await wait(300);
check('it opens in the manuscript view too', await page.locator('.note-pop').count() === 1 && await page.inputValue('.note-pop textarea') === 'clearer now');
console.log(errs.join('\n'));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
