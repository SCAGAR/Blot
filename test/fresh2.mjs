// 2026.11.21, second round: session removals and edits survive folder sync, Fill in dates keeps posted chapters,
// phone layout (top bar, dialogs, toolbar captions), messages over dialogs, split divider, long map draws only what
// is on screen, favourite themes from focus mode, real line breaks (Shift+Enter)
import { open, check, failCount } from './lib.mjs';
let { browser, page, errs } = await open({ viewport: { width: 1400, height: 860 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const clearToasts = () => ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
const ids = await ev(() => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0]; const a = S.p.nodes[ch].children[0];
  store.setText(a, 'First paragraph.', 'import'); store.select(a); S.ui.toasts = [];
  return { a, ch };
});
await wait(400);
const txt = () => ev(id => __blot.S.texts[id], ids.a);

// ---------- 10: Shift+Enter is a real line break ----------
await ev(id => __blot.ed.api.goto(__blot.S.texts[id].length, __blot.S.texts[id].length), ids.a);
await page.keyboard.press('Enter');
await page.keyboard.type('Status: Level 3');
await page.keyboard.press('Shift+Enter');
await page.keyboard.type('Strength: 12');
await wait(300);
check('Shift+Enter stores a Markdown line break (a backslash at the end of the line)', (await txt()).endsWith('Status: Level 3\\\nStrength: 12'), JSON.stringify(await txt()));
const soft = await ev(() => { const ls = [...document.querySelectorAll('.main-pane .cm-line')]; const a = ls.find(l => l.textContent.startsWith('Status')); const b = ls.find(l => l.textContent.startsWith('Strength')); return { soft: a?.classList.contains('cm-soft'), gap: b && a ? b.getBoundingClientRect().top - a.getBoundingClientRect().bottom : -1 }; });
check('the two lines sit together, with no paragraph gap', soft.soft && soft.gap < 4, JSON.stringify(soft));
const out = await ev(async id => {
  const { S, io } = __blot;
  const items = [{ id: 'c', num: 1, title: 'One', scenes: [{ id, title: 'S', text: S.texts[id] }] }];
  const o = { heading: 'none', sep: '* * *', sceneTitles: false, keepMarks: false };
  return { md: io.toMarkdown(items, o), html: io.toHtml(items, o, true), txt: io.toText(items, o) };
}, ids.a);
check('compiled HTML (and Royal Road) gets a <br> inside one paragraph', out.html.includes('<p>Status: Level 3<br/>Strength: 12</p>'), out.html);
check('compiled Markdown keeps the hard break', out.md.includes('Status: Level 3\\\nStrength: 12'), JSON.stringify(out.md));
check('plain text puts the second line under the first', out.txt.includes('Status: Level 3\nStrength: 12'), JSON.stringify(out.txt));
const file = await ev(id => __blot.sync.fileFor(__blot.S.p.nodes[id], __blot.S.texts[id]), ids.a);
check('the scene file keeps the break and still spaces real paragraphs', file.includes('First paragraph.\n\n') && file.includes('Status: Level 3\\\nStrength: 12'), JSON.stringify(file));
// Backspace at the start of the second line joins them and takes the backslash too
const at = await ev(id => __blot.S.texts[id].indexOf('Strength'), ids.a);
await ev(p => __blot.ed.api.goto(p, p), at);
await page.keyboard.press('Backspace'); await wait(200);
check('Backspace at the start of a broken line joins it back, marker and all', (await txt()).endsWith('Status: Level 3Strength: 12'), JSON.stringify(await txt()));

// ---------- 7: drag the line between the halves of split view ----------
await ev(() => { const { store, S } = __blot; const b = store.addNode(S.p.nodes[S.sel].parent, 'doc', { title: 'Two', text: 'Second.' }); S.ui.side = b; S.view = 'side'; S.ui.insp = false; store.emit(); }); await wait(400);
const d0 = await page.locator('.side-pane').evaluate(e => e.getBoundingClientRect().width);
const dz = await page.locator('.split-drag').boundingBox();
await page.mouse.move(dz.x + dz.width / 2, 400); await page.mouse.down(); await page.mouse.move(dz.x - 150, 400, { steps: 6 }); await page.mouse.up(); await wait(250);
const d1 = await page.locator('.side-pane').evaluate(e => e.getBoundingClientRect().width);
check('dragging the divider gives the right half more room', d1 > d0 + 100, `${d0} -> ${d1}`);
check('and it is remembered', (await ev(() => __blot.S.prefs.sw)) > 50);
await page.dblclick('.split-drag'); await wait(200);
const d2 = await page.locator('.side-pane').evaluate(e => e.getBoundingClientRect().width);
check('a double-tap makes the halves equal again', Math.abs(d2 - d0) < 6, `${d0} vs ${d2}`);
await ev(() => { __blot.S.view = 'edit'; __blot.store.emit(); });

// ---------- 11: favourite themes from focus mode ----------
await ev(() => { __blot.store.setPref('themeFav', ['cosmos', 'legal']); __blot.S.ui.focus = true; __blot.store.emit(); }); await wait(250);
await page.click('.focus-blot'); await wait(150); await page.click('.focus-bar button:has-text("Theme")'); await wait(150);
const tm = await page.locator('.menu button').allInnerTexts();
check('focus mode offers your favourite themes', tm.some(t => t.includes('Starfield')) && tm.some(t => t.includes('Legal pad')) && tm.length === 3, tm.join('|'));
await page.click('.menu button:has-text("Legal pad")'); await wait(150);
check('and switches to one without leaving focus mode', (await ev(() => document.documentElement.dataset.theme)) === 'legal' && await ev(() => __blot.S.ui.focus));
await ev(() => { __blot.S.ui.focus = false; __blot.store.setPref('theme', 'paper'); });

// ---------- 6: messages move to the top while a dialog is open ----------
await ev(() => { __blot.store.toast('Hello'); __blot.store.openDialog('stats'); }); await wait(200);
const tb = await page.locator('.toasts').boundingBox();
check('a message shows at the top while a dialog is open', tb.y < 100, JSON.stringify(tb));
await ev(() => __blot.store.closeDialog()); await clearToasts();
await ev(() => { __blot.store.toast('Welcome test', { ms: 30000, welcome: true }); __blot.store.openDialog('settings'); });
await page.waitForFunction(() => !__blot.S.ui.toasts.some(t => t.welcome), null, { timeout: 3000 }).catch(() => {});
check('opening Settings clears the welcome message', await ev(() => !__blot.S.ui.toasts.some(t => t.welcome)));
await ev(() => __blot.store.closeDialog());

// ---------- 2 and 9: Fill in dates after launch keeps what is posted ----------
const chs = await ev(() => {
  const { store, S } = __blot; const out = [S.p.nodes.manuscript.children[0]];
  for (let i = 2; i <= 6; i++) { const c = store.addNode('manuscript', 'folder', { title: 'Chapter ' + i }); store.addNode(c, 'doc', { title: 'S', text: 'Words here.' }); out.push(c); }
  Object.assign(S.p.settings.sched, { start: '2026-11-01', daily: 2, days: [1, 3, 5], ahead: 1 });
  S.p.nodes[out[0]].rel = { rr: '2026-11-01', rrDone: true, pat: '2026-11-01', patDone: true };
  S.p.nodes[out[1]].rel = { rr: '2026-11-02', rrDone: true, pat: '2026-11-01', patDone: true };
  store.touch(); return out;
});
await clearToasts();
await page.click('.b-tools button[title="Release tracker"]'); await wait(300);
await page.click('.dialog button:has-text("Fill in dates")'); await wait(200);
const rel = await ev(chs => chs.map(c => __blot.S.p.nodes[c].rel), chs);
const today = await ev(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
check('posted chapters keep their dates', rel[0].rr === '2026-11-01' && rel[1].rr === '2026-11-02' && rel[0].rrDone && rel[1].rrDone, JSON.stringify(rel.slice(0, 2)));
const dows = rel.slice(2).map(r => { const [y, m, d] = r.rr.split('-').map(Number); return new Date(y, m - 1, d).getDay(); });
check('the rest carry on from today, on the posting days only', rel.slice(2).every(r => r.rr >= today) && dows.every(d => [1, 3, 5].includes(d)) && rel[2].rr < rel[3].rr && rel[3].rr < rel[4].rr, JSON.stringify(rel.slice(2).map(r => r.rr)));
check('Patreon dates are not in the past either', rel.slice(2).every(r => r.pat >= today), JSON.stringify(rel.map(r => r.pat)));
await page.click('.d-head button[title="Close"]');

// ---------- 1: removing and editing sessions with a project folder ----------
await ev(async () => {
  const S = __blot.S; const t = Date.now();
  S.p.sessions = [{ id: 's1', type: 'write', start: t - 9e6, end: t - 8e6, active: 600000, added: 100, cut: 0, words: 100, scenes: 1 },
    { id: 's2', type: 'write', start: t - 7e6, end: t - 6e6, active: 900000, added: 200, cut: 0, words: 200, scenes: 1 }];
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('proj2', { recursive: true }); } catch {}
  window.__dir = await root.getDirectoryHandle('proj2', { create: true });
  await __blot.sync.linkFolder(window.__dir);
});
await wait(500);
const readF = path => ev(async path => { try { let d = window.__dir; const parts = path.split('/'); const name = parts.pop(); for (const p of parts) d = await d.getDirectoryHandle(p); return await (await (await d.getFileHandle(name)).getFile()).text(); } catch { return null; } }, path);
const writeF = (path, content) => ev(async ({ path, content }) => { let d = window.__dir; const parts = path.split('/'); const name = parts.pop(); for (const p of parts) d = await d.getDirectoryHandle(p, { create: true }); const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(content); await w.close(); }, { path, content });
check('sessions are in the folder', JSON.parse(await readF('_blot/sessions.json')).length === 2);
await clearToasts();
await page.click('.b-tools button[title="Writing stats"]'); await wait(300);
await page.locator('.tbl tr', { hasText: '100 words' }).locator('button:has-text("Edit")').click(); await wait(100);
await page.click('.tbl button:has-text("Remove")'); await wait(150);
await page.click('.dialog.small button:has-text("Remove it")'); await wait(200);
await page.locator('.tbl tr', { hasText: '200 words' }).locator('button:has-text("Edit")').click(); await wait(100);
await page.fill('input[aria-label="Minutes"]', '25'); await clearToasts(); await page.click('.tbl button:has-text("Save")'); await wait(200);
await page.keyboard.press('Escape');
await ev(() => __blot.sync.syncNow(false)); await wait(300);
const disk = JSON.parse(await readF('_blot/sessions.json'));
check('a removed session leaves the folder copy', !disk.some(s => s.id === 's1'), JSON.stringify(disk.map(s => s.id)));
check('and is listed as removed for the other device', JSON.parse(await readF('_blot/sessions-gone.json') || '[]').includes('s1'));
check('an edited time reaches the folder', disk.find(s => s.id === 's2')?.active === 25 * 60000, JSON.stringify(disk));
// the other device still had the old copies: they must not come back
await writeF('_blot/sessions.json', JSON.stringify([{ id: 's1', type: 'write', start: 1, active: 600000, words: 100 }, { id: 's2', type: 'write', start: 2, active: 900000, words: 200, mod: 1 }, { id: 's3', type: 'edit', start: 3, active: 60000, covered: 50 }]));
await ev(() => __blot.sync.syncNow(false)); await wait(300);
const loc = await ev(() => __blot.S.p.sessions.map(s => s.id + ':' + Math.round(s.active / 60000)).join());
check('an old copy of a removed session does not come back', !loc.includes('s1:'), loc);
check('an older copy does not undo an edit', loc.includes('s2:25'), loc);
check('a session made on the other device still arrives', loc.includes('s3:'), loc);

// ---------- 8: the wall on a long book ----------
await ev(() => {
  const { store, S } = __blot;
  const names = Array.from({ length: 12 }, (_, i) => 'Hero' + String.fromCharCode(65 + i));
  for (const n of names) { const id = store.addNode('notes', 'doc', { title: n }); S.p.nodes[id].kind = 'Character'; }
  for (let c = 1; c <= 200; c++) { const ch = store.addNode('manuscript', 'folder', { title: 'Long ' + c }); store.addNode(ch, 'doc', { title: 'S', text: names.filter((_, i) => (c + i) % 3 === 0).join(' and ') + ' walked.' }); }
  store.touch(); S.ui.olview = 'wall'; store.openDialog('outline');
});
await wait(600);
const total = await ev(() => __blot.store.chaptersIn().length);
await page.locator('.wall-wrap').evaluate(el => { el.scrollLeft = el.scrollWidth; });
await wait(200);
const seen = await page.locator('.w-card.head[data-ch]').last().boundingBox();
check('a long book’s last chapter is at the end of the wall', seen && seen.x > 0 && seen.x < 1400 && await page.locator('.w-card.head[data-ch]').count() === total, JSON.stringify(seen));
const ms = await ev(async () => { const t = performance.now(); document.querySelectorAll('.w-card.head[data-ch]')[205 - 5].click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); return Math.round(performance.now() - t); });
check('a tap on a 200-chapter wall answers quickly', ms < 300, ms + ' ms');
await page.keyboard.press('Escape');
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await browser.close();

// ---------- 3, 4, 5: phone-sized screen ----------
({ browser, page, errs } = await open({ viewport: { width: 412, height: 915 }, ctx: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }));
await page.evaluate(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
const topbar = await page.evaluate(() => { const t = document.querySelector('.top'), ins = document.querySelector('.top > .btn:last-child'); return { fits: t.scrollWidth <= t.clientWidth + 1, insp: ins.getBoundingClientRect().right <= innerWidth && ins.title.includes('inspector') }; });
check('on a phone the top bar fits and the inspector button is on screen', topbar.fits && topbar.insp, JSON.stringify(topbar));
await page.click('.top > .btn:last-child'); await wait(300);
check('and it opens the inspector', await page.evaluate(() => __blot.S.ui.insp === true));
await page.evaluate(() => { __blot.S.ui.insp = false; __blot.store.emit(); });
const over = [];
for (const d of ['stats', 'release', 'settings', 'compile', 'wiki', 'outline', 'projects']) {
  await page.evaluate(d => __blot.store.openDialog(d), d); await wait(200);
  const r = await page.evaluate(() => Math.round(document.querySelector('.dialog').getBoundingClientRect().right));
  if (r > 412) over.push(d + ':' + r);
  await page.evaluate(() => __blot.store.closeDialog()); await wait(80);
}
check('every dialog fits on a phone screen', !over.length, over.join());
const caps = await page.evaluate(() => { const c = [...document.querySelectorAll('.main-pane > .fmt .cap')].map(e => e.getBoundingClientRect()); let hit = 0; for (let i = 1; i < c.length; i++) if (c[i].left < c[i - 1].right - 1 && Math.abs(c[i].top - c[i - 1].top) < 4) hit++; return hit; });
check('toolbar captions do not run into each other', caps === 0, String(caps));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
