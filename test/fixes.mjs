// Fixes from the November review: text boxes save while you type, the Marks tab pen button, Copy for Royal Road
// and "Include when compiling", the back swipe closing floating windows, undoing a scene split, arcs not acts.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { S, store } = __blot;
  const ch = S.p.nodes.manuscript.children[0], a = S.p.nodes[ch].children[0];
  store.setText(a, 'First half of the scene.\n\nSecond half of the scene.', 'import');
  const b = store.addNode(ch, 'doc', { title: 'Scene 2', text: 'Another scene.' });
  store.select(a);
  S.ui.insp = true; S.ui.tab = 'info'; store.emit();
  return { ch, a, b };
});
await wait(400);

// ---------- text boxes save as you type, and when the app is closed mid-sentence ----------
await page.click('.insp textarea.field');
await page.keyboard.type('Aethur meets Trim.');
await wait(100);
await page.reload(); await page.waitForSelector('.app'); await wait(700);
check('a synopsis typed just before Blot closes is kept', await ev(id => __blot.S.p.nodes[id].synopsis, ids.a) === 'Aethur meets Trim.');
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'notes'; __blot.store.emit(); }); await wait(300);
await page.click('.insp textarea.field >> nth=0');
await page.keyboard.type('Check the timeline.');
await wait(1200);
check('scene notes save a moment after you stop typing', await ev(id => __blot.S.p.nodes[id].notes, ids.a) === 'Check the timeline.');
// switching scenes while still in the box: each scene keeps its own notes
await page.keyboard.type(' Twice.');
await ev(id => __blot.store.select(id), ids.b); await wait(400);
const notes = await ev(i => [__blot.S.p.nodes[i.a].notes, __blot.S.p.nodes[i.b].notes || ''], ids);
check('notes typed before switching scenes stay with their scene', notes[0] === 'Check the timeline. Twice.' && notes[1] === '', JSON.stringify(notes));
await page.click('.insp textarea.field >> nth=1');
await page.keyboard.type('Scratch idea.');
await wait(100);
await page.reload(); await page.waitForSelector('.app'); await wait(700);
check('the scratchpad keeps what was typed before Blot closed', await ev(() => __blot.S.p.scratch) === 'Scratch idea.');

// ---------- closing the window straight after typing (the browser cancels saves still running as a page closes) ----------
await ev(id => __blot.store.select(id), ids.b); await wait(300);
await page.click('.cm-content'); await page.keyboard.press('Control+End'); await page.keyboard.type(' Typed just before closing.'); await wait(80);
await page.reload(); await page.waitForSelector('.app'); await wait(700);
check('scene text typed just before the window closed is kept', (await ev(id => __blot.S.texts[id], ids.b)).endsWith('Typed just before closing.'));
const extra = await ev(() => __blot.store.addNear('doc')); await wait(80);
await page.reload(); await page.waitForSelector('.app'); await wait(700);
check('a scene added just before the window closed is kept', await ev(x => !!__blot.S.p.nodes[x], extra));
check('and the rescue copy is cleared once it has been used', await ev(() => localStorage.getItem('blot-rescue')) === null);
// an old rescue copy never overwrites newer work
await ev(i => { const p = JSON.parse(JSON.stringify(__blot.S.p)); localStorage.setItem('blot-rescue', JSON.stringify({ pid: p.id, ts: 1000, p, texts: { [i.b]: 'OLD TEXT' } })); }, ids);
await page.reload(); await page.waitForSelector('.app'); await wait(700);
check('an out-of-date rescue copy is ignored', !(await ev(id => __blot.S.texts[id], ids.b)).includes('OLD TEXT') && await ev(() => localStorage.getItem('blot-rescue')) === null);

// ---------- Marks tab: the pen marks button shows the ink over the text ----------
await ev(id => __blot.store.select(id), ids.a); await wait(300);
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p');
const pb = await page.locator('.mk-p >> nth=0').boundingBox();
await page.mouse.move(pb.x + 80, pb.y + 20); await page.mouse.down(); await page.mouse.move(pb.x + 220, pb.y + 24, { steps: 6 }); await page.mouse.up();
await wait(900);
await ev(() => { __blot.S.view = 'markup'; __blot.S.ui.insp = true; __blot.S.ui.tab = 'marks'; __blot.store.emit(); }); await wait(300);
await page.click('.marks .pen-hint'); await wait(700);
check('the Marks tab button shows the pen marks over the text', await ev(() => __blot.S.view === 'edit' && !!__blot.S.prefs.inkOver) && await page.locator('.cm-ink-layer path').count() > 0);
await page.click('.marks .pen-hint'); await wait(300);
check('and tapping it again hides them', await ev(() => !__blot.S.prefs.inkOver) && await page.locator('.cm-ink-layer path').count() === 0);

// ---------- Copy for Royal Road leaves out scenes compile leaves out ----------
await ev(i => { const { store } = __blot; const x = store.addNode(i.ch, 'doc', { title: 'Planning scrap', text: 'SECRET PLANNING NOTES.' }); store.setMeta(x, { include: false }); }, ids);
await wait(300);
await page.click(`.row[data-nid="${ids.ch}"]`, { button: 'right' }); await wait(200);
await page.click('.menu >> text=Copy for Royal Road'); await wait(400);
const clip = await ev(() => navigator.clipboard.readText());
check('Copy for Royal Road leaves out a scene with “Include when compiling” off', clip.includes('First half') && !clip.includes('SECRET PLANNING'), clip.slice(0, 120));
check('and says so', (await page.locator('.toast').allInnerTexts()).some(t => t.includes('was left out')));

// ---------- the back swipe and Esc close a floating window before anything else ----------
await ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
await ev(id => { __blot.S.ui.pop = id; __blot.store.emit(); }, ids.b); await wait(200);
await ev(() => history.back()); await wait(400);
check('the back swipe closes a floating window', await ev(() => !__blot.S.ui.pop));
check('without offering to leave Blot', !(await page.locator('.toast').allInnerTexts()).some(t => t.includes('leave Blot')));
await ev(id => { __blot.S.ui.pop = id; __blot.store.emit(); }, ids.b); await wait(200);
await page.mouse.click(700, 40); await page.keyboard.press('Escape'); await wait(200);
check('Esc closes a floating window', await ev(() => !__blot.S.ui.pop));
await ev(() => { __blot.S.ui.wcard = { name: 'Nobody', x: 100, y: 100 }; __blot.store.emit(); });
await ev(() => history.back()); await wait(300);
check('the back swipe closes a wiki card', await ev(() => !__blot.S.ui.wcard));

// ---------- a scene split can be undone ----------
await ev(id => __blot.store.select(id), ids.a); await wait(300);
const whole = await ev(id => __blot.S.texts[id], ids.a);
const n0 = await ev(i => __blot.S.p.nodes[i.ch].children.length, ids);
await page.click('.cm-content'); await ev(() => __blot.ed.api.goto(26, 26));
await page.keyboard.press('Control+Shift+Enter'); await wait(500);
const split = await ev(i => ({ a: __blot.S.texts[i.a], n: __blot.S.p.nodes[i.ch].children.length }), ids);
check('Ctrl+Shift+Enter splits the scene', split.a === 'First half of the scene.' && split.n === n0 + 1, JSON.stringify(split));
await page.click('.toast button:has-text("Undo")'); await wait(400);
const back = await ev(i => ({ a: __blot.S.texts[i.a], n: __blot.S.p.nodes[i.ch].children.length, sel: __blot.S.sel === i.a }), ids);
check('Undo on its message puts the scene back together', back.a === whole && back.n === n0 && back.sel, JSON.stringify(back));
// typed into the new half before undoing: nothing typed is lost
await ev(() => __blot.ed.api.goto(26, 26));
await page.keyboard.press('Control+Shift+Enter'); await wait(400);
await page.keyboard.type('Added. ');
await wait(300);
await page.click('.toast button:has-text("Undo")'); await wait(400);
check('words typed after the split are kept when it is undone', await ev(id => __blot.S.texts[id], ids.a) === 'First half of the scene.\nAdded. Second half of the scene.', JSON.stringify(await ev(id => __blot.S.texts[id], ids.a)));

// ---------- arcs, not acts ----------
await page.click('.b-tools button[title="Outline"]'); await wait(400);
await page.click('.dialog .seg button:has-text("Outline")'); await wait(200);
const olText = await page.locator('.dialog').innerText();
check('the outline talks about arcs', /\b0 arcs, 1 chapter\b/.test(olText) && !/\bacts?\b/i.test(olText.replace(/Three acts/g, '')), olText.slice(0, 400));
await page.keyboard.press('Escape');

console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(failCount() || errs.length ? 1 : 0);
