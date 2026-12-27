// share the project, and receive one through the share sheet
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ sw: true });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
await ev(() => navigator.serviceWorker.ready); await wait(500);
await page.reload(); await page.waitForSelector('.app'); await wait(800);
check('the service worker controls the page', await ev(() => !!navigator.serviceWorker.controller));
// sending
await ev(() => { window.__shared = null; navigator.canShare = () => true; navigator.share = async d => { window.__shared = { n: d.files[0].name, t: d.files[0].type, s: d.files[0].size }; }; });
await page.click('.b-foot button[title^="Send this whole project"]'); await wait(500);
const sh = await ev(() => window.__shared);
check('the share sheet gets a zip of the project', sh && /\.zip$/.test(sh.n) && sh.t === 'application/zip' && sh.s > 500, JSON.stringify(sh));
// receiving: POST a file the way Android does
const res = await ev(async () => {
  const blob = await __blot.sync.backupBlob();
  const fd = new FormData(); fd.append('backup', new File([blob], 'Sent project.zip', { type: 'application/zip' }));
  const r = await fetch('receive', { method: 'POST', body: fd });
  const c = await caches.open('incoming-share');
  return { url: String(r.redirected), stored: !!(await c.match('incoming.zip')) };
});
check('the service worker keeps the file that was shared', res.stored, JSON.stringify(res));
const before = await ev(() => __blot.S.projects.length);
await page.goto('http://localhost:8123/?received=1'); await page.waitForSelector('.app'); await wait(1200);
check('Blot asks before adding it', await page.locator('.dialog.small:has-text("Add the project you were sent?")').count() === 1);
await page.click('.dialog.small button:has-text("Add it")'); await wait(1500);
check('it arrives as a new project', await ev(() => __blot.S.projects.length) === before + 1);
check('and the address is cleaned up', !(await ev(() => location.search)));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
