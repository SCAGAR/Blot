// The Outline and the wiki are whole pages on a phone (upright and sideways) and windows on a tablet.
import { open, check, failCount } from './lib.mjs';
await Promise.all([[360, 780, true], [412, 860, true], [860, 412, true], [1200, 750, false]].map(async ([w, h, page_]) => {
  const { browser, page, errs } = await open({ viewport: { width: w, height: h }, ctx: { hasTouch: true, isMobile: true } });
  const wait = ms => page.waitForTimeout(ms), n = `${w}x${h}`;
  await page.evaluate(() => {
    const { S, store } = __blot;
    for (let i = 0; i < 30; i++) { const c = store.addNode('manuscript', 'folder', { title: 'Chapter with a name ' + i }); store.addNode(c, 'doc', { title: 'Scene', text: 'Kael and Mira walked.' }); }
    for (let i = 0; i < 25; i++) store.addNode('notes', 'doc', { title: i ? 'Person ' + i : 'Kael', text: 'x', meta: { kind: 'Character', role: 'main' } });
    S.ui.binder = false; S.ui.insp = false; S.ui.dialog = { name: 'outline' }; store.emit();
  });
  await wait(300);
  await page.addStyleTag({ content: '.toasts { display: none !important; }' });
  for (const v of ['plan', 'wall', 'outline', 'cast']) {
    await page.evaluate(v => { __blot.S.ui.olview = v; __blot.store.emit(); }, v); await wait(250);
    const r = await page.evaluate(() => {
      const d = document.querySelector('.overlay > .dialog'), b = d.getBoundingClientRect(), all = [d, ...d.querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2);
      all.forEach(e => { e.scrollTop = 400; });
      const x = d.querySelector('.d-head .btn'), xb = x.getBoundingClientRect(), hit = document.elementFromPoint(xb.x + xb.width / 2, xb.y + xb.height / 2);
      const tabs = d.querySelector('.th-pick .seg').getBoundingClientRect(), redo = d.querySelector('.th-pick [title^="Redo"]').getBoundingClientRect();
      const t = document.elementFromPoint(tabs.x + 20, tabs.y + tabs.height / 2);
      return { full: b.x === 0 && b.y === 0 && b.width === innerWidth && b.height === innerHeight, x: x.contains(hit), scrolled: all.length, tabTop: tabs.top, tabHit: !!t?.closest('.th-pick .seg'), row: Math.abs(tabs.top + tabs.height / 2 - xb.top - xb.height / 2) < 8, clear: redo.right <= xb.left, w: document.documentElement.scrollWidth };
    });
    check(`${n} ${v}: ${page_ ? 'fills the screen' : 'stays a window'}`, r.full === page_, JSON.stringify(r));
    if (!page_) continue;
    check(`${n} ${v}: the tabs stay on the top row with the ×, after scrolling too`, r.x && r.tabHit && r.tabTop >= 0 && r.row && r.clear && r.w <= w, JSON.stringify(r));
    if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}_${n}_${v}.png` });
  }
  await page.goBack().catch(() => {}); await wait(250);
  check(`${n} Back closes it`, await page.evaluate(() => !__blot.S.ui.dialog && !document.querySelector('.overlay')));
  await page.evaluate(() => { __blot.S.ui.dialog = { name: 'outline' }; __blot.store.emit(); }); await wait(200);
  await page.tap('.overlay > .dialog > .d-head .btn'); await wait(200);
  check(`${n} the × closes it`, await page.evaluate(() => !document.querySelector('.overlay')));
  // the wiki: its three lists and one page
  for (const v of ['list', 'gallery', 'table', 'page']) {
    await page.evaluate(v => { const { S, store } = __blot; S.ui.wview = v === 'page' ? 'list' : v; S.ui.wpage = v === 'page' ? Object.values(S.p.nodes).find(x => x.title === 'Kael').id : null; S.ui.dialog = { name: 'wiki' }; store.emit(); }, v); await wait(250);
    const r = await page.evaluate(() => {
      const d = document.querySelector('.overlay > .dialog'), b = d.getBoundingClientRect(), box = e => e.getBoundingClientRect();
      const x = box(d.querySelector('.d-head .btn')), bar = d.querySelector('.w-page-bar') || d.querySelector('.wiki-add');
      const under = [...d.querySelectorAll('.d-body :is(button, input, select)')].filter(e => { const r = box(e); return r.width && r.left < x.right && r.right > x.left && r.top < x.bottom && r.bottom > x.top; }).map(e => e.title || e.placeholder || e.innerText);
      const wbar = d.querySelector('.wiki-bar'), tile = d.querySelector('.w-tile');
      const line = wbar ? [...wbar.children].filter(e => !e.matches('.tags, .spacer')).map(e => box(e).top + box(e).height / 2) : [0];
      const off = [...d.querySelectorAll('.wiki-add *, .wiki-bar *, .w-page-bar *')].filter(e => box(e).right > innerWidth + 1).length;
      return { full: b.x === 0 && b.y === 0 && b.width === innerWidth && b.height === innerHeight, under, row: Math.abs(box(bar.querySelector('input, button')).top - x.top) < 10, line: Math.max(...line) - Math.min(...line), tile: tile && box(tile).height, off };
    });
    check(`${n} wiki ${v}: ${page_ ? 'fills the screen' : 'stays a window'}`, r.full === page_, JSON.stringify(r));
    if (v === 'gallery') check(`${n} wiki gallery: the tiles are whole, however many there are`, r.tile > 150, JSON.stringify(r));
    if (!page_) continue;
    check(`${n} wiki ${v}: nothing under the ×, all on tidy lines`, !r.under.length && r.row && r.line < 8 && !r.off, JSON.stringify(r));
    if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}_${n}_w${v}.png` });
  }
  check(`${n} no errors`, !errs.length, errs.join('; '));
  await browser.close();
}));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
