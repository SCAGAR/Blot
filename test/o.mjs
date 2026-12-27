// folder sync keeps going when another app is changing files (InvalidStateError and friends)
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(async () => {
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0]; const id = S.p.nodes[ch].children[0];
  store.setText(id, 'Mira opened the gate.', 'import');
  store.addNode(ch, 'doc', { title: 'Second', text: 'Kael waited at the ford.' });
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('busyproj', { recursive: true }); } catch {}
  window.__dir = await root.getDirectoryHandle('busyproj', { create: true });
  await __blot.sync.linkFolder(window.__dir);
});
await wait(500);
check('folder links', await ev(() => __blot.S.sync.state) === 'ok');
// 1. a short-lived problem: the first two reads of every file fail, as when a sync app is mid-write
await ev(() => {
  const real = FileSystemFileHandle.prototype.getFile;
  const fails = new Map();
  window.__flaky = true;
  FileSystemFileHandle.prototype.getFile = function () {
    if (window.__flaky && this.name.endsWith('.md')) { const n = fails.get(this.name) || 0; if (n < 2) { fails.set(this.name, n + 1); return Promise.reject(new DOMException('An operation that depends on state cached in an interface object was made but the state had changed since it was read from disk.', 'InvalidStateError')); } }
    return real.call(this);
  };
  window.__realGetFile = real;
});
let r = await ev(async () => { await __blot.sync.syncNow(true); return { state: __blot.S.sync.state, msg: __blot.S.sync.msg }; });
check('a brief clash is retried and the save succeeds', r.state === 'ok' && !r.msg, JSON.stringify(r));
// 2. one file stays stuck: everything else still saves, and the stuck file is not overwritten
await ev(() => {
  window.__flaky = false;
  const real = window.__realGetFile;
  FileSystemFileHandle.prototype.getFile = function () {
    if (this.name.endsWith('Second.md')) return Promise.reject(new DOMException('An operation that depends on state cached in an interface object was made but the state had changed since it was read from disk.', 'InvalidStateError'));
    return real.call(this);
  };
  const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0];
  const [a, b] = S.p.nodes[ch].children;
  store.setText(a, 'Mira opened the gate. It creaked.');
  store.setText(b, 'Kael waited at the ford. Local edit.');
});
r = await ev(async () => { await __blot.sync.syncNow(true); return { state: __blot.S.sync.state, msg: __blot.S.sync.msg }; });
check('one stuck file does not stop the rest', r.state === 'ok' && /busy in another app/.test(r.msg), JSON.stringify(r));
const disk = await ev(async () => {
  const d = await (await window.__dir.getDirectoryHandle('Manuscript')).getDirectoryHandle('01 Chapter 1');
  const out = {};
  for await (const [name, h] of d.entries()) out[name] = await (await window.__realGetFile.call(h)).text();
  return out;
});
const first = Object.entries(disk).find(([k]) => k.includes('Scene'))?.[1] || '', second = Object.entries(disk).find(([k]) => k.includes('Second'))?.[1] || '';
check('the other scene was saved', first.includes('It creaked.'), first);
check('the stuck file was left alone', second.includes('Kael waited at the ford.') && !second.includes('Local edit'), second);
// 3. it clears and catches up
await ev(() => { FileSystemFileHandle.prototype.getFile = window.__realGetFile; });
r = await ev(async () => { await __blot.sync.syncNow(true); return { state: __blot.S.sync.state, msg: __blot.S.sync.msg }; });
const second2 = await ev(async () => { const d = await (await window.__dir.getDirectoryHandle('Manuscript')).getDirectoryHandle('01 Chapter 1'); for await (const [name, h] of d.entries()) if (name.includes('Second')) return (await h.getFile()).text(); });
check('once the other app lets go, the save catches up', r.state === 'ok' && !r.msg && second2.includes('Local edit'), JSON.stringify(r) + ' ' + second2);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
