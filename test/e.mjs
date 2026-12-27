import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { delete window.showSaveFilePicker; });
await ev(() => {
  const { store, S } = __blot;
  const ch1 = S.p.nodes.manuscript.children[0], s1 = S.p.nodes[ch1].children[0];
  store.setText(s1, 'Mira reached the Gate at dusk. The gate keeper would trim the lamps.\n\nTrim laughed. “Mira, look.”', 'import');
  const s2 = store.addNode(ch1, 'doc', { title: 'Inside', text: 'Inside, Mira waited. Mira’s hands shook.' });
  const ch2 = store.addNode('manuscript', 'folder', { title: 'Chapter 2' });
  const s3 = store.addNode(ch2, 'doc', { title: 'Later', text: 'The Warden spoke of the Gate.' });
  window.__ids = { ch1, s1, s2, ch2, s3 };
  store.select(s1);
});
await wait(200);

// ---------- wiki ----------
await page.click('.b-tools button[title="Story wiki"]');
const make = async (name, kind, aka) => {
  await page.fill('.wiki-add input', name);
  if (kind) await page.selectOption('.wiki-add select', kind);
  await page.click('.wiki-add button[type=submit]');
  await wait(150);
  if (aka) { await page.fill('.w-aka input', aka); await page.locator('.w-aka input').press('Tab'); }
  await page.click('.w-page-bar button:has-text("All entries")');
};
await make('Mira', 'Character');
await make('Trim', 'Character');
await make('Gate', 'Place', 'the Threshold, Old Gate');
await wait(200);
const rows = await page.locator('.w-row').allTextContents();
console.log(rows.join('\n'));
check('wiki counts mentions (Mira 4, Gate 2, Trim 1: capital only)', rows.some(r => r.includes('Mira') && r.includes('4 mentions')) && rows.some(r => r.includes('Gate') && r.includes('2 mentions')) && rows.some(r => r.includes('Trim') && r.includes('1 mention,')), rows.join(' | '));
check('wiki shows chapter span', rows.find(r => r.includes('Gate')).includes('2 ch.'));
await page.click('.w-row:has-text("Mira")');
await wait(300);
const tab = await page.textContent('.w-side');
check('entry page lists scenes it appears in', tab.includes('Appears 4 times') && tab.includes('Scene 1') && tab.includes('Inside'), tab.slice(0, 200));
await page.click('.w-side .ap button:has-text("Inside")');
await wait(300);
check('jump to mention selects it', await ev(() => { const s = __blot.ed.api.sel(); return __blot.S.sel === __ids.s2 && __blot.ed.api.text().slice(s.from, s.to) === 'Mira'; }));
check('wiki names underlined in text', await page.locator('.cm-content .lens-wiki').count() === 2);
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'wiki'; __blot.store.emit(); });
await wait(150);
check('scene tab lists entries in this scene', (await page.textContent('.insp .i-body')).includes('In this scene') && (await page.textContent('.insp .i-body')).includes('2 mentions'));

// wiki entries are Markdown files with Obsidian aliases
const fm = await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('p2', { recursive: true }); } catch {}
  window.__dir = await root.getDirectoryHandle('p2', { create: true });
  await __blot.sync.linkFolder(window.__dir);
  const d = await (await (await window.__dir.getDirectoryHandle('Notes')).getDirectoryHandle('05 Wiki')).getDirectoryHandle('02 Place');
  return (await (await d.getFileHandle('01 Gate.md')).getFile()).text();
});
console.log(fm);
check('wiki entry saved as a file with kind and aliases', fm.includes('kind: "Place"') && fm.includes('aliases: ["the Threshold","Old Gate"]'));

// ---------- trash syncs ----------
await ev(() => __blot.store.trashNode(__ids.s3));
await ev(() => __blot.sync.syncNow(false)); await wait(300);
let tfile = await ev(async () => { try { const d = await (await window.__dir.getDirectoryHandle('_blot')).getDirectoryHandle('trash'); return (await (await d.getFileHandle(__ids.s3 + '.md')).getFile()).text(); } catch (e) { return 'ERR ' + e.message; } });
check('trashed scene text kept in folder', tfile.includes('The Warden spoke'), tfile);
const pid = await ev(() => __blot.S.p.id);
await ev(async () => { __blot.store.flush(); await __blot.store.deleteProject(__blot.S.p.id); });
await ev(() => __blot.sync.openFolderProject(window.__dir)); await wait(500);
check('second device gets the trashed text', await ev(() => __blot.S.texts[__ids.s3]) === 'The Warden spoke of the Gate.', String(await ev(() => __blot.S.texts[__ids.s3])));
await ev(() => __blot.store.restoreNode(__ids.s3));
await ev(() => __blot.sync.syncNow(false)); await wait(300);
check('restore removes the trash copy', await ev(async () => { const d = await (await window.__dir.getDirectoryHandle('_blot')).getDirectoryHandle('trash'); const ks = []; for await (const k of d.keys()) ks.push(k); return ks.length; }) === 0);

// ---------- outline ----------
await page.click('.b-tools button[title="Outline"]');
await page.click('.ol-foot button:has-text("Add arcs from a template")');
await page.click('.menu button:has-text("Three acts")');
await page.click('.dialog .seg button:has-text("Board")');
await wait(200);
check('template creates three act columns', await page.locator('.sb-col').count() === 3);
await page.click('.sb-col >> nth=1 >> button:has-text("+ Add a chapter")');
await page.keyboard.type('The gate opens.');
await wait(150);
check('a chapter planned on the board waits, not written yet', await page.locator('.sb-col >> nth=1 >> .sb-card.loose').count() === 1);
// drag Chapter 2 onto the second act's column
const card = await page.locator('.sb-card:has(.chip:has-text("Chapter 2")) header').boundingBox();
const col = await page.locator('.sb-col >> nth=1').boundingBox();
await page.mouse.move(card.x + 20, card.y + 10); await page.mouse.down();
await page.mouse.move(card.x + 30, card.y + 20, { steps: 3 });
await page.mouse.move(col.x + 60, col.y + col.height - 30, { steps: 8 });
await page.mouse.up(); await wait(250);
const order = await ev(() => { const p = __blot.S.p; let act = -1; return p.rows.map(r => { if (r.level === 1) act++; return r.level === 2 ? act + ':' + (r.link ? p.nodes[r.link].title : r.text) : null; }).filter(Boolean).join(', '); });
check('dragging a chapter card moves it to that act', order === '0:Chapter 1, 1:The gate opens., 1:Chapter 2', order);
check('story shape bar drawn', await page.locator('.shape div').count() === 2);
await page.screenshot({ path: 'test/outline.png' });
await page.click('.d-head button[title="Close"]');
check('binder shows acts', await page.locator('.row.act').count() === 3 && await page.locator('.row.ghost').count() === 1);

// ---------- manuscript view ----------
await page.click('.row:has-text("Chapter 1")');
await page.click('.top .seg button[title^="Manuscript"]');
await wait(200);
check('manuscript view shows both scenes', (await page.textContent('.ms')).includes('Mira reached the Gate') && (await page.textContent('.ms')).includes('Inside, Mira waited'));
await page.click('.ms-text p:has-text("Trim laughed")');
await wait(300);
check('tapping a paragraph edits that scene in place', await ev(() => (document.querySelector('.ms-slot .cm-activeLine')?.textContent || '').startsWith('Trim laughed')));
await ev(() => __blot.store.select(__ids.s1)); await wait(250);

// ---------- replace everywhere ----------
await page.keyboard.press('Control+p');
await page.click('.palette button:has-text("Find and replace everywhere")');
await page.fill('.dialog .field >> nth=0', 'Mira');
await page.fill('.dialog .field >> nth=1', 'Mirae');
await wait(150);
check('replace preview counts', (await page.textContent('.dialog .d-foot')).includes('4 matches in 2 scenes'), await page.textContent('.dialog .d-foot'));
await page.click('.dialog .d-foot .btn.primary');
await page.click('.dialog.small .btn.primary');
await wait(400);
const t1 = await ev(() => __blot.S.texts[__ids.s1] + '|' + __blot.S.texts[__ids.s2]);
check('replace all applied, wiki note untouched', t1.includes('Mirae reached') && t1.includes('Mirae’s hands') && !/Mira\b(?!e)/.test(t1), t1);
check('editor shows replaced text', (await ev(() => __blot.ed.api.text())).includes('Mirae reached'));
const sn = await ev(async () => (await __blot.store.listSnaps(__ids.s2)).map(s => s.reason));
check('each scene saved to History first', sn.includes('Before replace all'), JSON.stringify(sn));
await page.click('.d-head button[title="Close"]').catch(() => {});

// ---------- compare versions ----------
await page.click('.insp .seg button[title="Version history"]');
await page.click('.snap >> nth=0');
await page.click('.dialog .d-foot .chk');
await wait(200);
const diff = await ev(() => ({ ins: [...document.querySelectorAll('.diff ins')].map(x => x.textContent).join('|'), del: [...document.querySelectorAll('.diff del')].map(x => x.textContent).join('|') }));
check('compare shows words added and removed', diff.ins.includes('Mirae') && diff.del.includes('Mira'), JSON.stringify(diff));
await page.click('.dialog .d-foot button:has-text("Close")');

// ---------- epub ----------
await page.click('.b-tools button[title="Compile and export"]');
await page.selectOption('.dialog select:not([aria-label="Saved compile setups"]) >> nth=0', 'epub');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.d-foot .btn.primary')]);
await dl.saveAs('/tmp/out.epub');
await page.click('.d-head button[title="Close"]');
check('epub downloaded', fs.statSync('/tmp/out.epub').size > 800);

// ---------- backup folder ----------
const bk = await ev(async () => {
  const root = await navigator.storage.getDirectory();
  try { await root.removeEntry('bak', { recursive: true }); } catch {}
  const h = await root.getDirectoryHandle('bak', { create: true });
  await __blot.sync.setBackupFolder(h);
  const where = await __blot.sync.backupNow(true);
  const ks = []; for await (const k of h.keys()) ks.push(k);
  return { where, ks };
});
check('one-tap backup writes a dated zip to the backup folder', bk.where === 'bak' && bk.ks.length === 1 && /\d{4}-\d\d-\d\d \d{4}\.zip$/.test(bk.ks[0]), JSON.stringify(bk));
await page.click('.b-tools button[title="Settings"]');
await page.click('.dialog .seg button:has-text("Files and backups")');
await wait(300);
const ft = await page.textContent('.dialog .d-body');
check('settings show backup folder and storage status', ft.includes('Backup folder: bak') && ft.includes('Storage on this device'), ft.slice(0, 100));
await page.screenshot({ path: 'test/files.png' });

console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
