// The painted themes: drawn, readable, out of the way, and still when asked.
import { open, check, failCount } from './lib.mjs';
const lum = c => { const f = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return f[0] * 0.2126 + f[1] * 0.7152 + f[2] * 0.0722; };
const one = async phone => {
  const { browser, page, errs } = await open({ viewport: phone ? { width: 412, height: 860 } : { width: 1400, height: 860 }, ctx: phone ? { hasTouch: true, isMobile: true } : {} });
  const ev = (f, x) => page.evaluate(f, x), wait = ms => page.waitForTimeout(ms), w = phone ? 'phone, ' : '';
  await ev(() => { const { S, store } = __blot; S.ui.insp = false; store.setText(S.sel, 'She waited.', 'import'); store.emit(); });
  await page.addStyleTag({ content: '.toasts { display: none !important; }' }); // the welcome message, about 4 s in, would be measured as the scene
  for (const t of ['cosmos', 'koi', 'lanterns', 'glass', 'meadow', 'storm', 'tokyo', 'wetcity', 'lofi', 'jelly', 'cabin']) {
    await ev(t => __blot.store.setPref('theme', t), t); await wait(700);
    // what is really behind the text: hide the words, then read the pixels of the text column
    await ev(() => { __blot.S.ui.toasts = []; __blot.store.emit(); document.querySelector('.cm-content').style.visibility = 'hidden'; }); await wait(60);
    const shot = (await page.screenshot()).toString('base64');
    const r = await ev(async b => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const k = im.width / innerWidth, q = document.querySelector('.cm-content'), s = getComputedStyle(q), box = q.getBoundingClientRect(), h = document.querySelector('.ed-host').getBoundingClientRect(), L = parseFloat(s.paddingLeft);
      const d = g.getImageData((box.left + L) * k, h.top * k, (box.width - 2 * L) * k, h.height * k).data, px = [];
      for (let i = 0; i < d.length; i += 4 * 7) px.push([d[i], d[i + 1], d[i + 2]]);
      const cv = document.querySelector('.scenery canvas'), e = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, hues = new Set(); let black = 0, n = 0;
      for (let i = 0; i < e.length; i += 4 * 5) { const [a, b2, c2] = [e[i], e[i + 1], e[i + 2]], M = Math.max(a, b2, c2), m = Math.min(a, b2, c2); n++; if (M < 3) black++; if (M > 90 && M - m > 50) hues.add(Math.floor((M === a ? ((b2 - c2) / (M - m) + 6) % 6 : M === b2 ? (c2 - a) / (M - m) + 2 : (a - b2) / (M - m) + 4) * 2)); }
      return { px, ink: getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(), hues: hues.size, black: black / n };
    }, shot);
    await ev(() => { document.querySelector('.cm-content').style.visibility = ''; });
    const ink = lum([1, 3, 5].map(i => parseInt(r.ink.slice(i, i + 2), 16))), con = r.px.map(p => { const l = lum(p); return (Math.max(ink, l) + 0.05) / (Math.min(ink, l) + 0.05); }).sort((a, b) => a - b), low = con[Math.floor(con.length * 0.01)];
    check(`${w}${t}: the text is easy to read over the scene`, low >= 5.5, low.toFixed(1));
    check(`${w}${t}: the scene is painted`, r.hues >= (['koi', 'jelly', 'storm'].includes(t) ? 0 : 1) && r.black < 0.9, String(r.hues));
    if (!phone) {
      const run = () => ev(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect.target?.closest?.('.scenery')).length);
      const moving = await run(); await ev(() => __blot.store.setPref('themeMove', false)); await wait(60); const still = await run(); await ev(() => __blot.store.setPref('themeMove', true));
      check(`${t}: it moves, and can be held still`, moving > 0 && still === 0, `${moving} ${still}`);
    }
    if (t === 'cosmos') check(w + 'the Milky Way has every colour, on true black', r.hues >= 11 && r.black > (phone ? 0.2 : 0.3), `${r.hues} ${r.black.toFixed(2)}`);
  }
  check(w + 'the scene takes no taps and is not read aloud', await ev(() => getComputedStyle(document.querySelector('.scenery')).pointerEvents === 'none' && document.querySelector('.scenery').getAttribute('aria-hidden') === 'true'));
  check(w + 'nothing makes the page scroll sideways', await ev(() => document.documentElement.scrollWidth <= innerWidth));
  if (phone) {
    await ev(() => { __blot.S.ui.binder = true; __blot.store.emit(); }); await wait(300);
    check('phone, the binder over the page is solid', !/rgba|transparent/.test(await ev(() => getComputedStyle(document.querySelector('.binder')).backgroundColor)));
  } else {
    await ev(() => __blot.store.setPref('theme', 'koi')); await wait(300);
    const at = () => ev(() => { const r = document.querySelector('.koi').getBoundingClientRect(); return r.x + r.y; });
    const a = await at(); await wait(600); const b = await at();
    await ev(() => __blot.store.openDialog('settings')); await wait(200);
    const groups = await page.locator('.th-group').allInnerTexts(), live = groups.findIndex(x => x.startsWith('Live themes'));
    check('the moving ones are under Live themes, below Light and Dark', live > groups.findIndex(x => x.startsWith('Light')) && live > groups.findIndex(x => x.startsWith('Dark')) && ['Starfield', 'Campfire', 'Rainy meadow', 'Raging storm', 'Tokyo window', 'Rainy city window', 'Lo-fi room', 'Jellyfish', 'Snowed in'].every(n => groups[live].includes(n)), groups.join(' | '));
    await page.locator('.dialog label', { hasText: 'Moving backgrounds' }).click(); await wait(100);
    const c = await at(); await wait(500); const d = await at();
    check('the koi swim, and Moving backgrounds holds them still', a !== b && c === d, [a, b, c, d].join());
    await ev(() => { __blot.S.ui.dialog = null; __blot.store.setPref('theme', 'paper'); }); await wait(200);
    check('other themes have no scene', await page.locator('.scenery').count() === 0);
  }
  check(w + 'no page errors', !errs.length, errs.join(' | '));
  await browser.close();
};
await Promise.all([one(false), one(true)]);
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
