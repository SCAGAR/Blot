// Every window and inspector tab at two phone widths: no box squashed, no control past the edge.
import { open, check, failCount } from './lib.mjs';
await Promise.all([360, 412].map(async W => {
const { browser, page, errs } = await open({ viewport: { width: W, height: 780 }, ctx: { hasTouch: true, isMobile: true } });
const scan = name => page.evaluate(([name, W]) => { const out = [];
  for (const e of document.querySelectorAll('input:not([type=checkbox]):not([type=color]):not([type=radio]):not([type=file]):not([type=range]), select, textarea, button')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
    const top = document.querySelector('[role=dialog]'); if (top && !e.closest('[role=dialog]')) continue; if (!top && /insp/.test(name) && !e.closest('.insp')) continue;
    if (e.closest('.tbl.rel')) continue;
    let sc = false; for (let p = e.parentElement; p; p = p.parentElement) if (p.scrollWidth > p.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(p).overflowX) && !p.matches('.d-body,.i-body')) sc = true;
    const lab = (e.getAttribute('aria-label') || e.placeholder || e.title || e.innerText || e.className).slice(0, 30);
    if (!e.matches('button') && r.width < 50) out.push(`narrow ${Math.round(r.width)}: ${lab}`);
    if (!sc && (r.right > W + 1 || r.left < -1)) out.push(`off ${Math.round(r.left)}-${Math.round(r.right)}: ${lab}`);
  } return out.length ? `${W} ${name}: ` + [...new Set(out)].slice(0, 8).join(' | ') : ''; }, [name, W]).then(x => check(`${W} ${name}`, !x, x));
const ids = await page.evaluate(() => { const { S, store } = __blot; const ch = store.addNode('manuscript', 'folder', { title: 'A chapter with quite a long name' }); const a = store.addNode(ch, 'doc', { title: 'Scene', text: 'Kael ==walked==%%n%% on.' });
  const k = store.addNode('notes', 'doc', { title: 'Kael', text: 'Hero', meta: { kind: 'Character', role: 'main' } }); S.p.sessions = [{ id: 'x', type: 'write', start: Date.now() - 1e7, end: Date.now(), active: 6e5, words: 500, added: 500, cut: 0, scenes: 1 }]; S.p.plan = { lines: [{ id: 'l1', text: 'Kael walks to the old bridge in the rain', links: [], at: S.p.rows[0]?.id }, { id: 'l2', text: 'and then the bridge falls', links: [], at: '' }], strings: [{ id: 's1', a: 'l1', b: 'l2' }] }; store.touch(); S.ui.wallSel = 'l1'; S.ui.toasts = []; store.select(a); return { ch, a, k }; });
const ui = async o => { await page.evaluate(o => { Object.assign(__blot.S.ui, o); __blot.S.ui.toasts = []; __blot.store.emit(); }, o); await page.waitForTimeout(250); };
for (const d of ['stats', 'outline', 'wiki', 'release', 'compile', 'projects', 'replace']) { await ui({ binder: false, insp: false, wpage: null, dialog: { name: d } }); await scan(d);
  if (d === 'outline') for (const t of ['Story', 'Wall', 'Cast']) { await page.click(`.dialog .seg button:has-text("${t}")`); await page.waitForTimeout(250); await scan('outline ' + t); if (t === 'Story') { await page.click('.ol-bar button:has-text("Claude")'); await page.click('.menu button:has-text("Paste it back")'); await page.waitForTimeout(200); await scan('paste back'); await page.click('.paste-back button:has-text("Cancel")'); } }
  if (d === 'wiki') { for (const v of ['gallery', 'table']) { await ui({ wview: v }); await scan('wiki ' + v); } await ui({ wpage: ids.k }); await scan('wiki page'); } if (d === 'stats') { await page.click('.tbl button:has-text("Edit")'); await scan('stats edit'); } }
for (const t of ['Look', 'Writing', 'Project', 'Files and backups', 'Guide']) { await ui({ dialog: { name: 'settings' } }); await page.click(`.dialog .seg button:has-text("${t}")`); await page.waitForTimeout(150); await scan('settings ' + t); }
await ui({ dialog: null });
for (const t of ['info', 'notes', 'marks', 'check', 'wiki', 'hist']) { await ui({ insp: true, tab: t }); await scan('insp ' + t); }
await ui({ insp: false, palette: true }); await scan('search');
await ui({ palette: false, wpage: null, wview: 'list', dialog: { name: 'wiki' } });
await page.tap('.wiki-add button[type=submit]'); check(`${W} Create page with no name goes to the name box`, await page.evaluate(() => document.activeElement === document.querySelector('.wiki-add input')));
await page.fill('.wiki-add input', 'Aethur'); await page.tap('.wiki-add button[type=submit]'); await page.waitForTimeout(200);
check(`${W} and with one it makes the page`, await page.evaluate(() => Object.values(__blot.S.p.nodes).some(n => n.title === 'Aethur' && n.kind === 'Character')));
check(`${W} no errors`, !errs.length, errs.join('; '));
await browser.close(); }));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
