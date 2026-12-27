// 2026.11.25: the plan page — write freely, tie lines (or words in them) to arcs, chapters and characters, sort by drag.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await wait(400);
const ids = await ev(() => {
  const { store, S, story } = __blot, p = S.p;
  const ch1 = p.nodes.manuscript.children[0];
  store.setMeta(ch1, { title: 'The gate' });
  const ch2 = store.addNode('manuscript', 'folder', { title: 'The ravine' }); store.addNode(ch2, 'doc', { title: 's', text: 'Rocks.' });
  const mira = story.createEntry('Mira', 'Character');
  store.touch();
  const arc = S.p.rows.find(r => r.level === 2);
  const a = story.newRow(1, 'Escape'); S.p.rows.unshift(a); store.touch();
  return { ch1, ch2, mira: typeof mira === 'string' ? mira : mira?.id, arc: a.id };
});
await ev(() => { __blot.S.ui.olview = 'plan'; __blot.store.openDialog('outline'); });
await wait(300);
check('the outline opens on the plan page', await page.locator('.pl-page').count() === 1);
await page.click('.pl-text');
await page.keyboard.type('Mira wakes in the cell.');
await page.keyboard.press('Enter');
await page.keyboard.type('And then she finds the gate open.');
await page.keyboard.press('Enter');
await page.keyboard.type('And then the guards chase her into the ravine.');
await wait(200);
const lines = () => ev(() => __blot.S.p.plan.lines.map(l => l.text));
check('Enter makes a new line, like writing on a page', (await lines()).length === 3, JSON.stringify(await lines()));
// tie the second line to the chapter: click in it, Tie to…
await page.locator('.pl-text').nth(1).click();
await page.click('.ol-bar button:has-text("Tie to")');
await wait(200);
check('Tie to… lists arcs, chapters and characters', await page.locator('.link-pick .lp-opt:has-text("Escape")').count() === 1 && await page.locator('.link-pick .lp-opt:has-text("The gate")').count() === 1 && await page.locator('.link-pick .lp-opt:has-text("Mira")').count() === 1);
await page.click('.link-pick .lp-opt:has-text("The gate")');
await wait(200);
check('the line gets a coloured tag', await page.locator('.pl-line').nth(1).locator('.pl-tag:has-text("The gate")').count() === 1);
// words picked inside a line: select "the guards" in line 3 and tie them to the ravine
await page.locator('.pl-text').nth(2).click();
await ev(() => { const el = document.querySelectorAll('.pl-text')[2]; const a = el.value.indexOf('the guards'); el.setSelectionRange(a, a + 'the guards'.length); el.dispatchEvent(new Event('select')); });
await page.keyboard.press('Control+l');
await wait(200);
await page.click('.link-pick .lp-opt:has-text("The ravine")');
await wait(200);
check('words picked in a line are tied, and highlighted', await ev(() => __blot.S.p.plan.lines[2].links[0]?.q) === 'the guards' && await page.locator('.pl-mirror mark').count() === 1);
// several lines by their dots, to a character
await page.locator('.pl-gut').nth(0).click();
await page.locator('.pl-gut').nth(2).click({ modifiers: ['Shift'] });
check('the dots pick a run of lines', await page.locator('.pl-line.picked').count() === 3);
await page.click('.ol-bar button:has-text("Tie to")');
await page.click('.link-pick .lp-opt:has-text("Mira")');
await wait(200);
check('picked lines are all tied at once', await ev(() => __blot.S.p.plan.lines.every(l => l.links.some(x => x.t === 'wiki'))));
// shows with the chapter: outline row chip, inspector
await page.click('.th-pick button:has-text("Outline")');
await wait(200);
check('the chapter’s outline row shows the lines tied to it', await page.locator('.orow:has(.chip:has-text("The gate")) .pl-chip:has-text("1 from the plan")').count() === 1);
await page.click('.orow:has(.chip:has-text("The gate")) .pl-chip');
await page.click('.menu button:has-text("finds the gate open")');
await wait(300);
check('…and opens it on the plan page', await page.locator('.pl-page').count() === 1 && await ev(() => document.activeElement?.value) === 'And then she finds the gate open.');
// sort view: drag the first line from Mira to the arc
await page.click('.ol-bar button:has-text("Sort")');
await wait(300);
check('Sort shows the arc, its chapters and the characters as places to drop', await page.locator('.pl-drop[data-drop^="row:"]').count() >= 1 && await page.locator(`.pl-drop[data-drop="node:${ids.ch1}"]`).count() === 1 && await page.locator(`.pl-drop[data-drop="wiki:${ids.mira}"]`).count() === 1);
const card = page.locator(`.pl-drop[data-drop="wiki:${ids.mira}"] .pl-card:has-text("wakes in the cell")`);
const to = page.locator(`.pl-drop[data-drop="row:${ids.arc}"] > .pl-dh`);
const a = await card.boundingBox(), b = await to.boundingBox();
await page.mouse.move(a.x + 10, a.y + 8); await page.mouse.down();
await page.mouse.move(a.x + 40, a.y + 30, { steps: 4 }); await page.mouse.move(b.x + 20, b.y + 8, { steps: 8 }); await page.mouse.up();
await wait(300);
const l0 = await ev(() => __blot.S.p.plan.lines[0].links.map(x => x.t));
check('dragging a line moves its tie to where it is dropped', l0.join() === 'row', l0.join());
// the inspector for the chapter, and the character's wiki card
await ev(id => { __blot.store.closeDialog(); __blot.store.select(id); __blot.S.ui.tab = 'info'; __blot.S.ui.insp = true; __blot.store.touch(false); }, ids.ch1);
await wait(300);
const insp = await page.locator('aside.insp').innerText().catch(() => '');
check('the inspector shows the plan lines for the chapter', /From the plan page[\s\S]*finds the gate open/.test(insp), insp.slice(0, 300));
check('the plan is saved with the project file', await ev(() => !!__blot.sync.manifestOf(__blot.S.p, 'x').plan?.lines?.length));
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
