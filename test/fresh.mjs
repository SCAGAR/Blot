// 2026.11.21: colour panel, resizable sides, hideable toolbar, right-click menu, floating window into split view,
// release goals, editable wiki lists, theme favourites, editing timer pause survives a reload, map zoom
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1400, height: 860 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const a = S.p.nodes[ch].children[0];
  const b = store.addNode(ch, 'doc', { title: 'Scene 2', text: 'The second scene, quiet and grey.' });
  store.setText(a, 'Mira met Kael at the ford. Rain fell hard. The ford was cold.', 'import');
  store.select(a);
  S.ui.toasts = [];
  return { a, b, ch };
});
await wait(500);
const txt = id => ev(i => __blot.S.texts[i], id || ids.a);
const selWord = async w => { const t = await txt(); const i = t.indexOf(w); await ev(([f, to]) => __blot.ed.api.goto(f, to), [i, i + w.length]); };
const clearToasts = () => ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });

// ---------- 5: the colour panel shows on top, not hidden inside the toolbar ----------
await selWord('Rain');
await page.click('.fmt button[title^="Text colour"]'); await wait(200);
const vis = await ev(() => { const p = document.querySelector('.fmt-pop'); if (!p) return null; const r = p.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(at && at.closest('.fmt-pop')); });
check('the text colour panel is really visible (nothing covers it)', vis === true, String(vis));
const box = await page.locator('.fmt-pop button[title="Green"]').boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await wait(200);
check('picking a colour colours the selected words', (await txt()).includes('<span style="color:#3a9a57">Rain</span>'), await txt());
await selWord('Kael');
await page.click('.fmt-wrap .sw-open'); await wait(150);
const hb = await page.locator('.fmt-pop button[title="Blue"]').boundingBox();
await page.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2); await wait(200);
check('the highlight colour panel works the same way', (await txt()).includes('=={b}Kael=='), await txt());
check('and it closes after a pick', await page.locator('.fmt-pop').count() === 0);

// ---------- 1: drag the edges of the binder and inspector ----------
await ev(() => { __blot.S.ui.binder = true; __blot.S.ui.insp = true; __blot.store.emit(); }); await wait(200);
const bw0 = await page.locator('.binder').evaluate(e => e.getBoundingClientRect().width);
const rz = await page.locator('.resizer.rz-binder').boundingBox();
await page.mouse.move(rz.x + rz.width / 2, 400); await page.mouse.down(); await page.mouse.move(rz.x + 80, 400, { steps: 6 }); await page.mouse.up(); await wait(250);
const bw1 = await page.locator('.binder').evaluate(e => e.getBoundingClientRect().width);
check('dragging the binder edge widens it', bw1 > bw0 + 60, `${bw0} -> ${bw1}`);
check('and the width is remembered', Math.abs(await ev(() => __blot.S.prefs.bw) - bw1) < 3, String(await ev(() => __blot.S.prefs.bw)));
check('the captions come back once there is room', await page.locator('.b-tools .cap:visible').count() >= 6);
const iz = await page.locator('.resizer.rz-insp').boundingBox();
const iw0 = await page.locator('.insp').evaluate(e => e.getBoundingClientRect().width);
await page.mouse.move(iz.x + iz.width / 2, 400); await page.mouse.down(); await page.mouse.move(iz.x - 60, 400, { steps: 6 }); await page.mouse.up(); await wait(250);
const iw1 = await page.locator('.insp').evaluate(e => e.getBoundingClientRect().width);
check('dragging the inspector edge widens it', iw1 > iw0 + 40, `${iw0} -> ${iw1}`);
await page.dblclick('.resizer.rz-binder'); await wait(200);
check('a double-tap puts the binder back to its standard width', Math.abs(await page.locator('.binder').evaluate(e => e.getBoundingClientRect().width) - 284) < 3);

// ---------- 3: hide the toolbar, right-click menu ----------
await page.click('.fmt button[title^="Hide this toolbar"]'); await wait(200);
check('the toolbar can be hidden', await page.locator('.main-pane > .fmt').isHidden() && await page.locator('.fmt-show').isVisible());
await page.click('.fmt-show'); await wait(200);
check('and brought back', await page.locator('.main-pane > .fmt').isVisible());
await selWord('ford.');
const fb = await ev(() => { const a = __blot.ed.api; const c = a.coords(a.sel().from + 1); return { x: c.left + 2, y: (c.top + c.bottom) / 2 }; });
await page.mouse.click(fb.x, fb.y, { button: 'right' }); await wait(200);
const items = await page.locator('.menu button').allInnerTexts();
check('right-clicking selected text opens Blot’s menu', ['Cut', 'Copy', 'Bold', 'Italic', 'Add a note', 'Add to the story wiki'].every(x => items.includes(x)), items.join('|'));
check('with highlight and text colour swatches', await page.locator('.menu .menu-sw button').count() === 8);
await page.click('.menu button:has-text("Italic")'); await wait(150);
check('a menu choice applies to the selection', (await txt()).includes('*ford.*') || (await txt()).includes('*ford*'), await txt());
check('the selection is kept for the next step', await ev(() => !__blot.ed.api.sel().empty));
await page.mouse.click(fb.x, fb.y, { button: 'right' }); await wait(150);
await page.click('.menu button:has-text("Hide the toolbar")'); await wait(150);
check('the menu can hide the toolbar', await ev(() => __blot.S.prefs.fmtHide) === true);
await ev(() => __blot.store.setPref('fmtHide', false));
// misspelled word: suggestions first
await ev(id => { __blot.store.setText(id, 'The rain wiated for nobody.', 'import'); }, ids.a); await wait(1200);
const sp = await ev(() => { const a = __blot.ed.api; const i = a.text().indexOf('wiated'); const c = a.coords(i + 2); return { x: c.left, y: (c.top + c.bottom) / 2 }; });
await page.mouse.click(sp.x, sp.y, { button: 'right' }); await wait(200);
check('right-clicking a misspelling offers fixes', (await page.locator('.menu').innerText()).includes('waited'), await page.locator('.menu').innerText());
await page.click('.menu button:has-text("waited")'); await wait(200);
check('and a fix replaces the word', (await txt()).includes('rain waited for'), await txt());

// ---------- 2: a floating window moves into split view ----------
await ev(id => { __blot.S.ui.pop = id; __blot.store.emit(); }, ids.b); await wait(200);
await page.click('.pop header button[title^="Open in split view"]'); await wait(400);
const sp1 = await ev(() => ({ view: __blot.S.view, side: __blot.S.ui.side, pop: __blot.S.ui.pop }));
check('the split button moves the floating window to the right-hand side', sp1.view === 'side' && sp1.side === ids.b && !sp1.pop, JSON.stringify(sp1));
check('where it can be edited', (await page.locator('.side-pane .cm-content').innerText()).includes('second scene'));
await ev(() => { __blot.S.ui.pop = 'scratch'; __blot.S.p.scratch = 'Loose idea'; __blot.store.emit(); }); await wait(200);
await page.click('.pop header button[title^="Open in split view"]'); await wait(300);
check('the scratchpad docks too', await page.locator('.side-pane .side-scratch').inputValue() === 'Loose idea');
// beside index cards
await ev(ch => __blot.store.select(ch), ids.ch); await wait(300);
check('split view stays open beside a folder’s index cards', await page.locator('.stage.split .side-pane').count() === 1 && await page.locator('.stage .cards, .stage .cork').count() >= 1);
await ev(ch => { __blot.S.ui.pop = ch; __blot.store.emit(); }, ids.ch); await wait(200);
await page.click('.pop header button[title^="Open in split view"]'); await wait(300);
check('a chapter docks as one page to read through', (await page.locator('.side-pane .side-read').innerText()).includes('second scene'));
await page.click('.side-pane button[title="Close the right-hand side"]'); await wait(200);
check('and the right-hand side closes', await page.locator('.side-pane').count() === 0);
await ev(id => __blot.store.select(id), ids.a); await wait(200);

// ---------- 6: release goals ----------
await clearToasts();
await page.click('.b-tools button[title="Release tracker"]'); await wait(300);
check('the release tracker starts with the launch goal', (await page.locator('.goal-row').count()) === 1 && (await page.locator('.goal-row').innerText()).includes('of 25'));
await page.click('.rl-two section:has-text("Goals") h3 .btn'); await wait(100);
await page.selectOption('.goal-row select', 'backlog'); await wait(150);
await page.fill('.goal-row input[type=number]', '12'); await page.locator('.goal-row input[type=number]').dispatchEvent('change'); await wait(150);
const g = await ev(() => __blot.S.p.settings.goals);
check('a goal can become a backlog goal with its own target', g.length === 1 && g[0].kind === 'backlog' && g[0].target === 12, JSON.stringify(g));
await page.click('.dialog button:has-text("Add a goal")'); await wait(150);
await page.locator('.goal-row >> nth=1').locator('select').selectOption('patAhead'); await wait(150);
check('goals can be added (Patreon lead)', (await ev(() => __blot.S.p.settings.goals.map(x => x.kind).join())) === 'backlog,patAhead' && (await page.locator('.goal-row >> nth=1').innerText()).includes('ahead of Royal Road'));
await page.locator('.goal-row >> nth=0').locator('button[title="Remove this goal"]').click(); await wait(150);
check('and removed', (await ev(() => __blot.S.p.settings.goals.map(x => x.kind).join())) === 'patAhead');
await page.click('.d-head button[title="Close"]');

// ---------- 8: the wiki's lists can be added to and edited ----------
await page.click('.b-tools button[title="Story wiki"]'); await wait(200);
await page.fill('.wiki-add input', 'Soul Rend');
await page.selectOption('.wiki-add select', '__add'); await wait(200);
await page.fill('.dialog.small input', 'Technique'); await page.click('.dialog.small button[type=submit]'); await wait(200);
check('a new kind can be added from the dropdown', await page.locator('.wiki-add select').inputValue() === 'Technique' && (await ev(() => __blot.S.p.settings.wikiKinds)).includes('Technique'));
await page.click('.wiki-add button[type=submit]'); await wait(200);
const tid = await ev(() => Object.values(__blot.S.p.nodes).find(n => n.title === 'Soul Rend')?.id);
check('and a page made with it', await ev(id => __blot.S.p.nodes[id].kind, tid) === 'Technique');
await page.selectOption('.w-meta select[aria-label="Kind"]', '__edit'); await wait(200);
check('Edit this list opens the list', await page.locator('.dialog:has-text("Kinds of wiki page")').count() === 1);
await page.fill('.list-ed input[aria-label="Name of Technique"]', 'Art'); await page.locator('.list-ed input[aria-label="Name of Technique"]').press('Enter'); await wait(200);
check('renaming a kind moves its pages with it', await ev(id => __blot.S.p.nodes[id].kind, tid) === 'Art' && (await ev(() => __blot.S.p.settings.wikiKinds)).includes('Art'));
check('Character and Place cannot be renamed', await page.locator('.list-ed input[aria-label="Name of Character"]').isDisabled());
await page.click('.dialog:has-text("Kinds of wiki page") button:has-text("Done")'); await wait(150);
await page.selectOption('.w-meta select[aria-label="Kind"]', 'Character'); await wait(200);
await page.selectOption('.w-meta select[aria-label="Part in the story"]', '__add'); await wait(200);
await page.fill('.dialog.small input', 'Rival'); await page.click('.dialog.small button[type=submit]'); await wait(200);
const role = await ev(id => { const S = __blot.S; const r = S.p.nodes[id].role; return (S.p.settings.roles || []).find(x => x[0] === r)?.[1]; }, tid);
check('a new part in the story can be added and is set', role === 'Rival', String(role));
await page.keyboard.press('Escape'); await wait(150);

// ---------- 9: themes ----------
await ev(() => __blot.store.openDialog('settings')); await wait(250);
await page.click('.theme-chip:has(.t-cosmos) .th-star'); await wait(150);
check('a theme can be starred into Favourites', (await page.locator('.th-group').first().innerText()).includes('Favourites') && await page.locator('.th-group').first().locator('.t-cosmos').count() === 1);
await page.click('.theme-chip:has(.t-terminal) .th-more'); await wait(150);
check('and a rarely used one moved into its own folder', await page.locator('.th-away .t-terminal').count() === 1 && (await page.locator('.th-away summary').innerText()).includes('Rarely used'));
await page.click('.theme.t-cosmos >> nth=0'); await wait(150);
check('a new theme applies', await ev(() => document.documentElement.dataset.theme) === 'cosmos');
check('the themes are sorted into groups', (await page.locator('.th-group').allInnerTexts()).filter(t => /^(Light|Dark|Late night|For fun)/.test(t)).length === 4);
await page.keyboard.press('Escape'); await wait(150);

// ---------- 7: how much the wall shows ----------
await ev(() => { __blot.S.ui.olview = 'wall'; __blot.store.openDialog('outline'); }); await wait(300);
await page.click('.wall-bar .seg button:has-text("Chapters")'); await wait(150);
check('the wall can show only the chapters', await page.locator('.w-card[data-line]').count() === 0 && await page.locator('.w-card.head').count() > 0);
await page.keyboard.press('Escape'); await wait(150);

// ---------- 10: an editing session paused for writing survives a reload ----------
await ev(() => __blot.store.setMode('edit')); await wait(300);
await ev(() => { __blot.S.session.active = 5 * 60000; });
await ev(() => __blot.store.setMode('write')); await wait(700);
check('Writing parks the editing session', await ev(() => !!__blot.S.parked && __blot.S.parked.active >= 5 * 60000));
await ev(() => __blot.store.flush()); await wait(400);
await page.reload(); await page.waitForSelector('.app'); await wait(800);
check('after a reload it is still waiting', await ev(() => !!__blot.S.parked && __blot.S.parked.active >= 5 * 60000), JSON.stringify(await ev(() => __blot.S.parked)));
await ev(() => __blot.store.setMode('edit')); await wait(200);
check('and Editing carries on with it', await ev(() => __blot.S.session?.type === 'edit' && __blot.S.session.active >= 5 * 60000));
await ev(() => __blot.store.finishEditing()); await wait(200);
check('Finish records it and shows the summary', await ev(() => !!__blot.S.ui.summary && __blot.S.p.sessions.some(s => s.type === 'edit' && s.active >= 5 * 60000) && !__blot.S.parked));

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
