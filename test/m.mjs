// scenes imported with Scrivener's style tags are cleaned once when the project opens
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
await page.waitForTimeout(2000); // let the first open's own check finish
const id = await ev(() => { const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0]; const id = S.p.nodes[ch].children[0];
  store.setText(id, '<$Scr_Ps::0>The pub was loud.<!$Scr_Ps::0>\n<$Scr_Ps::0>Trim listened, <$Scr_Cs::1>*very*<!$Scr_Cs::1> quietly.<!$Scr_Ps::0>', 'import');
  S.p.settings.scrivTagsCleaned = false; store.touch('light'); store.flush?.(); return id; });
await page.waitForTimeout(1500);
await page.reload();
const sawToast = await page.waitForSelector('.toast:has-text("Removed Scrivener")', { timeout: 15000 }).then(() => true, () => false);
await page.waitForTimeout(500);
const t = await ev(id => __blot.S.texts[id], id);
check('style tags are removed when the project opens', t === 'The pub was loud.\nTrim listened, *very* quietly.', JSON.stringify(t));
check('and Blot says so', sawToast);
const snaps = await ev(id => new Promise(res => { const r = indexedDB.open('blot'); r.onsuccess = () => { const q = r.result.transaction('snaps').objectStore('snaps').getAll(); q.onsuccess = () => res(q.result.filter(s => s.nid === id).map(s => s.reason || s.label || '')); }; }), id);
check('the old text is kept in History', snaps.some(s => /Scrivener style tags/.test(s)), JSON.stringify(snaps));
await page.reload();
await page.waitForSelector('.cm-content', { timeout: 15000 });
await page.waitForTimeout(1500);
check('it only runs once', !(await page.locator('.toast').allInnerTexts()).some(x => x.includes('Removed Scrivener')));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
