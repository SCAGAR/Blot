// Scrivener import and export, with a project laid out the way Scrivener 3 writes one (made here, so the test needs
// nothing outside this folder), then a round trip: Blot → Scrivener zip → Blot.
import { open, check, failCount } from './lib.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

const DIR = '/tmp/scrivt3';
fs.mkdirSync(DIR, { recursive: true });
const U = n => `5E1F0C2A-7B3D-4E8F-9A10-${String(n).padStart(12, '0')}`;
const item = (uuid, type, title, inner = '') => `<BinderItem UUID="${uuid}" Type="${type}" Created="2025-01-01 10:00:00 +0900" Modified="2025-01-01 10:00:00 +0900"><Title>${title}</Title>${inner}</BinderItem>`;
const scrivx = binder => `<?xml version="1.0" encoding="UTF-8"?>
<ScrivenerProject Identifier="${U(900)}" Version="2.0" Creator="SCRMAC-3.4-16639" Device="Mac" Author="Tester" Modified="2025-02-26 09:23:18 +0800" ModID="${U(901)}">
<Binder>${binder}</Binder>
<Keywords><Keyword ID="4"><Title>Elements</Title><Color>0.5 0.5 0.5</Color><Children><Keyword ID="5"><Title>Fire</Title></Keyword><Keyword ID="7"><Title>Water</Title></Keyword></Children></Keyword></Keywords>
<LabelSettings><Title>Label</Title><DefaultLabelID>-1</DefaultLabelID><Labels><Label ID="-1">No Label</Label><Label ID="1" Color="0.9 0.2 0.2">fight</Label><Label ID="3" Color="0.6 0.3 0.9">Purple</Label><Label ID="6" Color="0.2 0.6 0.9">Unused label</Label></Labels></LabelSettings>
<StatusSettings><Title>Status</Title><DefaultStatusID>-1</DefaultStatusID><StatusItems><Status ID="-1">No Status</Status><Status ID="2">First Draft</Status><Status ID="4">Final Draft</Status></StatusItems></StatusSettings>
<CustomMetaDataSettings><MetaDataField ID="pov" Type="Text" Wraps="No"><Title>Point of View</Title></MetaDataField><MetaDataField ID="arc" Type="List"><Title>Arc</Title><ListOptions><Option ID="1">Setup</Option><Option ID="2">Rising</Option></ListOptions></MetaDataField><MetaDataField ID="done" Type="Checkbox"><Title>Checked</Title></MetaDataField></CustomMetaDataSettings>
</ScrivenerProject>
`;
const gate = item(U(1), 'Text', 'The Gate', `<MetaData><LabelID>1</LabelID><StatusID>2</StatusID><IncludeInCompile>No</IncludeInCompile><CustomMetaData><MetaDataItem><FieldID>pov</FieldID><Value>Mira</Value></MetaDataItem><MetaDataItem><FieldID>arc</FieldID><Value>2</Value></MetaDataItem><MetaDataItem><FieldID>done</FieldID><Value>Yes</Value></MetaDataItem></CustomMetaData></MetaData><TextSettings><TextSelection>0,0</TextSelection></TextSettings><Keywords><KeywordID>5</KeywordID><KeywordID>7</KeywordID></Keywords>`);
const binder = item(U(10), 'DraftFolder', 'Manuscript', '<Children>'
  + item(U(11), 'Folder', 'Chapter One', '<MetaData><IncludeInCompile>Yes</IncludeInCompile></MetaData><Children>' + gate + item(U(2), 'Text', '東京') + item(U(20), 'Image', 'Map of the city') + item(U(21), 'Image', 'Reference photo') + '</Children>')
  + item(U(3), 'Text', 'Interlude', '<Children>' + item(U(4), 'Text', 'Aside') + '</Children>')
  + '</Children>')
  + item(U(30), 'ResearchFolder', 'Research', '<Children>' + item(U(31), 'Text', 'Magic rules') + '</Children>')
  + item(U(40), 'TrashFolder', 'Trash', '<Children>' + item(U(41), 'Text', 'Cut scene', '<MetaData><LabelID>3</LabelID></MetaData>') + '</Children>');
const stale = item(U(50), 'DraftFolder', 'Draft', '<Children>' + item(U(51), 'Text', 'OLD STALE SCENE') + '</Children>');
const cocoa = body => `{\\rtf1\\ansi\\ansicpg1252\\cocoartf2758
\\cocoatextscaling0\\cocoaplatform0{\\fonttbl\\f0\\fnil\\fcharset0 Georgia;\\f1\\fnil\\fcharset0 Menlo;}
{\\colortbl;\\red255\\green255\\blue255;\\red255\\green252\\blue0;\\red120\\green200\\blue255;}
{\\*\\expandedcolortbl;;}
\\pard\\pardirnatural\\partightenfactor0

\\f0\\fs24 \\cf0 ${body}}`;
const gateRtf = cocoa([
  '<$Scr_H::1><$Scr_Ps::1>The Gate<!$Scr_H::1><!$Scr_Ps::1>',
  'Mira {\\b\\i 5.} {\\b times} knocked, and {\\i quietly} waited.',
  '<$Scr_Ps::0>The old words were carved there.<!$Scr_Ps::0>',
  '{\\listtext\t\\uc0\\u8226 \t}Bread',
  '{\\listtext\t2.\t}Salt',
  'It cost 100%% of her coin, and a==b held.',
  'The guard said\\{\\\\Scrv_fn=Footnote with {\\i style}.\\\\end_Scrv_fn\\} nothing\\{\\\\Scrv_annot \\\\color=\\{\\\\R=0.1\\\\G=0.2\\\\B=0.3\\} \\\\text=<$ScrKeepWithNext><$Scr_Ps::0>Check this.\\\\end_Scrv_annot\\}.',
  'She saw {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://C1"}}{\\fldrslt the lantern}} and {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://C2"}}{\\fldrslt it}} went out by {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://C3"}}{\\fldrslt the green door}}.',
  '\\cb2 Bright\\cb1  then \\cb3 blue\\cb1  light.',
  'Line one\\uc0\\u8232 line two',
  'A picture {{\\*\\shppict{\\pict {\\*\\nisusfilename gate.png}\\pngblip 89504e47}}{\\nonshppict{\\pict\\wmetafile8 0102}}} here.',
  '\\itap1\\trowd A\\cell B\\cell \\row',
  'Last line.',
].join('\\\n'));
const comment = (id, attrs, text) => `    <Comment ID="${id}" Author="Tester" ${attrs}><![CDATA[{\\rtf1\\ansi\\ansicpg1252\\cocoartf2638
{\\fonttbl\\f0\\fnil\\fcharset0 Helvetica;}
\\pard\\f0\\fs24 \\cf0 ${text}}]]></Comment>`;
const comments = `<?xml version="1.0" encoding="UTF-8"?>
<Comments>
${comment('C1', 'Color="0.999133 0.954802 0.756378"', 'A {\\b comment}')}
${comment('C2', 'Footnote="Yes" Color="0.949769 0.949769 0.949769"', 'Linked foot')}
${comment('C3', 'Color="0.6 0.9 0.6"', 'Green note')}
</Comments>
`;
const styles = `<?xml version="1.0" encoding="UTF-8"?>
<Styles>
    <Style Name="Block Quote" ID="Q-ID" Type="Para"><Format><![CDATA[{\\rtf1 x}]]></Format></Style>
    <Style Name="Heading 1" ID="H1-ID" Type="Para+Char"><Format><![CDATA[{\\rtf1 x}]]></Format></Style>
</Styles>
`;
const snapIndex = `<?xml version="1.0" encoding="UTF-8"?>
<Snapshots Version="1.0">
    <Snapshot>
        <Title>First pass</Title>
        <Date>2024-11-25 20:54:07 -0300</Date>
        <StyleIDs>Q-ID,H1-ID</StyleIDs>
    </Snapshot>
    <Snapshot>
        <Title>Untitled (Save)</Title>
        <Date>2025-01-02 10:00:00 +0900</Date>
    </Snapshot>
</Snapshots>
`;
const simple = t => strToU8(`{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Times New Roman;}}\n\\pard ${t}\\par\n}`);
const D = (u, f) => `Saga.scriv/Files/Data/${u}/${f}`;
const files = {
  // listed first: a Mac's AppleDouble copy and a stray older project file inside Files
  '__MACOSX/Saga.scriv/._Saga.scrivx': new Uint8Array([0, 5, 22, 7, 0, 2, 0, 0]),
  'Saga.scriv/Files/Saga.scrivx': strToU8(scrivx(stale)),
  'Saga.scriv/Saga.scrivx': strToU8(scrivx(binder)),
  'Saga.scriv/Files/version.txt': strToU8('23'),
  'Saga.scriv/Files/styles.xml': strToU8(styles),
  [D(U(1), 'content.rtf')]: strToU8(gateRtf),
  [D(U(1), 'content.comments')]: strToU8(comments),
  [D(U(1), 'content.styles')]: strToU8('Q-ID,H1-ID'),
  [D(U(1), 'synopsis.txt')]: strToU8('Mira reaches the gate.'),
  [D(U(1), 'notes.rtf')]: strToU8('{\\rtf1\\ansi Remember the {\\b lantern} at 50%%.\\par}'),
  [`Saga.scriv/Snapshots/${U(1)}.snapshots/index.xml`]: strToU8(snapIndex),
  [`Saga.scriv/Snapshots/${U(1)}.snapshots/2024-11-25-20-54-07-0300.rtf`]: strToU8('{\\rtf1\\ansi Old {\\i gate} text.}'),
  [`Saga.scriv/Snapshots/${U(1)}.snapshots/2025-01-02-10-00-00+0900.rtf`]: strToU8('{\\rtf1\\ansi Newer text.}'),
  [D(U(2), 'content.rtf')]: strToU8("{\\rtf1\\ansi\\ansicpg932{\\fonttbl\\f0\\fnil\\fcharset128 HiraginoSans-W3;}\\f0 \\'93\\'8c\\'8b\\'9e\\'82\\'cd\\'91\\'e5\\'82\\'ab\\'82\\'a2\\'81\\'42}"),
  [D(U(20), 'synopsis.txt')]: strToU8('The city map.'),
  [D(U(20), 'content.png')]: new Uint8Array([137, 80, 78, 71]),
  [D(U(21), 'content.jpg')]: new Uint8Array([255, 216, 255]),
  [D(U(3), 'content.rtf')]: simple('Interlude text.'),
  [D(U(4), 'content.rtf')]: simple('Aside text.'),
  [D(U(31), 'content.rtf')]: simple('Fire needs a price.'),
  [D(U(41), 'content.rtf')]: simple('Cut.'),
  [D(U(51), 'content.rtf')]: simple('Stale.'),
  '__MACOSX/Saga.scriv/Files/Data/._x': new Uint8Array([0, 5, 22, 7]),
};
fs.writeFileSync(`${DIR}/Saga.zip`, zipSync(files));
// two projects in one zip: the first is imported and the message names the other
fs.writeFileSync(`${DIR}/two.zip`, zipSync({
  'A.scriv/A.scrivx': strToU8(scrivx(item(U(60), 'DraftFolder', 'Manuscript', '<Children>' + item(U(61), 'Text', 'A scene') + '</Children>'))),
  [`A.scriv/Files/Data/${U(61)}/content.rtf`]: simple('From A.'),
  'B.scriv/B.scrivx': strToU8(scrivx(item(U(70), 'DraftFolder', 'Manuscript', '<Children>' + item(U(71), 'Text', 'B scene') + '</Children>'))),
  [`B.scriv/Files/Data/${U(71)}/content.rtf`]: simple('From B.'),
}));

const { browser, page, errs } = await open();
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = ms => page.waitForTimeout(ms);
const newProject = async name => {
  await ev(async n => { await __blot.store.openProject(await __blot.store.createProject(n, false)); }, name);
  await wait(600);
};
const importInto = async (rowId, file) => {
  await page.click(`.row[data-nid="${rowId}"] .r-title`, { button: 'right' });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu button:has-text("Import files here")')]);
  await fc.setFiles(file);
  await wait(1200);
};
const tree = () => ev(() => {
  const p = __blot.S.p;
  const walk = id => { const n = p.nodes[id]; return n.type === 'folder' ? { t: n.title, c: n.children.map(walk) } : n.title; };
  return { ms: p.nodes.manuscript.children.map(walk), notes: p.nodes.notes.children.map(walk) };
});
const byTitle = t => ev(t => { const p = __blot.S.p; const n = Object.values(p.nodes).find(x => x.title === t && x.type === 'doc'); return n ? { ...n, text: __blot.S.texts[n.id] } : null; }, t);

// ---------- import ----------
await newProject('Scriv import');
await importInto('manuscript', `${DIR}/Saga.zip`);
const msg = await page.locator('.toast').last().innerText().catch(() => '');
let tr = await tree();
check('the real project file is read, not the stray copy in Files or the Mac’s ._ file', JSON.stringify(tr).includes('The Gate') && !JSON.stringify(tr).includes('OLD STALE'), JSON.stringify(tr));
check('binder: chapter folder, a document with children becomes a folder with its own text first',
  JSON.stringify(tr.ms) === JSON.stringify([{ t: 'Chapter One', c: ['The Gate', '東京', 'Map of the city', 'Reference photo'] }, { t: 'Interlude', c: ['Interlude', 'Aside'] }]), JSON.stringify(tr.ms));
check('research goes to Notes, the trash is left behind', JSON.stringify(tr.notes) === JSON.stringify([{ t: 'From Scrivener: Saga', c: [{ t: 'Research', c: ['Magic rules'] }] }]), JSON.stringify(tr.notes));
const g = await byTitle('The Gate');
const want = [
  '# The Gate',
  'Mira _**5.**_ **times** knocked, and *quietly* waited.',
  '> The old words were carved there.',
  '• Bread',
  '2. Salt',
  'It cost 100%⁠% of her coin, and a=⁠=b held.',
  'The guard said%%Footnote: Footnote with style.%% nothing%%Check this.%%.',
  'She saw ==the lantern==%%A comment%% and it%%Footnote: Linked foot%% went out by =={g}the green door==%%Green note%%.',
  '==Bright== then =={b}blue== light.',
  'Line one\\',
  'line two',
  'A picture %%Picture not brought over: gate.png%% here.',
  'A | B',
  'Last line.',
].join('\n');
check('scene text: headings, quotes, lists, emphasis, notes, footnotes, comments, highlights, soft breaks, pictures, tables', g && g.text === want, g && JSON.stringify(g.text));
if (g && g.text !== want) { const a = g.text.split('\n'), b = want.split('\n'); for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) console.log('   line', i, JSON.stringify(a[i]), '!=', JSON.stringify(b[i])); }
check('synopsis, POV from a custom field, “Include when compiling” off', g && g.synopsis === 'Mira reaches the gate.' && g.pov === 'Mira' && g.include === false, g && JSON.stringify({ s: g.synopsis, pov: g.pov, inc: g.include }));
check('notes: the notes file, then keywords and the other custom fields', g && g.notes === 'Remember the lantern at 50%%.\n\nKeywords: Fire, Water\nArc: Rising\nChecked: Yes', g && JSON.stringify(g.notes));
const set = await ev(() => ({ labels: __blot.S.p.settings.labels.map(l => l.name), statuses: __blot.S.p.settings.statuses.map(s => s.name) }));
check('label and status match Blot’s own names, ignoring capitals', g && g.label === 'Fight' && g.status === 'First draft', g && g.label + ' / ' + g.status);
check('only labels and statuses that are used are added (none here)', !set.labels.some(l => /^(fight|purple|unused label)$/.test(l)) && !set.statuses.some(s => /^(First Draft|Final Draft)$/.test(s)), JSON.stringify(set));
const snaps = await ev(async id => (await __blot.store.listSnaps(id)).map(s => ({ ts: s.ts, reason: s.reason, text: s.text })), g?.id);
check('snapshots come into History with their dates and titles',
  snaps.length === 2 && snaps[1].ts === Date.parse('2024-11-25T20:54:07-03:00') && snaps[1].reason === 'Scrivener snapshot “First pass”' && snaps[1].text === 'Old *gate* text.'
  && snaps[0].ts === Date.parse('2025-01-02T10:00:00+09:00') && snaps[0].reason === 'Scrivener snapshot' && snaps[0].text === 'Newer text.', JSON.stringify(snaps));
const jp = await byTitle('東京');
check('text in a Japanese code page (Shift-JIS) is decoded', jp && jp.text === '東京は大きい。', jp && JSON.stringify(jp.text));
const map = await byTitle('Map of the city');
check('a picture document comes in as a scene showing the picture, synopsis kept', map && map.synopsis === 'The city map.' && /^!\[\]\(blot:[\w-]+\)$/.test(map.text) && !!(await byTitle('Reference photo')), map && JSON.stringify(map));
check('the message counts what came in and says where the snapshots went', /Imported 3 folders and 7 documents from Scrivener/.test(msg) && /2 pictures came in/.test(msg) && /2 snapshots are in each scene’s History/.test(msg), msg);
await importInto('manuscript', `${DIR}/two.zip`);
const msg2 = await page.locator('.toast').last().innerText().catch(() => '');
tr = await tree();
check('a zip holding two projects imports one and names the other', JSON.stringify(tr.ms).includes('A scene') && !JSON.stringify(tr.ms).includes('B scene') && /“B”: import that one on its own/.test(msg2), msg2);

// ---------- export, then back again ----------
await newProject('Round trip');
const scene = [
  '# Heading here',
  'Plain **bold** and *star italic* and _under italic_ text.',
  'A ==yellow== and =={g}green== highlight, with ==a marked phrase==%%Linked note.%% and =={p}purple words==%%Purple note.%%',
  'A lone note%%Just a thought.%% and a footnote%%Footnote: Source, p. 4.%% here.',
  '> Quoted line.',
  'Soft one\\',
  'soft two',
  '<span style="color:#d9473f">Red type</span> and [[Trim|the boy]] met [[Trim]] and [[Nobody]].',
  'Odd chars: 50% {braces} back\\slash, tab\there, “quotes” and emoji 🙂.',
  '***',
  'After the break.',
].join('\n');
const ids = await ev(async scene => {
  const st = __blot.store, S = __blot.S;
  const ch = st.addNode('manuscript', 'folder', { title: 'Chapter 1' });
  const sc = st.addNode(ch, 'doc', { title: 'Opening', text: scene, meta: { synopsis: 'Syn here', label: 'Fight', status: 'First draft', pov: 'Mira', include: false, notes: 'Inspector note.' } });
  const sc2 = st.addNode(ch, 'doc', { title: 'Second', text: 'Short.' });
  const trim = st.addNode('notes', 'doc', { title: 'Trim', text: 'A boy.', meta: { kind: 'Character', aliases: ['T'], role: 'main', facts: { Age: '14', Wants: 'home' } } });
  const gone = st.addNode('trash', 'doc', { title: 'Binned', text: 'Old.' });
  await st.addSnap(sc, 'Older **text** with %%a note%%.', 'Saved by you', Date.parse('2026-01-02T03:04:05Z'));
  await st.addSnap(sc, 'Automatic one.', 'Automatic');
  st.flush();
  const b = await __blot.convert.toScriv(S.p, { versions: st.listSnaps });
  return { sc, sc2, trim, gone, bytes: Array.from(new Uint8Array(await b.arrayBuffer())), snaps: b.snapshots };
}, scene);
const zbytes = new Uint8Array(ids.bytes);
fs.writeFileSync(`${DIR}/Round trip.scriv.zip`, zbytes);
const z = unzipSync(zbytes);
const names = Object.keys(z);
check('export: Name.scriv/Name.scrivx and Files/version.txt (23), as Scrivener 3 expects', names.includes('Round trip.scriv/Round trip.scrivx') && strFromU8(z['Round trip.scriv/Files/version.txt']) === '23', names.slice(0, 8).join(' '));
const sx = strFromU8(z['Round trip.scriv/Round trip.scrivx']);
const sxOk = await ev(x => { const d = new DOMParser().parseFromString(x, 'application/xml'); const r = d.documentElement; return !d.getElementsByTagName('parsererror').length && r.nodeName === 'ScrivenerProject' && !r.hasAttribute('Template') && r.getAttribute('Version') === '2.0' && d.querySelectorAll('Binder > BinderItem').length === 3; }, sx);
check('the project file is well-formed XML with Draft, Research and Trash', sxOk, sx.slice(0, 300));
check('POV goes as a custom metadata field', /<MetaDataField ID="pov" Type="Text"[^>]*><Title>POV<\/Title>/.test(sx) && /<FieldID>pov<\/FieldID><Value>Mira<\/Value>/.test(sx), '');
const cmts = names.filter(n => n.endsWith('content.comments')).map(n => strFromU8(z[n]));
check('notes after highlights become linked comments with the highlight’s colour', cmts.length === 1 && (cmts[0].match(/<Comment /g) || []).length === 2 && cmts[0].includes('Color="0.870588 0.729412 1.000000"') && cmts[0].includes('Linked note.'), cmts.join('\n').slice(0, 400));
const rtfs = names.filter(n => /content\.rtf$/.test(n)).map(n => strFromU8(z[n]));
const open1 = rtfs.find(r => r.includes('Heading here')) || '';
check('lone notes and footnotes are written as Scrivener inline annotations and footnotes', open1.includes('\\{\\\\Scrv_annot \\\\color=') && open1.includes('\\\\text=Just a thought.\\\\end_Scrv_annot\\}') && open1.includes('\\{\\\\Scrv_fn=Source, p. 4.\\\\end_Scrv_fn\\}'), open1.slice(0, 200));
check('wiki links become links to the wiki entry’s document; a name with no entry stays as typed', /HYPERLINK "scrivlnk:\/\/[0-9A-F-]{36}"\}\}\{\\fldrslt the boy\}/.test(open1) && open1.includes('[[Nobody]]'), '');
const snapIdx = names.filter(n => n.endsWith('.snapshots/index.xml'));
check('saved versions become snapshots; automatic ones stay behind', ids.snaps === 1 && snapIdx.length === 1 && strFromU8(z[snapIdx[0]]).includes('<Title>Saved by you</Title>'), ids.snaps + ' ' + snapIdx.join());
let pandoc = true;
try { execFileSync('pandoc', ['--version'], { stdio: 'ignore' }); } catch { pandoc = false; }
if (pandoc) {
  let bad = 0;
  for (const n of names.filter(n => /\.rtf$/.test(n))) {
    fs.writeFileSync(`${DIR}/x.rtf`, z[n]);
    try { execFileSync('pandoc', ['-f', 'rtf', '-t', 'plain', `${DIR}/x.rtf`], { stdio: ['ignore', 'pipe', 'pipe'] }); } catch { bad++; }
  }
  fs.writeFileSync(`${DIR}/x.rtf`, open1);
  const txt = execFileSync('pandoc', ['-f', 'rtf', '-t', 'plain', '--wrap=none', `${DIR}/x.rtf`]).toString();
  check('every exported RTF file reads in another RTF reader (pandoc)', !bad && txt.includes('Plain bold and star italic') && txt.includes('{braces} back\\slash'), bad + ' bad; ' + txt.slice(0, 300));
} else console.log('skip pandoc not installed');

await newProject('Round trip back');
await importInto('manuscript', `${DIR}/Round trip.scriv.zip`);
const back = await byTitle('Opening');
const wantBack = scene.replace('_under italic_', '*under italic*').replace('tab\there', 'tab here');
check('round trip: the scene comes back as it was', back && back.text === wantBack, back && JSON.stringify(back.text));
if (back && back.text !== wantBack) { const a = back.text.split('\n'), b = wantBack.split('\n'); for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) console.log('   line', i, JSON.stringify(a[i]), '!=', JSON.stringify(b[i])); }
check('round trip: synopsis, label, status, POV, include, notes', back && back.synopsis === 'Syn here' && back.label === 'Fight' && back.status === 'First draft' && back.pov === 'Mira' && back.include === false && back.notes === 'Inspector note.', back && JSON.stringify({ s: back.synopsis, l: back.label, st: back.status, pov: back.pov, inc: back.include, notes: back.notes }));
const trim = await byTitle('Trim');
check('round trip: a wiki entry keeps its kind, other names, part and details', trim && trim.kind === 'Character' && JSON.stringify(trim.aliases) === '["T"]' && trim.role === 'main' && trim.facts?.Age === '14' && trim.facts?.Wants === 'home' && !trim.notes && trim.text === 'A boy.', trim && JSON.stringify({ k: trim.kind, a: trim.aliases, r: trim.role, f: trim.facts, n: trim.notes }));
const backSnaps = await ev(async id => (await __blot.store.listSnaps(id)).map(s => ({ ts: s.ts, reason: s.reason, text: s.text })), back?.id);
check('round trip: the saved version comes back in History', backSnaps.length === 1 && backSnaps[0].ts === Date.parse('2026-01-02T03:04:05Z') && backSnaps[0].reason === 'Scrivener snapshot “Saved by you”' && backSnaps[0].text === 'Older **text** with %%a note%%.', JSON.stringify(backSnaps));
tr = await tree();
check('round trip: chapter and scenes in order; the trash stays out of the book', JSON.stringify(tr.ms) === JSON.stringify([{ t: 'Chapter 1', c: ['Opening', 'Second'] }]), JSON.stringify(tr));

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
console.log(failCount() || errs.length ? 'FAILED' : 'ALL PASSED');
await browser.close();
