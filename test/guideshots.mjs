// Takes the pictures for the user guide. "node test/guideshots.mjs" only checks that every step works;
// "node test/guideshots.mjs save" also writes them to src/guideimgs.js (then build again).
import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
const save = process.argv[2] === 'save';
const { browser, page, errs } = await open({ viewport: { width: 1300, height: 760 }, ctx: { colorScheme: 'light' } });
const wait = ms => page.waitForTimeout(ms);
const ids = await page.evaluate(() => {
  const { store, S } = __blot;
  for (const r of ['manuscript', 'notes']) for (const c of [...S.p.nodes[r].children]) store.purgeNode(c);
  S.p.name = 'The Lantern Gate';
  store.setPref('theme', 'paper');
  const a = store.addNode('manuscript', 'folder', { title: 'Arc 1: The Gate' });
  const ch1 = store.addNode(a, 'folder', { title: 'Chapter 1: Arrival' });
  const s1 = store.addNode(ch1, 'doc', { title: 'The gate opens', text: [
    'Kael stood at the edge of the bridge and counted the guards. Four on the wall, two by the winch, and one asleep against the old bell.',
    'He had come too early. =={g}Mira was already waiting==%%She should not know the way yet%%, her hood pulled low against the rain.',
    '“You said dawn,” she said.', '“I said before dawn.” He looked up at the Gate. The lanterns along the top burned a thin and patient blue, the way they did when something on the far side was listening.',
    'Neither of them spoke for a while. ==The rain moved off== toward the hills, and the bell gave one small note, though nobody had touched it.', 'Kael let out a breath.', '“Well,” he said. “It knows we are here.”'].join('\n') });
  const s2 = store.addNode(ch1, 'doc', { title: 'Mira speaks', text: 'Mira said nothing for a long while. Rain fell on the Gate.\nThen she took the key from her coat and put it in Kael’s hand.\n“My mother carried this across the whole valley,” she said. “She never told me what it opened.”' });
  const ch2 = store.addNode(a, 'folder', { title: 'Chapter 2: The long road' });
  store.addNode(ch2, 'doc', { title: 'Leaving', text: 'Everyone in the valley talked about Kael that night, and Brother Oren most of all.' });
  store.addNode(ch2, 'doc', { title: 'At the inn', text: 'Mira paid for one room and slept in the chair. Oren sat by the fire.' });
  const ch3 = store.addNode(a, 'folder', { title: 'Chapter 3: The key' });
  store.addNode(ch3, 'doc', { title: 'What it opened', text: 'Kael turned the key at the Gate. Oren watched from the bridge.' });
  store.addNode('notes', 'doc', { title: 'Kael', meta: { kind: 'Character', role: 'main' } });
  store.addNode('notes', 'doc', { title: 'Mira', meta: { kind: 'Character', role: 'side' } });
  store.addNode('notes', 'doc', { title: 'Oren', meta: { kind: 'Character', role: 'recurring' } });
  store.addNode('notes', 'doc', { title: 'Gate', meta: { kind: 'Place' } });
  const words = [820, 1140, 0, 640, 1310, 980, 450, 1220, 0, 760, 1050, 1400, 890, 610];
  S.p.settings.dailyGoal = 1000;
  S.p.sessions = words.map((w, i) => { const start = Date.now() - (words.length - i) * 864e5; return { id: 'g' + i, type: 'write', start, end: start + w * 3000, active: w * 3000, words: w, added: w, cut: 0, scenes: 1 }; }).filter(x => x.words);
  S.p.local.open = { ...S.p.local.open, [a]: true, [ch1]: true, [ch2]: true };
  S.ui.toasts = []; S.ui.insp = true;
  store.select(s1); return { s1, s2 };
});
await wait(700);
const pics = {};
const quiet = () => page.evaluate(() => { __blot.S.ui.toasts = []; __blot.store.emit(); });
// the picture, made smaller: the guide column is about 640 px wide
async function shot(name, sel, pad = 0) {
  await quiet(); await wait(120);
  let clip;
  if (sel) { const b = await page.locator(sel).first().boundingBox(); clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: Math.min(1300 - Math.max(0, b.x - pad), b.width + pad * 2), height: Math.min(760 - Math.max(0, b.y - pad), b.height + pad * 2) }; }
  const png = (await page.screenshot({ clip })).toString('base64');
  pics[name] = await page.evaluate(async b => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b; await im.decode();
    const w = Math.min(960, im.width), c = document.createElement('canvas');
    c.width = w; c.height = Math.round(im.height * w / im.width);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', .72);
  }, png);
}
const ui = o => page.evaluate(o => { Object.assign(__blot.S.ui, o); __blot.store.emit(); }, o);
await shot('binder');
await ui({ insp: false }); await wait(200);
await page.locator('.cm-note').first().click(); await wait(300);
check('note box', await page.locator('.note-pop').count() === 1);
await shot('note', '.note-pop', 130);
await ui({ note: null }); await wait(150);
await page.locator('button[title^="Page:"]').click(); await wait(200);
check('page box', await page.locator('.page-pop').count() === 1);
await shot('page', '.page-pop', 110);
await page.locator('.page-pop .btn.primary').click(); await wait(150);
await page.evaluate(() => __blot.store.setPref('theme', 'candle')); await wait(200);
await shot('night');
await page.evaluate(() => __blot.store.setPref('theme', 'paper'));
await ui({ focus: true, focusBar: true }); await wait(400);
check('focus settings', await page.locator('.focus-bar').count() === 1);
await shot('focus');
await ui({ focus: false, focusBar: false }); await wait(200);
await page.click('.b-tools button[title="Outline"]'); await wait(500);
for (const t of ['Label my folders as arcs', 'Add rows for my scenes']) { await page.click(`.dialog button:has-text("${t}")`); await wait(400); }
await page.evaluate(() => {
  const says = { 'Chapter 1: Arrival': 'Kael and Mira meet at the Gate before dawn', 'Mira speaks': 'She hands over her mother’s key', 'Chapter 2: The long road': 'They leave the valley, and Oren follows', 'Chapter 3: The key': 'The Gate opens for the wrong person' };
  const { S, store } = __blot;
  for (const r of S.p.rows) for (const [k, v] of Object.entries(says)) if ((r.text || S.p.nodes[r.link]?.title || '') === k) r.sum = v;
  for (const r of S.p.rows) if (!r.text && S.p.nodes[r.link]) r.text = S.p.nodes[r.link].title;
  store.emit();
});
await wait(300);
check('the outline has its arc and scenes', await page.locator('.dialog .orow').count() >= 9);
await shot('outline');
await page.click('.dialog .seg button:has-text("Cast")'); await wait(500); await shot('cast');
await page.evaluate(() => {
  const { S, store } = __blot, ch = S.p.rows.filter(r => r.level === 2), L = (id, text, r) => ({ id, text, links: [], at: r.id });
  S.p.plan = { lines: [L('a', 'Kael comes to the Gate before dawn', ch[0]), L('b', 'Mira is already there, and should not know the way', ch[0]), L('c', 'She gives Kael the key', ch[0]), L('d', 'They leave the valley with Oren behind them', ch[1]), L('e', 'Oren sees the key at the inn', ch[1]), L('f', 'Kael turns the key in the Gate', ch[2]), L('g', 'Oren was the one who locked it', ch[2])],
    strings: [{ id: 'x', a: 'c', b: 'f' }, { id: 'y', a: 'b', b: 'g' }] };
  store.touch();
});
await page.click('.dialog .seg button:has-text("Story")'); await wait(400);
check('the Story page has its marks', await page.locator('.st-mark.k2').count() === 3);
await shot('story');
await page.click('.dialog .seg button:has-text("Wall")'); await wait(400);
await page.click('.w-card[data-line] >> nth=1'); await wait(300);
check('the wall lights up a string', await page.locator('.w-string:not(.dim)').count() === 1);
await shot('wall');
await page.keyboard.press('Escape'); await wait(300);
await page.click('.b-tools button[title="Writing stats"]'); await wait(400); await shot('stats');
await page.keyboard.press('Escape'); await wait(200);
await page.evaluate(() => {
  const { S, store } = __blot, P = S.p, day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const up = id => P.nodes[id].parent, arc = up(up(S.sel)), more = ['Chapter 4: Low water', 'Chapter 5: The ferry', 'Chapter 6: Bright iron', 'Chapter 7: Home'];
  for (const title of more) store.addNode(store.addNode(arc, 'folder', { title }), 'doc', { title: 'Scene', text: 'word '.repeat(1400) });
  P.nodes[arc].children.forEach((id, i) => { for (const d of P.nodes[id].children) P.nodes[d].status = i < 5 ? 'Final' : 'First draft'; P.nodes[id].rel = { rr: day(i * 2 - 3), rrDone: i < 2, pat: day(i * 2 - 7), patDone: i < 4 }; });
  Object.assign(P.settings.sched, { start: day(-3), daily: 2, days: [1, 3, 5], ahead: 2 }); P.settings.goals = [{ id: 'a', kind: 'backlog', target: 5 }, { id: 'b', kind: 'patAhead', target: 2 }];
  store.touch(); store.openDialog('release');
});
await wait(400); check('the release tracker has its two cards', await page.locator('.rl-next').count() === 2); await shot('release');
await page.keyboard.press('Escape'); await wait(300);
await page.evaluate(id => { const { S, store } = __blot; S.ui.side = id; S.view = 'side'; store.emit(); document.activeElement?.blur(); }, ids.s2);
await wait(600); await shot('split');
check('all twelve pictures', Object.keys(pics).length === 12, Object.keys(pics).join());
if (save) fs.writeFileSync('src/guideimgs.js', '// made by test/guideshots.mjs\nexport const GUIDE_IMGS = {\n' + Object.entries(pics).map(([k, v]) => `  ${k}: '${v}',\n`).join('') + '};\n');
if (process.env.SHOT) for (const [k, v] of Object.entries(pics)) fs.writeFileSync(`${process.env.SHOT}/g-${k}.webp`, Buffer.from(v.split(',')[1], 'base64'));
console.log(errs.join('\n'));
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
