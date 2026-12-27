// Backups: old zips are pruned per project and by date (renames and similar names are safe), the keep counts
// follow Settings, and a backup carries pen marks and the versions you kept, which a restore brings back.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const mkFiles = async (dirName, names) => ev(async ({ dirName, names }) => {
  const root = await navigator.storage.getDirectory();
  let d = root;
  for (const part of dirName.split('/')) d = await d.getDirectoryHandle(part, { create: true });
  for (const n of names) { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write('x'); await w.close(); }
}, { dirName, names });
const list = async dirName => ev(async dirName => {
  let d = await navigator.storage.getDirectory();
  for (const part of dirName.split('/')) d = await d.getDirectoryHandle(part);
  const out = []; for await (const k of d.keys()) out.push(k); return out.sort();
}, dirName);

// ---------- daily backups in the project folder survive a rename ----------
await ev(async () => {
  const root = await navigator.storage.getDirectory();
  for (const n of ['proj', 'bak']) { try { await root.removeEntry(n, { recursive: true }); } catch {} }
  await __blot.sync.linkFolder(await root.getDirectoryHandle('proj', { create: true }));
});
const old = Array.from({ length: 14 }, (_, i) => `Untitled novel 2026-10-${String(i + 1).padStart(2, '0')}.zip`);
await mkFiles('proj/_blot/backups', [...old, 'my notes.txt']);
await ev(async () => {
  const { S, store, sync } = __blot;
  store.renameProject('Soul Shattering');
  S.p.local.sync.backup = '2000-01-01';
  store.setText(S.p.nodes[S.p.nodes.manuscript.children[0]].children[0], 'New words today.');
  await sync.syncNow(false);
});
let names = await list('proj/_blot/backups');
const today = await ev(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
check('after a rename, today’s daily backup is kept', names.includes(`Soul Shattering ${today}.zip`), names.join(' | '));
check('the oldest dated backup is the one removed, and 14 stay', !names.includes(old[0]) && names.filter(n => n.endsWith('.zip')).length === 14, names.join(' | '));
check('files that are not backups are left alone', names.includes('my notes.txt'));

// ---------- the backup folder: only this project's own zips are pruned ----------
await mkFiles('bak', [
  ...Array.from({ length: 5 }, (_, i) => `Soul Shattering (restored) 2026-11-1${i} 0900.zip`),
  'Untitled novel 2026-10-01 0800.zip', // written before Blot kept a list of this project's backups
  'Another book 2026-11-01 0800.zip',
]);
await ev(async () => { const root = await navigator.storage.getDirectory(); __blot.S.p.local.bakFiles = undefined; await __blot.sync.setBackupFolder(await root.getDirectoryHandle('bak')); });
// backups one minute apart: 3 under the starter name, then 35 after renaming the project
await ev(async () => {
  const { S, store, sync } = __blot;
  const real = Date;
  let t = new real(2026, 10, 18, 9, 0).getTime();
  const run = async n => {
    for (let i = 0; i < n; i++) {
      globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
      S.p.mod = t;
      try { await sync.backupNow(false); } finally { globalThis.Date = real; }
      t += 60000;
    }
  };
  store.renameProject('Untitled novel');
  await run(3);
  store.renameProject('Soul Shattering');
  await run(35);
});
names = await list('bak');
check('a project called “Soul Shattering (restored)” keeps all its backups', names.filter(n => n.includes('(restored)')).length === 5, names.join(' | '));
check('another project’s backup is never touched', names.includes('Another book 2026-11-01 0800.zip'));
check('this project keeps its newest 30; its oldest, including those from before the rename, go first',
  names.filter(n => n.startsWith('Soul Shattering 2026')).length === 30 && !names.some(n => n.startsWith('Untitled novel')) && !names.includes('Untitled novel 2026-10-01 0800.zip'), names.join(' | '));

// ---------- the keep count follows Settings ----------
await ev(async () => { __blot.store.setPref('bakKeep', 10); await __blot.sync.backupNow(false); });
await ev(async () => { const s = __blot.sync; await Promise.all([s.backupNow(false), s.backupNow(false), s.backupNow(false)]); });
names = await list('bak');
check('Settings: keep 10 backups, even with backups started at the same moment', names.filter(n => n.startsWith('Soul Shattering 2026')).length === 10, String(names.length));
await page.click('.b-tools button[title="Settings"]');
await page.click('.dialog .seg button:has-text("Files and backups")');
await wait(200);
const opts = await page.locator('.dialog select').evaluateAll(ss => ss.map(s => s.value));
check('Settings shows both keep counts', opts.includes('10') && opts.includes('14'), JSON.stringify(opts));
await page.keyboard.press('Escape'); await wait(150);

// ---------- pen marks and kept versions travel in a backup ----------
const sid = await ev(() => { const { S, store } = __blot; const id = S.p.nodes[S.p.nodes.manuscript.children[0]].children[0]; store.setText(id, 'A line with ink on it.\n\nAnd a second paragraph.', 'import'); store.select(id); return id; });
await wait(300);
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p');
const pb = await page.locator('.mk-p >> nth=0').boundingBox();
await page.mouse.move(pb.x + 80, pb.y + 20); await page.mouse.down(); await page.mouse.move(pb.x + 220, pb.y + 24, { steps: 6 }); await page.mouse.up();
await wait(900);
await page.click('.top .seg button[title="Write"]'); await wait(200);
await ev(async id => { await __blot.store.addSnap(id, 'The version I saved myself.', 'Saved by you'); await __blot.store.addSnap(id, 'An automatic one.', 'Automatic'); }, sid);
const got = await ev(async () => {
  const blob = await __blot.sync.backupBlob();
  const name = await __blot.sync.restoreZip(new File([blob], 'b.zip'));
  const pid = __blot.S.p.id;
  const all = (store, idx) => new Promise(res => { const rq = indexedDB.open('blot'); rq.onsuccess = () => { const g = rq.result.transaction(store).objectStore(store).index(idx).getAll(pid); g.onsuccess = () => res(g.result); }; });
  const ink = await all('ink', 'pid'), snaps = await all('snaps', 'pid');
  return { name, ink: ink.length, strokes: ink[0]?.paras?.length || 0, reasons: snaps.map(s => s.reason) };
});
check('a restored backup has its pen marks', got.ink === 1 && got.strokes > 0, JSON.stringify(got));
check('a restored backup has the versions you saved, not the automatic ones', got.reasons.includes('Saved by you') && !got.reasons.includes('Automatic'), JSON.stringify(got.reasons));
await page.click('.top .seg button[title^="Markup: handwrite"]').catch(() => {});
await wait(500);
check('the restored pen marks show in Markup', await page.locator('.mk-page .mk-ink path').count() > 0);

console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(failCount() || errs.length ? 1 : 0);
