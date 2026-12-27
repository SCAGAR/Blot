// touch, pen, offline install checks
import { open, check, failCount } from './lib.mjs';
const { browser, ctx, page, errs } = await open({ sw: true, ctx: { hasTouch: true } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const cdp = await ctx.newCDPSession(page);
await ev(() => {
  const { store, S } = __blot;
  const ch1 = S.p.nodes.manuscript.children[0];
  const s1 = S.p.nodes[ch1].children[0];
  store.setText(s1, Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the scene, long enough to wrap onto a second line when the page is narrow, so there is something to scroll through.`).join('\n\n'), 'import');
  const s2 = store.addNode(ch1, 'doc', { title: 'Second' });
  const s3 = store.addNode(ch1, 'doc', { title: 'Third' });
  window.__ids = { ch1, s1, s2, s3 };
  store.select(s1);
});
await wait(300);

// ---- touch: press and hold a binder row, drag it above another
const order = () => ev(() => { const p = __blot.S.p; return p.nodes[p.nodes.manuscript.children[0]].children.map(c => p.nodes[c].title).join(','); });
const a = await page.locator('.row:has-text("Third")').boundingBox();
const b = await page.locator('.row:has-text("Scene 1")').boundingBox();
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
await touch('touchStart', a.x + 100, a.y + a.height / 2);
await wait(520);
check('long press starts a drag', await ev(() => document.documentElement.classList.contains('dragging')));
for (let i = 1; i <= 6; i++) { await touch('touchMove', a.x + 100, a.y + a.height / 2 + (b.y + 6 - a.y - a.height / 2) * i / 6); await wait(20); }
await touch('touchEnd');
await wait(250);
check('touch drag reorders (Third now first)', (await order()) === 'Third,Scene 1,Second', await order());
// a quick swipe on the binder must not drag anything
await touch('touchStart', b.x + 100, b.y + 60);
await touch('touchMove', b.x + 100, b.y + 20);
await touch('touchEnd');
await wait(200);
check('swipe does not drag', (await order()) === 'Third,Scene 1,Second', await order());

// ---- markup: a finger scrolls, the pen draws
await page.click('.row:has-text("Scene 1")');
await page.click('.top .seg button[title^="Markup: handwrite"]');
await page.waitForSelector('.mk-p');
await wait(300);
const sc = await page.locator('.mk-scroll').boundingBox();
await touch('touchStart', sc.x + 300, sc.y + 500);
for (let i = 1; i <= 8; i++) { await touch('touchMove', sc.x + 300, sc.y + 500 - i * 40); await wait(16); }
await touch('touchEnd');
await wait(400);
const st = await ev(() => ({ top: document.querySelector('.mk-scroll').scrollTop, paths: document.querySelectorAll('.mk-ink path').length }));
check('finger scrolls the markup page and leaves no ink', st.top > 100 && st.paths === 0, JSON.stringify(st));
await page.evaluate(() => document.querySelectorAll('.mk-p')[8].scrollIntoView({ block: 'center' }));
await wait(200);
const pb = await page.locator('.mk-p >> nth=8').boundingBox();
const pen = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' });
await pen('mousePressed', pb.x + 60, pb.y + 20);
for (let i = 1; i <= 10; i++) await pen('mouseMoved', pb.x + 60 + i * 18, pb.y + 20 + Math.sin(i) * 4);
await pen('mouseReleased', pb.x + 240, pb.y + 20);
await wait(300);
check('pen stroke lands on the paragraph under it', await page.locator('.mk-p >> nth=8 >> .mk-ink path').count() === 1, String(await page.locator('.mk-ink path').count()));
// eraser tool removes it
await page.click('.mk-tool[title^="Eraser"]');
await wait(600);
const pe = await page.locator('.mk-p >> nth=8').boundingBox();
await pen('mousePressed', pe.x + 150, pe.y + 20);
await pen('mouseMoved', pe.x + 160, pe.y + 21);
await pen('mouseReleased', pe.x + 160, pe.y + 21);
await wait(300);
check('eraser removes the stroke', await page.locator('.mk-ink path').count() === 0);

// ---- installable + offline
const reg = await ev(async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, active: !!r.active }; });
check('service worker active', reg.active, JSON.stringify(reg));
await wait(800);
await page.reload(); await page.waitForSelector('.app'); await wait(500);
check('page controlled by service worker', await ev(() => !!navigator.serviceWorker.controller));
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('.app', { timeout: 8000 });
await wait(500);
check('loads with no connection, data intact', (await order()) === 'Third,Scene 1,Second', await order());
const man = await ev(async () => (await (await fetch('manifest.webmanifest')).json()));
check('manifest served offline', man.name === 'Blot' && man.display === 'standalone' && man.icons.length === 3);
await ctx.setOffline(false);
await page.screenshot({ path: 'test/final.png' });
console.log(errs.length ? errs.join('\n') : 'no page errors');
console.log(failCount() ? `${failCount()} FAILED` : 'ALL PASSED');
await browser.close();
