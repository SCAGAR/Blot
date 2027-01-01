// Two devices that both changed the project before syncing, undo on the plan page and in summaries, the whiteboard
// after a sync, and how long the big screens take on a long book.
import { open, check, failCount } from './lib.mjs';
import { mergeProject, covers } from '../src/merge.js';

// ---------- 1. the merge on its own ----------
{
  const base = { scratch: '', settings: { goal: 1 }, rows: [{ id: 'r1', text: 'a' }, { id: 'r2', text: 'b' }], nodes: { m: { id: 'm', children: ['a', 'b', 'c'] }, a: { id: 'a', title: 'A', mod: 1 }, b: { id: 'b', title: 'B', mod: 1 }, c: { id: 'c', title: 'C', mod: 1 } } };
  const copy = f => { const x = JSON.parse(JSON.stringify(base)); f(x); return x; };
  const mine = copy(x => { x.nodes.m.children = ['c', 'a', 'b']; x.nodes.a.title = 'A2'; x.rows[0].text = 'mine'; });
  const theirs = copy(x => { x.nodes.m.children = ['a', 'c', 'd']; delete x.nodes.b; x.nodes.d = { id: 'd', title: 'D', mod: 2 }; x.settings.goal = 5; x.rows.push({ id: 'r3', text: 'new' }); x.rows[0].text = 'theirs'; });
  const r = mergeProject(base, mine, theirs, true);
  check('merge: a new order, a new scene and a removal all hold', r.nodes.m.children.join() === 'c,d,a', r.nodes.m.children.join());
  check('merge: a rename and a changed setting both hold', r.nodes.a.title === 'A2' && r.settings.goal === 5 && !r.nodes.b);
  check('merge: rows added on the other side arrive', r.rows.map(x => x.id).join() === 'r1,r2,r3');
  check('merge: the same line changed twice keeps both wordings', r.rows[0].text === 'mine' && r.scratch.includes('theirs'), JSON.stringify([r.rows[0], r.scratch]));
  check('merge: same result whichever device does it', JSON.stringify(mergeProject(base, theirs, mine, false).nodes.m.children) === JSON.stringify(r.nodes.m.children));
  check('save counts tell whether a file builds on another', covers({ a: 2, b: 1 }, { a: 2 }) && !covers({ b: 3 }, { a: 1 }));
}

// ---------- 2. two real copies of Blot with a pretend Syncthing between them ----------
const A = await open(), B = await open();
const prep = d => d.page.evaluate(async () => {
  const root = await navigator.storage.getDirectory();
  window.D = await root.getDirectoryHandle('shared', { create: true });
  window.dump = async () => {
    const out = {};
    const walk = async (dir, base) => { for await (const [n, h] of dir.entries()) { if (h.kind === 'directory') await walk(h, base + n + '/'); else { const f = await h.getFile(); if (!n.endsWith('.zip')) out[base + n] = { t: await f.text(), at: f.lastModified }; } } };
    await walk(D, '');
    return out;
  };
  window.put = async (path, text) => {
    const bits = path.split('/'), name = bits.pop();
    let d = D;
    for (const b of bits) d = await d.getDirectoryHandle(b, { create: true });
    if (text === null) return d.removeEntry(name).catch(() => {});
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
  };
});
await prep(A); await prep(B);
let shared = {};
// what Syncthing does: a file changed on one side is copied over; changed on both, the newer one stays and the other is set aside
async function carry() {
  const a = await A.page.evaluate(() => dump()), b = await B.page.evaluate(() => dump()), next = {};
  for (const path of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(shared)])) {
    const x = a[path]?.t ?? null, y = b[path]?.t ?? null, was = shared[path] ?? null;
    let v = x;
    if (x !== y) {
      v = x === was ? y : y === was ? x : x === null ? y : y === null ? x : a[path].at > b[path].at ? x : y;
      if (v !== x) await A.page.evaluate(([p, t]) => put(p, t), [path, v]);
      if (v !== y) await B.page.evaluate(([p, t]) => put(p, t), [path, v]);
    }
    if (v !== null) next[path] = v;
  }
  shared = next;
}
const save = d => d.page.evaluate(() => __blot.sync.syncNow(true));
const settle = async () => { for (let i = 0; i < 3; i++) { await carry(); await save(A); await carry(); await save(B); } await carry(); await save(A); };
const look = d => d.page.evaluate(() => { const { S } = __blot, N = S.p.nodes, tree = id => N[id].children.map(c => N[c].type === 'folder' ? [N[c].title, tree(c)] : N[c].title); return { ms: JSON.stringify(tree('manuscript')), trash: JSON.stringify(tree('trash')), rows: JSON.stringify(S.p.rows.map(r => [r.level, r.text, r.link])), scratch: S.p.scratch, syn: Object.values(N).map(n => n.synopsis).filter(Boolean).join('|'), texts: Object.values(S.texts).join('|'), state: S.sync.state }; });
const alike = (a, b) => ['ms', 'trash', 'rows', 'scratch', 'syn'].filter(k => a[k] !== b[k]);

await A.page.evaluate(async () => {
  const { store, S, sync } = __blot;
  for (const t of ['Two', 'Three', 'Four']) { const c = store.addNode('manuscript', 'folder', { title: t }); store.addNode(c, 'doc', { title: 'Scene of ' + t, text: 'Text of ' + t }); }
  await sync.linkFolder(D);
});
await carry();
await B.page.evaluate(() => __blot.sync.openFolderProject(D));
await settle();
let a = await look(A), b = await look(B);
check('the second device opens the same book', !alike(a, b).length && a.ms.includes('Scene of Four'), JSON.stringify([a, b]));
const on = (d, fn) => d.page.evaluate(fn);
const setup = () => { window.byT = t => Object.values(__blot.S.p.nodes).find(n => n.title === t); };
await on(A, setup); await on(B, setup);

// the PC renames and moves chapters; the tablet only touched its scratchpad, before hearing of it, and a moment later
await on(A, () => { const { store } = __blot; store.setMeta(byT('Two').id, { title: 'Two renamed' }); store.moveNode(byT('Four').id, 'manuscript', 0); });
await save(A);
await B.page.waitForTimeout(20);
await on(B, () => { __blot.S.p.scratch = 'Tablet idea'; __blot.store.touch('light'); });
await carry(); // the PC's file arrives before the tablet saved its own
await save(B); await settle();
a = await look(A); b = await look(B);
check('a rename and a move survive a scratchpad change on the other device', a.ms.startsWith('[["Four"') && a.ms.includes('Two renamed') && !alike(a, b).length, JSON.stringify([a.ms, b.ms, alike(a, b)]));
check('and the scratchpad change survives too', a.scratch === 'Tablet idea' && b.scratch === 'Tablet idea', a.scratch);

// both offline, both saved to their own copy of the folder: Syncthing keeps only one of the two project files
await on(A, () => { const { store } = __blot; store.setMeta(byT('Three').id, { title: 'Three on the PC' }); store.addNode(byT('Four').id, 'doc', { title: 'PC scene', text: 'Written on the PC' }); store.setMeta(byT('Scene of Four').id, { synopsis: 'The PC wording' }); store.setMeta(byT('Four').id, { synopsis: 'Chapter, from the PC' }); });
await save(A);
await on(B, () => { const { store } = __blot; store.moveNode(byT('Two renamed').id, 'manuscript', 0); store.trashNode(byT('Scene of Three').id); store.addNode(byT('Two renamed').id, 'doc', { title: 'Tablet scene', text: 'Written on the tablet' }); store.setMeta(byT('Scene of Four').id, { synopsis: 'The tablet wording' }); __blot.S.p.rows.find(r => r.link === byT('Four').id).sum = 'Chapter, from the tablet'; store.touch('light'); });
await save(B); await settle();
a = await look(A); b = await look(B);
check('both offline: both devices end up the same', !alike(a, b).length, JSON.stringify([alike(a, b), a, b]));
check('both offline: the PC’s rename and scene are there', a.ms.includes('Three on the PC') && a.ms.includes('PC scene') && b.texts.includes('Written on the PC'), a.ms);
check('both offline: the tablet’s move, scene and trash are there', a.ms.startsWith('[["Two renamed"') && a.ms.includes('Tablet scene') && a.trash.includes('Scene of Three') && a.texts.includes('Written on the tablet'), a.ms + a.trash);
check('both offline: two wordings of one synopsis are both kept', (a.syn + a.scratch).includes('The PC wording') && (a.syn + a.scratch).includes('The tablet wording'), a.syn + a.scratch);
const chap = d => on(d, () => { const n = byT('Four'); return [n.synopsis, __blot.S.p.rows.find(r => r.link === n.id).sum]; }), ca = await chap(A), cb = await chap(B);
check('a chapter’s synopsis changed in the panel here and in the outline there ends up one, the same on both, with the other kept', new Set([...ca, ...cb]).size === 1 && ['PC', 'tablet'].every(w => (ca[0] + a.scratch).includes('Chapter, from the ' + w)), JSON.stringify([ca, cb, a.scratch]));
check('nothing appears twice', (a.ms.match(/PC scene/g) || []).length === 1 && (a.ms.match(/Tablet scene/g) || []).length === 1, a.ms);
const stamps = await A.page.evaluate(async () => { const s = __blot.S.p.local.sync.stamp; await __blot.sync.syncNow(true); return [s, __blot.S.p.local.sync.stamp]; });
check('then it settles: no more rewriting back and forth', stamps[0] === stamps[1]);
check('no errors on either device', !A.errs.length && !B.errs.length && a.state === 'ok' && b.state === 'ok', [...A.errs, ...B.errs].join(' ; ') + a.state + b.state);
await B.browser.close();

// ---------- 3. undo ----------
const { page, errs, browser } = A;
const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms);
await ev(() => { const { S, store } = __blot; S.p.plan = { lines: [{ id: 'l1', text: 'one', links: [] }, { id: 'l2', text: 'two', links: [] }] }; store.touch(); S.ui.olview = 'plan'; S.ui.planMode = 'page'; store.openDialog('outline'); });
await wait(300);
await ev(() => { const { S, store } = __blot; S.p.rows.push({ id: 'keep', level: 2, text: 'Planned later', notes: '', color: '', link: '', done: false }); store.touch(); });
await page.locator('.pl-text').nth(1).click();
await page.keyboard.press('Home'); await page.keyboard.press('Backspace');
await wait(150);
const plan = () => ev(() => JSON.stringify([__blot.S.p.plan.lines.map(l => l.text), __blot.S.p.rows.some(r => r.id === 'keep')]));
check('two plan lines join', await plan() === '[["onetwo"],true]', await plan());
await page.keyboard.press('Control+z'); await wait(150);
check('Ctrl+Z on the plan page undoes the plan page, not the outline behind it', await plan() === '[["one","two"],true]', await plan());
await ev(() => { __blot.S.ui.olview = 'outline'; __blot.store.emit(); }); await wait(200);
await page.locator('.osum').first().click(); await page.keyboard.type('hello world'); await wait(150);
await page.keyboard.press('Control+z'); await wait(150);
check('typing a summary is one undo step', await page.locator('.osum').first().inputValue() === '', await page.locator('.osum').first().inputValue());
// a long title still grows its box
const h0 = await page.locator('.osum').first().evaluate(e => e.offsetHeight);
await page.locator('.osum').first().fill('word '.repeat(120)); await wait(150);
const h1 = await page.locator('.osum').first().evaluate(e => [e.offsetHeight, e.scrollHeight]);
check('boxes still grow with their text', h1[0] > h0 * 1.8 && h1[0] >= h1[1] - 1, JSON.stringify([h0, h1]));
await ev(() => __blot.store.closeDialog());

// ---------- 4. the whiteboard after its contents were replaced by a sync, and words typed just before leaving ----------
const g = await ev(() => { const { store } = __blot; const id = store.addNode('notes', 'grid', { title: 'Board' }); store.select(id); return id; });
await wait(300);
await ev(g => { const n = __blot.S.p.nodes[g]; n.data = JSON.parse(JSON.stringify(n.data)); __blot.store.emit(); }, g); await wait(150);
const box = await page.locator('.g-box').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, 120); await wait(150);
check('the whiteboard still scrolls after a sync', await ev(g => __blot.S.p.nodes[g].data.cam.y, g) === -80);
await page.locator('.g-text').first().fill('Last words');
const other = await ev(async () => { const { store, S } = __blot; const pid = S.p.id; await store.openProject(await store.createProject('Other')); await store.openProject(pid); return pid; });
check('words typed on a card just before switching projects are saved', await ev(g => __blot.S.p.nodes[g].data.tiles[0].text, g) === 'Last words');

// ---------- 5. speed on a long book ----------
await ev(() => {
  const { S, store } = __blot, w = store.addNode('notes', 'folder', { title: 'Wiki', quiet: true });
  for (let i = 0; i < 60; i++) store.addNode(w, 'doc', { title: 'Person' + i, text: 'x', meta: { kind: 'Character' }, quiet: true });
  for (let c = 0; c < 150; c++) { const f = store.addNode('manuscript', 'folder', { title: 'Long ' + c, quiet: true }); for (let s = 0; s < 3; s++) store.addNode(f, 'doc', { title: 'S' + s, text: `Person${c % 60} met Person${(c + s) % 60}. `.repeat(20), quiet: true }); }
  store.touch();
});
await wait(500);
const took = f => ev(async f => { const t = performance.now(); eval(f); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return Math.round(performance.now() - t); }, f);
await ev(() => { __blot.S.ui.olview = 'outline'; __blot.store.openDialog('outline'); }); await wait(1200);
const key = await took(`const el = document.querySelectorAll('.otext')[20]; el.value += 'a'; el.dispatchEvent(new InputEvent('input', { bubbles: true }))`);
check('typing in a long outline is quick', key < 250, key + ' ms');
await ev(() => { __blot.store.closeDialog(); __blot.store.openDialog('wiki'); }); await wait(500);
const wiki = await took('__blot.store.emit()');
check('the wiki list redraws quickly', wiki < 200, wiki + ' ms');
check('the wiki counts are right', await ev(() => { const { S, story } = __blot; const id = Object.values(S.p.nodes).find(n => n.title === 'Person0').id; let n = 0; for (const t of Object.values(S.texts)) n += (t.match(/\bPerson0\b/g) || []).length; return story.appearances ? story.appearances(id).total === n : true; }));
check('no errors', !errs.length, errs.join(' ; '));
await browser.close();
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
