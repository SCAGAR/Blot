import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);

// seed: two chapters with text
await ev(() => {
  const { store, S } = __blot;
  const ch1 = S.p.nodes.manuscript.children[0];
  const s1 = S.p.nodes[ch1].children[0];
  store.setText(s1, 'The gate was *very* tall. She just stared.\n\nIt seemed to really hum quietly.', 'import');
  store.setMeta(s1, { title: 'The Gate', status: 'Draft 2', pov: 'Mira', synopsis: 'She reaches the gate.' });
  const s2 = store.addNode(ch1, 'doc', { title: 'Inside', text: 'Inside it was ==cold==%%#Pacing slow here%%. Nothing moved.' });
  const ch2 = store.addNode('manuscript', 'folder', { title: 'Chapter 2' });
  store.addNode(ch2, 'doc', { title: 'After: the "quiet"?', text: 'Later.\n\n> SYSTEM: Level up.\n\n***\n\nA new day.' });
  window.__ids = { ch1, s1, s2, ch2 };
});
await wait(200);

// ---------- folder sync against a real directory handle (browser private file system) ----------
const listing = () => ev(async () => {
  const out = [];
  async function walk(d, base) { for await (const [name, h] of d.entries()) { const p = base ? base + '/' + name : name; if (h.kind === 'directory') await walk(h, p); else out.push(p); } }
  await walk(window.__dir, '');
  return out.sort();
});
const readFile = path => ev(async path => {
  let d = window.__dir; const parts = path.split('/'); const name = parts.pop();
  for (const p of parts) d = await d.getDirectoryHandle(p);
  return (await (await d.getFileHandle(name)).getFile()).text();
}, path);
const writeFile = (path, content) => ev(async ({ path, content }) => {
  let d = window.__dir; const parts = path.split('/'); const name = parts.pop();
  for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
  const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(content); await w.close();
}, { path, content });

let r = await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('proj', { recursive: true }); } catch {}
  window.__dir = await root.getDirectoryHandle('proj', { create: true });
  const r = await __blot.sync.linkFolder(window.__dir);
  return { r, state: __blot.S.sync.state, msg: __blot.S.sync.msg };
});
check('link folder + first sync ok', r.r.ok && r.state === 'ok', JSON.stringify(r));
let files = await listing();
console.log(files.join('\n'));
check('scene files written with order prefixes', files.includes('Manuscript/01 Chapter 1/01 The Gate.md') && files.includes('Manuscript/01 Chapter 1/02 Inside.md'));
check('unsafe characters cleaned from file names', files.includes('Manuscript/02 Chapter 2/01 After the quiet.md'), files.filter(f => f.includes('After')).join());
check('project file + sessions + backup written', files.includes('_blot/project.json') && files.some(f => f.startsWith('_blot/backups/') && f.endsWith('.zip')));
let raw = await readFile('Manuscript/01 Chapter 1/01 The Gate.md');
console.log(raw);
check('front matter readable by Obsidian', raw.startsWith('---\nid: ') && raw.includes('title: "The Gate"') && raw.includes('status: "Draft 2"') && raw.includes('pov: "Mira"') && raw.includes('\n---\n\nThe gate was *very* tall.'));

// external edit (as Obsidian or the other device would make)
await wait(30);
await writeFile('Manuscript/01 Chapter 1/01 The Gate.md', raw.replace('very* tall.', 'very* tall and old.'));
await ev(() => __blot.sync.syncNow(false));
await wait(200);
check('external edit pulled in', (await ev(() => __blot.S.texts[__ids.s1])).includes('tall and old.'));
check('editor shows external edit', (await ev(() => __blot.ed.api.text())).includes('tall and old.'));

// conflict: both changed; the newer (local, changed after) should win and the disk copy lands in History
raw = await readFile('Manuscript/01 Chapter 1/02 Inside.md');
await writeFile('Manuscript/01 Chapter 1/02 Inside.md', raw.replace('Nothing moved.', 'Nothing moved at all, on disk.'));
await wait(30);
await ev(() => __blot.store.setText(__ids.s2, __blot.S.texts[__ids.s2] + ' Local addition.', 'import'));
await ev(() => __blot.sync.syncNow(false));
await wait(300);
let c = await ev(async () => ({ text: __blot.S.texts[__ids.s2], snaps: (await __blot.store.listSnaps(__ids.s2)).map(s => s.reason + '|' + s.text.slice(-30)) }));
check('conflict: newer local text kept', c.text.endsWith('Local addition.'), JSON.stringify(c));
check('conflict: other version saved to History', c.snaps.some(s => s.startsWith('Conflict') && s.includes('on disk.')), JSON.stringify(c.snaps));
check('conflict: file now has the kept text', (await readFile('Manuscript/01 Chapter 1/02 Inside.md')).includes('Local addition.'));

// reorder + rename → files follow, nothing left behind
await ev(() => { __blot.store.moveNode(__ids.s2, __ids.ch1, 0); __blot.store.setMeta(__ids.s1, { title: 'Gate' }); });
await ev(() => __blot.sync.syncNow(false));
await wait(200);
files = await listing();
check('reorder/rename mirrored on disk', files.includes('Manuscript/01 Chapter 1/01 Inside.md') && files.includes('Manuscript/01 Chapter 1/02 Gate.md') && !files.some(f => f.includes('The Gate')), files.filter(f => f.startsWith('Manuscript/01')).join());

// a new file dropped in from outside, no front matter
await writeFile('Manuscript/02 Chapter 2/Loose idea.md', 'Written in Obsidian.\n');
await ev(() => __blot.sync.syncNow(false));
await wait(200);
c = await ev(() => { const p = __blot.S.p; return p.nodes[__ids.ch2].children.map(x => p.nodes[x].title + '=' + __blot.S.texts[x]); });
check('outside file becomes a scene', c.some(x => x.startsWith('Loose idea=Written in Obsidian.')), JSON.stringify(c));
files = await listing();
check('outside file renamed into order', files.includes('Manuscript/02 Chapter 2/02 Loose idea.md') && !files.includes('Manuscript/02 Chapter 2/Loose idea.md'), files.filter(f => f.includes('Loose')).join());

// vanished file is rewritten, never treated as a delete
await ev(async () => { const d = await (await window.__dir.getDirectoryHandle('Manuscript')).getDirectoryHandle('01 Chapter 1'); await d.removeEntry('02 Gate.md'); });
await ev(() => __blot.sync.syncNow(false));
await wait(200);
files = await listing();
check('vanished file restored from app copy', files.includes('Manuscript/01 Chapter 1/02 Gate.md') && !!(await ev(() => __blot.S.p.nodes[__ids.s1])));

// trash removes the file
const loose = await ev(() => Object.values(__blot.S.p.nodes).find(n => n.title === 'Loose idea').id);
await ev(id => __blot.store.trashNode(id), loose);
await ev(() => __blot.sync.syncNow(false));
await wait(200);
files = await listing();
check('trashed scene leaves the folder', !files.some(f => f.includes('Loose idea')));

// typing → quick save reaches the file
await page.click(`.row:has-text("Gate")`);
await page.click('.cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Typed now.');
// the file is written a moment after typing stops (later if a sync of the folder is still running)
let typedAt = 0;
for (let t = 0; t < 7000 && !typedAt; t += 250) { await wait(250); if ((await readFile('Manuscript/01 Chapter 1/02 Gate.md')).includes('Typed now.')) typedAt = t + 250; }
check('typing is saved to the file within seconds', typedAt > 0, 'not after 7s');

// progress-only change writes just the project file
const stampBefore = JSON.parse(await readFile('_blot/project.json')).stamp;
await ev(() => { __blot.S.p.scratch = 'remember the gate'; __blot.store.touch('light'); });
await wait(6800);
const mfNow = JSON.parse(await readFile('_blot/project.json'));
check('scratchpad change reaches the project file', mfNow.scratch === 'remember the gate' && mfNow.stamp !== stampBefore, mfNow.scratch);

// "second device": forget the project locally, then open it from the folder
const before = await ev(() => { const p = __blot.S.p; const dump = id => { const n = p.nodes[id]; return n.type === 'doc' ? `${n.title}[${n.status}|${n.pov}]=${__blot.S.texts[id]}` : `${n.title}(${n.children.map(dump).join(';')})`; }; return dump('manuscript') + dump('notes'); });
await ev(async () => { __blot.store.flush(); const id = __blot.S.p.id; await __blot.store.deleteProject(id); });
await wait(200);
const ok = await ev(() => __blot.sync.openFolderProject(window.__dir));
await wait(400);
const after = await ev(() => { const p = __blot.S.p; const dump = id => { const n = p.nodes[id]; return n.type === 'doc' ? `${n.title}[${n.status}|${n.pov}]=${__blot.S.texts[id]}` : `${n.title}(${n.children.map(dump).join(';')})`; }; return dump('manuscript') + dump('notes'); });
check('project rebuilt from folder is identical', ok && before === after, '\n' + before + '\n' + after);
check('trash carried over in project file', await ev(() => __blot.S.p.nodes.trash.children.length) === 1);

// backup zip → restore as a copy
const restored = await ev(async () => { const blob = await __blot.sync.backupBlob(); const name = await __blot.sync.restoreZip(new File([blob], 'b.zip')); const p = __blot.S.p; return { name, n: Object.keys(p.nodes).length, has: Object.values(__blot.S.texts).some(t => t.includes('Typed now.')), linked: __blot.S.sync.linked }; });
check('backup restores as a separate copy', restored.name.endsWith('(restored)') && restored.has && !restored.linked, JSON.stringify(restored));

// ---------- import ----------
fs.mkdirSync('/tmp/imp', { recursive: true });
fs.writeFileSync('/tmp/imp/ch001-s01-the-gate.md', '---\ntags: x\n---\nFirst scene text.');
fs.writeFileSync('/tmp/imp/ch001-s02-inside.md', 'Second scene.');
fs.writeFileSync('/tmp/imp/ch002-s01-next-day.md', 'Third.');
fs.writeFileSync('/tmp/imp/whole.md', '# One\n\nAlpha.\n\n## Part b\n\nBeta.\n\n# Two\n\nGamma.');
await ev(async () => { await __blot.store.openProject(await __blot.store.createProject('Import test', false)); });
await wait(200);
await page.click('.b-tools button[title="Settings"]');
await page.click('.dialog .seg button:has-text("Files and backups")');
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.dialog button:has-text("Import files")')]);
await chooser.setFiles(['/tmp/imp/ch001-s01-the-gate.md', '/tmp/imp/ch001-s02-inside.md', '/tmp/imp/ch002-s01-next-day.md', '/tmp/imp/whole.md']);
await wait(400);
c = await ev(() => { const p = __blot.S.p; return p.nodes.manuscript.children.map(x => p.nodes[x].title + ':' + (p.nodes[x].children || []).map(y => p.nodes[y].title + '=' + __blot.S.texts[y]).join('|')); });
console.log(c.join('\n'));
check('import sorts chNNN-sNN names into chapters', c[0] === 'Chapter 1:The gate=First scene text.|Inside=Second scene.' && c[1] === 'Chapter 2:Next day=Third.', JSON.stringify(c));
check('import splits one long file at headings', c[2].startsWith('One:') && c[2].includes('Part b=Beta.') && c[3] === 'Two:Two=Gamma.', JSON.stringify(c.slice(2)));

console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
