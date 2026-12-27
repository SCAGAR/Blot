// Data safety: switching projects while the folder is being saved, editors showing text that changed somewhere
// else, and undoing a split.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1400, height: 875 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);

// helpers inside the page: read every .md file of a folder
await ev(() => {
  window.__dir = async name => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
  window.__files = async name => {
    const out = {};
    const walk = async (d, base) => { for await (const [n, h] of d.entries()) { if (n === '_blot') continue; if (h.kind === 'directory') await walk(h, base + n + '/'); else out[base + n] = await (await h.getFile()).text(); } };
    await walk(await window.__dir(name), '');
    return out;
  };
});

// ---------- 1. switching projects in the middle of a folder save ----------
const two = await ev(async () => {
  const { store, S, sync } = __blot;
  const root = await navigator.storage.getDirectory();
  for (const n of ['pa', 'pb']) { try { await root.removeEntry(n, { recursive: true }); } catch {} }
  const a = S.p.id;
  const ch = S.p.nodes.manuscript.children[0];
  for (let i = 0; i < 12; i++) store.addNode(ch, 'doc', { title: 'Long ' + i, text: 'Words of project A, scene ' + i, quiet: true });
  store.touch();
  await sync.linkFolder(await window.__dir('pa'));
  const b = await store.createProject('Second book');
  return { a, b };
});
await wait(600);
const before = await ev(() => window.__files('pa'));
check('project A is saved in its folder', Object.values(before).filter(t => t.includes('Words of project A')).length === 12, Object.keys(before).length);
await ev(async ({ b }) => {
  const { store, S, sync } = __blot;
  // every scene changed here, and the folder is slow (as on Android)
  for (const n of Object.values(S.p.nodes)) if (n.type === 'doc') store.setText(n.id, (S.texts[n.id] || '') + ' And more.', 'tool');
  const g = FileSystemFileHandle.prototype.getFile;
  FileSystemFileHandle.prototype.getFile = async function () { await new Promise(r => setTimeout(r, 40)); return g.call(this); };
  const job = sync.syncNow(true);
  await new Promise(r => setTimeout(r, 350));
  await store.openProject(b);
  await job;
  await new Promise(r => setTimeout(r, 4000));
  FileSystemFileHandle.prototype.getFile = g;
}, two);
const after = await ev(() => window.__files('pa'));
const aScenes = Object.values(after).filter(t => t.includes('Words of project A'));
check('no scene of project A was emptied or lost by the switch', aScenes.length === 12, aScenes.length);
check('project B stays untouched', await ev(() => __blot.S.p.name === 'Second book' && !Object.values(__blot.S.texts).some(t => t.includes('project A'))));
await ev(async ({ a }) => { await __blot.store.openProject(a); }, two);
await wait(2500);
const back = await ev(() => window.__files('pa'));
check('opening project A again finishes saving it', Object.values(back).filter(t => t.includes('And more.')).length >= 12, Object.values(back).filter(t => t.includes('And more.')).length);
check('project A keeps its texts in Blot', await ev(() => Object.values(__blot.S.texts).filter(t => t.startsWith('Words of project A')).length) === 12);

// a backup started just before a switch still holds the scenes
const zipped = await ev(async ({ b }) => {
  const { store, sync } = __blot;
  const p = sync.buildZip(__blot.S.p);
  await store.openProject(b);
  const bytes = await p;
  const { texts } = await (async () => { await sync.restoreZip(new File([bytes], 'x.zip')); return { texts: Object.values(__blot.S.texts) }; })();
  return texts.filter(t => t.startsWith('Words of project A')).length;
}, two);
check('a backup made while switching projects is complete', zipped === 12, zipped);
await ev(async ({ a }) => { await __blot.store.openProject(a); }, two);
await wait(1500);

// ---------- 2. the manuscript view shows what arrived from elsewhere ----------
const id = await ev(() => {
  const { store, S } = __blot;
  const ch = S.p.nodes.manuscript.children[0];
  const id = S.p.nodes[ch].children[0];
  store.setText(id, 'First words.', 'tool');
  store.select(ch); S.ui.fview = 'read'; store.emit();
  return id;
});
await wait(400);
await page.click(`.ms-scene[data-scene="${id}"] .ms-text`);
await wait(300);
await ev(id => __blot.store.setText(id, 'Newer words from the other device.', 'sync'), id);
await wait(300);
check('the open scene in the manuscript view shows the newer text', (await page.locator('.ms-scene.on .cm-content').innerText()).includes('Newer words'), await page.locator('.ms-scene.on .cm-content').innerText());
await page.click('.ms-scene.on .cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Typed after.');
await wait(200);
check('typing there keeps the newer text', await ev(id => __blot.S.texts[id], id) === 'Newer words from the other device. Typed after.', await ev(id => __blot.S.texts[id], id));

// ---------- 3. the main editor after the same scene was edited in the right-hand side ----------
await ev(id => { const { store, S } = __blot; S.view = 'edit'; store.select(id); }, id);
await wait(300);
await ev(id => { const { store, S } = __blot; S.ui.fview = 'cork'; store.select(S.p.nodes[id].parent); S.view = 'side'; S.ui.side = id; store.emit(); }, id);
await wait(400);
await page.click('.side-pane .cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' From the side.');
await wait(200);
await ev(id => { const { store, S } = __blot; S.view = 'edit'; store.select(id); }, id);
await wait(400);
const main = await page.locator('.main-pane .cm-content').innerText();
check('the main editor shows what was typed on the side', main.includes('From the side.'), main);
await page.click('.main-pane .cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Main again.');
await wait(200);
check('and typing in it keeps both', (await ev(id => __blot.S.texts[id], id)).endsWith('From the side. Main again.'), await ev(id => __blot.S.texts[id], id));

// ---------- 4. undoing a split after typing in one half ----------
const s = await ev(() => {
  const { store, S } = __blot;
  const ch = S.p.nodes.manuscript.children[0];
  const id = store.addNode(ch, 'doc', { title: 'Split me', text: 'One.\nTwo.' });
  S.view = 'edit'; store.select(id);
  return id;
});
await wait(400);
await page.click('.main-pane .cm-content');
await page.keyboard.press('Control+Home');
await page.keyboard.press('End');
await page.keyboard.press('Control+Shift+Enter');
await wait(300);
await page.click('.main-pane .cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Three.');
await page.click('.toast button:has-text("Undo")');
await wait(300);
check('undoing the split adds no empty line', await ev(id => __blot.S.texts[id], s) === 'One.\nTwo. Three.', JSON.stringify(await ev(id => __blot.S.texts[id], s)));

check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
