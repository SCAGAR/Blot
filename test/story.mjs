// The Story page and the Wall: mark where arcs, chapters and scenes start, see it left to right, tie strings, and
// find the way there from the scene you are writing.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 860 }, fresh: true });
const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms);
const T = ['Kael wakes in a cage', 'the guards talk about a gate', 'he meets Mira', 'they break out and Kael enjoys it', 'they reach the bridge', 'big fight at the inn', 'Mira finds out what Kael did', 'he closes the gate'];
const quiet = () => ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
await quiet();
await page.click('.b-tools button[title="Outline"]'); await wait(300);
check('the Outline opens on the Story page', await page.locator('.pl-page').count() === 1);
await page.click('.pl-text');
await ev(t => navigator.clipboard.writeText(t), T.join('\n')); await page.keyboard.press('Control+v'); await wait(300);
check('a pasted story becomes one line each', await page.locator('.pl-text').count() === T.length);
const shape = () => ev(() => { const { S } = __blot; const L = S.p.plan.lines; return [L.filter(l => !S.p.rows.some(r => r.id === l.at)).map(l => l.text.slice(0, 6)).join(','), ...S.p.rows.map(r => r.level + (r.tier === 'sub' ? 's' : '') + ':' + r.text + '[' + L.filter(l => l.at === r.id).map(l => l.text.slice(0, 6)).join(',') + ']')].join(' '); });
const mark = async (t, kind, name) => { await quiet(); await page.locator(`.st-plus[aria-label="Start something before: ${t}"]`).click(); await page.locator('.menu button').getByText(kind, { exact: true }).click(); await wait(120); await page.keyboard.type(name); await wait(60); };
// out of order on purpose: big things first, then smaller, later ones before earlier ones
await mark(T[4], 'Arc', 'Two');
await mark(T[0], 'Arc', 'One');
check('an arc marked earlier in the story goes before one marked first', await shape() === ' 2:[] 1:One[Kael w,the gu,he mee,they b] 1:Two[they r,big fi,Mira f,he clo]', await shape());
await mark(T[2], 'Chapter', 'Mira');
await mark(T[0], 'Chapter', 'Cage');
await mark(T[3], 'Scene', 'Out');
await mark(T[4], 'Chapter', 'Bridge');
check('chapters and scenes split what they are in', /1:One\[\] 2:Cage\[Kael w,the gu\] 2:Mira\[he mee\] 3:Out\[they b\] 1:Two\[\] 2:Bridge\[they r,big fi,Mira f,he clo\]/.test(await shape()), await shape());
check('the new project’s empty chapter became the first one marked, with none left over', await ev(() => __blot.S.p.rows.filter(r => r.level === 2).length === 3 && __blot.S.p.rows.filter(r => r.link).length === 1), await shape());
check('and the binder calls it by its new name', await ev(() => __blot.store.chapterName(__blot.S.p.rows.find(r => r.link).link)) === 'Mira');
check('nothing was added to the manuscript', await ev(() => __blot.store.chaptersIn().length) === 1);
await mark(T[6], 'Chapter', 'Knows');
await quiet(); await page.locator(`.st-plus[aria-label="Start something before: ${T[6]}"]`).click(); await wait(150);
const offered = await page.locator('.menu button').allInnerTexts(); 
check('a line that starts a chapter is not offered a second one', !offered.some(t => t.trim() === 'Chapter') && offered.some(t => t.trim() === 'Arc'), offered.join());
await page.locator('.menu button').getByText('Arc', { exact: true }).click(); await wait(100); await page.keyboard.type('Three');
check('an arc can go over a chapter that already starts there', /2:Bridge\[they r,big fi\] 1:Three\[\] 2:Knows\[Mira f,he clo\]$/.test(await shape()), await shape());
// taking a mark off keeps its lines, and can be undone
const before = await shape();
await quiet(); await page.locator('.st-mark:has(input[aria-label="Scene name"]) button[title^="More"]').click(); await page.click('.menu button:has-text("Take this mark off")'); await wait(150);
check('taking a mark off gives its lines to what comes before', /2:Mira\[he mee,they b\] 1:Two/.test(await shape()), await shape());
await page.click('.toast button:has-text("Undo")'); await wait(150);
check('and Undo puts it back', await shape() === before, await shape());
// Enter in a chapter keeps the new line in it
await page.locator('.pl-text').nth(1).click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('Kael counts them'); await wait(150);
check('a new line belongs to the chapter you are in', /2:Cage\[Kael w,the gu,Kael c\]/.test(await shape()), await shape());

// ---------- the wall ----------
await page.click('.dialog .seg button:has-text("Wall")'); await wait(300);
check('the wall has the arcs and chapters in order', (await page.locator('.w-band').allInnerTexts()).join() === 'One,Two,Three' && (await page.locator('.w-card.head b').allInnerTexts()).join() === 'Cage,Mira,Bridge,Knows', (await page.locator('.w-card.head b').allInnerTexts()).join());
check('names used in the story are offered', await page.locator('.st-names .chip:has-text("Kael")').count() === 1);
await page.click('.st-names .chip:has-text("Kael")'); await page.click('.menu button:has-text("A character")'); await wait(200);
check('and get a line through their chapters', await page.locator('.w-name:has-text("Kael")').count() === 1 && await page.locator('.w-peg').count() === 3, String(await page.locator('.w-peg').count()));
const card = t => page.locator('.w-card[data-line]', { hasText: t });
await page.click('button:has-text("Tie a string")'); await card(T[0]).click(); await card(T[6]).click(); await wait(200);
check('two taps tie a string', await page.locator('.w-string').count() === 1 && await ev(() => __blot.S.p.plan.strings.length) === 1);
check('a tied card shows what it is tied to', (await page.locator('.wall-sel').innerText()).includes(T[0]));
check('the rest of the wall fades, both ends stay lit', await card(T[1]).evaluate(e => e.classList.contains('cold')) && !await card(T[0]).evaluate(e => e.classList.contains('cold')));
await page.click('.ws-tie button >> nth=0'); await wait(200);
check('tapping the other end goes to it', await card(T[0]).evaluate(e => e.classList.contains('sel')));
for (const z of ['Arcs', 'Chapters']) { await page.click(`.wall-bar .seg button:has-text("${z}")`); await wait(200); check(`the string still shows on ${z}`, await page.locator('.w-string').count() === 1 && await page.locator('.w-card[data-line]').count() === 0); }
await page.click('.wall-bar .seg button:has-text("Everything")'); await wait(200);
// drag a line to another chapter
const a = await card(T[1]).boundingBox(), b = await card(T[4]).boundingBox();
await page.mouse.move(a.x + 20, a.y + 10); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y + 30, { steps: 4 }); await page.mouse.move(b.x + 40, b.y + 4, { steps: 8 }); await page.mouse.up(); await wait(250);
check('dragging a card moves the line on the Story page too', /2:Bridge\[the gu,they r,big fi\]/.test(await shape()), await shape());
await page.click('button[title^="Undo ("]'); await wait(200);
check('Undo covers the wall', /2:Bridge\[they r,big fi\]/.test(await shape()) && await ev(() => __blot.S.p.plan.strings.length) === 1, await shape());
await page.click('.dialog .seg button:has-text("Story")'); await wait(150); await page.click('.dialog .seg button:has-text("Wall")'); await wait(150);
check('strings are saved with the project file', await ev(() => __blot.sync.manifestOf(__blot.S.p, 'x').plan.strings.length) === 1);

await page.setViewportSize({ width: 400, height: 760 }); await wait(200);
await ev(() => { document.querySelector('.wall-wrap').scrollTop = 0; __blot.S.ui.wallSel = null; __blot.store.emit(); }); await wait(150);
const low = page.locator('.w-col').first().locator('.w-card').last(); await low.click(); await wait(250);
const [lb, wb] = [await low.boundingBox(), await page.locator('.wall-wrap').boundingBox()];
check('on a phone, the box that opens does not cover the card you tapped', lb.y + lb.height <= wb.y + wb.height + 1, JSON.stringify([lb, wb]));
await page.setViewportSize({ width: 1280, height: 860 });

// ---------- from the scene you are writing ----------
await ev(() => { const { S, store } = __blot; store.closeDialog(); S.ui.wallSel = null; store.select(__blot.story.startWriting(S.p.rows.find(r => r.text === 'Cage').id)); S.ui.tab = 'info'; S.ui.insp = true; store.emit(); }); await wait(300);
const box = await page.locator('.plan-box').innerText();
check('the side panel shows the scene’s place, its lines and what they are tied to', box.includes('One') && box.includes('Cage') && box.includes(T[0]) && box.includes(T[6]) && box.includes('Knows'), box);
await page.click(`.plan-box .pl-ln:has-text("${T[0]}")`); await wait(400);
check('tapping a line opens the wall on it, lit up', await card(T[0]).evaluate(e => e.classList.contains('sel')) && await page.locator('.wall-stage.lit').count() === 1 && (await page.locator('.wall-sel').innerText()).includes(T[6]));
await page.keyboard.press('Escape'); await wait(200);
await page.click('.plan-box .pb-tie'); await wait(400);
check('tapping what it is tied to goes to that one', await card(T[6]).evaluate(e => e.classList.contains('sel')));
const vis = await card(T[6]).boundingBox(); check('and brings it into view', vis && vis.x > 0 && vis.x + vis.width <= 1280, JSON.stringify(vis));
await page.keyboard.press('Escape'); await wait(200);
await page.click('.plan-box button:has-text("Use as synopsis")'); await wait(200);
check('the lines can fill in an empty synopsis', (await ev(() => __blot.S.p.nodes[__blot.S.sel].synopsis)).startsWith(T[0]));

// ---------- plans made before this version, and rows that go ----------
const old = await ev(() => { const { S, store, story } = __blot; const r = S.p.rows.find(x => x.text === 'Bridge'); S.p.plan.lines.push({ id: 'old1', text: 'tied the old way', links: [{ t: 'row', id: r.id }] }); store.touch(); S.ui.olview = 'plan'; store.openDialog('outline'); return r.id; }); await wait(300);
check('a line tied to a chapter in the old way sits under it', await page.locator(`[data-mark="${old}"] .pl-text`).evaluateAll(e => e.some(x => x.value === 'tied the old way')));
const n0 = await ev(() => __blot.S.p.plan.lines.length);
await ev(id => { const { S, store } = __blot; S.p.rows.splice(S.p.rows.findIndex(r => r.id === id), 1); store.touch(); }, old); await wait(200);
check('lines of a deleted chapter go back to the top, none lost', await ev(() => __blot.S.p.plan.lines.length) === n0 && await page.locator('.pl-page > .pl-line').count() === 3, String(await page.locator('.pl-page > .pl-line').count()));
// scenes that are written stay in their chapter when a chapter is marked above them
const kept = await ev(async () => { const { S, store, story } = __blot; const rs = S.p.rows, c = rs.find(r => r.text === 'Cage'), i = rs.indexOf(c); rs.splice(i + 1, 0, story.newRow(3, '', { link: store.docsUnder(c.link)[0] })); store.touch(); return c.id; }); await wait(200);
await mark(T[1], 'Chapter', 'New');
check('a written scene stays with its own chapter', await ev(id => { const rs = __blot.S.p.rows, i = rs.findIndex(r => r.id === id); return rs[i + 1].level === 3 && !!rs[i + 1].link && rs[i + 2].text === 'New'; }, kept));
check('no page errors', !errs.length, errs.join(' | '));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
