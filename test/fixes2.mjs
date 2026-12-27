// 2026.11.24 fixes: typing in Settings survives the screen redrawing, refused names go back, a status that is no
// longer in the list still shows, a run of underscores (a blank to fill in) is not italic.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);

// ---------- Settings: text being typed is not wiped by a redraw ----------
await ev(() => __blot.store.openDialog('settings'));
await wait(300);
await page.click('.dialog .seg button:has-text("Project")');
await wait(200);
const name = page.locator('.dialog label:has-text("Project name") input');
await name.click();
await name.press('End');
await page.keyboard.type(' Two', { delay: 40 });
await ev(() => __blot.store.emit()); // anything that redraws: a writing session ticking, a sync finishing
await wait(100);
check('the project name being typed survives a redraw', (await name.inputValue()) === 'Untitled novel Two', await name.inputValue());
await name.press('Enter');
await wait(200);
check('and is saved when the box is left', (await ev(() => __blot.S.p.name)) === 'Untitled novel Two', await ev(() => __blot.S.p.name));
// a status renamed in the list: typed, redrawn, then saved; scenes that had it follow
const sid = await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.setMeta(d.id, { status: 'First draft' }); return d.id; });
const box = page.locator('.dialog input[aria-label="Name of status 3"]');
await box.click();
await box.fill('');
await page.keyboard.type('Rough draft', { delay: 30 });
await ev(() => __blot.store.emit());
await wait(100);
check('a status name being typed survives a redraw', (await box.inputValue()) === 'Rough draft', await box.inputValue());
await box.press('Enter');
await wait(200);
check('renaming a status renames it on the scenes that have it', (await ev(id => __blot.S.p.nodes[id].status, sid)) === 'Rough draft' && (await ev(() => __blot.S.p.settings.statuses[2].name)) === 'Rough draft');
// a name already in the list is refused and the box goes back
await box.click();
await box.fill('To do');
await box.press('Enter');
await wait(300);
check('a name already in the list is refused, and the box shows the old name again', (await box.inputValue()) === 'Rough draft' && (await ev(() => __blot.S.p.settings.statuses[2].name)) === 'Rough draft', await box.inputValue());
await ev(() => __blot.store.closeDialog());
await wait(150);

// ---------- a status no longer in the list ----------
await ev(id => { __blot.store.setMeta(id, { status: 'Gone status' }); __blot.store.select(id); __blot.S.ui.insp = true; __blot.S.ui.tab = 'info'; __blot.store.emit(); }, sid);
await wait(300);
const shown = await ev(() => { const sel = [...document.querySelectorAll('.insp select')].find(s => [...s.options].some(o => o.textContent === 'None')); return sel ? sel.options[sel.selectedIndex].textContent : 'no select'; });
check('a status that is no longer in the list still shows as the scene’s status', shown === 'Gone status (not in the list)', shown);

// ---------- underscores ----------
await ev(id => __blot.store.setText(id, 'Name: ______ and _real italic_ and __dir__.', 'tool'), sid);
await wait(300);
const marks = await ev(() => ({ em: [...document.querySelectorAll('.cm-content .cm-i')].map(e => e.textContent), text: document.querySelector('.cm-content').textContent }));
check('a run of underscores is not italic; _words_ still are', JSON.stringify(marks.em) === '["real italic"]' && marks.text.includes('______'), JSON.stringify(marks));
const html = await ev(() => __blot.io.toHtml([{ title: 'x', scenes: [{ title: 'x', text: 'Name: ______ and _real italic_.' }] }], { heading: 'none', sep: '* * *' }, true));
check('… and compiled the same way', /______/.test(html) && /<em>real italic<\/em>/.test(html), html.slice(0, 200));

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
