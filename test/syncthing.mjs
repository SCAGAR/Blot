// 2026.11.29: Syncthing helpers — conflict copies are merged (newer kept, other in History, copy removed), and
// changes made in the folder by another device show up within about 30 seconds while Blot is open.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1100, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);
const id = await ev(async () => {
  const { store, S, sync } = __blot;
  const d = Object.values(S.p.nodes).find(n => n.type === 'doc' && store.rootOf(n.id) === 'manuscript');
  store.setText(d.id, 'The version on this device.', 'tool');
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('proj', { recursive: true }); } catch {}
  await sync.linkFolder(await root.getDirectoryHandle('proj', { create: true }));
  return d.id;
});
await wait(600);
const path = await ev(id => __blot.S.p.local.sync.files[id]?.path, id);
check('the scene is saved in the folder', !!path, path);
// write a Syncthing conflict copy next to it (newer than the scene file)
const conflictPath = path.replace(/\.md$/, '.sync-conflict-20261225-143000-ABCDEFG.md');
await ev(async ([cp]) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('proj');
  const parts = cp.split('/'); let d = root;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
  await w.write('The version from the phone, written later.\n'); await w.close();
  await __blot.sync.syncNow(true);
}, [conflictPath]);
await wait(600);
check('the newer conflict copy becomes the scene', await ev(id => __blot.S.texts[id], id) === 'The version from the phone, written later.');
const snaps = await ev(async id => (await __blot.db.byIndex('snaps', 'doc', __blot.S.p.id + '/' + id)).map(s => s.text), id);
check('the other version is kept in History', snaps.includes('The version on this device.'), JSON.stringify(snaps));
check('the conflict copy is removed from the folder', await ev(async ([cp]) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('proj');
  const parts = cp.split('/'); let d = root;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  try { await d.getFileHandle(parts.at(-1)); return false; } catch { return true; }
}, [conflictPath]));
check('a message says what happened, with a way to see it', await page.locator('.toast:has-text("edited on two devices") button:has-text("Show")').count() === 1);
// another device changes the scene file; Blot notices on its own within about 30 seconds
await ev(async ([p]) => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('proj');
  const parts = p.split('/'); let d = root;
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  const fh = await d.getFileHandle(parts.at(-1));
  const raw = await (await fh.getFile()).text();
  const w = await fh.createWritable(); await w.write(raw.replace('The version from the phone, written later.', 'Changed on the PC while this was open.')); await w.close();
  // the other device's Blot leaves its note, as it does after every change
  const dev = await (await root.getDirectoryHandle('_blot')).getDirectoryHandle('devices', { create: true });
  const m = await (await dev.getFileHandle('other-pc.json', { create: true })).createWritable(); await m.write('{"at":1}'); await m.close();
}, [path]);
await wait(42000);
check('a change from another device shows up by itself while Blot is open', await ev(id => __blot.S.texts[id], id) === 'Changed on the PC while this was open.', await ev(id => __blot.S.texts[id], id));
// a quick look with nothing new opens only the device notes, not every scene
const opened = await ev(async () => {
  let n = 0; const g = FileSystemFileHandle.prototype.getFile;
  FileSystemFileHandle.prototype.getFile = function () { n++; return g.call(this); };
  __blot.S.sync.last = 0;
  await new Promise(r => setTimeout(r, 14000));
  FileSystemFileHandle.prototype.getFile = g;
  return n;
});
check('a check with nothing new opens only a file or two, not the whole book', opened <= 3, opened);
check('this device leaves its own note in the folder', await ev(async () => { const d = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('proj')).getDirectoryHandle('_blot')).getDirectoryHandle('devices'); let k = 0; for await (const _ of d.keys()) k++; return k >= 2; }));
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
