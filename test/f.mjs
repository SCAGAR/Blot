import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => {
  const { store, S } = __blot;
  const names = ['Mira', 'Trim', 'Gate', 'Warden'];
  const ch1 = S.p.nodes.manuscript.children[0];
  store.setText(S.p.nodes[ch1].children[0], 'Mira met Trim at the Gate. Mira smiled.\n\nSecond paragraph here.', 'import');
  for (let i = 2; i <= 7; i++) { const c = store.addNode('manuscript', 'folder', { title: 'Chapter ' + i }); store.addNode(c, 'doc', { title: 'Scene 1', text: names.filter((_, k) => (i + k) % 3 !== 0).map(n => `${n} walked. `.repeat(1 + (i * (k => k)(2)) % 4)).join('') + 'word '.repeat(i * 40) }); }
  window.__s1 = S.p.nodes[ch1].children[0];
});
await page.evaluate(async () => { const st = await import('data:text/javascript,export default 1'); });
// wiki entries + outline parts
await page.click('.b-tools button[title="Story wiki"]');
for (const [n, k] of [['Mira', 'Character'], ['Trim', 'Character'], ['Gate', 'Place'], ['Warden', 'Character']]) { await page.fill('.wiki-add input', n); await page.selectOption('.wiki-add select', k); await page.click('.wiki-add button[type=submit]'); await page.click('.w-page-bar button:has-text("All entries")'); }
await page.click('.d-head button[title="Close"]');
await page.click('.b-tools button[title="Outline"]');
await page.click('.ol-foot button:has-text("Add arcs from a template")');
await page.click('.menu button:has-text("Three acts")');
await ev(() => { const p = __blot.S.p; const a = p.rows.filter(r => r.level === 1), c = p.rows.filter(r => r.level === 2); p.rows = [a[0], c[0], c[1], c[2], a[1], c[3], c[4], a[2], c[5], c[6]]; __blot.store.touch(); });
await page.click('.dialog .seg button:has-text("Map")');
await wait(400);
check('map draws chapters on a timeline, the cast, and their strings', await page.locator('.map-node.ch').count() === 7 && await page.locator('.map-node.wk').count() === 4 && await page.locator('.map-edges .thread').count() === 4 && await page.locator('.map-edges .peg').count() >= 8, [await page.locator('.map-node.ch').count(), await page.locator('.map-node.wk').count(), await page.locator('.map-edges .thread').count(), await page.locator('.map-edges .peg').count()].join());
const xs = await page.$$eval('.map-node.ch', els => els.map(e => e.getBoundingClientRect().left));
check('chapters run left to right in order', xs.every((x, i) => !i || x > xs[i - 1]), xs.join());
const sides = await page.$$eval('.map-node.wk', els => els.map(e => e.classList.contains('up') ? 'up' : 'down'));
check('characters hang above the line, places below', sides.filter(x => x === 'up').length === 3 && sides.filter(x => x === 'down').length === 1, sides.join());
await page.screenshot({ path: 'test/threads.png' });
await page.click('.map-node.ch >> nth=2');
await wait(150);
check('tapping a chapter lights up its connections', await page.locator('.map.lit').count() === 1 && await page.locator('.map-node.wk.on').count() > 0 && await page.locator('.map-node.ch.sel').count() === 1);
await page.click('.map-node.ch >> nth=2');
await wait(200);
check('tapping a node opens that chapter', await ev(() => __blot.S.p.nodes[__blot.S.sel].title) === 'Chapter 3');

// pause
await page.click('.row:has-text("Scene 1") >> nth=0');
await page.click('.top .seg button:has-text("Editing")');
await page.click('.top button[title="Pause the editing timer"]');
const a0 = await ev(() => __blot.store.sessionActive());
await wait(1500); await page.mouse.move(600, 400); await page.click('.cm-content');
const a1 = await ev(() => __blot.store.sessionActive());
check('paused timer does not advance', a1 === a0 && (await page.textContent('.top')).includes('Paused'), `${a0} ${a1}`);
await page.click('.top button[title="Resume the editing timer"]');
await wait(1200);
check('resumed timer advances', await ev(() => __blot.store.sessionActive()) > a1);

// pen marks surface in the writing view
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p');
const pb = await page.locator('.mk-p >> nth=0').boundingBox();
await page.mouse.move(pb.x + 80, pb.y + 30); await page.mouse.down(); await page.mouse.move(pb.x + 200, pb.y + 34, { steps: 6 }); await page.mouse.up();
await wait(1000);
await page.click('.top .seg button[title="Write"]');
await wait(300);
check('writing view shows a pen-marks button', (await page.textContent('.fmt')).includes('1 pen mark'));
await page.click('.fmt .pen-hint'); await wait(600);
check('button shows the marks over the text', await ev(() => __blot.S.view) === 'edit' && await page.locator('.cm-ink-layer path').count() === 1);
await page.click('.fmt .pen-hint'); await wait(200);

// pop-out
await ev(() => { __blot.S.ui.binder = true; __blot.S.ui.pop = __s1; __blot.store.emit(); });
await wait(200);
check('pop-out shows the scene text', (await page.textContent('.pop')).includes('Mira met Trim'));
await page.click('.pop button[title^="Close the floating"]');

// themes
for (const t of ['terminal', 'synth', 'forest', 'ember', 'custom', 'black']) { await ev(t => __blot.store.setPref('theme', t), t); await wait(60); }
await ev(() => { __blot.store.setPref('theme', 'custom'); __blot.store.setPref('custom', { bg: '#102030', ink: '#e0f0ff', acc: '#ffaa00' }); });
await wait(100);
check('custom theme applies chosen colours', await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()) === '#102030' && await ev(() => getComputedStyle(document.querySelector('.main')).backgroundColor) === 'rgb(16, 32, 48)');
await ev(() => __blot.store.setPref('theme', 'synth')); await page.click('.top .seg button[title="Write"]'); await wait(200);
await page.screenshot({ path: 'test/synth.png' });
console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
