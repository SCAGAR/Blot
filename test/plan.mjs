// 2026.11.25: the plan page — write freely, tie lines (or words in them) to arcs, chapters and characters, move lines to their chapter.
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
// send the second line to the chapter: click in it, Send to…
await page.locator('.pl-text').nth(1).click();
await page.click('.ol-bar button:has-text("Send to")');
await wait(200);
check('Send to… lists arcs, chapters and characters', await page.locator('.link-pick .lp-opt:has-text("Escape")').count() === 1 && await page.locator('.link-pick .lp-opt:has-text("The gate")').count() === 1 && await page.locator('.link-pick .lp-opt:has-text("Mira")').count() === 1);
await page.click('.link-pick .lp-opt:has-text("The gate")');
await wait(200);
const under = async name => page.locator('.st-sec').filter({ has: page.locator(`input.st-name:is([value="${name}"], [placeholder="${name}"])`) }).locator('.pl-text').evaluateAll(els => els.map(e => e.value));
check('the line moves under its chapter', (await under('The gate')).join() === 'And then she finds the gate open.', JSON.stringify(await under('The gate')));
// words picked inside a line: select "the guards" and tie them to the ravine; the line stays where it is
await page.locator('.pl-text').nth(1).click();
await ev(() => { const el = document.querySelectorAll('.pl-text')[1]; const a = el.value.indexOf('the guards'); el.setSelectionRange(a, a + 'the guards'.length); el.dispatchEvent(new Event('select')); });
await page.keyboard.press('Control+l');
await wait(200);
await page.click('.link-pick .lp-opt:has-text("The ravine")');
await wait(200);
check('words picked in a line are tied, and highlighted', await ev(() => __blot.S.p.plan.lines.find(l => l.text.includes('guards')).links[0]?.q) === 'the guards' && await page.locator('.pl-mirror mark').count() === 1);
// several lines by their dots
await page.locator('.pl-gut').nth(0).click();
await page.locator('.pl-gut').nth(1).click({ modifiers: ['Shift'] });
check('the dots pick a run of lines', await page.locator('.pl-line.picked').count() === 2);
await page.click('.ol-bar button:has-text("Send to")');
await page.click('.link-pick .lp-opt:has-text("The ravine")');
await wait(200);
check('picked lines all move at once, in order', (await under('The ravine')).join('|') === 'Mira wakes in the cell.|And then the guards chase her into the ravine.', JSON.stringify(await under('The ravine')));
await page.click('.toast button:has-text("Undo")'); await wait(200);
check('and Undo puts them back', (await under('The ravine')).length === 0 && (await lines()).length === 3);
// shows with the chapter: outline row chip, inspector
await page.click('.th-pick button:has-text("Outline")');
await wait(200);
check('the chapter’s outline row shows its lines', await page.locator('.orow:has(.chip:has-text("The gate")) .pl-chip:has-text("1 from the story")').count() === 1);
await page.click('.orow:has(.chip:has-text("The gate")) .pl-chip');
await page.click('.menu button:has-text("finds the gate open")');
await wait(300);
check('…and opens it on the Story page', await page.locator('.pl-page').count() === 1 && await ev(() => document.activeElement?.value) === 'And then she finds the gate open.');
// the inspector for the chapter, and the character's wiki card
await ev(id => { __blot.store.closeDialog(); __blot.store.select(id); __blot.S.ui.tab = 'info'; __blot.S.ui.insp = true; __blot.store.touch(false); }, ids.ch1);
await wait(300);
const insp = await page.locator('aside.insp').innerText().catch(() => '');
check('the inspector shows the plan lines for the chapter', /In the outline[\s\S]*finds the gate open/.test(insp), insp.slice(0, 300));
check('the plan is saved with the project file', await ev(() => !!__blot.sync.manifestOf(__blot.S.p, 'x').plan?.lines?.length));
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
process.exit(failCount());
