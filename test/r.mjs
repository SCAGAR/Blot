// wiki pictures live outside the project file: moved there from old projects, synced as their own file, kept in backups
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const pic = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
// an old-style project: the picture sits inside the node
const id = await ev(async pic => {
  const { store, S } = __blot;
  const id = store.addNode('notes', 'doc', { title: 'Kael', meta: { kind: 'Character' } });
  S.p.nodes[id].image = pic; store.touch(); store.flush();
  await new Promise(r => setTimeout(r, 1200));
  return id;
}, pic);
await page.reload(); await page.waitForSelector('.cm-content'); await wait(800);
const after = await ev(id => ({ token: __blot.S.p.nodes[id].image, pic: __blot.S.images[id]?.d?.length }), id);
check('old pictures move out of the project file on open', after.token.startsWith('v') && after.pic === pic.length, JSON.stringify(after));
// the project folder gets images.json; project.json stays small
const disk = await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('picproj', { recursive: true }); } catch {}
  const dir = await root.getDirectoryHandle('picproj', { create: true });
  await __blot.sync.linkFolder(dir);
  const b = await dir.getDirectoryHandle('_blot');
  const pj = await (await (await b.getFileHandle('project.json')).getFile()).text();
  const ij = await (await (await b.getFileHandle('images.json')).getFile()).text();
  return { pj: pj.length, pjHasPic: pj.includes('base64'), ij: ij.includes('base64') };
});
check('the folder keeps pictures in their own file', !disk.pjHasPic && disk.ij, JSON.stringify(disk));
// a picture changed on another device arrives through the folder
await ev(async ({ id, pic }) => {
  const root = await navigator.storage.getDirectory(), b = await (await root.getDirectoryHandle('picproj')).getDirectoryHandle('_blot');
  const w = await (await b.getFileHandle('images.json')).createWritable(); await w.write(JSON.stringify({ [id]: { v: Date.now() + 5000, d: pic.replace('AAAA', 'BBBB') } })); await w.close();
  await __blot.sync.syncNow(true);
}, { id, pic });
check('a newer picture from the folder is taken in', (await ev(id => __blot.S.images[id].d, id)).includes('BBBB'));
// backups carry the pictures and a restore brings them back
const restored = await ev(async id => {
  const blob = await __blot.sync.backupBlob();
  const file = new File([blob], 'b.zip');
  const name = await __blot.sync.restoreZip(file);
  const e = Object.values(__blot.S.p.nodes).find(n => n.title === 'Kael');
  return { name, has: (__blot.S.images[e.id]?.d || '').includes('BBBB') };
}, id);
check('a backup brings the pictures back', restored.has, JSON.stringify(restored));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
