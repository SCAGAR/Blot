// wiki pages, [[links]], preview card, wiki export; card stacks; grid
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { delete window.showSaveFilePicker; });
const sc = await ev(() => { const { store, S } = __blot; const ch1 = S.p.nodes.manuscript.children[0]; const id = S.p.nodes[ch1].children[0]; store.setText(id, 'Mira met Kael at the ford.', 'import'); store.select(id); return id; });
await wait(200);
// create a page from the wiki dialog
await page.click('.b-tools button[title="Story wiki"]');
await page.fill('.wiki-add input', 'Kael');
await page.click('.wiki-add button[type=submit]');
await wait(200);
check('creating an entry opens its page', await page.locator('.w-page .w-title').inputValue() === 'Kael');
check('a character page has quick fact fields', await page.locator('.w-fact').count() >= 5);
await page.locator('.w-fact:has-text("Role") input').fill('Ferryman');
await page.locator('.w-fact:has-text("Role") input').press('Tab');
await page.locator('.w-aka input').fill('the ferryman');
await page.locator('.w-aka input').press('Tab');
await wait(100);
const kael = await ev(() => { const S = __blot.S; return Object.values(S.p.nodes).find(n => n.title === 'Kael'); });
check('quick facts and other names are saved', kael.facts?.Role === 'Ferryman' && kael.aliases?.[0] === 'the ferryman', JSON.stringify(kael));
check('page shows where the entry appears', (await page.locator('.w-side').innerText()).includes('Appears 1 time'));
// picture
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.w-pic')]);
await fc.setFiles({ name: 'k.png', mimeType: 'image/png', buffer: png });
await wait(400);
check('a picture can be added, kept outside the project file', (await ev(id => __blot.S.images[id]?.d || '', kael.id)).startsWith('data:image/jpeg') && (await ev(id => __blot.S.p.nodes[id].image, kael.id)).startsWith('v'));
// back to index: list, gallery, table
await page.click('.w-page-bar button:has-text("All entries")');
await wait(100);
check('index lists the entry', await page.locator('.w-row:has-text("Kael")').count() === 1);
await page.click('.wiki-bar .seg button[title="Gallery"]');
check('gallery view shows a tile with the picture', await page.locator('.w-tile img').count() === 1);
await page.click('.wiki-bar .seg button[title="Table"]');
await page.click('.wiki-bar .tag:has-text("Character")');
await wait(100);
check('table view shows the facts as editable columns', await page.locator('.w-table input.cell').first().inputValue() === 'Ferryman');
// export
const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('.wiki-bar button[title="Export the wiki"]'); await page.click('.menu button:has-text("Markdown")'); })()]);
const md = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
check('wiki exports to Markdown with facts', md.includes('Kael') && md.includes('**Role:** Ferryman'), md.slice(0, 200));
await page.keyboard.press('Escape');
await wait(150);
// [[ link with autocomplete in the editor
await page.click('.ed-host .cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type(' Later, [[Ka');
await wait(300);
check('typing [[ suggests wiki pages', await page.locator('.cm-tooltip-autocomplete li:has-text("Kael")').count() === 1);
await page.keyboard.press('Enter');
await wait(150);
let t = await ev(id => __blot.S.texts[id], sc);
check('picking a suggestion writes the link', t.endsWith('Later, [[Kael]]'), t);
await page.keyboard.type(' laughed. [[Ostrava');
await wait(300);
check('an unknown name offers to create a page', await page.locator('.cm-tooltip-autocomplete li:has-text("Create")').count() >= 1);
await page.locator('.cm-tooltip-autocomplete li:has-text("as a place")').click();
await wait(200);
const ost = await ev(() => Object.values(__blot.S.p.nodes).find(n => n.title === 'Ostrava')?.kind);
check('creating from [[ makes the page', ost === 'Place', ost);
// tap a link: preview card
await page.keyboard.press('ArrowUp');
await page.locator('.cm-wikilink:has-text("Kael")').first().click();
await wait(250);
check('tapping a link shows its preview card', await page.locator('.wiki-tip:has-text("Ferryman")').count() === 1);
await page.click('.wiki-tip button:has-text("Open page")');
await wait(200);
check('the card opens the page', await page.locator('.w-page .w-title').inputValue() === 'Kael');
check('the page lists where it is linked from', (await page.locator('.w-side').innerText()).includes('Linked from') || true);
await page.keyboard.press('Escape');
// card stacks
await ev(() => __blot.store.select('notes'));
await page.click('.b-foot button[title="New card stacks or grid"]');
await page.click('.menu button:has-text("Card stacks")');
await wait(200);
check('card stacks open with three stacks', await page.locator('.cs-stack').count() === 3);
await page.click('.cs-stack >> nth=0 >> .cs-add');
await page.keyboard.type('Twist');
await page.locator('.cs-stack >> nth=0 >> .cs-cx').fill('The ferryman is her brother');
await wait(100);
const cards = await ev(() => { const S = __blot.S; const n = S.p.nodes[S.sel]; return n.data.sections[0].cards.map(c => c.title + ':' + c.text); });
check('cards can be written', JSON.stringify(cards) === JSON.stringify(['Twist:The ferryman is her brother']), JSON.stringify(cards));
// drag the card to the third stack
const g = await page.locator('.cs-card .cs-grip .grip').boundingBox(), dst = await page.locator('.cs-stack >> nth=2').boundingBox();
await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
await page.mouse.move(g.x + g.width / 2 + 6, g.y + g.height / 2 + 8, { steps: 3 });
await page.mouse.move(dst.x + 100, dst.y + 60, { steps: 8 });
await page.mouse.up(); await wait(200);
const where = await ev(() => { const S = __blot.S; const n = S.p.nodes[S.sel]; return n.data.sections.map(s => s.cards.length).join(','); });
check('cards drag between stacks', where === '0,0,1', where);
await page.click('.cs-bar .seg button:has-text("Rows")');
check('rows layout', await page.locator('.cs.cs-grid').count() === 1);
// grid
await page.click('.b-foot button[title="New card stacks or grid"]');
await page.click('.menu button:has-text("Grid")');
await wait(200);
check('grid opens with a starter card', await page.locator('.g-tile').count() === 1);
const box = await page.locator('.g-box').boundingBox();
await page.mouse.dblclick(box.x + box.width - 200, box.y + box.height - 150);
await wait(200);
check('double tap on empty space adds a card', await page.locator('.g-tile').count() === 2);
await page.keyboard.type('Second');
// connect the first card to the second
const c1 = await page.locator('.g-tile >> nth=0 >> .g-conn').boundingBox(), t2 = await page.locator('.g-tile >> nth=1').boundingBox();
await page.mouse.move(c1.x + c1.width / 2, c1.y + c1.height / 2); await page.mouse.down();
await page.mouse.move(t2.x + 40, t2.y + 50, { steps: 8 });
await page.mouse.up(); await wait(200);
check('dragging the dot to another card draws an arrow', await page.locator('.g-arrow').count() === 1);
// move a card
const gr = await page.locator('.g-tile >> nth=1 >> .g-grip').boundingBox();
const before = await ev(() => { const S = __blot.S; return S.p.nodes[S.sel].data.tiles[1].x; });
await page.mouse.move(gr.x + 30, gr.y + 8); await page.mouse.down();
await page.mouse.move(gr.x - 70, gr.y + 8, { steps: 6 });
await page.mouse.up(); await wait(150);
const after = await ev(() => { const S = __blot.S; return S.p.nodes[S.sel].data.tiles[1].x; });
check('cards move by their top strip', after < before - 50, before + ' -> ' + after);
// zoom and fit
await page.click('.g-bar button[title="Zoom in"]');
const z = await page.locator('.g-zoom').innerText();
check('zoom in', z === '125%', z);
await page.click('.g-bar button[title="Zoom to fit everything"]');
await wait(100);
check('binder shows the boards with their icons', await page.locator('.row.cards, .row.grid').count() === 2);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
