// 2026.11.26: Read mode, Tidy, notes that remember their words (purple wash, Notes tab list), menus that open
// above near the bottom, crash guards, the centred toolbar.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);
const long = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the long chapter, with enough words in it to fill some of a page as the reader turns.`).join('\n');
const ids = await ev(long => {
  const { store, S } = __blot, p = S.p;
  const ch1 = p.nodes.manuscript.children[0], s1 = p.nodes[ch1].children[0];
  store.setMeta(ch1, { title: 'The gate' });
  store.setText(s1, long, 'tool');
  const ch2 = store.addNode('manuscript', 'folder', { title: 'The ravine' });
  const s2 = store.addNode(ch2, 'doc', { title: 's', text: 'Second chapter starts here.' });
  store.select(s1);
  return { ch1, s1, ch2, s2 };
}, long);
await wait(400);

// ---------- toolbar centred ----------
const fx = await ev(() => { const f = document.querySelector('.main-pane .fmt'), b = f.querySelector('button[title^="Bold"]'), r = f.getBoundingClientRect(); return { left: b.getBoundingClientRect().left - r.left, width: r.width }; });
check('the formatting buttons start well away from the left edge (centred)', fx.left > fx.width * 0.15, JSON.stringify(fx));

// ---------- Read ----------
await page.click('.top button[title^="Read the book"]');
await wait(500);
check('Read opens the book as pages', await page.locator('.reader .rd-flow').count() === 1);
const foot = () => page.locator('.rd-foot').innerText();
let f = await foot();
check('it starts in the chapter you were in, on page 1 of several', /The gate · page 1 of [2-9]/.test(f), f);
await page.keyboard.press('ArrowRight'); await wait(150);
check('the right arrow turns the page', /page 2 of/.test(await foot()), await foot());
await page.keyboard.press('PageUp'); await wait(150);
check('Page Up turns back', /page 1 of/.test(await foot()));
await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'AudioVolumeDown', bubbles: true, cancelable: true })));
await wait(150);
check('a volume-down key (where the device passes it on) turns the page', /page 2 of/.test(await foot()));
await page.mouse.click(1200, 400); await wait(150);
check('a tap on the right side turns the page', /page 3 of/.test(await foot()), await foot());
await page.mouse.click(80, 400); await wait(150);
check('a tap on the left side turns back', /page 2 of/.test(await foot()));
await page.mouse.move(900, 400); await page.mouse.down(); await page.mouse.move(500, 410, { steps: 5 }); await page.mouse.up(); await wait(150);
check('a swipe to the left turns the page', /page 3 of/.test(await foot()), await foot());
const n = +(await foot()).match(/of (\d+)/)[1];
for (let i = 0; i < n; i++) await page.keyboard.press('Space');
await wait(250);
check('past the last page comes the next chapter', /The ravine · page 1/.test(await foot()), await foot());
await page.keyboard.press('ArrowLeft'); await wait(250);
check('back from a chapter’s first page goes to the end of the one before', new RegExp(`The gate · page ${n} of ${n}`).test(await foot()), await foot());
const visible = await ev(() => { const r = document.querySelector('.rd-page').getBoundingClientRect(); return [...document.querySelectorAll('.rd-flow p')].filter(p => { const b = p.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }).map(p => p.textContent).slice(-1)[0]; });
check('the last page shows the end of the chapter', /Paragraph 60/.test(visible || ''), visible);
await page.click('.rd-bar button:has-text("E-ink")'); await wait(200);
check('E-ink makes it plain black on white', await ev(() => getComputedStyle(document.querySelector('.reader')).backgroundColor) === 'rgb(255, 255, 255)');
check('the editor cannot be typed into from Read', await page.locator('.reader [contenteditable], .reader textarea').count() === 0);
await page.keyboard.press('Escape'); await wait(200);
check('Esc closes Read', await page.locator('.reader').count() === 0);

// ---------- notes remember their words ----------
await ev(id => { __blot.store.setText(id, 'First paragraph here.\nSecond paragraph here.\nThird one.', 'tool'); }, ids.s1);
await wait(300);
await ev(() => { const v = __blot.ed.api.view; v.dispatch({ selection: { anchor: 0, head: 44 } }); v.focus(); });
await page.click('.fmt button[title^="Add a note"]');
await wait(250);
check('a note on two paragraphs opens without trouble', await page.locator('.note-pop').count() === 1 && !errs.length, errs.join('|'));
const wash = await ev(() => [...document.querySelectorAll('.cm-noteref')].map(e => e.textContent).join('|'));
check('the words the note is about are washed in purple while it is open', wash.includes('First paragraph here.') && wash.includes('Second paragraph here.'), wash);
await page.keyboard.type('Tighten these two');
await page.keyboard.press('Enter'); await wait(250);
check('the note is saved with how much text it is about', await ev(id => __blot.S.texts[id], ids.s1) === 'First paragraph here.\nSecond paragraph here.%%{44}Tighten these two%%\nThird one.');
check('…and the wash goes when it closes', await page.locator('.cm-noteref').count() === 0);
check('the note mark shows the note, not the number', await ev(() => document.querySelector('.cm-note')?.title) === 'Tighten these two');
await page.click('.cm-note'); await wait(250);
check('tapping the note mark later washes the words again', (await page.locator('.cm-noteref').count()) > 0);
await page.keyboard.press('Escape'); await wait(200);
// the Notes tab lists them
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'notes'; __blot.store.emit(); });
await wait(300);
const nt = await page.locator('aside.insp .scene-notes').innerText();
check('the Notes tab lists the notes in the scene, with the words each is about', /Tighten these two/.test(nt) && /First paragraph here/.test(nt), nt);
await page.click('aside.insp .scene-notes .m-main'); await wait(500);
check('tapping one opens it in the text', await page.locator('.note-pop').count() === 1 && (await page.locator('.cm-noteref').count()) > 0);
await page.keyboard.press('Escape'); await wait(200);
check('compile leaves the note and its number out', !(await ev(id => __blot.io.toHtml([{ title: 'x', scenes: [{ title: 'x', text: __blot.S.texts[id] }] }], { heading: 'none' }, true), ids.s1)).includes('44'));

// ---------- menu near the bottom opens above, and the text does not move ----------
await ev(id => __blot.store.setText(id, Array.from({ length: 80 }, (_, i) => 'Line ' + i).join('\n'), 'tool'), ids.s1);
await wait(300);
const sc0 = await ev(() => document.querySelector('.main-pane .cm-scroller').scrollTop);
const lines = page.locator('.main-pane .cm-line');
const lb = await ev(() => { const ls = [...document.querySelectorAll('.main-pane .cm-line')]; const b = ls.filter(l => l.getBoundingClientRect().bottom < innerHeight - 60).pop().getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; });
await page.mouse.click(lb.x, lb.y, { button: 'right' }); await wait(250);
const sc1 = await ev(() => document.querySelector('.main-pane .cm-scroller').scrollTop);
const mb = await ev(() => document.querySelector('.menu').getBoundingClientRect().toJSON());
check('a right-click near the bottom does not move the text', Math.abs(sc1 - sc0) < 2, sc0 + ' → ' + sc1);
check('…and the menu opens above the pointer', mb.bottom <= lb.y + 1 && mb.top >= 0, JSON.stringify(mb) + ' ' + lb.y);
await page.keyboard.press('Escape'); await page.mouse.click(5, 5).catch(() => {}); await wait(150);

// ---------- Tidy ----------
await ev(id => __blot.store.setText(id, 'One  two   three.\n\n\nNext para.\\\n\\\n\\\nAfter stray slashes.  \nEnd.', 'tool'), ids.s1);
await ev(() => { __blot.S.ui.menu = null; __blot.store.emit(); });
await wait(300);
await page.click('.fmt button[title^="Tidy"]'); await wait(200);
check('Tidy says how many it would fix', await page.locator('.menu button:has-text("Remove empty lines between paragraphs (4)")').count() >= 1 && await page.locator('.menu button:has-text("Fix double spaces (3)")').count() >= 1);
await page.locator('.menu button:has-text("Remove empty lines between paragraphs (4)")').first().click(); await wait(300);
check('empty lines and stray slashes go; paragraphs stay paragraphs', await ev(id => __blot.S.texts[id], ids.s1) === 'One  two   three.\nNext para.\nAfter stray slashes.  \nEnd.', JSON.stringify(await ev(id => __blot.S.texts[id], ids.s1)));
await page.click('.fmt button[title^="Tidy"]'); await wait(200);
await page.locator('.menu button:has-text("Fix double spaces")').first().click(); await wait(300);
check('double spaces become one and trailing spaces go', await ev(id => __blot.S.texts[id], ids.s1) === 'One two three.\nNext para.\nAfter stray slashes.\nEnd.');
await page.click('.toast button:has-text("Undo") >> nth=-1'); await wait(300);
check('Undo on the message puts it back', await ev(id => __blot.S.texts[id], ids.s1) === 'One  two   three.\nNext para.\nAfter stray slashes.  \nEnd.');

// ---------- a part that fails shows a message instead of a blank app ----------
await ev(() => { __blot.S.ui.read = { ch: 'nope', page: 0 }; __blot.store.emit(); });
await wait(300);
check('a part that breaks shows “hit a problem” and the rest keeps working', await page.locator('.guard').count() === 1 && await page.locator('.binder').count() === 1 && await page.locator('.main-pane .cm-content').count() === 1);
await ev(() => { __blot.S.ui.read = null; __blot.store.emit(); });
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
