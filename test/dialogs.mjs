import { open } from './lib.mjs';
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
let sharp = null;
try { sharp = require('sharp'); } catch { /* only used to join the screenshots */ }
const { browser, page, errs } = await open({ viewport: { width: 1200, height: 800 } });
const wait = ms => page.waitForTimeout(ms);
await page.evaluate(() => {
  const { store, S } = __blot; const p = S.p, ch1 = p.nodes.manuscript.children[0], s1 = p.nodes[ch1].children[0];
  store.setText(s1, 'Some words to count in this scene so that totals are not zero.', 'import');
  store.setMeta(s1, { status: 'Final' });
  const ch2 = store.addNode('manuscript', 'folder', { title: 'Chapter 2' });
  store.addNode(ch2, 'doc', { title: 'Next', text: 'More words here.', meta: { status: 'Revised' } });
});
const shots = [];
const snap = async name => { await wait(250); const f = `test/dlg-${name}.png`; await page.screenshot({ path: f }); shots.push(f); };
await page.click('.b-tools button[title="Settings"]'); await snap('look');
await page.click('.dialog .seg button:has-text("Project")'); await snap('project');
await page.click('.dialog .seg button:has-text("Files and backups")'); await snap('files');
await page.click('.d-head button[title="Close"]');
await page.click('.b-tools button[title="Compile and export"]'); await snap('compile');
await page.click('.d-head button[title="Close"]');
await page.click('.b-tools button[title="Release tracker"]'); await snap('release');
await page.click('.d-head button[title="Close"]');
await page.click('.proj'); await snap('projects');
await page.click('.d-head button[title="Close"]');
const W = 900, H = 600;
if (sharp) {
const imgs = await Promise.all(shots.map(f => sharp(f).resize(W, H).toBuffer()));
await sharp({ create: { width: W * 2, height: H * 3, channels: 3, background: '#888' } })
  .composite(imgs.map((b, i) => ({ input: b, left: (i % 2) * W, top: Math.floor(i / 2) * H }))).png().toFile('test/dialogs.png');
}
console.log(errs.join('\n') || 'no errors');
await browser.close();
