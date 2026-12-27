import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const S = fn => page.evaluate(fn);
await page.evaluate(() => { __blot.S.ui.insp = true; __blot.store.emit(); });
const text = () => page.evaluate(() => __blot.S.texts[__blot.S.sel]);

// --- typing, paragraphs, smart punctuation, word counts
await page.click('.cm-content');
await page.keyboard.type('"Hello," she said. It was dark--very dark...');
await page.keyboard.press('Enter');
await page.keyboard.type("Second paragraph isn't long.");
await page.waitForTimeout(400);
let t = await text();
check('smart quotes + dash + ellipsis', t.startsWith('“Hello,” she said. It was dark—very dark…'), JSON.stringify(t));
check('enter makes blank-line paragraph', t.includes('…\nSecond paragraph isn’t long.'), JSON.stringify(t));
check('word count', await S(() => __blot.S.p.nodes[__blot.S.sel].wc) === 12, String(await S(() => __blot.S.p.nodes[__blot.S.sel].wc)));
check('status bar shows words', (await page.textContent('.status')).includes('12 words'));
check('writing session started', await S(() => __blot.S.session?.type === 'write' && __blot.S.session.added === 12), JSON.stringify(await S(() => __blot.S.session)));

// backspace at paragraph start joins paragraphs
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
t = await text();
check('backspace joins paragraphs', t.includes('…Second'), JSON.stringify(t));
await page.keyboard.press('Control+z');
t = await text();
check('undo restores', t.includes('…\nSecond'), JSON.stringify(t));

// --- bold / italic
await page.keyboard.press('Control+End');
await page.keyboard.press('Enter');
await page.keyboard.type('bold me');
await page.keyboard.press('Shift+Control+ArrowLeft');
await page.keyboard.press('Control+b');
t = await text();
check('bold wraps word', t.endsWith('bold **me**'), JSON.stringify(t.slice(-30)));
await page.keyboard.press('Control+b');
t = await text();
check('bold toggles off', t.endsWith('bold me'), JSON.stringify(t.slice(-30)));

// --- highlight + note ("me" is still selected)
await page.click('button[title^="Add a note"]');
await page.waitForSelector('.note-pop textarea');
check('note box takes focus', await page.evaluate(() => document.activeElement?.tagName) === 'TEXTAREA');
await page.keyboard.type('fix this word');
await page.click('.note-pop .tag:has-text("Pacing")');
await page.click('.note-pop .btn.primary');
await page.waitForTimeout(200);
t = await text();
check('note stored Obsidian-style, just after the selected words, remembering how many', t.endsWith('bold me%%{2}#Pacing fix this word%%'), JSON.stringify(t.slice(-60)));
check('note chip rendered', await page.locator('.cm-note').count() === 1);
check('a note on selected words does not highlight them', await page.locator('.cm-hl').count() === 0);
// marks tab
await page.click('.insp .seg button[title^="Highlights"]');
await page.waitForTimeout(150);
check('marks tab lists it', (await page.textContent('.marks')).includes('1 to fix') && (await page.textContent('.marks')).includes('fix this word'));
// click chip opens popover with text
await page.click('.cm-note');
await page.waitForSelector('.note-pop textarea');
check('chip opens note', (await page.inputValue('.note-pop textarea')).includes('fix this word'));
await page.keyboard.press('Escape');
// clear from marks tab
await page.click('.mark button[title^="Fixed"]');
await page.waitForTimeout(200);
t = await text();
check('clearing a mark keeps the text', t.endsWith('bold me'), JSON.stringify(t.slice(-30)));

// highlight button on a word
await page.click('button[title^="Highlight"]');
t = await text();
check('highlight toggles on word at cursor', /==\w+==/.test(t), JSON.stringify(t.slice(-30)));

// --- binder: add scene, folder, rename, trash, restore
await page.click('.b-foot button[title="New scene"]');
await page.waitForTimeout(150);
check('new scene selected', await S(() => __blot.S.p.nodes[__blot.S.sel].title) === 'Scene 2');
await page.click('.b-foot button[title="New folder"]');
await page.waitForTimeout(150);
let tree = await S(() => { const p = __blot.S.p; return p.nodes.manuscript.children.map(c => p.nodes[c].title + ':' + (p.nodes[c].children || []).map(x => p.nodes[x].title).join(',')); });
check('folder added after chapter', tree.length === 2 && tree[1].startsWith('Chapter 2'), JSON.stringify(tree));
// rename via double click
await page.dblclick('.row.sel .r-title');
await page.keyboard.type('Chapter 2');
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
check('rename', await S(() => __blot.S.p.nodes[__blot.S.sel].title) === 'Chapter 2');

// drag "Scene 2" into Chapter 2 with the mouse
const src = await page.locator('.row:has-text("Scene 2")').boundingBox();
const dst = await page.locator('.row:has-text("Chapter 2")').boundingBox();
await page.mouse.move(src.x + 80, src.y + src.height / 2);
await page.mouse.down();
await page.mouse.move(src.x + 90, src.y + src.height / 2 + 10, { steps: 3 });
await page.mouse.move(dst.x + 90, dst.y + dst.height / 2, { steps: 6 });
await page.waitForTimeout(50);
check('drop indicator shows', await page.locator('.row.drop-in').count() === 1);
await page.mouse.up();
await page.waitForTimeout(200);
tree = await S(() => { const p = __blot.S.p; return p.nodes.manuscript.children.map(c => p.nodes[c].title + ':' + (p.nodes[c].children || []).map(x => p.nodes[x].title).join(',')); });
check('drag moved scene into folder', tree[1] === 'Chapter 2:Scene 2' && tree[0] === 'Chapter 1:Scene 1', JSON.stringify(tree));

// trash + restore
await page.click('.row:has-text("Scene 2")');
await page.click('.row.sel .r-more');
await page.click('.menu button:has-text("Move to trash")');
await page.waitForTimeout(150);
check('trashed', await S(() => __blot.S.p.nodes.trash.children.length) === 1);
await page.click('.row.root:has-text("Trash")');
await page.waitForTimeout(150);
await page.click('.l-row button:has-text("Restore")');
await page.waitForTimeout(150);
tree = await S(() => { const p = __blot.S.p; return p.nodes.manuscript.children.map(c => p.nodes[c].title + ':' + (p.nodes[c].children || []).map(x => p.nodes[x].title).join(',')); });
check('restored to original folder', tree[1] === 'Chapter 2:Scene 2', JSON.stringify(tree));

// --- corkboard
await page.click('.row:has-text("Chapter 1")');
await page.waitForSelector('.cards .card');
check('corkboard shows cards', await page.locator('.cards .card:not(.add)').count() === 1);
await page.fill('.c-syn', 'She arrives at the gate.');
await page.keyboard.press('Tab');
await page.waitForTimeout(100);
check('synopsis saved', await S(() => Object.values(__blot.S.p.nodes).find(n => n.title === 'Scene 1').synopsis) === 'She arrives at the gate.');
await page.screenshot({ path: 'test/cork.png' });

// --- persistence across reload
await page.waitForTimeout(700);
await page.reload();
await page.waitForSelector('.app');
await page.waitForTimeout(400);
const after = await S(() => { const p = __blot.S.p; const sc = Object.values(p.nodes).find(n => n.title === 'Scene 1'); return { text: __blot.S.texts[sc.id], sessions: p.sessions.length, kids: p.nodes.manuscript.children.length }; });
check('text persisted after reload', after.text.includes('“Hello,” she said.'), JSON.stringify(after));
check('session recorded after reload', after.sessions === 1, JSON.stringify(after));

console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
