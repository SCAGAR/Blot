// the online grammar checker's spelling results leave out names, wiki names and dictionary words
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const text = 'Then Mira met Kael at the ford. Aethur laughed. Teh end came.';
const spell = (w, n = 1) => { let i = -1; for (let k = 0; k < n; k++) i = text.indexOf(w, i + 1); return { message: 'Possible spelling mistake found.', shortMessage: 'Spelling mistake', offset: i, length: w.length, replacements: [{ value: 'Tea' }], context: { text, offset: i, length: w.length }, rule: { issueType: 'misspelling', category: { id: 'TYPOS', name: 'Possible Typo' } } }; };
await page.route('**/v2/check', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ matches: [spell('Mira'), spell('Kael'), spell('Aethur'), spell('Teh'), { ...spell('ford'), message: 'Did you mean a comma?', rule: { issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } } }] }) }));
await ev(t => { const { store, S } = __blot; const ch = S.p.nodes.manuscript.children[0]; const id = S.p.nodes[ch].children[0]; store.setText(id, t, 'import'); store.setPref('ltOk', true); S.ui.insp = true; S.ui.tab = 'check'; store.emit(); }, text);
await wait(600);
// Kael is a wiki page
await page.click('.b-tools button[title="Story wiki"]');
await page.fill('.wiki-add input', 'Kael'); await page.click('.wiki-add button[type=submit]');
await page.keyboard.press('Escape'); await wait(300);
await ev(() => { __blot.S.ui.insp = true; __blot.S.ui.tab = 'check'; __blot.store.emit(); });
await wait(200);
await page.click('.insp button:has-text("Check this scene")');
await wait(800);
let items = (await page.locator('.gram-item').allInnerTexts()).filter(x => x.startsWith('Spelling mistake'));
check('names mid-sentence and wiki names are left out', !items.some(x => /Mira|Kael/.test(x)) || items.length === 3, JSON.stringify(items));
check('real problems stay', items.length === 3 && items.some(x => x.includes('Did you mean a comma')), JSON.stringify(items));
const words = await ev(() => { const g = __blot.ed.api.grammar(); const t = __blot.ed.api.text(); return g.map(x => t.slice(x.from, x.to)); });
check('the kept spelling flags are Aethur and Teh', JSON.stringify(words.sort()) === JSON.stringify(['Aethur', 'Teh', 'ford']), JSON.stringify(words));
// add Aethur to the dictionary from the grammar result
await page.locator('button.add-dict').first().click();
await wait(300);
const after = await ev(() => { const g = __blot.ed.api.grammar(); const t = __blot.ed.api.text(); return g.map(x => t.slice(x.from, x.to)).sort(); });
check('adding a word clears it from the grammar list straight away', JSON.stringify(after) === JSON.stringify(['Teh', 'ford']), JSON.stringify(after));
check('and it is in the project dictionary', await ev(() => (__blot.S.p.settings.dict || []).includes('Aethur')));
await page.click('.insp button:has-text("Check again")');
await wait(800);
const again = await ev(() => { const g = __blot.ed.api.grammar(); const t = __blot.ed.api.text(); return g.map(x => t.slice(x.from, x.to)).sort(); });
check('checking again leaves it out too', JSON.stringify(again) === JSON.stringify(['Teh', 'ford']), JSON.stringify(again));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
