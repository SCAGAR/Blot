// 2026.11.25: chapters dragged in the outline under an arc or sub-arc that is a binder folder go into that folder;
// an empty sub-arc folder shows under its arc, not at the end.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);
const ids = await ev(() => {
  const { store, S } = __blot, p = S.p;
  for (const c of [...p.nodes.manuscript.children]) store.trashNode(c);
  const A = store.addNode('manuscript', 'folder', { title: 'Big arc', meta: { tier: 'arc' } });
  const c1 = store.addNode(A, 'folder', { title: 'One' }); store.addNode(c1, 'doc', { title: 's', text: 'a b c' });
  const c2 = store.addNode(A, 'folder', { title: 'Two' }); store.addNode(c2, 'doc', { title: 's', text: 'a b' });
  const B = store.addNode(A, 'folder', { title: 'Sub arc', meta: { tier: 'subarc' } });
  const c3 = store.addNode('manuscript', 'folder', { title: 'Three' }); store.addNode(c3, 'doc', { title: 's', text: 'a' });
  p.followOutline = true; store.touch();
  return { A, B, c1, c2, c3 };
});
await wait(300);
const rowsNow = () => ev(() => __blot.S.p.rows.map(r => r.level + (r.tier === 'sub' ? 's' : '') + ':' + (r.folder ? __blot.S.p.nodes[r.folder].title : r.link ? __blot.S.p.nodes[r.link].title : r.text)));
let rows = await rowsNow();
check('an empty sub-arc sits under its arc, after its chapters (not at the end)', rows.join() === '1:Big arc,2:One,2:Two,1s:Sub arc,2:Three', rows.join());
// drag Three into the sub-arc (as the outline does: move the row just after the sub-arc row)
await ev(({ B, c3 }) => { const { S, story, store } = __blot; const r = story.rowFor(c3), sub = S.p.rows.find(x => x.folder === B); story.moveBlock(r.id, sub.id, 'start'); store.touch(); }, ids);
await wait(200);
check('a chapter dropped under the sub-arc moves into its folder in the binder', await ev(({ B, c3 }) => __blot.S.p.nodes[c3].parent === B, ids));
rows = await rowsNow();
check('…and the outline keeps it there', rows.join() === '1:Big arc,2:One,2:Two,1s:Sub arc,2:Three', rows.join());
// One moves into the sub-arc after Three
await ev(({ c1, c3 }) => { const { story, store } = __blot; story.moveBlock(story.rowFor(c1).id, story.rowFor(c3).id, 'after'); store.touch(); }, ids);
await wait(200);
check('a chapter already in the big arc moves into the sub-arc too', await ev(({ B, c1, c3 }) => { const n = __blot.S.p.nodes; return n[c1].parent === B && n[B].children.indexOf(c1) > n[B].children.indexOf(c3); }, ids));
rows = await rowsNow();
check('the outline shows Two in the big arc, then the sub-arc with Three and One', rows.join() === '1:Big arc,2:Two,1s:Sub arc,2:Three,2:One', rows.join());
// and back out to the big arc, before the sub-arc
await ev(({ c1, c2 }) => { const { story, store } = __blot; story.moveBlock(story.rowFor(c1).id, story.rowFor(c2).id, 'before'); store.touch(); }, ids);
await wait(200);
check('moved back above the sub-arc, it returns to the big arc folder', await ev(({ A, c1 }) => __blot.S.p.nodes[c1].parent === A && __blot.S.p.nodes[A].children[0] === c1, ids));
rows = await rowsNow();
check('…in that order in the outline', rows.join() === '1:Big arc,2:One,2:Two,1s:Sub arc,2:Three', rows.join());
// the picker: open the outline, use the sub-arc's menu, tick Two
await ev(() => __blot.store.openDialog('outline'));
await wait(300);
await page.locator('.orow-wrap.sub .orow button[title="More"]').click();
await page.click('.menu button:has-text("Put chapters you have written here")');
await wait(200);
await page.click('.link-pick label.lp-opt:has-text("Two")');
await page.click('.link-pick button:has-text("Put 1 here")');
await wait(300);
check('“Put chapters here” moves a written chapter into the sub-arc', await ev(({ B, c2 }) => __blot.S.p.nodes[c2].parent === B, ids));
rows = await rowsNow();
check('…after the ones already there', rows.join() === '1:Big arc,2:One,1s:Sub arc,2:Three,2:Two', rows.join());
check('the sub-arc row says which arc it is in', /in Big arc/.test(await page.locator('.orow-wrap.sub').first().innerText()));
// a new sub-arc inside a folder arc is a folder inside it
await page.locator('.orow.l1:not(.sub) button[title="More"]').first().click();
await page.click('.menu button:has-text("Add a sub-arc inside this arc")');
await wait(300);
await page.keyboard.press('Control+a'); await page.keyboard.type('Second sub');
await wait(300);
const nb = await ev(({ A }) => { const n = __blot.S.p.nodes; return n[A].children.map(c => n[c].title + ':' + (n[c].tier || '')); }, ids);
check('Add a sub-arc makes a sub-arc folder inside the arc, named as typed', nb.includes('Second sub:subarc'), nb.join());
rows = await rowsNow();
check('…shown after the first sub-arc', rows.join() === '1:Big arc,2:One,1s:Sub arc,2:Three,2:Two,1s:Second sub', rows.join());
// board: sub-arc columns say what they belong to
await page.click('.th-pick button:has-text("Board")');
await wait(300);
check('on the board, a sub-arc column says which arc it is in', await page.locator('.sb-col.sub .sb-in:has-text("Sub-arc of Big arc")').count() === 2);
// outline as a plan only: chapters without rows can still be put in an arc
await ev(() => { const { S, story, store } = __blot; S.p.followOutline = false; const r = S.p.rows.find(x => x.link && S.p.nodes[x.link].title === 'Two'); S.p.rows.splice(S.p.rows.indexOf(r), 1); S.p.rows.push(story.newRow(1, 'Plan arc')); store.touch(); });
await ev(({ c2 }) => { const { S, story } = __blot; story; const arc = S.p.rows.find(r => r.text === 'Plan arc'); window.__put = [arc.id, c2]; }, ids);
await ev(() => { const { S } = __blot; S.ui.putInto = window.__put[0]; __blot.store.touch(false); });
await wait(300);
await page.click('.link-pick label.lp-opt:has-text("Two")');
await page.click('.link-pick button:has-text("Put 1 here")');
await wait(300);
rows = await rowsNow();
check('with the outline as a plan, a chapter with no row gets one in the arc', rows.slice(-2).join() === '1:Plan arc,2:Two', rows.join());
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
