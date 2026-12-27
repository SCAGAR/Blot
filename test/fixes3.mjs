// 2026.11.25: empty lines you leave stay (and compile), the on-screen keyboard's Shift no longer makes stray line
// breaks, old hidden blank lines are tidied once, card stacks look right in the binder.
import { open, check, failCount } from './lib.mjs';
const { browser, page, errs } = await open({ viewport: { width: 1280, height: 800 } });
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const sid = await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); __blot.store.select(d.id); __blot.store.setText(d.id, '', 'tool'); return d.id; });
await wait(400);
const text = () => ev(id => __blot.S.texts[id], sid);

// ---------- empty lines ----------
await page.click('.cm-content');
await page.keyboard.type('One.');
await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
await page.keyboard.type('Two.');
await wait(300);
check('Enter on empty lines leaves space you can see', (await text()) === 'One.\n\n\nTwo.', JSON.stringify(await text()));
const blankH = await ev(() => [...document.querySelectorAll('.ed-host .cm-line.cm-blank')].map(l => Math.round(l.getBoundingClientRect().height)));
check('the empty lines keep their height when the cursor is elsewhere', blankH.length === 2 && blankH.every(h => h > 15), JSON.stringify(blankH));
// the on-screen keyboard: its Enter can carry Shift (sentence start) but no key code
await page.keyboard.press('Enter');
await ev(() => { const el = document.querySelector('.cm-content'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: '', shiftKey: true, bubbles: true, cancelable: true })); });
await page.keyboard.type('Three.');
await wait(200);
check('the on-screen keyboard’s automatic Shift+Enter makes a new paragraph, not a backslash', !(await text()).includes('\\'), JSON.stringify(await text()));
// a real keyboard's Shift+Enter on an empty line is a new paragraph too
await page.keyboard.press('Enter'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('Four.');
await wait(200);
check('Shift+Enter on an empty line leaves no stray backslash', !(await text()).includes('\\'), JSON.stringify(await text()));
// a real keyboard's Shift+Enter after words is still a line break inside the paragraph
await page.keyboard.type(' Line'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('break.');
await wait(200);
check('a real keyboard’s Shift+Enter after words still breaks the line', (await text()).includes('Line\\\nbreak.'), JSON.stringify(await text()));
const html = await ev(id => __blot.io.toHtml([{ title: 'x', scenes: [{ title: 'x', text: __blot.S.texts[id] }] }], { heading: 'none', sep: '* * *' }, true), sid);
check('empty lines are kept when compiling (and copying for Royal Road)', (html.match(/<p>&nbsp;<\/p>/g) || []).length === 2 + 2, html);
const file = await ev(() => __blot.sync.fileFor({ id: 'x', title: 'T' }, 'A\nB\n\nC\\\nD'));
check('in a project folder file, paragraphs get a blank line between them, a left space two, a line break none', file.endsWith('A\n\nB\n\n\n\nC\\\nD\n'), JSON.stringify(file));
await ev(() => { __blot.S.prefs.gap = 0.3; __blot.store.savePrefs?.(); __blot.store.applyPrefs?.(__blot.S.prefs); });

// ---------- the old hidden blank lines are taken out once ----------
const pid = await ev(async () => {
  const st = __blot.store, pid = await st.createProject('Old blanks', false);
  await st.openProject(pid);
  const d = { id: st.addNode('manuscript', 'doc', { title: 'Old' }) };
  st.setText(d.id, 'Para one.\n\nPara two.\n\n\nPara three.\nLine\\\n\nnext', 'tool');
  __blot.S.p.blanksKept = false; st.touch(); st.flush();
  await new Promise(r => setTimeout(r, 600));
  return pid;
});
await ev(async pid => { const st = __blot.store; const other = await st.createProject('x', false); await st.openProject(other); await st.openProject(pid); }, pid);
await wait(400);
const migrated = await ev(() => { const d = Object.values(__blot.S.p.nodes).find(n => n.type === 'doc' && __blot.store.rootOf(n.id) === 'manuscript'); return __blot.S.texts[d.id]; });
check('blank lines from before this version are tidied away once', migrated === 'Para one.\nPara two.\nPara three.\nLine\\\n\nnext', JSON.stringify(migrated));

// ---------- card stacks in the binder ----------
await ev(() => { __blot.store.addNode('manuscript', 'cards', { title: 'Card stacks' }); __blot.store.emit(); });
await wait(300);
const row = await ev(() => { const r = document.querySelector('.row.cards'); const b = r.getBoundingClientRect(); return { h: Math.round(b.height), disp: getComputedStyle(r).display }; });
check('a card stacks row in the binder is an ordinary row (no overlap, no tall gap)', row.disp === 'flex' && row.h < 50, JSON.stringify(row));

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
