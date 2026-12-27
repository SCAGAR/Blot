// 2026.11.25: pick several rows (Shift, Ctrl, tick boxes), move them together, Undo any binder move
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1300, height: 900 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const ids = await ev(() => {
  const st = __blot.store;
  const A = st.addNode('manuscript', 'folder', { title: 'Chap A' }), B = st.addNode('manuscript', 'folder', { title: 'Chap B' });
  const a = ['a1', 'a2', 'a3'].map(t => st.addNode(A, 'doc', { title: t, text: t + ' words' }));
  st.select(a[0]);
  return { A, B, a };
});
await wait(300);
const kids = id => ev(id => __blot.S.p.nodes[id].children.map(c => __blot.S.p.nodes[c].title).join(','), id);
const row = id => page.locator(`.row[data-nid="${id}"] .r-title`);
await row(ids.a[0]).click();
await row(ids.a[2]).click({ modifiers: ['Shift'] });
await wait(200);
check('Shift+click picks a run of rows', await page.locator('.row.picked').count() === 3 && await page.locator('.multi-bar :text("3 picked")').count() === 1);
await page.locator('.multi-bar button:has-text("Move to")').click(); await wait(200);
await page.locator('.menu button:has-text("Chap B")').click(); await wait(300);
check('Move to… moves all of them, in order', (await kids(ids.B)) === 'a1,a2,a3' && (await kids(ids.A)) === '', await kids(ids.B));
await page.locator('.toast button:has-text("Undo")').last().click(); await wait(300);
check('Undo puts them all back where they were', (await kids(ids.A)) === 'a1,a2,a3' && (await kids(ids.B)) === '', await kids(ids.A));
// Ctrl+click
await row(ids.a[0]).click();
await row(ids.a[2]).click({ modifiers: ['Control'] });
await wait(200);
check('Ctrl+click adds one row', await page.locator('.row.picked').count() === 2);
// drag the group onto chapter B
const from = await row(ids.a[0]).boundingBox(), to = await page.locator(`.row[data-nid="${ids.B}"]`).boundingBox();
await page.mouse.move(from.x + 10, from.y + 8); await page.mouse.down();
await page.mouse.move(from.x + 14, from.y + 20, { steps: 4 }); await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 10 });
await page.mouse.up(); await wait(400);
check('dragging one picked row moves the picked group', (await kids(ids.B)) === 'a1,a3' && (await kids(ids.A)) === 'a2', (await kids(ids.A)) + ' | ' + (await kids(ids.B)));
await page.locator('.toast button:has-text("Undo")').last().click(); await wait(300);
check('Undo after a drag', (await kids(ids.A)) === 'a1,a2,a3', await kids(ids.A));
// tick boxes, as on the tablet
await ev(() => { __blot.S.ui.multi = []; __blot.store.emit(); });
await page.locator('.b-foot button[title^="Pick several"]').click(); await wait(200);
await row(ids.a[1]).click(); await row(ids.a[2]).click(); await wait(200);
check('Select shows tick boxes; tapping rows picks them', await page.locator('.r-tick.on').count() >= 2);
await page.locator('.multi-bar select[aria-label^="Status"]').selectOption({ label: 'First draft' }); await wait(200);
check('a status for all the picked rows at once', await ev(a => a.slice(1).every(id => __blot.S.p.nodes[id].status === 'First draft'), ids.a));
await page.locator('.multi-bar button:has-text("Done")').click(); await wait(200);
// trash from the menu, then undo
await row(ids.a[1]).click({ button: 'right' }); await wait(200);
await page.locator('.menu button:has-text("Move to trash")').click(); await wait(300);
check('a scene moved to the trash…', (await kids(ids.A)) === 'a1,a3');
await page.locator('.toast button:has-text("Undo")').last().click(); await wait(300);
check('…comes back with Undo', (await kids(ids.A)) === 'a1,a2,a3', await kids(ids.A));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
