// The note box (floating, colours, links), editing time across devices, swiping the side panels, page width and
// margins, typed-in numbers, and the themes.
import { open, check, failCount } from './lib.mjs';
import { mergeSessions } from '../src/sync.js';
import { noteColour, noteChange, findMarks } from '../src/util.js';

// ---------- 1. note changes on plain text ----------
{
  const put = (t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to);
  const a = 'She said hello there%%{11}hm%% End';
  const g = put(a, noteColour(a, 20, 'g'));
  check('a note’s words get a colour', g === 'She said =={g}hello there==%%hm%% End', g);
  const m = findMarks(g)[0], b = put(g, noteColour(g, m.noteFrom, 'b')), m2 = findMarks(b)[0];
  check('and another colour', m2.color === 'b' && m2.hl === m.hl && m2.note === 'hm', b);
  check('and none: the text is as it was', put(b, noteColour(b, m2.noteFrom, null)) === a, put(b, noteColour(b, m2.noteFrom, null)));
  const two = 'First one here.\nSecond one.%%{27}{>abc}both%%';
  const t2 = put(two, noteColour(two, 27, 'r')), x = findMarks(t2);
  check('two paragraphs each get their highlight, and the note still knows both', x.filter(y => y.hl).length === 2 && t2.slice(x.at(-1).refFrom, x.at(-1).refTo).includes('First one') && x.at(-1).links[0] === 'abc', t2);
  check('taking it off again gives the same text back', put(t2, noteColour(t2, x.at(-1).noteFrom, null)) === two, put(t2, noteColour(t2, x.at(-1).noteFrom, null)));
  check('a note with only a link stays; with neither it goes', put(two, noteChange(two, 27, '', ['abc'])).endsWith('%%{27}{>abc}%%') && put(two, noteChange(two, 27, '', [])) === 'First one here.\nSecond one.');
}

// ---------- 2. editing time on two devices ----------
const A = await open(), B = await open();
const prep = d => d.page.evaluate(async () => {
  window.D = await (await navigator.storage.getDirectory()).getDirectoryHandle('shared', { create: true });
  window.dump = async () => { const out = {}; const walk = async (dir, base) => { for await (const [n, h] of dir.entries()) { if (h.kind === 'directory') await walk(h, base + n + '/'); else if (!n.endsWith('.zip')) { const f = await h.getFile(); out[base + n] = { t: await f.text(), at: f.lastModified }; } } }; await walk(D, ''); return out; };
  window.put = async (path, text) => { const bits = path.split('/'), name = bits.pop(); let d = D; for (const b of bits) d = await d.getDirectoryHandle(b, { create: true }); const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); };
  window.mins = () => { const { store } = __blot, d = store.dayStats(); return Math.round(Object.values(d).reduce((n, x) => n + x.editMs, 0) / 60000); };
  window.add = m => { __blot.S.session.active += m * 60000; __blot.S.session.last = Date.now(); };
});
await prep(A); await prep(B);
let shared = {};
async function carry() {
  const a = await A.page.evaluate(() => dump()), b = await B.page.evaluate(() => dump()), next = {};
  for (const path of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[path]?.t ?? null, y = b[path]?.t ?? null, was = shared[path] ?? null;
    let v = x;
    if (x !== y) { v = x === was ? y : y === was ? x : x === null ? y : y === null ? x : a[path].at > b[path].at ? x : y; if (v !== x) await A.page.evaluate(([p, t]) => put(p, t), [path, v]); if (v !== y) await B.page.evaluate(([p, t]) => put(p, t), [path, v]); }
    if (v !== null) next[path] = v;
  }
  shared = next;
}
const on = (d, f, x) => d.page.evaluate(f, x), sync = d => on(d, () => __blot.sync.syncNow(true));
const round = async () => { for (let i = 0; i < 2; i++) { await sync(A); await carry(); await sync(B); await carry(); } await sync(A); };
await on(A, () => __blot.sync.linkFolder(D)); await carry(); await on(B, () => __blot.sync.openFolderProject(D)); await round();
const mins = async () => [await on(A, () => mins()), await on(B, () => mins())].join();
await on(A, () => { __blot.store.setMode('edit'); add(20); }); await round();
check('time on a running editing session shows on the other device', await mins() === '20,20', await mins());
check('which offers to carry it on', await on(B, () => !!__blot.S.parked) && /Paused 20:/.test(await B.page.locator('.top [aria-label="Mode"]').innerText()), await B.page.locator('.top').innerText());
await on(A, () => __blot.store.setMode('write')); await round();
await on(B, () => { __blot.store.setMode('edit'); add(10); }); await round();
check('carried on there, both show the sum', await mins() === '30,30', await mins());
await on(A, () => { __blot.store.setMode('edit'); add(5); }); await round(); await round();
check('both at once: each part counts once', await mins() === '35,35', await mins());
await on(B, () => { __blot.store.finishEditing(); __blot.S.ui.summary = null; __blot.store.emit(); }); await round();
const recs = d => on(d, () => __blot.S.p.sessions.filter(s => s.type === 'edit').map(s => Math.round(s.active / 60000)).join());
check('finished on one, it is one session of 35 minutes on both', await recs(A) === '35' && await recs(B) === '35' && await mins() === '35,35', [await recs(A), await recs(B), await mins()].join(' / '));
await on(A, () => add(7)); await round();
check('what comes after is a new session', await mins() === '42,42', await mins());
// started on both while apart
await on(A, () => { __blot.store.finishEditing(); __blot.S.ui.summary = null; }); await round();
await on(A, () => { __blot.store.setMode('edit'); add(3); }); await on(B, () => { __blot.store.setMode('edit'); add(4); }); await round(); await round();
check('started on both before syncing: added together, once', await mins() === '49,49', await mins());
await on(A, () => { __blot.store.finishEditing(); __blot.S.ui.summary = null; }); await round(); await round();
check('and finished as one session', await mins() === '49,49' && await recs(A) === '35,7,7' && await recs(B) === '35,7,7', [await mins(), await recs(A), await recs(B)].join(' / '));
await on(B, () => { add(6); __blot.store.setMode('write'); }); await round();
await on(A, () => __blot.store.discardSession()); await round(); await round();
check('thrown away on one, it goes from both', await mins() === '49,49', await mins());
// the tablet was put away yesterday without finishing
await on(A, () => { __blot.store.setMode('edit'); add(15); const s = __blot.S.session; s.start -= 864e5; s.last -= 864e5; __blot.S.session = null; __blot.S.mode = 'write'; __blot.S.parked = __blot.S.p.parked = s; delete __blot.S.p.live; }); await sync(A); await carry(); await sync(B);
check('a session left open yesterday counts for yesterday on the other device', await on(B, () => { const d = Object.entries(__blot.store.dayStats()).sort(); return d.length === 2 && Math.round(d[0][1].editMs / 60000) === 15; }), JSON.stringify(await on(B, () => __blot.store.dayStats())));
const quiet = await on(A, async () => { await __blot.sync.syncNow(true); const a = JSON.stringify(await dump()); await __blot.sync.syncNow(true); return a === JSON.stringify(await dump()); });
check('and it settles: nothing is rewritten back and forth', quiet);
{
  const part = (sid, at, m) => ({ sid, start: at, at, active: m, added: 0, cut: 0 }), rec = (id, by, x) => ({ id, type: 'edit', start: 1, active: 0, by, ...x });
  const r = mergeSessions([rec('X', { a: part('X', 5, 100) })], [rec('X', { a: part('X', 4, 90), b: part('X', 6, 50) })], [], []);
  check('the same session finished twice is put together part by part', r.sessions.length === 1 && r.sessions[0].active === 150);
  const k = mergeSessions([rec('X', { a: part('X', 5, 100) }, { mod: 9, active: 7 })], [rec('X', { a: part('X', 8, 300) }, { active: 300 })], [], []);
  check('a time you set by hand stays', k.sessions[0].active === 7);
}
check('no errors on either device', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs].join(' ; '));
await B.browser.close();

// ---------- 3. the note box ----------
const { page, errs, browser } = A;
page.setDefaultTimeout(5000);
const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const { store } = __blot, long = 'The rain kept on over the valley and nobody said a word about the letter, though all of them had read it twice. '.repeat(4);
  store.setMode('write');
  const b = store.addNode('manuscript', 'doc', { title: 'The bridge', text: 'Second scene.' });
  const a = store.addNode('manuscript', 'doc', { title: 'Rain', text: Array.from({ length: 50 }, (_, i) => (i === 30 ? 'Here are some words%%{10}my note%% and more. ' : i + ' ') + long).join('\n') });
  store.select(a); __blot.S.ui.toasts = [];
  return { a, b };
});
await wait(400);
const toNote = async () => { for (let i = 0; i < 4; i++) { await ev(() => { const v = __blot.ed.api.view; v.scrollDOM.scrollTop = v.lineBlockAt(v.state.doc.toString().indexOf('%%')).top - 250; }); await wait(100); } };
const top = () => ev(() => Math.round(__blot.ed.api.view.scrollDOM.scrollTop)), text = () => ev(id => __blot.S.texts[id].split('\n')[30].slice(0, 60), ids.a), pop = page.locator('.note-pop');
for (const focus of [true, false]) {
  const nm = focus ? 'focus mode' : 'normal mode';
  await ev(f => { __blot.S.ui.focus = f; __blot.store.emit(); const v = __blot.ed.api.view; v.dispatch({ selection: { anchor: 0 } }); v.contentDOM.blur(); }, focus); await wait(200); await toNote();
  const t0 = await top();
  await page.locator('.cm-note').click(); await wait(250);
  check(`${nm}: clicking the pencil opens the note and the page stays put`, await pop.count() === 1 && Math.abs(await top() - t0) < 3 && t0 > 1000, `${t0} ${await top()}`);
  const r0 = await pop.boundingBox();
  await page.mouse.move(r0.x + 60, r0.y + 14); await page.mouse.down(); await page.mouse.move(r0.x - 120, r0.y + 114, { steps: 4 }); await page.mouse.up();
  const r1 = await pop.boundingBox();
  check(`${nm}: the box can be moved`, Math.abs(r1.x - r0.x + 180) < 3 && Math.abs(r1.y - r0.y - 100) < 3, JSON.stringify([r0, r1]));
  await pop.locator('.np-foot .btn.primary').click(); await wait(200);
  check(`${nm}: closing does not jump either`, await pop.count() === 0 && Math.abs(await top() - t0) < 3, `${t0} ${await top()}`);
}
await page.locator('.cm-note').click(); await wait(200);
await pop.locator('[aria-label="Highlight Green"]').click(); await wait(150);
check('the box highlights the words in a colour', (await text()).startsWith('Here are =={g}some words==%%my note%% and'), await text());
await pop.locator('[aria-label="Highlight Purple"]').click(); await wait(150);
check('and changes the colour', (await text()).includes('=={p}some words==%%my note%%') && await pop.locator('.sw-btn.on').getAttribute('aria-label') === 'Highlight Purple', await text());
// typing in the scene while the box is open
await ev(() => { __blot.ed.api.view.dispatch({ changes: { from: 0, insert: 'New words first. ' } }); }); await wait(100);
await pop.locator('textarea').fill('changed note');
await pop.locator('.chip.add').click(); await pop.locator('.np-pick input').fill('bridge'); await wait(100);
await pop.locator('.np-list button').first().click(); await wait(150);
check('the words can be linked to another scene', (await text()).includes(`%%{>${ids.b}}changed note%%`), await text());
check('the note was followed while the text changed', await pop.locator('textarea').inputValue() === 'changed note');
await page.setViewportSize({ width: 1400, height: 875 });
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/note.png' });
await pop.locator('.np-link button').first().click(); await wait(400);
check('tapping the link goes there and closes the box', await ev(() => __blot.S.sel) === ids.b && await pop.count() === 0);
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'notes'; __blot.store.emit(); }); await wait(200);
check('the other scene lists what links to it', /Rain[\s\S]*some words[\s\S]*changed note/.test(await page.locator('.linked-here').innerText()));
await page.locator('.linked-here .m-main').click(); await wait(700);
check('and leads back to it', await ev(() => __blot.S.sel) === ids.a && await pop.count() === 1);
check('a linked note is left out of what you compile', !(await ev(id => __blot.io.toHtml([{ title: 'x', scenes: [{ title: 'x', text: __blot.S.texts[id] }] }], { heading: 'none' }, true), ids.a)).includes(ids.b));
await pop.locator('.np-foot .danger').click(); await wait(200);
check('Delete note removes the note and keeps the words', (await text()).includes('=={p}some words== and') && await pop.count() === 0, await text());
await page.locator('.toast button:has-text("Undo")').click(); await wait(200);
check('and can be undone', (await text()).includes(`==%%{>${ids.b}}changed note%%`), await text());
// words typed in the box survive a switch to another scene
await toNote(); await page.locator('.cm-note').click(); await wait(150); await pop.locator('textarea').fill('typed then left');
await ev(id => __blot.store.select(id), ids.b); await wait(300);
check('leaving the scene keeps what was typed in the box', (await text()).includes('typed then left') && await pop.count() === 0, await text());
// the manuscript view
await ev(() => { __blot.S.ui.fview = 'read'; __blot.store.select('manuscript'); }); await wait(400);
await ev(() => document.querySelector('.r-note').scrollIntoView({ block: 'center' })); await wait(200);
const ms = () => ev(() => Math.round(document.querySelector('.ms').scrollTop)), m0 = await ms();
await page.locator('.r-note').first().click(); await wait(400);
check('manuscript view: the pencil opens the note and the page stays put', await pop.count() === 1 && await ms() === m0 && await pop.locator('textarea').inputValue() === 'typed then left', `${m0} ${await ms()}`);
await pop.locator('textarea').fill('from the manuscript'); await pop.locator('.btn.primary').click(); await wait(200);
check('and saves it', (await text()).includes('from the manuscript'), await text());

// ---------- 4. page width, margins, typed numbers ----------
await ev(id => { __blot.S.ui.binder = false; __blot.S.ui.insp = false; __blot.store.select(id); }, ids.a); await wait(300);
const lineW = () => ev(() => Math.round(document.querySelector('.main-pane .cm-line').getBoundingClientRect().width));
const w0 = await lineW();
await page.click('.fmt button[title^="Page:"]'); await wait(150);
const pp = page.locator('.page-pop');
await pp.locator('.chk input').first().check(); await wait(200);
check('Fill the screen uses the whole width, less the margins', w0 <= 680 && await lineW() >= 1400 - 56 - 20, `${w0} ${await lineW()}`);
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/page.png' });
await pp.locator('[aria-label="More margins"]').click(); await wait(150);
check('+ widens the margins', await ev(() => __blot.S.prefs.side) === 32, await ev(() => __blot.S.prefs.side));
await pp.locator('[aria-label^="Margins: type"]').fill('100'); await page.keyboard.press('Enter'); await wait(150);
check('a typed number counts', await ev(() => __blot.S.prefs.side) === 100 && await lineW() < 1210);
await pp.locator('[aria-label^="Page width: type"]').fill('99999'); await page.keyboard.press('Tab'); await wait(150);
check('a number that is too big goes to the most there is', await ev(() => __blot.S.prefs.width) === 2000 && !await ev(() => __blot.S.prefs.fill));
await pp.locator('[aria-label^="Line spacing: type"]').fill('abc'); await page.keyboard.press('Enter'); await wait(100);
check('and words change nothing', await ev(() => __blot.S.prefs.lh) === 1.75);
await pp.locator('button:has-text("Reset width")').click(); await pp.locator('button:has-text("Done")').click(); await wait(200);
check('Reset puts it back', await lineW() === w0 && await pp.count() === 0);
await ev(() => { __blot.S.ui.focus = true; __blot.S.ui.focusBar = true; __blot.store.emit(); }); await wait(200);
const fb = page.locator('.focus-bar');
await fb.locator('[aria-label="Less margins"]').click(); await fb.locator('[aria-label="More line spacing"]').click();
await fb.locator('[aria-label^="Page width: type"]').fill('900'); await page.keyboard.press('Enter'); await wait(150);
check('focus mode has − and + and typed numbers', JSON.stringify(await ev(() => { const p = __blot.S.prefs; return [p.fmSide, p.fmLh, p.fmWidth]; })) === '[24,1.8,900]', JSON.stringify(await ev(() => { const p = __blot.S.prefs; return [p.fmSide, p.fmLh, p.fmWidth]; })));
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/focus.png' });
const b1 = await fb.locator('[aria-label="More margins"]').boundingBox();
await page.mouse.move(b1.x + 9, b1.y + 9); await page.mouse.down(); await wait(900); await page.mouse.up();
check('holding + keeps going', await ev(() => __blot.S.prefs.fmSide) >= 36);
await fb.locator('button:has-text("Reset")').click(); await ev(() => { __blot.S.ui.focus = false; __blot.store.emit(); });

// ---------- 5. themes ----------
await ev(() => __blot.store.openDialog('settings')); await wait(200);
const names = await page.locator('.theme').allInnerTexts();
check('the themes asked for are gone, and no “New” tags', !names.some(n => /Match device|Sakura|Neon|Espresso|Forest|Ember|Old library|new/i.test(n)) && await page.locator('.th-new').count() === 0, names.join());
check('Paper and Ink are their own choices; night and fun ones are there', ['Paper', 'Ink', 'Candlelight', 'Darkroom', 'Driftwood', 'Comic book', 'Chalkboard'].every(n => names.includes(n)));
await ev(() => __blot.store.closeDialog());
const lum = await ev(async () => { const out = {}; for (const t of ['candle', 'darkroom', 'driftwood', 'comic', 'desktop95', 'chalk']) { __blot.store.setPref('theme', t); const c = getComputedStyle(document.documentElement), hex = k => { const h = c.getPropertyValue(k).trim().replace('#', ''), f = h.length === 3 ? [...h].map(x => x + x).join('') : h; return [0, 2, 4].map(i => { const v = parseInt(f.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); }, L = k => { const [r, g, b] = hex(k); return .2126 * r + .7152 * g + .0722 * b; }; const con = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05); out[t] = [L('--ink'), con(L('--ink'), L('--paper')), con(L('--mut'), L('--side'))].map(v => +v.toFixed(2)); } return out; });
check('night themes are dim but readable; the fun ones are easy to read', ['candle', 'darkroom', 'driftwood'].every(t => lum[t][0] < .4 && lum[t][1] >= 4.5 && lum[t][2] >= 3) && ['comic', 'desktop95', 'chalk'].every(t => lum[t][1] >= 7 && lum[t][2] >= 4), JSON.stringify(lum));
await ev(() => { __blot.store.setPref('theme', 'library'); __blot.store.setPref('themeFav', ['ember', 'library', 'cosmos', 'sakura']); }); await wait(600);
await page.reload(); await page.waitForSelector('.app'); await wait(400);
check('a removed theme becomes the closest one that stayed, favourites too', JSON.stringify(await ev(() => [__blot.S.prefs.theme, __blot.S.prefs.themeFav, document.documentElement.dataset.theme])) === '["eclipse",["eclipse","cosmos","paper"],"eclipse"]', JSON.stringify(await ev(() => [__blot.S.prefs.theme, __blot.S.prefs.themeFav])));
await ev(() => __blot.store.setPref('theme', 'auto')); await wait(500); await page.reload(); await page.waitForSelector('.app'); await wait(300);
check('Match device becomes the one it was showing', await ev(() => __blot.S.prefs.theme) === 'paper');
check('no errors', !errs.length, errs.join(' ; '));
await browser.close();

// ---------- 6. swiping, and notes with a finger ----------
for (const [nm, size] of [['tablet', { width: 1280, height: 800 }], ['phone', { width: 400, height: 800 }]]) {
  const T = await open({ viewport: size, ctx: { hasTouch: true } }), pg = T.page;
  const cdp = await T.ctx.newCDPSession(pg), sw = async (x0, x1, y = 400, dy = 0) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] }); for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 5, y: y + dy * i / 5 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(300); };
  const st = () => pg.evaluate(() => [__blot.S.ui.binder, __blot.S.ui.insp].map(Number).join('')), W = size.width;
  await pg.evaluate(() => { const { S, store } = __blot; const id = store.addNode('manuscript', 'doc', { title: 'Sw', text: Array.from({ length: 60 }, (_, i) => i + (i === 5 ? ' Some words%%{5}a note%% here' : ' words in a line')).join('\n') }); store.select(id); S.ui.binder = S.ui.insp = false; store.emit(); });
  await pg.waitForTimeout(300);
  await sw(W * .3, W * .7); check(`${nm}: swipe right opens the binder`, await st() === '10', await st());
await sw(W * .8, W * .4); check(`${nm}: swipe left from the page puts it away`, await st() === '00', await st());
  await sw(W * .7, W * .3); await sw(W * .3, W * .7); check(`${nm}: and the same for the inspector, from the page`, await st() === '00', await st());
  if (nm === 'tablet') {
    await pg.evaluate(() => { __blot.S.ui.binder = __blot.S.ui.insp = true; __blot.store.emit(); });
    await sw(W * .45, W * .65); check('both open: swipe right puts the inspector away', await st() === '10', await st());
    await pg.evaluate(() => { __blot.S.ui.insp = true; __blot.store.emit(); });
    await sw(W * .6, W * .4); check('both open: swipe left puts the binder away', await st() === '01', await st());
    await pg.evaluate(() => { __blot.S.ui.tab = 'info'; __blot.store.emit(); }); await pg.waitForTimeout(200);
    for (const q of ['select', 'textarea', 'input[type=text], input:not([type])']) {
      await pg.evaluate(() => { __blot.S.ui.binder = false; __blot.S.ui.insp = true; __blot.store.emit(); }); await pg.waitForTimeout(150);
      const b = await pg.locator('.insp').locator(q).first().boundingBox();
      await sw(b.x + 20, b.x + 180, b.y + b.height / 2); check(`a swipe that starts on a box in the inspector counts (${q.slice(0, 8)})`, await st() === '00', await st());
    }
    await pg.evaluate(() => { __blot.S.ui.insp = true; __blot.store.emit(); }); await pg.waitForTimeout(150);
    const ta = pg.locator('.insp textarea').first(); await ta.focus(); const b = await ta.boundingBox();
    await sw(b.x + 20, b.x + 180, b.y + b.height / 2); check('but not in the box you are typing in', await st() === '01', await st());
    await pg.evaluate(() => document.activeElement.blur());
  }
  await pg.evaluate(() => { __blot.S.ui.binder = __blot.S.ui.insp = false; __blot.store.emit(); });
  await sw(W * .7, W * .3); check(`${nm}: swipe left opens the inspector`, await st() === '01', await st());
  await sw(W * .75, W * .97 > W - 24 ? W - 26 : W * .97); await pg.evaluate(() => { __blot.S.ui.binder = __blot.S.ui.insp = false; __blot.store.emit(); });
  await sw(W * .3, W * .6, 300, 260); check(`${nm}: scrolling at a slant does nothing`, await st() === '00', await st());
  await sw(8, W * .5); check(`${nm}: the edge is left to Android’s back swipe`, await st() === '00', await st());
  await pg.evaluate(() => { const v = __blot.ed.api.view; v.focus(); v.dispatch({ selection: { anchor: 0, head: 30 } }); });
  await sw(W * .3, W * .7); check(`${nm}: not while text is selected`, await st() === '00', await st());
  await pg.evaluate(() => { const v = __blot.ed.api.view; v.dispatch({ selection: { anchor: 0 } }); v.contentDOM.blur(); v.scrollDOM.scrollTop = 0; });
  await pg.waitForTimeout(2500); // the browser ignores a simulated tap while it thinks the last simulated swipe is still gliding
  for (const tw of [false, true]) {
    await pg.evaluate(t => { __blot.S.ui.focus = true; __blot.store.setPref('typewriter', t); __blot.store.emit(); }, tw); await pg.waitForTimeout(300);
    await pg.locator('.cm-note').tap(); await pg.waitForTimeout(300);
    check(`${nm}: a tap opens a note in focus mode${tw ? ' with typewriter' : ''}, without the keyboard`, await pg.locator('.note-pop').count() === 1 && await pg.evaluate(() => document.activeElement.tagName) === 'BODY', await pg.evaluate(() => document.activeElement.tagName));
    const r = await pg.locator('.note-pop').boundingBox();
    check(`${nm}: and it fits on the screen`, r.x >= 0 && r.y >= 0 && r.x + r.width <= W && r.y + r.height <= size.height, JSON.stringify(r));
    await pg.locator('.note-pop .np-foot .btn.primary').tap(); await pg.waitForTimeout(200);
  }
  check(`${nm}: no errors`, !T.errs.length, T.errs.join(' ; '));
  await T.browser.close();
}
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
