// The plan as text: copied into a chat, edited there, pasted back.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 860 }, fresh: true });
const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms);
await ev(() => {
  const { S, store, story } = __blot, ch = S.p.nodes.manuscript.children[0];
  store.setText(store.docsUnder(ch)[0], 'Words already written.', 'import'); store.setMeta(ch, { title: 'Cage' });
  const w = S.p.rows.find(r => r.link), arc = story.newRow(1, 'One'), b = story.newRow(2, 'Bridge', { sum: 'They cross' }), sc = story.newRow(3, 'Inn');
  S.p.rows.splice(0, S.p.rows.length, arc, w, b, sc);
  const L = (id, text, at) => ({ id, text, at, links: [] });
  S.p.plan = { lines: [L('aaaa1111', 'Kael wakes', w.id), L('aaaa2222', 'he meets Mira [[Mira]]', w.id), L('bbbb3333', 'they reach the bridge', b.id), L('bbbb4444', 'big fight', sc.id), L('cccc1111', 'someone is following', '')], strings: [{ id: 's1', a: 'aaaa1111', b: 'bbbb4444' }] };
  story.createEntry('Kael', 'Character'); store.touch(); S.ui.toasts = []; store.openDialog('outline');
}); await wait(300);
const state = () => ev(() => { const { S } = __blot, L = S.p.plan.lines; return [L.filter(l => !l.at).map(l => l.text).join(','), ...S.p.rows.map(r => `${r.level}${r.tier === 'sub' ? 's' : ''}:${r.text || S.p.nodes[r.link]?.title}[${L.filter(l => l.at === r.id).map(l => l.text).join(',')}]`)].join(' ') + ' ties ' + S.p.plan.strings.length; });
const start = await state();
await page.locator('.pl-text').first().click(); await page.keyboard.press('Control+a'); await wait(100);
check('Ctrl+A picks the whole page', await page.locator('.pl-line.picked').count() === 5);
await page.keyboard.press('Control+c'); await wait(200);
const text = await ev(() => navigator.clipboard.readText());
check('and copying it takes the marks, codes, summary, names and strings', /# Arc: One \[/.test(text) && /## Chapter: Cage \[/.test(text) && /### Scene: Inn \[/.test(text) && text.includes('> They cross') && text.includes('@Character: Kael') && /Kael wakes -> \[4444\]/.test(text) && text.includes('Not placed yet:'), text);
check('two lines whose codes would be the same get longer ones', text.includes('[a1111]') && text.includes('[c1111]'), text);
const paste = async t => { await ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); }); await ev(t => navigator.clipboard.writeText(t), t); await page.locator('.pl-text').first().click(); await page.keyboard.press('Control+v'); await wait(250); };
await paste(text);
check('pasted back as it was, nothing changes', (await page.locator('.paste-back').innerText()).includes('the same as what you have') && await page.locator('.paste-back .btn.primary').isDisabled());
await page.click('.paste-back button:has-text("Cancel")');
check('and Cancel leaves the page alone', await state() === start);

// an edited reply, with chat around it and the usual markdown habits
const code = n => text.match(new RegExp(n + ' \\[(\\w+)\\]'))[1];
const reply = `Sure! Here is the plan:\n\n\`\`\`\nBLOT STORY START\n// notes\n@Character: Kael, Mira\n@Place: The Bridge\n\n# Arc: One [${code('Arc: One')}]\n## Chapter: Cage [${code('Chapter: Cage')}]\n- [a1111] Kael wakes up in a cage -> [4444] [new1]\n[new2] a guard drops a key\n\n# Arc: Two [new9]\n## Chapter: The old bridge [${code('Chapter: Bridge')}]\n[3333] they reach the bridge\n[2222] he meets Mira [[Mira]] → [new2]\n### Scene: Inn [${code('Scene: Inn')}]\n[4444] big fight\n### Scene: After\n> It goes quiet\n[new1] Kael counts the dead\nBLOT STORY END\n\`\`\`\nLet me know what you think!`;
await paste(reply);
const says = await page.locator('.pb-says').innerText();
check('it says what will change first', /2 new lines/.test(says) && /2 new arcs, chapters or scenes/.test(says) && /1 line moved/.test(says) && /2 new strings/.test(says) && /2 new names/.test(says) && /1 thing it left out/.test(says), says);
await page.click('.paste-back .btn.primary'); await wait(300);
check('the edited plan is put in, and what was left out stays', await state() === 'someone is following 1:One[] 2:Cage[Kael wakes up in a cage,a guard drops a key] 1:Two[] 2:The old bridge[they reach the bridge,he meets Mira [[Mira]]] 3:Inn[big fight] 3:After[Kael counts the dead] ties 3', await state());
check('lines keep who they are, so nothing tied to them is lost', await ev(() => __blot.S.p.plan.lines.find(l => l.id === 'aaaa1111').text === 'Kael wakes up in a cage' && __blot.S.p.plan.strings.some(s => s.id === 's1')));
check('the written chapter keeps its text and its link', await ev(() => { const { S, store } = __blot; const r = S.p.rows.find(x => x.link); return S.texts[store.docsUnder(r.link)[0]] === 'Words already written.'; }));
check('a summary comes along, new names go to the wiki', await ev(() => __blot.S.p.rows.find(r => r.text === 'After').sum === 'It goes quiet' && !!__blot.story.findEntry('Mira') && __blot.story.findEntry('The Bridge').kind === 'Place'));
await page.click('.toast button:has-text("Undo")'); await wait(300);
check('one Undo takes it all back', await state() === start, await state());

// a reply that was cut short, and one that means to remove things
await paste(reply.slice(0, reply.indexOf('# Arc: Two')));
check('a reply cut short is noticed', (await page.locator('.pb-says').innerText()).includes('cut short'));
await page.click('.paste-back .btn.primary'); await wait(200);
check('and nothing missing from it is lost', (await state()).includes('2:Bridge[they reach the bridge] 3:Inn[big fight]') && (await state()).includes('he meets Mira'), await state());
await page.click('.toast button:has-text("Undo")'); await wait(200);
await paste(`BLOT STORY START\n# Arc: One [${code('Arc: One')}]\n[3333] they reach the bridge\nBLOT STORY END`);
await page.click('.pb-says input[type=checkbox]'); await page.click('.paste-back .btn.primary'); await wait(200);
check('ticking the box removes what was left out, but never a written chapter', /^ 1:One\[they reach the bridge\] 2:Cage\[\] ties 0$/.test(await state()), await state());
await page.click('.toast button:has-text("Undo")'); await wait(200);
check('and that can be undone too', await state() === start, await state());
// copied from the chat's own display: no hashes, no codes on some lines
await paste(`Arc: One [${code('Arc: One')}]\nChapter: Cage [${code('Chapter: Cage')}]\nhe meets Mira [[Mira]]\nKael wakes\n# Chapter: Bridge [${code('Chapter: Bridge')}]\nthey reach the bridge`);
await page.click('.paste-back .btn.primary'); await wait(200);
check('lines that lost their code are known by their words', await ev(() => __blot.S.p.plan.lines.length) === 5 && (await state()).includes('Cage[he meets Mira [[Mira]],Kael wakes]'), await state());
await page.click('.toast button:has-text("Undo")'); await wait(200);
await paste('just two\nplain lines');
check('ordinary text still pastes as lines', await page.locator('.paste-back').count() === 0 && await ev(() => __blot.S.p.plan.lines.length) === 6);
await page.click('.ol-bar button:has-text("Claude")'); await page.click('.menu button:has-text("Paste it back")'); await wait(200);
await page.fill('.paste-back textarea', 'nothing like a plan'); await wait(100);
check('text with no plan in it is refused kindly', (await page.locator('.paste-back').innerText()).includes('no story plan'));
check('no page errors', !errs.length, errs.join(' | '));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
await browser.close();
