// Tab S9+ sizes and stability: touch-sized controls in landscape, nothing off screen in portrait or split screen, the
// line being written stays visible when the keyboard opens, saving carries on after the browser closes the database,
// and typing stays smooth in a book with 600 scenes on a slowed CPU.
import { open, check, failCount } from './lib.mjs';
const TOUCH = { isMobile: true, hasTouch: true, deviceScaleFactor: 2.1875 };
let allErrs = [];

const audit = page => page.evaluate(() => {
  const W = innerWidth, H = innerHeight, out = { overflowX: document.documentElement.scrollWidth - W, small: [], off: [], tiny: [] };
  const vis = el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0 && +s.opacity > 0.05; };
  for (const el of document.querySelectorAll('button, [role=button], input, select, a')) {
    if (!vis(el) || el.closest('.cm-content')) continue;
    const r = el.getBoundingClientRect();
    const label = (el.getAttribute('title') || el.getAttribute('aria-label') || el.textContent || el.className || el.tagName).trim().slice(0, 30);
    const onScreen = !(r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1);
    // the binder and inspector slide in from the sides on narrow screens: those are off screen on purpose
    if (!onScreen && !el.closest('.binder, .insp')) out.off.push(label);
    if (onScreen && (r.width < 32 || r.height < 30)) out.small.push(`${label} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 11.5) out.tiny.push(`${el.className || el.tagName} ${fs}px`);
  }
  return out;
});
const firstScene = page => page.evaluate(() => { const p = __blot.S.p; const d = Object.values(p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.select(d.id); return d.id; });

// ---------- sizes ----------
for (const [name, viewport] of [['landscape', { width: 1280, height: 800 }], ['portrait', { width: 800, height: 1280 }], ['split screen', { width: 640, height: 800 }]]) {
  const { browser, page, errs } = await open({ viewport, ctx: TOUCH });
  await firstScene(page);
  await page.waitForTimeout(400);
  const a = await audit(page);
  check(`${name}: nothing wider than the screen, no control off screen`, a.overflowX <= 0 && !a.off.length, JSON.stringify(a.off));
  check(`${name}: every control is big enough for a finger`, !a.small.length, a.small.join(' | '));
  check(`${name}: no text smaller than 11.5px`, !a.tiny.length, a.tiny.slice(0, 8).join(' | '));
  for (const d of ['stats', 'release', 'settings', 'compile', 'wiki', 'outline', 'projects']) {
    await page.evaluate(d => __blot.store.openDialog(d), d);
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => { const el = document.querySelector('.dialog'); const b = el.getBoundingClientRect(); const c = el.querySelector('.d-head button[title="Close"]'); return { fits: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, close: !!c && c.getBoundingClientRect().width >= 36 }; });
    if (!r.fits || !r.close) check(`${name}: the ${d} window fits and can be closed`, false, JSON.stringify(r));
    await page.evaluate(() => __blot.store.closeDialog());
    await page.waitForTimeout(100);
  }
  allErrs = allErrs.concat(errs);
  await browser.close();
}

// ---------- the keyboard opening ----------
{
  const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 }, ctx: TOUCH });
  const id = await firstScene(page);
  await page.evaluate(id => __blot.store.setText(id, Array.from({ length: 90 }, (_, i) => `Paragraph ${i + 1} with enough words to fill a line or so of the page.`).join('\n'), 'tool'), id);
  await page.waitForTimeout(500);
  await page.evaluate(() => { const v = __blot.ed.api.view; const r = v.scrollDOM.getBoundingClientRect(); const p = v.posAtCoords({ x: r.left + 200, y: r.top + r.height * 0.88 }); v.focus(); v.dispatch({ selection: { anchor: p } }); });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1280, height: 430 }); // what is left with the keyboard up
  await page.waitForTimeout(600);
  const a = await page.evaluate(() => { const v = __blot.ed.api.view; const c = v.coordsAtPos(v.state.selection.main.head); const r = v.scrollDOM.getBoundingClientRect(); return { caret: Math.round(c.bottom), bottom: Math.round(r.bottom), top: Math.round(r.top) }; });
  check('the line being written stays in view when the keyboard opens', a.caret < a.bottom - 10 && a.caret > a.top, JSON.stringify(a));
  allErrs = allErrs.concat(errs);
  await browser.close();
}

// ---------- the floating window resizes from its corner grip ----------
{
  const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
  const id = await firstScene(page);
  await page.evaluate(id => { __blot.S.ui.pop = id; __blot.store.emit(); }, id);
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => { const r = document.querySelector('.pop').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  const g = await page.evaluate(() => { const r = document.querySelector('.pop-size').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(g.x - 120, g.y + 90, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => { const r = document.querySelector('.pop').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  check('the floating window resizes from its corner grip (works with a finger or pen too)', Math.abs(after.w - (before.w - 120)) <= 2 && Math.abs(after.h - (before.h + 90)) <= 2, JSON.stringify({ before, after }));
  allErrs = allErrs.concat(errs);
  await browser.close();
}

// ---------- the database connection closed by the browser ----------
{
  const { browser, page, errs } = await open();
  const id = await firstScene(page);
  await page.waitForTimeout(300);
  // deleting the database closes Blot's connection, as Chrome does when storage is cleared
  await page.evaluate(() => new Promise(r => { const rq = indexedDB.deleteDatabase('blot'); rq.onsuccess = rq.onerror = rq.onblocked = () => setTimeout(r, 200); }));
  await page.evaluate(id => __blot.store.setText(id, 'Written after the connection closed.', 'user'), id);
  await page.evaluate(() => __blot.store.flush());
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(id => new Promise(res => {
    const rq = indexedDB.open('blot');
    rq.onsuccess = () => { const d = rq.result; try { const g = d.transaction('texts').objectStore('texts').get(__blot.S.p.id + '/' + id); g.onsuccess = () => { res(g.result && g.result.text); d.close(); }; g.onerror = () => res('read failed'); } catch (e) { res('no store: ' + e.message); } };
    rq.onerror = () => res('open failed');
  }), id);
  check('saving carries on after the browser closes the database connection', saved === 'Written after the connection closed.', saved);
  allErrs = allErrs.concat(errs.filter(e => !/Could not save/.test(e)));
  await browser.close();
}

// ---------- 600 scenes, a slow CPU ----------
{
  const { browser, ctx, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
  await page.evaluate(() => {
    const { S, store } = __blot;
    for (let c = 0; c < 60; c++) {
      const ch = store.addNode('manuscript', 'folder', { title: 'Chapter ' + (c + 1), quiet: true });
      for (let s = 0; s < 10; s++) store.addNode(ch, 'doc', { title: 'Scene ' + (s + 1), text: 'The wind ran against the stone and the red light turned. '.repeat(30), quiet: true });
    }
    for (const id of Object.keys(S.p.nodes)) if (S.p.nodes[id].type === 'folder') S.p.local.open[id] = true;
    store.touch();
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const { S } = __blot; const ch = S.p.nodes.manuscript.children[30]; __blot.store.select(S.p.nodes[ch].children[2]); });
  await page.waitForTimeout(800);
  const rows = await page.evaluate(() => document.querySelectorAll('.row').length);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.click('.cm-content');
  await page.keyboard.press('Control+End');
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask' }); });
  for (let i = 0; i < 40; i++) { await page.keyboard.type('x'); await page.waitForTimeout(60); }
  await page.waitForTimeout(800);
  const lt = await page.evaluate(() => window.__lt);
  check(`typing with ${rows} rows in the binder and the CPU slowed 4x: no stall over 100ms`, rows > 600 && !lt.some(d => d > 100), JSON.stringify(lt));
  allErrs = allErrs.concat(errs);
  await browser.close();
}

console.log(allErrs.length ? 'ERRORS:\n' + allErrs.join('\n') : 'no page errors');
console.log(failCount() || allErrs.length ? 'FAILED' : 'ALL PASSED');
