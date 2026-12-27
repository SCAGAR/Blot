// Scrivener import edge cases: Windows zips with backslashes, a picker that cannot see inside the project
import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
// the test projects are made here, so the test needs nothing outside this folder
const U1 = '5E1F0C2A-7B3D-4E8F-9A10-B2C3D4E5F601', U2 = '6A2B1D3C-8C4E-4F90-AB21-C3D4E5F60712';
const scrivx = `<?xml version="1.0" encoding="UTF-8"?>
<ScrivenerProject Template="NO" Version="2.0">
<Binder>
<BinderItem UUID="0A0A0A0A-0000-4000-8000-000000000001" Type="DraftFolder"><Title>Draft</Title><Children>
<BinderItem UUID="0A0A0A0A-0000-4000-8000-000000000002" Type="Folder"><Title>Arc 1</Title><Children>
<BinderItem UUID="${U1}" Type="Text"><Title>The pub</Title></BinderItem>
<BinderItem UUID="${U2}" Type="Text"><Title>Listening in</Title></BinderItem>
</Children></BinderItem>
</Children></BinderItem>
</Binder>
</ScrivenerProject>
`;
const rtf = (...ps) => strToU8('{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Times New Roman;}}\n' + ps.map(x => `\\pard ${x}\\par`).join('\n') + '\n}');
fs.mkdirSync('/tmp/scrivt2', { recursive: true });
// made on Windows: every path in the zip uses backslashes
fs.writeFileSync('/tmp/scrivt2/backslash.zip', zipSync({
  'Book.scriv\\Book.scrivx': strToU8(scrivx),
  [`Book.scriv\\Files\\Data\\${U1}\\content.rtf`]: rtf('The pub was loud and smelled of ash.', 'Trim listened from the rafters.'),
  [`Book.scriv\\Files\\Data\\${U1}\\synopsis.txt`]: strToU8('They meet at the pub.'),
  [`Book.scriv\\Files\\Data\\${U2}\\content.rtf`]: rtf('Aethur leaned closer.'),
}));
// what a picker that cannot see inside the project hands over: the project file alone
fs.writeFileSync('/tmp/scrivt2/onlyscrivx.zip', zipSync({ 'Book.scriv/Book.scrivx': strToU8(scrivx) }));
const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const pick = async file => {
  await page.click('.row[data-nid="manuscript"] .r-title', { button: 'right' });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu button:has-text("Import files here")')]);
  await fc.setFiles(file);
  await wait(800);
};
await pick('/tmp/scrivt2/backslash.zip');
let t = await ev(() => { const p = __blot.S.p; const arc = p.nodes.manuscript.children.map(c => p.nodes[c]).find(n => n.title === 'Arc 1'); return arc ? arc.children.map(c => p.nodes[c].title + '=' + __blot.S.texts[c] + '|' + p.nodes[c].synopsis).join(' / ') : 'none'; });
check('a zip made on Windows (backslashes) brings the text in', t.includes('The pub=The pub was loud and smelled of ash.\nTrim listened from the rafters.|They meet at the pub.') && t.includes('Listening in=Aethur leaned closer.'), t);
const before = await ev(() => Object.keys(__blot.S.p.nodes).length);
await pick('/tmp/scrivt2/onlyscrivx.zip');
const after = await ev(() => Object.keys(__blot.S.p.nodes).length);
const toast = await page.locator('.toast').last().innerText().catch(() => '');
check('a project whose text files cannot be seen imports nothing', after === before, before + ' -> ' + after);
check('and says why, with what to do', toast.includes('Nothing was imported') && toast.includes('Zip the .scriv folder'), toast);
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
