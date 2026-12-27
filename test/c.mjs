import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => { delete window.showSaveFilePicker; });
await ev(() => {
  const { store, S } = __blot;
  const ch1 = S.p.nodes.manuscript.children[0];
  const s1 = S.p.nodes[ch1].children[0];
  store.setMeta(ch1, { title: 'The Gate' });
  store.setText(s1, 'The gate was *very* tall & wide. She just stared, really quietly.\n\nIt seemed to hum. The gate gate shook.\n\n“You came,” it said.', 'import');
  const s2 = store.addNode(ch1, 'doc', { title: 'Inside', text: 'Inside it was ==cold==%%#Pacing slow here%%. **Nothing** moved.\n\n> SYSTEM: Level up.\n\n***\n\nA new day <dawned>.' });
  const ch2 = store.addNode('manuscript', 'folder', { title: 'Aftermath' });
  const s3 = store.addNode(ch2, 'doc', { title: 'Later', text: 'Later, much later.' });
  S.p.author = 'Pen Name';
  window.__ids = { ch1, s1, s2, ch2, s3 };
  store.select(s1);
});
await wait(200);

// ---------- compile ----------
async function compile(format) {
  await page.click('.b-tools button[title="Compile and export"]');
  await page.selectOption('.dialog select:not([aria-label="Saved compile setups"]) >> nth=0', format);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.d-foot .btn.primary')]);
  const p = `/tmp/out.${format}`;
  await dl.saveAs(p);
  await page.click('.d-head button[title="Close"]');
  return p;
}
const md = fs.readFileSync(await compile('md'), 'utf8');
console.log('--- md ---\n' + md);
check('md: headings, separators, notes stripped', md.includes('# The Gate') && md.includes('# Aftermath') && md.includes('* * *') && md.includes('Inside it was cold. **Nothing** moved.') && !md.includes('%%') && md.includes('> SYSTEM: Level up.'));
const txt = fs.readFileSync(await compile('txt'), 'utf8');
check('txt: markup removed', txt.includes('The gate was very tall & wide.') && !txt.includes('*very*'));
const html = fs.readFileSync(await compile('html'), 'utf8');
check('html: escaped and formatted', html.includes('<em>very</em> tall &amp; wide') && html.includes('<blockquote>') && html.includes('&lt;dawned&gt;'));
const docx = await compile('docx');
fs.copyFileSync(docx, '/tmp/out_ms.docx');

// Royal Road copy from the binder menu
await page.click('.row:has-text("The Gate") >> nth=0', { button: 'right' });
await page.click('.menu button:has-text("Copy for Royal Road")');
await wait(300);
const clip = await ev(async () => { const items = await navigator.clipboard.read(); const out = {}; for (const it of items) for (const t of it.types) out[t] = await (await it.getType(t)).text(); return out; });
check('Royal Road copy: rich text on clipboard, no heading, no notes', (clip['text/html'] || '').includes('<em>very</em>') && !(clip['text/html'] || '').includes('<h1>') && !(clip['text/html'] || '').includes('slow here') && (clip['text/plain'] || '').includes('The gate was very tall'), JSON.stringify(clip).slice(0, 300));

// ---------- editing mode ----------
await page.click('.row:has-text("Scene 1")');
await page.click('.top .seg button:has-text("Editing")');
await wait(100);
check('editing mode on', await ev(() => __blot.S.mode === 'edit' && __blot.S.session?.type === 'edit'));
await page.click('.cm-content');
await page.keyboard.press('Control+Home');
for (let i = 0; i < 9; i++) await page.keyboard.press('Control+ArrowRight');
await page.keyboard.type(' truly');
await wait(400);
let pr = await ev(() => ({ pos: __blot.S.p.pass.scenes[__ids.s1]?.pos, prog: __blot.store.passProgress(), cover: __blot.S.session.cover[__ids.s1] }));
check('pass tracks furthest cursor', pr.pos > 30 && pr.prog.got > 0 && pr.prog.got < pr.prog.total, JSON.stringify(pr));
check('binder shows progress ring', await page.locator('.r-prog').count() >= 1);
await page.click('.fmt button:has-text("Done, choose next")');
await wait(200);
pr = await ev(() => ({ done: __blot.S.p.pass.scenes[__ids.s1].done, sel: __blot.S.sel === __ids.s1, binder: __blot.S.ui.binder }));
check('done marks the scene and opens the binder to choose the next', pr.done && pr.sel && pr.binder, JSON.stringify(pr));
await ev(() => { __blot.S.session.active += 6 * 60000; });
await page.click('.top .seg button:has-text("Writing")');
await wait(300);
const parked = await ev(() => ({ parked: !!__blot.S.parked, summary: !!__blot.S.ui.summary, label: [...document.querySelectorAll('.top .seg button')].map(b => b.textContent).join('|') }));
check('switching to Writing pauses the editing timer instead of ending it', parked.parked && !parked.summary && /Paused/.test(parked.label), JSON.stringify(parked));
await page.click('.top .seg button:has-text("Paused")'); await wait(300);
const resumed = await ev(() => ({ type: __blot.S.session?.type, active: __blot.S.session?.active, paused: __blot.S.session?.paused }));
check('switching back carries on with the same session', resumed.type === 'edit' && resumed.active >= 360000 && !resumed.paused, JSON.stringify(resumed));
await page.click('.top button[title^="Finish this editing session"]');
await page.waitForSelector('.dialog:has-text("Editing session")');
const sum = await page.textContent('.dialog:has-text("Editing session")');
console.log('summary:', sum.replace(/\s+/g, ' ').slice(0, 220));
const sess = await ev(() => __blot.S.p.sessions.at(-1));
check('edit session recorded with time and words got through', sess.type === 'edit' && sess.active >= 360000 && sess.covered >= 20 && sess.added === 1, JSON.stringify(sess));
await page.click('.dialog .btn.primary');
await page.screenshot({ path: 'test/edit.png' });

// ---------- stats ----------
await ev(() => { const p = __blot.S.p, d = 86400000, now = Date.now(); for (let i = 1; i < 20; i++) { if (i % 5 === 0) continue; p.sessions.push({ id: 'w' + i, type: 'write', start: now - i * d, end: now - i * d + 3e6, active: 3e6, added: 400 + (i * 137) % 900, cut: 20, words: 380 + (i * 137) % 900, scenes: 1 }); if (i % 3 === 0) p.sessions.push({ id: 'e' + i, type: 'edit', start: now - i * d + 4e6, end: now - i * d + 6e6, active: (20 + i * 3) * 60000, added: 5, cut: 40, words: -35, covered: 1500, scenes: 2 }); } p.sessions.sort((a, b) => a.start - b.start); __blot.store.setText(__ids.s3, __blot.S.texts[__ids.s3] + ' ' + 'word '.repeat(640), 'user'); });
await page.click('.b-tools button[title="Writing stats"]');
await page.waitForSelector('.chart svg');
check('two charts, one measure each', await page.locator('.chart svg').count() === 2);
const box = await page.locator('.chart svg >> nth=0').boundingBox();
await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5);
await wait(100);
check('chart tooltip on hover', await page.locator('.tip').count() === 1, '');
console.log('tip:', await page.textContent('.tip'));
await page.screenshot({ path: 'test/stats.png' });
await page.click('.dialog button:has-text("Show as a table")');
check('table view', await page.locator('.dialog table.tbl').count() >= 1);
await page.click('.d-head button[title="Close"]');

// ---------- release tracker ----------
await ev(() => { for (const id of [__ids.s1, __ids.s2]) __blot.store.setMeta(id, { status: 'Final' }); });
await page.click('.b-tools button[title="Release tracker"]');
await page.fill('.dialog input[type=date] >> nth=0', '2026-12-01');
await page.click('.dialog button:has-text("Fill in dates")');
await wait(150);
const rel = await ev(() => __blot.S.p.nodes.manuscript.children.map(c => __blot.S.p.nodes[c].rel?.rr));
check('schedule fills dates', rel[0] === '2026-12-01' && rel[1] === '2026-12-02', JSON.stringify(rel));
check('readiness counts polished chapters', (await page.textContent('.dialog .pass')).includes('1 of 25'), await page.textContent('.dialog .pass'));
await page.screenshot({ path: 'test/release.png' });
await page.click('.d-head button[title="Close"]');
const sched = await ev(() => { /* schedule maths: 3 daily then Mon/Wed/Fri */ return null; });

// ---------- prose lens ----------
await page.click('.row:has-text("Scene 1")');
await page.click('.fmt button[title="Prose lens"]');
await wait(300);
const lens = await ev(() => ({ f: document.querySelectorAll('.lens-filter').length, a: document.querySelectorAll('.lens-adverb').length, m: document.querySelectorAll('.lens-mech').length }));
check('lens flags filter words, adverbs, doubled word', lens.f >= 3 && lens.a >= 2 && lens.m >= 1, JSON.stringify(lens));
await page.screenshot({ path: 'test/lens.png' });

// ---------- grammar (server mocked) ----------
let sent = null;
await page.route('**/v2/check', async route => {
  sent = route.request().postData();
  const data = JSON.parse(new URLSearchParams(sent).get('data'));
  const full = data.annotation.map(a => a.text ?? a.markup).join('');
  const at = full.indexOf('shook');
  await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ matches: [{ message: 'Possible wrong verb.', shortMessage: 'Verb', offset: at, length: 5, replacements: [{ value: 'shuddered' }], rule: { issueType: 'grammar', category: { id: 'GRAMMAR', name: 'Grammar' } } }] }) });
});
await page.click('.check button:has-text("Check this scene")');
await page.click('.dialog.small .btn.primary');
await page.waitForSelector('.gram-item');
check('grammar: markup sent as markup', sent.includes('markup') && decodeURIComponent(sent).includes('"markup":"*"'));
check('grammar result underlined in text', await page.locator('.cm-content .gram').count() >= 1);
await page.click('.gram-item .tag:has-text("shuddered")');
await wait(200);
check('grammar suggestion applied', (await ev(() => __blot.S.texts[__ids.s1])).includes('gate gate shuddered.'), await ev(() => __blot.S.texts[__ids.s1]));
await page.unroute('**/v2/check');

// ---------- markup (ink) ----------
await page.click('.row:has-text("Inside")');
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p');
const pb = await page.locator('.mk-p >> nth=0').boundingBox();
const draw = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8 + Math.sin(i) * 3); await page.mouse.up(); };
await draw(pb.x + 80, pb.y + 30, pb.x + 260, pb.y + 34);
await draw(pb.x + 660, pb.y + 10, pb.x + 800, pb.y + 26);
await wait(900);
check('ink strokes drawn on first paragraph', await page.locator('.mk-p >> nth=0 >> .mk-ink path').count() === 2);
await page.screenshot({ path: 'test/markup.png' });
// edit the inked paragraph in the editor, then add a paragraph above it; ink must follow
const toWrite = async () => { await page.click('.top .seg button[title="Write"]'); await wait(300); };
const toMarkup = async () => { await page.click('.top .seg button[title^="Markup: handwrite"]'); await page.waitForSelector('.mk-p'); await wait(400); };
await toWrite();
await page.click('.cm-content');
await page.keyboard.press('Control+Home');
await page.keyboard.type('Now ');
await wait(400);
await toMarkup();
check('ink stays after editing its paragraph', await page.locator('.mk-p >> nth=0 >> .mk-ink path').count() === 2);
await toWrite();
await page.click('.cm-content');
await page.keyboard.press('Control+Home');
await page.keyboard.type('A brand new opening line.');
await page.keyboard.press('Enter');
await wait(500);
// pen marks over the text, on the paragraph they belong to
await page.click('.pen-hint');
await wait(700);
check('pen marks show over the text', await page.locator('.cm-ink-layer path').count() === 2);
const geo = await ev(() => { const svg = document.querySelector('.cm-ink-layer svg'), lines = [...document.querySelectorAll('.ed-host .cm-line')]; return { ink: svg.getBoundingClientRect().top, l0: lines[0].getBoundingClientRect().top, l1: lines[1].getBoundingClientRect().top }; });
check('the marks sit on the second paragraph now', Math.abs(geo.ink - geo.l1) < 3, JSON.stringify(geo));
await page.screenshot({ path: 'test/overlay.png' });
await page.click('.pen-hint');
await wait(200);
check('and hide again', await page.locator('.cm-ink-layer path').count() === 0);
await toMarkup();
const counts = await ev(() => [...document.querySelectorAll('.mk-p')].map(p => p.querySelectorAll('.mk-ink path').length));
check('ink follows its paragraph when one is added above', counts[0] === 0 && counts[1] === 2, JSON.stringify(counts));
await wait(900);
await page.reload(); await page.waitForSelector('.app'); await wait(500);
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p'); await wait(400);
const again = await ev(() => [...document.querySelectorAll('.mk-p')].map(p => p.querySelectorAll('.mk-ink path').length));
check('ink survives a reload', again[1] === 2, JSON.stringify(again));
// clear paragraph
await page.click('.mk-done');
await wait(200);
check('tick clears a paragraph’s ink', await page.locator('.mk-ink path').count() === 0);

// ---------- themes + small screen ----------
await page.evaluate(() => __blot.store.setPref('theme', 'ink'));
await wait(200);
check('night theme applied', await ev(() => document.documentElement.dataset.theme) === 'ink');
await page.click('.top .seg button[title="Write"]');
await page.click('.row:has-text("Scene 1")');
await wait(300);
await page.screenshot({ path: 'test/night.png' });
await page.setViewportSize({ width: 800, height: 1100 });
await wait(300);
await page.screenshot({ path: 'test/narrow.png' });

console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
