// Folding the plan: the Story page and the outline fold alike, an arc takes its sub-arcs with it, and nothing is lost.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 900 } });
const ev = (f, x) => page.evaluate(f, x), wait = (ms = 200) => page.waitForTimeout(ms);
await ev(() => {
  const { S, store } = __blot, p = S.p, ln = []; p.followOutline = false; p.rows.length = 0;
  let k = 0; const id = t => t.toLowerCase().replace(/\W+/g, '-');
  const row = (level, text, sub) => { const r = { id: id(text), level, text, notes: '', link: '', color: '', ...(sub ? { tier: 'sub' } : {}) }; p.rows.push(r); return r; };
  const ch = t => { const r = row(2, t); for (let i = 0; i < 2; i++) ln.push({ id: 'l' + ++k, text: `${t} line ${i}`, links: [], at: r.id }); const s = row(3, t + ' scene'); ln.push({ id: 'l' + ++k, text: t + ' scene line', links: [], at: s.id }); };
  row(1, 'Storm'); ch('Landfall'); row(1, 'Captain', 1); ch('Clue'); row(1, 'Harbour'); ch('Home'); row(1, 'Romance', 1); ch('Letters'); row(1, 'Coda');
  p.plan = { lines: ln, strings: [] }; S.ui.olview = 'plan'; S.ui.dialog = { name: 'outline' }; store.touch();
});
await page.addStyleTag({ content: '.toasts { display: none !important; }' }); await wait(400);
const marks = () => ev(() => [...document.querySelectorAll('.st-sec')].map(x => x.dataset.mark).join(' '));
const vis = () => ev(() => [...document.querySelectorAll('.orow')].map(x => x.dataset.orid).join(' '));
const rows = () => ev(() => __blot.S.p.rows.map(r => r.id).join(' '));
const fold = async what => { await page.click('.ol-bar button:has(span:text-is("Fold"))'); await wait(120); await page.click(`.menu >> text="${what}"`); await wait(); };
const view = async v => { await ev(v => { __blot.S.ui.olview = v; __blot.store.emit(); }, v); await wait(); };
const ALL = await rows(), LINES = await ev(() => JSON.stringify(__blot.S.p.plan.lines));

// Story
await page.click('.fold[aria-label="Collapse Storm"]'); await wait();
check('folding an arc hides its chapters, scenes and sub-arcs', await marks() === 'storm harbour home home-scene romance letters letters-scene coda', await marks());
check('and says what it holds', await page.innerText('[data-mark=storm] .st-in') === '1 sub-arc, 2 chapters, 6 lines', await page.innerText('[data-mark=storm] .st-in'));
check('something with nothing in it has no arrow', await page.locator('[data-mark=coda] button.fold').count() === 0);
await page.click('.fold[aria-label="Collapse Letters"]'); await wait();
check('a chapter folds to its heading', !(await page.innerText('[data-mark=letters]')).includes('What happens') && await page.locator('[data-mark=letters] .pl-line').count() === 0 && await page.locator('[data-mark=letters-scene]').count() === 0);
await page.click('[data-line=l9] textarea'); await page.keyboard.press('End'); await page.keyboard.press('ArrowDown'); await wait(80);
check('the arrow key from the last open line does not get lost in a fold', await ev(() => document.activeElement.closest('[data-line]')?.dataset.line) === 'l9');
await view('outline');
check('the outline shows the same folds', await vis() === 'storm harbour home home-scene romance letters coda', await vis());
check('a folded row is only its heading and what it holds', await page.locator('[data-orid=letters] .chip:visible').count() === 1 && await page.innerText('[data-orid=storm] .fold-in') === '1 sub-arc, 2 chapters');

// the whole plan at once
await fold('Arcs only'); check('Fold, Arcs only', await vis() === 'storm harbour coda', await vis());
await page.click('.fold[aria-label="Expand Storm"]'); await wait(); check('opening one arc then shows its chapters and sub-arcs, still folded', await vis() === 'storm landfall captain harbour coda', await vis());
await fold('Arcs and sub-arcs'); check('Fold, Arcs and sub-arcs', await vis() === 'storm landfall captain harbour home romance coda', await vis());
await fold('Down to chapters'); check('Fold, Down to chapters', await vis() === 'storm landfall captain clue harbour home romance letters coda', await vis());
await fold('Everything'); check('Fold, Everything', await vis() === ALL, await vis());

// Unfold, in one tap
const unf = page.locator('.ol-bar button:has(span:text-is("Unfold"))');
check('nothing folded, no Unfold button', await unf.count() === 0);
await fold('Arcs only'); await page.click('.fold[aria-label="Expand Storm"]'); await wait();
await unf.click(); await wait(); check('Unfold opens everything in one tap, and goes away', await vis() === ALL && await unf.count() === 0, await vis());
await ev(() => [...document.querySelectorAll('.toast button')].find(b => b.textContent === 'Fold again').click()); await wait();
check('Fold again puts the folds back as they were', await vis() === 'storm landfall captain harbour coda', await vis());
await unf.click(); await view('plan'); await page.click('.fold[aria-label="Collapse Letters scene"]'); await wait();
check('it is there on the Story page for a scene folded over its lines', await unf.count() === 1);
await unf.click(); await wait(); check('and opens it', await marks() === ALL && await page.locator('.pl-line').count() === 12); await view('outline');

// moving a folded arc
await fold('Arcs only'); await page.click('[data-orid=harbour] .otext'); await page.keyboard.press('Alt+ArrowUp'); await wait();
const UP = 'harbour home home-scene romance letters letters-scene storm landfall landfall-scene captain clue clue-scene coda';
check('Alt+Up takes a folded arc and its sub-arcs over the one above, whole', await rows() === UP && await vis() === 'harbour storm coda', await rows());
await page.keyboard.press('Alt+ArrowDown'); await wait(); check('Alt+Down puts it back', await rows() === ALL, await rows());
const drag = async (a, b, below) => { const g = await page.locator(`[data-orid="${a}"] .grip`).boundingBox(), t = await page.locator(`[data-orid="${b}"]`).boundingBox(); await page.mouse.move(g.x + 5, g.y + 8); await page.mouse.down(); await page.mouse.move(g.x + 20, g.y + 20, { steps: 4 }); await wait(350); await page.mouse.move(t.x + 200, t.y + (below ? t.height - 3 : 3), { steps: 6 }); await wait(80); await page.mouse.up(); await wait(250); };
await drag('storm', 'harbour', true);
check('dragging a folded arc past another folded one keeps both whole', await rows() === UP, await rows());
await page.click('.dialog [title^="Undo"]'); await wait(); check('Undo puts it back, and the folds stay', await rows() === ALL && await vis() === 'storm harbour coda', await vis());
await page.click('[data-orid=harbour] .otext'); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await wait();
check('Enter on a folded arc starts a new one after all of it', (await rows()).startsWith(ALL.replace(' coda', ' ')) && await ev(() => __blot.S.p.rows.length === 14 && __blot.S.p.rows[12].level === 1 && !__blot.S.p.rows[12].text));
await page.keyboard.press('Backspace'); await wait(); check('and Backspace takes it away', await rows() === ALL, await rows());

// being sent to something folded away opens it
await ev(() => { __blot.S.ui.focusRow = { id: 'clue-scene' }; __blot.store.emit(); }); await wait();
check('a row you are sent to is opened up, and only that far', await vis() === 'storm landfall captain clue clue-scene harbour coda' && await ev(() => document.activeElement.closest('.orow')?.dataset.orid) === 'clue-scene', await vis());
await fold('Arcs only'); await view('plan');
await ev(() => { __blot.S.ui.focusLine = { id: 'l12' }; __blot.store.emit(); }); await wait();
check('so is a line on the Story page', await ev(() => document.activeElement.closest('[data-line]')?.dataset.line) === 'l12');

// nothing lost
await fold('Arcs only'); await page.click('.st-hint'); await page.keyboard.press('Control+a'); await wait(100);
check('Ctrl+A still picks the whole plan, folded or not', /12 picked/.test(await page.innerText('.ol-bar')), await page.innerText('.ol-bar'));
check('folding changed no line', await ev(() => JSON.stringify(__blot.S.p.plan.lines)) === LINES);
await wait(1500); await page.reload(); await page.waitForSelector('.app'); await wait(500);
await ev(() => { __blot.S.ui.olview = 'plan'; __blot.S.ui.dialog = { name: 'outline' }; __blot.store.emit(); }); await wait(300);
check('folds are remembered', await marks() === 'storm harbour coda', await marks());

// arcs that are folders in the binder, with the manuscript following the outline
const f = await ev(async () => {
  const { S, store } = __blot, w = () => new Promise(r => setTimeout(r, 150)), mk = (p, t, tier) => store.addNode(p, 'folder', { title: t, ...(tier ? { meta: { tier } } : {}) });
  S.p.rows.length = 0; S.p.plan.lines.length = 0; S.p.followOutline = true;
  const out = {};
  for (const a of ['A', 'B']) { const arc = mk('manuscript', a, 'arc'), c = mk(arc, a + '1'); store.addNode(c, 'doc', { title: 's', text: 'x' }); const sub = mk(arc, a + 'sub', 'subarc'), d = mk(sub, a + '2'); store.addNode(d, 'doc', { title: 's', text: 'y' }); out[a] = arc; }
  store.touch(); await w(); return out;
});
await view('outline'); await fold('Arcs only');
const names = () => ev(() => { const { S } = __blot; return S.p.rows.map(r => r.text || S.p.nodes[r.link || r.folder]?.title).filter(t => /^[AB]/.test(t)).join(' '); });
const was = await names(), bid = await ev(f => __blot.S.p.rows.find(r => r.folder === f.B).id, f);
await page.click(`[data-orid="${bid}"] .otext`); await page.keyboard.press('Alt+ArrowUp'); await wait(300);
check('a folded arc that is a folder moves with its sub-arc folder, in the binder too', was === 'A A1 Asub A2 B B1 Bsub B2' && await names() === 'B B1 Bsub B2 A A1 Asub A2' && await ev(f => { const c = __blot.S.p.nodes.manuscript.children; return c.indexOf(f.B) < c.indexOf(f.A); }, f), was + ' -> ' + await names());
const binder = () => ev(() => { const { S } = __blot, t = id => { const n = S.p.nodes[id], k = (n.children || []).filter(c => S.p.nodes[c].type === 'folder'); return n.title + (k.length ? '(' + k.map(t).join(' ') + ')' : ''); }; return S.p.nodes.manuscript.children.filter(c => /^[AB]/.test(S.p.nodes[c].title)).map(t).join(' '); });
const HOME = 'A(A1 Asub(A2)) B(B1 Bsub(B2))', SWAP = 'B(B1 Bsub(B2)) A(A1 Asub(A2))';
const step = async (name, want) => { await wait(300); const [b, r] = [await binder(), await names()]; check(name, b === want && r === want.replace(/[()]/g, ' ').replace(/ +/g, ' ').trim(), b + ' | ' + r); };
await step('every chapter is still in its own folder', SWAP);
await page.click('.dialog [title^="Undo"]'); await step('Undo puts the folders back as well', HOME);
await page.click('.dialog [title^="Redo"]'); await step('and Redo', SWAP);
await page.click('.dialog [title^="Undo"]'); await fold('Everything');
await page.click(`[data-orid="${bid}"] .otext`); await page.keyboard.press('Alt+ArrowUp'); await step('an open arc that is a folder moves whole too', SWAP);
await page.click(`[data-orid="${bid}"] .otext`); await page.keyboard.press('Alt+ArrowDown'); await step('and back down', HOME);
const rid = t => ev(t => { const { S } = __blot; return S.p.rows.find(r => S.p.nodes[r.folder || r.link]?.title === t).id; }, t);
await drag(await rid('B'), await rid('A1'), true); await step('dropped in the middle of another arc, it lands after or before it, never broken up', HOME);
await drag(await rid('B'), await rid('A'), false); await step('dragged above the first arc', SWAP);
await page.click('.dialog [title^="Undo"]'); await step('Undo again', HOME);
await drag(await rid('Bsub'), await rid('A2'), true); await wait(200);
await step('a sub-arc dragged into another arc takes its chapters into that folder', 'A(A1 Asub(A2) Bsub(B2)) B(B1)');
await page.click('.dialog [title^="Undo"]'); await step('Undo brings the sub-arc home', HOME);
await drag(await rid('A1'), await rid('B1'), true); await step('a chapter dragged to another arc goes into its folder', 'A(Asub(A2)) B(B1 A1 Bsub(B2))');
await page.click('.dialog [title^="Undo"]'); await step('and Undo takes it back to its own', HOME);
await ev(() => { const { S, store } = __blot, i = S.p.rows.findIndex(r => r.text === 'B'); S.p.rows.splice(i + 1, 0, { id: 'pl', level: 2, text: 'B planned', notes: '', link: '', color: '' }, { id: 'pls', level: 3, text: 'B planned scene', notes: '', link: '', color: '' }); store.touch(); }); await wait(300);
check('a chapter planned at the start of a folder arc stays in it', await names() === 'A A1 Asub A2 B B planned B planned scene B1 Bsub B2', await names());
await fold('Arcs only'); await page.click(`[data-orid="${bid}"] .otext`); await page.keyboard.press('Alt+ArrowUp'); await wait(300);
check('and moves with it', await names() === 'B B planned B planned scene B1 Bsub B2 A A1 Asub A2' && await binder() === SWAP, await names());
check('no errors', !errs.length, errs.join('; '));
await browser.close();
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
