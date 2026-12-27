// 2026.11.25: backup age in the status bar with a reminder, clean statuses/labels, saved compile setups.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(500);

// ---------- backup age ----------
const bakTxt = () => page.locator('.status .st.bak').innerText();
check('the status bar says when there is no backup', /Not backed up/.test(await bakTxt()), await bakTxt());
check('…in the warning colour', await page.locator('.status .st.bak.stale').count() === 1);
await ev(() => { __blot.S.p.local.bakAt = Date.now() - 3 * 3600000; __blot.store.touch(false); });
await wait(300);
check('after a backup it shows how long ago', /Backed up 3 h ago/.test(await bakTxt()), await bakTxt());
check('…not in the warning colour', await page.locator('.status .st.bak.stale').count() === 0);
await ev(() => { const p = __blot.S.p; p.local.bakAt = Date.now() - 5 * 86400000; p.mod = Date.now(); __blot.store.touch(false); });
await wait(300);
check('an old backup with changes since turns amber', /5 days ago/.test(await bakTxt()) && await page.locator('.status .st.bak.stale').count() === 1, await bakTxt());

// ---------- clean lists ----------
const r = await ev(() => {
  const { S, store } = __blot, p = S.p;
  const ids = Object.values(p.nodes).filter(n => n.type === 'doc').map(n => n.id).slice(0, 1);
  const mk = (st, lb) => store.addNode(ids[0] ? p.nodes[ids[0]].parent : 'manuscript', 'doc', { title: st + '/' + lb, text: 'x', meta: { status: st, label: lb } });
  const a = mk('Draft 2', 'Fight'), b = mk('In Progress', 'Edited'), c = mk('Polished', '1 Pass Edited'), d = mk('First draft', 'Bones'), e = mk('Revised Draft', 'Lore'), f = mk('Weird one', 'Training');
  p.settings.statuses = ['To do', 'First draft', 'Draft 2', 'Needs revision', 'Polished', 'Posted', 'Revised Draft', 'In Progress'].map(name => ({ name, color: '#123456' }));
  p.settings.labels = ['Plot turn', 'Fight', 'Training', 'Downtime', 'Lore', 'Edited', '1 Pass Edited', 'Bones'].map(name => ({ name, color: '#654321' }));
  p.settings.launch.status = 'Polished';
  const before = store.cleanLists(p);
  const g = id => p.nodes[id].status + '|' + p.nodes[id].label;
  const out = { a: g(a), b: g(b), c: g(c), d: g(d), e: g(e), f: g(f), st: p.settings.statuses.map(x => x.name), lb: p.settings.labels.map(x => x.name), launch: p.settings.launch.status };
  store.uncleanLists(p, before);
  out.back = g(b) + '/' + p.settings.statuses.length;
  return out;
});
check('Draft 2 becomes Revised, label kept', r.a === 'Revised|Fight', r.a);
check('a label that was a status (Edited) becomes the status', r.b === 'Edited|', r.b);
check('a further-along status is not pulled back by an old label', r.c === 'Final|', r.c);
check('Bones means Outlined, but a scene already in First draft stays there', r.d === 'First draft|', r.d);
check('Revised Draft joins Revised', r.e === 'Revised|Lore', r.e);
check('a status the lists do not know is kept at the end', r.f === 'Weird one|Training' && r.st.at(-1) === 'Weird one', JSON.stringify(r.st));
check('statuses run in order with no overlap', r.st.slice(0, 8).join() === 'To do,Outlined,First draft,Needs revision,Revised,Edited,Final,Posted', r.st.join());
check('labels have no statuses in them', !r.lb.some(x => /edit|bones|draft/i.test(x)), r.lb.join());
check('the launch goal follows (Polished → Final)', r.launch === 'Final');
check('Undo puts the old lists and values back', r.back === 'In Progress|Edited/8', r.back);
check('a new project starts on the clean lists', await ev(() => __blot.S.p.listsClean === true));

// ---------- saved compile setups ----------
await ev(() => __blot.store.openDialog?.('compile'));
await wait(300);
if (!(await page.locator('.presets').count())) { await page.keyboard.press('Control+Shift+E'); await wait(300); }
check('the compile dialog has saved setups', await page.locator('.presets').count() === 1);
await ev(() => { const o = __blot.S.p.settings.compile; o.format = 'html'; o.sep = '~'; __blot.store.touch(); });
await wait(150);
await page.click('.presets button:has-text("Save as")');
await page.locator('input[placeholder="Name"]').fill('Royal Road');
await page.keyboard.press('Enter');
await wait(250);
check('a setup can be saved by name', await ev(() => __blot.S.p.settings.presets?.[0]?.name) === 'Royal Road');
await ev(() => { const o = __blot.S.p.settings.compile; o.format = 'docx'; o.sep = '#'; __blot.store.touch(); });
await wait(150);
await page.selectOption('.presets select', 'Royal Road');
await wait(200);
check('picking it fills the options back in', await ev(() => { const o = __blot.S.p.settings.compile; return o.format + o.sep; }) === 'html~');

check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
