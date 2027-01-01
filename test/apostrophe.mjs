// An apostrophe typed on a phone's keyboard, in a word it has not finished: it used to come out as Aethur’Aethur's.
import { open, check, failCount } from './lib.mjs';
const A = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', D = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
await Promise.all([['phone', A], ['tablet', D]].map(async ([nm, ua]) => {
  const { browser, page, errs } = await open({ viewport: { width: 412, height: 860 }, ctx: { hasTouch: true, isMobile: true, userAgent: ua } });
  const cdp = await page.context().newCDPSession(page), w = (ms = 80) => page.waitForTimeout(ms), text = () => page.evaluate(() => __blot.ed.api.text());
  await page.evaluate(() => { __blot.story.createEntry('Aethur', 'Character'); });
  const start = async (t = 'Then ') => { await page.evaluate(t => { const { S, store, ed } = __blot; store.setText(S.sel, t, 'tool'); ed.api.goto(t.length, t.length); }, t); await w(150); };
  const word = async (...parts) => { for (const t of parts) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await w(); } };
  const done = async t => { await cdp.send('Input.insertText', { text: t }); await w(); };
  const is = async (what, want, ms = 0) => { await w(ms); const t = await text(); check(`${nm}: ${what}`, t === want, JSON.stringify(t)); };
  await start(); await word('A', 'Aethur', "Aethur'"); await is('mid-word it is left alone', "Then Aethur'");
  await word("Aethur's"); await is('the word is there once', "Then Aethur's"); await done("Aethur's ");
  await is('finished, its apostrophe is curly', 'Then Aethur’s ', 350);
  await word('v', 'vis'); await done('vis '); await is('and typing goes on after it', 'Then Aethur’s vis ', 350);
  check(`${nm}: the cursor is at the end`, await page.evaluate(() => { const a = __blot.ed.api; return a.sel().head === a.text().length; }));
  await start('He said, '); await word('"', '"don', '"don\'t'); await done('"don\'t" '); await is('quotes around a word, and one inside it', 'He said, “don’t” ', 350);
  await start('Well'); await word('-', '--'); await done('--'); await w(); await is('two hyphens become a dash', 'Well—', 350);
  await start("The men' "); await word('ran'); await done('ran '); await is('quotes that were already there are left as they are', "The men' ran ", 350);
  await start(); await done("'"); await is('a quote typed on its own still curls at once', 'Then ‘');
  await page.evaluate(() => { __blot.S.prefs.smart = false; }); await start(); await word("it'", "it's"); await done("it's "); await is('with curly quotes off it stays straight', "Then it's ", 350);
  check(`${nm}: no errors`, !errs.length, errs.join('; '));
  await browser.close();
}));
console.log(failCount() ? 'FAILED' : 'ALL PASSED');
process.exit(failCount() ? 1 : 0);
