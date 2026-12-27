// 2026.11.27: a folder save that stops moving (a sync app holding files) ends with a message instead of "Saving…" forever.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
await page.waitForTimeout(400);
await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('proj', { recursive: true }); } catch {}
  await __blot.sync.linkFolder(await root.getDirectoryHandle('proj', { create: true }));
});
await page.waitForTimeout(500);
check('a normal save finishes', await ev(() => __blot.S.sync.state) === 'ok', await ev(() => __blot.S.sync.state));
// now every write hangs, as if another app held the files
await ev(() => {
  window.__stallMs = 2000;
  FileSystemFileHandle.prototype.createWritable = () => new Promise(() => {});
  const s = __blot.S;
  const id = Object.values(s.p.nodes).find(n => n.type === 'doc').id;
  __blot.store.setText(id, 'Changed while the folder is stuck.', 'tool');
  __blot.store.touch();
  __blot.sync.syncNow(false);
});
await page.waitForTimeout(800);
check('while it works the badge says Saving…', /Saving/.test(await page.locator('.sync').innerText()));
await page.waitForTimeout(4000);
const st = await ev(() => ({ state: __blot.S.sync.state, msg: __blot.S.sync.msg }));
check('a stalled save stops with a message instead of hanging', st.state === 'err' && /Make available offline/.test(st.msg), JSON.stringify(st));
check('the badge says there is a folder problem', /Folder problem/.test(await page.locator('.sync').innerText()));
await ev(() => __blot.sync.syncNow(true));
await page.waitForTimeout(300);
check('trying again while the old save is still stuck does not start a second one', await ev(() => __blot.S.sync.state) === 'err');
check('the text is safe in Blot', await ev(() => Object.values(__blot.S.texts).includes('Changed while the folder is stuck.')));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
