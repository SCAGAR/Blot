// A long book on a slow device: typing in Editing mode and the automatic backup must not stall the page.
// 200 scenes, about 200,000 words, 40 wiki pages, with the CPU slowed 4x to stand in for a tablet.
import { open, check, failCount } from './lib.mjs';
const { browser, ctx, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => {
  const { S, store } = __blot;
  const V = 'the of and to a in was he she it that his her with as for on at by from Aethur Trim kinetic core red light stone sword wind ran looked said turned slowly quickly toward away against beneath above'.split(' ');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const para = n => { const w = []; for (let i = 0; i < n; i++) w.push(V[Math.floor(rnd() * V.length)]); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join(' ') + '.'; };
  const first = S.p.nodes.manuscript.children[0];
  for (let c = 0; c < 40; c++) {
    const ch = c === 0 ? first : store.addNode('manuscript', 'folder', { title: String(c + 1), quiet: true });
    for (let s = 0; s < 5; s++) {
      const ps = []; for (let k = 0; k < 14; k++) ps.push(para(70));
      if (c === 0 && s === 0) store.setText(S.p.nodes[ch].children[0], ps.join('\n\n'), 'import');
      else store.addNode(ch, 'doc', { title: 'Scene ' + (s + 1), text: ps.join('\n\n'), quiet: true });
    }
  }
  for (let i = 0; i < 40; i++) { const id = store.addNode('notes', 'doc', { title: 'Name' + i, quiet: true }); S.p.nodes[id].kind = 'Character'; }
  for (const id of Object.keys(S.p.nodes)) if (S.p.nodes[id].type === 'folder') S.p.local.open[id] = true;
  store.touch();
});
await wait(1500);
check('the test book is long', await ev(() => __blot.store.wcOf('manuscript')) > 190000);
await ev(() => { const { S } = __blot; const ch = S.p.nodes.manuscript.children[20]; __blot.store.select(S.p.nodes[ch].children[2]); });
await wait(800);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const watch = () => ev(() => { window.__lt = []; window.__po?.disconnect(); window.__po = new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }); window.__po.observe({ type: 'longtask' }); });
const stalls = () => ev(() => window.__lt.slice());
async function typing() {
  await page.click('.cm-content'); await page.keyboard.press('Control+End'); await wait(300);
  await watch();
  for (let i = 0; i < 40; i++) { await page.keyboard.type('x'); await wait(60); }
  await wait(800);
  return stalls();
}
// Editing mode, after weeks of editing: the pass has reached partway into every scene
await ev(() => { const { S, store } = __blot; store.setMode('edit'); for (const id of store.docsUnder('manuscript')) S.p.pass.scenes[id] = { pos: Math.floor((S.texts[id] || '').length * 0.6), done: false }; });
await wait(500);
// (before the fix this stalled the page 17 to 21 times, 1.1 to 1.4 seconds in all, over these 40 key presses;
// a busy test machine adds the odd 50-80 ms stall even in Writing mode, so the limit allows a few)
const sum = a => Math.round(a.reduce((x, y) => x + y, 0));
let lt = await typing();
check('typing in Editing mode on a long book: under 400 ms of stalls over 40 key presses', sum(lt) < 400, JSON.stringify(lt.map(Math.round)));
await ev(() => { __blot.store.setMode('write'); __blot.S.ui.summary = null; __blot.store.emit(); }); await wait(300);
const wl = await typing();
console.log(`(Writing mode: ${wl.length} stalls, ${sum(wl)} ms; Editing mode: ${lt.length} stalls, ${sum(lt)} ms)`);
// the automatic backup: zipped in a background worker
await ev(async () => {
  const W = window.Worker; window.__workers = 0;
  window.Worker = class extends W { constructor(...a) { super(...a); window.__workers++; } };
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('bakp', { recursive: true }); } catch {}
  await __blot.sync.setBackupFolder(await root.getDirectoryHandle('bakp', { create: true }));
});
await watch();
const t = await ev(async () => { const t0 = performance.now(); await __blot.sync.backupNow(false); return performance.now() - t0; });
lt = await stalls();
const made = await ev(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('bakp'); const out = []; for await (const [k, h] of d.entries()) out.push((await h.getFile()).size); return out; });
check('a backup of the long book is written', made.length === 1 && made[0] > 100000, JSON.stringify(made));
check('the zip is made in a background worker', await ev(() => window.__workers) === 1);
// (before the fix the zip froze the page for 280 to 370 ms in one go)
check('making the backup never stalls the page for more than 150 ms', !lt.some(d => d > 150), `took ${Math.round(t)} ms; stalls ${JSON.stringify(lt.map(Math.round))}`);
console.log(`(backup took ${Math.round(t)} ms in all; longest stall ${Math.round(Math.max(0, ...lt))} ms)`);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(failCount() || errs.length ? 1 : 0);
