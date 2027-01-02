# Blot: notes for whoever works on this next

## 2027.01.02b: floating spelling box; manga, comic night and kintsugi themes

- `SpellBox` (app.jsx) replaces the bar above the editor, which pushed the text down between the two taps of a double tap. It holds the touch menu button, so `TouchMenuButton` stays away while it shows. `test/spellbox.mjs`.
- New themes are CSS only (`comicnight`, `manga`, `mangaink`, `kintsugi`); `test/newthemes.mjs`.

## 2027.01.02: prose lens draws mid-word; adverb check removed

- The lens could stay blank: `runLens` put itself off while `view.composing`, and Android can keep a composition open for as long as the cursor rests in a word. It now runs regardless, and `holdBack` (edref.js) leaves out only marks touching the word at the cursor while the editor has focus. `test/lensmidword.mjs` covers it.
- The adverb kind is gone (lens.js, its row, style and default). Flags kept for it stay in the project but are not listed.

## Build and test

```
npm install
node mkicons.mjs        # only if the icon changes (needs sharp)
node build.mjs          # writes dist/ : index.html (everything inlined), sw.js, manifest, icons
node test/serve.mjs &   # serves dist/ on http://localhost:8123
node test/a.mjs         # editor, notes, binder, corkboard, persistence
node test/b.mjs         # folder sync, conflicts, second device, backups, import
node test/c.mjs         # compile, editing mode, stats, release tracker, lens, grammar, ink, themes
node test/d.mjs         # touch drag, pen ink, service worker, offline
node test/e.mjs         # wiki, outline board, trash sync, manuscript view, replace, compare, EPUB, backup folder
node test/f.mjs         # themes, pause, pen marks over the text, pop-out, map
node test/g.mjs         # spell check, suggestions, personal dictionary
node test/h.mjs         # touch menu, focus bar, rename, typed outline and map, every import path, Scrivener round trip
node test/j.mjs         # outline drives the manuscript, binder follows, manuscript view, two scenes, typewriter in focus only, pen marks
node test/k.mjs         # wiki pages, [[links]], preview card, wiki export, card stacks, grid
node test/l.mjs         # Scrivener zips with Windows backslashes; a project whose text files cannot be seen imports nothing
node test/m.mjs         # Scrivener style tags (<$Scr_Ps::0>) left in older imports are cleaned once on open
node test/n.mjs         # grammar check spelling results skip names, wiki names and dictionary words (LanguageTool is stubbed)
node test/o.mjs         # folder sync rides out files another app is changing (InvalidStateError): retries, skips, never overwrites what it could not read
node test/p.mjs         # a book with parts (Arc > section > numbered chapter): chapters, status bar, outline moves, binder, compile, manuscript view
node test/q.mjs         # outline undo and redo, including a trashed chapter and a chapter started from a plan
node test/r.mjs         # wiki pictures: moved out of old project files, synced as _blot/images.json, carried in backups
node test/s.mjs         # second scene and manuscript view: spelling and wiki underlines, notes that open and clear
node test/t.mjs         # the one-time "Blot is updated" notice and What's new
node test/jump.mjs      # the manuscript view: full width, and the Jump to list
node test/apostrophe.mjs # quotes and dashes typed inside a word an on-screen keyboard has not finished
node test/find.mjs      # the find bar: chapter, whole book, replace, undo; and the binder's status and progress marks
node test/wikitip.mjs   # the small card for a wiki name: its size and place, in and out of focus mode
node test/synopsis.mjs  # the synopsis under each heading on the Story page
node test/fold.mjs      # folding arcs, sub-arcs, chapters and scenes on the Story page and in the outline
node test/outpage.mjs   # the Outline and the wiki fill a phone screen, upright and sideways, and stay windows on a tablet
node test/midword.mjs   # a scene opened while the on-screen keyboard is mid-word; the editor starts again by itself after a failure
node test/tw.mjs        # typewriter mode keeps the caret centred
node test/reload.mjs    # 30 reloads in a row (caught a startup race once)
node test/u.mjs … zz.mjs  # 2026.11.19 features: colours and hotkeys, outline versions, cast, split view, Quick Share, guide, themes
node test/backups.mjs   # backup pruning by date and per project (renames, similar names, keep counts), pen marks and kept versions in zips
node test/fixes6.mjs    # 2026.12.27: project switch during a folder save, editors following each other, undo of a split
node test/fixes.mjs     # save-as-you-type boxes, rescue copy on close, Marks pen button, Royal Road include, back swipe, split undo, arcs
node test/perf.mjs      # a 200,000-word book with the CPU slowed 4x: Editing-mode typing and backups do not stall the page
node test/fixes4.mjs    # 2026.11.26: Read, notes with spans, Tidy, menus near the bottom, crash guard
node test/fresh2.mjs    # 2026.11.22: line breaks, split divider, focus themes, messages over dialogs, Fill in dates after launch, session sync, long map, phone layout
node test/fresh.mjs     # 2026.11.21: colour panel, resizable sides, toolbar hide, right-click menu, docking, release goals, wiki lists, themes, paused editing
node test/scriv.mjs     # 2026.11.24: Scrivener 3 import (a project laid out the way Scrivener writes one) and export, then a round trip back
node test/tablet.mjs    # 2026.11.24: Tab S9+ sizes and touch targets, the keyboard opening, the database connection closing, 600 scenes on a slow CPU
node test/fixes2.mjs    # 2026.11.24: typing in Settings survives redraws, removed statuses still show, runs of underscores are not italic
```

Run them a few at a time: started all at once, the Chromes starve each other and time out. Test l writes its own Scrivener zips to /tmp/scrivt2.

Tests drive headless Chrome through Playwright. Folder sync is tested against the browser's private file system (same handle API as a real folder). Paths to Playwright and Chrome are set at the top of `test/lib.mjs`.

## Layout

| File | What it holds |
|---|---|
| `src/store.js` | App state, project and tree model, text changes, version history, sessions, edit-pass progress |
| `src/db.js` | IndexedDB wrapper (projects, texts, snaps, ink, kv) |
| `src/sync.js` | Project folder mirror, conflict rules, backups, restore |
| `src/zipwork.js` | The background worker that builds backup zips |
| `src/editor.js` | CodeMirror 6 setup: live formatting, highlights, note chips, smart punctuation, overlays |
| `src/edref.js` | The live editor handle plus actions other panels call on it |
| `src/lens.js` | Prose lens analysis and the LanguageTool client |
| `src/io.js` | Markdown import; compile to Markdown, HTML, text, Word |
| `src/outline.jsx` | Outline (typed rows), Board and Map, all over `p.rows` |
| `src/manuscript.jsx` | Manuscript view: a folder or the whole book as one document, one CodeMirror moved into whichever scene you tap |
| `src/boards.jsx` | Card stacks and grids (node types `cards` and `grid`, contents in `node.data`, saved in the manifest) |
| `src/story.js`, `src/story.jsx` | Story wiki (notes with a `kind`, `facts`, `image`), the outline model and `reconcile()`, project-wide replace, version compare |
| `src/convert.js` | Import (text, Markdown, RTF, Word, folders, zips, Scrivener projects) and Scrivener 3 export |
| `src/ink.jsx` | S Pen markup layer (ink anchored per paragraph) |
| `src/app.jsx` | Shell: binder, top bar, editor pane, status bar, inspector, search |
| `src/panels.jsx` | Corkboard, trash, stats, release tracker, compile, settings, projects |
| `src/ui.jsx` | Icons, dialogs, menus, toasts, drag and drop |

## Rules the code keeps

- IndexedDB is always the working copy. A linked folder is a mirror that is also read back.
- Sync never deletes text. A file that vanishes is rewritten. When both sides changed, the newer wins and the other goes to that scene's History.
- Scene files: front matter (`id`, `title`, `status`, `label`, `pov`, `synopsis`) then the text. The `id` is how a file is matched after renames.
- `_blot/project.json` holds the tree and settings. Its `stamp` changes on every write so another device can tell it moved.
- Highlights are `==text==`, notes are `%%text%%`, a note directly after a highlight belongs to it.
- Only user typing counts toward writing sessions (`setText(..., 'user')`). Any other source refreshes the open editor.

## Not verified on real hardware

Everything was tested in desktop Chrome with emulated touch and pen. Still to confirm on the Tab S9+: typing with the Samsung keyboard and S Pen handwriting in the editor, whether Chrome keeps folder permission between launches, and pen palm rejection in the markup view.

## The outline model

`p.rows` is one flat list of `{ id, level 1-3, text, notes, color, link }`; hierarchy comes from order and level, like an outliner. Level 2 rows link to top-level manuscript nodes (chapters), level 3 rows to scenes. With `p.followOutline` on, `reconcile()` (a `structHooks` entry, run on every structural `touch()`) gives every chapter a row and sets `manuscript.children` to the row order. A chapter moved in the binder or on the corkboard sets `moved.id` in `moveNode()`, and reconcile moves that chapter's row to match instead of undoing the move. Old projects (`p.outline` parts and `p.beats`) are converted once by `migrateOutline()` on load, keeping the manuscript order.

Pen marks over the editor: `useInkOverlay()` in app.jsx aligns the stored ink to today's paragraphs (same `align()` as the markup page) and hands per-paragraph SVG paths to a CodeMirror `layer`. While it shows, `.ed-pane.ink-on` sets the markup page's font, line height and column width (scaled by `--ink-s`) so lines wrap identically, and `api.relayout()` forces CodeMirror to measure every line again.

## Chapters and parts

`isPartFolder(id)`: a Manuscript folder holding other folders (or one that did and is now empty, marked `n.part`). `chaptersIn()` walks parts and returns chapters in reading order: non-part folders, and scenes sitting directly in the Manuscript or a part. `chapterOf(id)` climbs to the first ancestor whose parent is the Manuscript or a part. `reconcile()` uses `chaptersIn()`; `applyOrder()` puts chapters in the outline's order, moving a chapter into the part of the chapter it now follows (or keeping it at the start of its own part at an edge). Any move inside the Manuscript sets `moved.id`, after which the rows follow the binder instead.

## Pictures, undo, updates

Wiki pictures: `S.images` (`{ id: { v, d } }`) in IndexedDB `kv` under `img:<project id>`, `_blot/images.json` in the folder (newer `v` wins per entry), and in backups. Nodes keep only a version token in `image`. Outline undo: `trackRows` (a struct hook in outline.jsx) remembers each change to `p.rows`, grouping typing in one row. `src/version.js` holds VERSION and NEWS for the one-time update notice; bump both with each release.

## 2026.11.19 additions
- Markup: `=={r|g|b|p}text==` coloured highlights, `<span style="color:#hex">` coloured type, notes take their highlight's colour. Ctrl+H / Ctrl+M|N / Ctrl+Shift+Enter (split into next scene).
- Folder `tier` (arc | subarc | chapter) feeds the outline via `syncParts`. Outline rows: title + `sum`, `alts` versions (alt docs carry `node.alt`, skipped by counts/compile), OutlinePanel in split view, Cast tab (`node.cast`, wiki `role`).
- Quick Share: `shareProject` (Web Share files) + manifest `share_target` + sw POST `/receive` → cache `incoming-share` → `?received=1` in main.jsx. Re-add the PWA for the share target to register.
- Guide in Settings: `src/guide.jsx`, screenshots in `src/guideimgs.js` (regenerate with `test/guideshots.mjs`, then re-encode to JPEG).
- Themes added: sakura, deepsea, library, matcha, twilight, frost, eclipse, shatter, eink.
- Tests added: u v w x y z (share) zz (guide, themes, settings).

## 2026.11.20 (safety review)
- Backups: `buildZip(p)` is async and returns the zip from a worker (`src/zipwork.js`, bundled by build.mjs into `__ZIP_WORKER__`; falls back to `zipSync` here). Zips carry `_blot/ink/<id>.json` and `_blot/versions.json` (non-automatic snaps, newest 3 per scene); `restoreZip` puts both back. `backupBlob()` is async too.
- Pruning: project-folder daily zips are pruned by the date in the name, whatever the project was called (`pruneDaily`). The backup folder only ever prunes zips listed in `p.local.bakFiles` (the ones this project wrote on this device; the first run adopts exact-name matches). Counts: `prefs.dailyKeep` (14), `prefs.bakKeep` (30). `backupNow` runs one at a time.
- Rescue copy: a closing page's IndexedDB writes are cancelled, so on hide `writeRescue()` puts unsaved texts and the project in localStorage `blot-rescue`; `openProject` takes it back when it is newer than the stored project (`readRescue`/`applyRescue`). Coming back to the page clears it. Saving also happens every 3 s during non-stop typing.
- `LiveInput` saves 800 ms after typing stops, on blur, on unmount and on the `hide` event (fired before the flush on hide). Key it per item. Synopsis, scene notes, POV, title, scratchpad and index-card synopses use it.
- `passProgress()` caches each scene's words-before-position (`passWc`), so Editing mode does not recount the book on every render.
- Enter inserts a single newline and every line is a paragraph; scene files double single newlines so Markdown apps see paragraphs (imports use single newlines between paragraphs). Shift+Enter (since 2026.11.22) inserts a backslash and a newline, Markdown's hard break: `softEnd()` in util.js spots it, `mdBlocks()` joins such lines into one block with `\n` inside, `inlineHtml()` turns that into `<br/>`, toMarkdown writes a backslash and a newline, Word gets `<w:br/>`, Scrivener RTF `\line`, `fileFor()` does not double it, and the editor hides the backslash and gives the line `cm-soft` (no paragraph gap). The old `paraKeys` in editor.js were never installed and are gone.

## 2026.11.21
- Colour panels (`FmtPop` in app.jsx) render outside `.fmt`, at `S.ui.fmtAt`. `.fmt` has `overflow-x: auto`, which clipped the old absolutely positioned panel on every screen: Playwright scrolled to it, so tests passed while the tablet showed nothing. fresh.mjs now checks the panel with `elementFromPoint`.
- `addNote` with a selection inserts `%%%%` after it and no `==` (item 4 of the request). A note right after a highlight still belongs to it.
- Resizable sides: `Resizer` in app.jsx sets `--bwu`/`--iwu` on `.app` while dragging, then `prefs.bw`/`prefs.iw` (0 = default). The grid uses `var(--bw, min(var(--bwu), 42vw))`, so `.no-binder` (which sets `--bw: 0`) still wins. Container queries on `.b-head` (334px) and `.insp` (300px) drop button captions when narrow.
- `prefs.fmtHide` hides `.main-pane > .fmt`; `.fmt-show` brings it back. `editorMenu()` handles contextmenu on the main and side editors for mouse and pen (touch keeps Android's menu; Shift gives the browser's).
- Split view: `S.view === 'side'` now shows `SidePane` beside any selected node (stage gets `.split` when the main view is not a scene). `S.ui.side` may be a scene, `@outline`, `@scratch` or a folder (read-through). `dockPop()` (store.js) moves `S.ui.pop` there.
- Editing timer: `setMode('write')` parks the edit session (`S.parked`, saved as `p.parked`, device-local, not in the manifest) instead of ending it; `setMode('edit')` resumes it. `finishEditing()` ends it and shows the summary. On open, a live edit session is parked, not ended; a parked session from an earlier day is filed by `staleParked()`.
- Release goals: `settings.goals = [{ id, kind: ready|backlog|patAhead|rr|pat, target }]`, migrated from `launch.target`. `launch.status` is still the "counts as finished" status.
- Wiki lists: `settings.wikiKinds` (Character and Place fixed: the cast code tests those names) and `settings.roles` (`[id, name, colour]`). `kindsList()`, `rolesList()`, `renameKind()` (moves entries and their fields), `KindSelect`, `RoleSelect`, `WikiListsEditor` (`S.ui.wedit`).
- Map (`StoryMap` in outline.jsx): a timeline of `items` (chapters, plus unwritten level-2 rows placed after the chapter they follow), people from `castOf()` per chapter, laid out in lanes by interval (characters up, the rest down), strings drawn with `smooth()`. `S.ui.mapStep` is the spacing (zoom); pinch and Ctrl+wheel change it. Capped at 80 people.
- Themes: `THEMES` in panels.jsx (third field marks new ones), `prefs.themeFav`, `prefs.themeAway`. Twelve new themes at the end of styles.css; some paint `.main`, `.binder`, `.insp` backgrounds or the caret.

## 2026.11.22
- Sessions sync: `syncSessions()` in sync.js merges `_blot/sessions.json` both ways with `mergeSessions()`: ids in `p.sessionsGone` / `_blot/sessions-gone.json` stay removed, and a session's newer `mod` wins. Stats sets `mod` on an edit and adds to `sessionsGone` on a removal. sessions.json is rewritten whenever its content differs (it used to compare only the count).
- Release: `planDates()` in panels.jsx. Posted chapters keep their dates; before launch it runs from launch day, after it from the day after the last posted chapter or today, whichever is later, daily for the first `sched.daily` chapters and then on `sched.days`. Patreon dates are never in the past once launched.
- Phone: the top bar's middle (`.top-mid`) scrolls sideways and the binder and inspector buttons stay at the ends; crumbs hide under 600px. `.overlay` uses `minmax(0, 1fr)` so dialogs fit; `.d-body` scrolls sideways if a table must. `.fmt` children do not shrink.
- `.app:has(.overlay) .toasts` moves messages to the top; the welcome toast has `welcome: true`, lasts 30 s and is dropped when Settings opens.
- Split divider: `SplitDrag` in app.jsx sets `--sw` on `.stage` (prefs.sw, 20 to 80 percent; 0 = half).
- Map: `win` in StoryMap is the visible stretch in 1,200px steps; `MapStrings` and the chapter buttons draw only inside it (a 300-chapter test went from about 10,000 SVG elements to about 900).
- Focus bar Theme button: `themeMenu()` lists `prefs.themeFav` (or, with none, every theme not tucked away).

## 2026.11.25
- Plan page: src/plan.jsx. `p.plan = { lines: [{ id, text, links: [{ t: 'row'|'node'|'wiki', id, q? }] }] }`, saved in the manifest (sync.js manifestOf/adopt, store.js restore). `q` ties only those words (first occurrence is highlighted by the Mirror div behind a transparent textarea). A `row` link to a planned chapter that is later written matches its chapter (`sameTarget`). `planLinesFor`/`linesForRow` feed the outline chip, board card, inspector (app.jsx Details) and wiki card (story.jsx WikiTab).
- Outline moves into binder folders: story.js `moveBlock` records `outlineMoved.ids` (not for reconcile's own moves); `reconcile` then runs `intoFolders` so a chapter row under an arc/sub-arc row that has `folder` moves into that folder before `applyOrder`. `syncParts` places an empty labelled folder after whatever precedes it in the binder (it used to go last). outline.jsx: `addSubArc` (a folder inside a folder arc when following the outline), `putChapters` + ChapterPicker (`S.ui.putInto`), `parentArc`. The dialog's view is `S.ui.olview` (no local state), so `openPlanLine` can switch to it.
- Statuses/labels: store.js `CLEAN_STATUSES`, `CLEAN_LABELS`, `cleanLists(p)` / `uncleanLists(p, before)`; run once per project (`p.listsClean`) with an Undo toast.
- Backup age: app.jsx `BackupAge`, `lastBackup(p)` = max of `p.local.bakAt` (backup folder or download) and `p.local.sync.backupAt` (daily zip in the project folder); reminder in the daily nudge effect.
- Narrow screens (<700px) hide the Link and Picture toolbar buttons (`.fmt-wide`); they are in the text menu.
- Tests added: backuplists.mjs, subarc.mjs, plan.mjs (plus fixes3, touchmenu, lenskeep, multisel, linkpic from earlier in the round).

## 2026.11.29–30
- Syncthing: fullSync collects `*.sync-conflict-*` files, matches each to its scene (front-matter id, else the original path), keeps the newer text as the scene, addSnap()s the other, removes the copy and toasts with Show (History tab 'hist'). Background check every 10 s: syncs when visible, idle ≥ 4 s since a key, and last sync older than max(30 s, 8 × `S.sync.took`). Test: syncthing.mjs (~60 s). `__blot.db` is exposed for tests.
- Device notes: every run() job that wrote or removed a file (`wrote`) ends by writing `_blot/devices/<deviceId>.json` (deviceId in localStorage `blot-device`). The background look (`checkSoon`) reads only the other notes (`readMarks`) and runs a full pass only when they differ from `st.marks` (saved after each fullSync), structure is unsaved, or 10 min since `st.fullAt`. Background full passes show “Checking…” (`S.sync.checking`).
- Text background marks (.cm-hl, .cm-noteref, .lens-repeat, .lens-mech) set `--band` and are drawn as a gradient band min(1.2em, line height) tall with box-decoration-break: clone, so tight line spacing never overlaps them. Editor ::selection is an opaque tint (accent mixed with --paper).
- sync.js `shareAgain()`: the toast's Share it retries navigator.share and on refusal saves the zip with saveBlob and says so. Test: share.mjs.

## 2026.11.28
- Marks wait: edref.js `holdBack()` drops spell/lens/mech ranges in the sentence at the cursor until `prefs.markWait` seconds (default 1.5) after the last edit (`noteTyping()` from the editor's onChange), then reruns. editor.js lensField drops marks a change touches (except wiki/dialogue), like gramField.
- Spelling suggestions: `.spell-bar.spell-fix` is its own row under `.fmt` (no longer inside the scrolling bar). CodeMirror tooltips use `tooltips({ parent: document.body, position: 'fixed' })`.
- Focus mode: `FocusBar` renders `.focus-blot` (Blot logo) and the `.focus-bar` box only when `S.ui.focusBar`. Prefs `fmSide`, `fmLh`, `fmWidth` → CSS vars `--fm-side`, `--fm-lh`, `--fm-width` (applyPrefs), used only under `.app.focus`.
- Test: fixes5.mjs. (linkpic.mjs needs /tmp/red.png: any small PNG.)

## 2026.11.27
- sync.js `run()` wraps every folder job in `stallGuard`: file reads and writes call `step()`; no step for 90 s (or `window.__stallMs` in tests) rejects with StallError, `fail()` explains, and `hung` stops a new job starting while the stuck one may still be writing. The badge shows `S.sync.done` files. Test: stall.mjs.

## 2026.11.26
- Read mode: src/reader.jsx (`S.ui.read`, `openReader`). One chapter at a time laid out as CSS columns the size of `.rd-page`; a page is a column, moved with translateX. Keys are caught on window (capture) while it is open. `prefs.readAt = { ch, f }` (fraction of the chapter), `readSize`, `readInk`.
- Notes on a selection store their span: `%%{N}note%%` = the N characters before the note. `noteParts()` in util; `findMarks` gives `note` without the prefix plus `span`, `refFrom`, `refTo`. `setNote` keeps the prefix. Editor `noteRefField` / `api.noteRef(from, to)` draws `.cm-noteref` while NotePop is open. Notes tab: `SceneNotes`.
- `Guard` (app.jsx) is an error boundary around each area; window error/unhandledrejection show one toast per 20 s with Copy details.
- Tidy: src/tidy.js (`tidyBlank`, `tidySpaces`, `runTidy` with addSnap + Undo toast); menu `tidyMenu` in app.jsx.
- editorMenu moves the cursor with a plain dispatch (no scrollIntoView). MenuHost and NotePop flip above the pointer when there is no room below.
- `.fmt` centres its buttons with auto margins on the first child and the spacer.

## Scrivener 3 projects (what convert.js relies on)

Learned from real projects made by Scrivener 3.2 to 3.4 on the Mac (Scrivomatic's templates, ScrivQ, a 3.4 sample): each was imported and compared word by word with pandoc's reading of the same RTF files, then exported and imported again. `test/scriv.mjs` keeps a synthetic project with every structure below.

- Layout: `Name.scriv/Name.scrivx` (XML, `Version="2.0"`), `Files/version.txt` (`23`), `Files/styles.xml`, `Files/Data/<UUID>/` holding `content.rtf`, `notes.rtf`, `synopsis.txt`, `content.comments`, `content.styles`. Snapshots: `Snapshots/<UUID>.snapshots/index.xml` plus `<date>.rtf`, named like `2024-11-25-20-54-07-0300.rtf` for the date `2024-11-25 20:54:07 -0300`. Scrivener 2 used `Files/Docs/<ID>.rtf`, `<ID>_synopsis.txt`, `<ID>_notes.rtf`.
- Pick `Name.scriv/Name.scrivx`: some projects carry a stale older `.scrivx` inside `Files/`, and Mac zips add `__MACOSX/` and `._name` files.
- RTF is Cocoa's: paragraphs end with a backslash and newline, Unicode as `\uc0\uN ` (pandoc misreads the `\uN?` form, so the export writes Cocoa's), literal tab characters in `{\listtext\t1.\t}`, `\u8232` for a line break inside a paragraph, `\cbN` for a highlight, `\cfN` for coloured text.
- Paragraph styles are text markers in the RTF: `<$Scr_Ps::N>` where N indexes the comma-separated style IDs in `content.styles`, whose names are in `Files/styles.xml`; `<$Scr_H::N>` gives a heading level; `<$Scr_Cs::N>` is a character style. A closing marker (`<!$Scr_Ps::N>`) usually sits at the start of the next paragraph. Markers inside an inline note belong to the note.
- Inline footnotes and annotations are escaped text in the RTF: `\{\\Scrv_fn=…\\end_Scrv_fn\}` and `\{\\Scrv_annot \\color=\{\\R=…\\G=…\\B=…\} \\text=…\\end_Scrv_annot\}`. Linked comments and footnotes are `{\field{\*\fldinst{HYPERLINK "scrivcmt://ID"}}{\fldrslt words}}` with the text in `content.comments` (`<Comment ID Footnote="Yes" Color="r g b">` around RTF in CDATA). Links between documents use `scrivlnk://UUID`.
- Pictures in the text: `{\*\shppict{\pict {\*\nisusfilename name.png}…}}` with a `\nonshppict` copy.
- Binder metadata: `LabelID`, `StatusID`, `IncludeInCompile`, `CustomMetaData/MetaDataItem/{FieldID,Value}` (List fields store an option ID, defined in `CustomMetaDataSettings`), and `Keywords/KeywordID` as a child of the BinderItem (names in the project-level `Keywords`, nested).
- The export writes these same structures, uses the Heading 1, Heading 2 and Block Quote style IDs from Scrivener's own templates, and keeps a wiki entry's kind, other names, part and details in its notes after a `Blot wiki:` line so they come back on import. Not verified in Scrivener itself: whether Scrivener 3 accepts the exported project without asking to update it. Everything was checked by reading it back with Blot and pandoc.

## 2026.12.27: data-safety fixes

- Folder jobs belong to one project. `run()` in `sync.js` records it, and every file step calls `still()`, which stops the job (quietly, `LeftError`) after `project-close`. Any new file helper needs the same check.
- `openProject` loads texts and pictures into locals and swaps them in together with `S.p`, so `S.texts` never belongs to a different project than `S.p`.
- Every editor (main, right-hand side, manuscript view) follows both `text` and `text-external`, so no open copy of a scene goes stale.
- The service worker precaches with `cache: 'reload'` and reads only its own cache.
- (Two devices overwriting each other's binder changes: fixed in 2026.12.27b, below.)
- `test/hero.mjs` and `test/shots2.mjs` (screenshot scripts) look for buttons that no longer exist.

## 2026.12.27b: combining two devices' changes, and speed

- `src/merge.js` does a three-way merge of the project file: lists by id, objects field by field, only real changes against the common base count, newer wins a true clash, and the losing wording of longer text goes to the scratchpad. Things without ids (statuses, labels, roles) are taken whole. It feeds `adopt()`, then the struct hooks run.
- `project.json` carries `vv`, a count of saves per device. A file that covers this device's own `vv` builds on it; one that does not was written without it (Syncthing kept the other copy), so it is merged even if nothing is unsaved here. A file without `vv` (older Blot) is treated as building on ours.
- The bases live in IndexedDB `kv`: `base:<pid>` (last read or written) and `base:<pid>:common` (last received). With no base and no `vv`, the old rule applies: the newer file wins.
- `readMaybe()` is for folder files that may not exist. Retrying a missing one cost 1.75 s each, on every save.
- `autosize()` in `ui.jsx` measures all the boxes of a redraw together. Never measure one box at a time in a list. `once()` in `story.js` keeps wiki lookups for the length of one redraw; any change clears it.
- The outline's undo now covers `plan` too, and is cleared when another device's outline or plan comes in (`adopted`).
- `openProject` fires `hide` first, so boxes waiting to save write to the project they belong to.
- `test/fixes7.mjs` runs two browsers with a pretend Syncthing between them; use it for any change to syncing.

## 2026.12.27c: note box, shared editing time, swipes, page layout, themes

- Notes can carry links: `%%{N}{>id1,id2}text%%` (`noteParts` returns `links`). Older versions show the `{>…}` as text but keep it. `noteChange`/`noteColour` in `util.js` return a change to apply, so every editor and `sceneApi` (a scene with no editor open, used by the manuscript view) share them. A highlighted note may keep `{N}` when it is about more than that highlight (several paragraphs).
- The note box is not modal. The editor follows the open note's position through edits (`trackNote`), and `noteMark` finds it again by its words otherwise. Its text lives in `S.ui.note.draft`; closing, blur, `hide` and leaving the scene all save it. With a finger or pen it does not take focus, so the on-screen keyboard stays away. Opening a note moves the cursor to it, so returning focus cannot scroll to an old cursor place.
- `setText` in `editor.js` replaces only the part that differs.
- Editing sessions are shared: each device writes only its own part to `_blot/timers/<deviceId>.json`, leaving no device note, and `takeShares` in `store.js` puts them together. Finished sessions keep `by` (parts per device, newest `at` wins); `mod` (time set by hand) switches that off. Never add totals from two devices: add parts.
- Swipes: `swipePanels` in `app.jsx`. `touch-action: pan-y pinch-zoom` on the page is what stops the browser's own swipe-to-go-back; `overscroll-behavior` did not. A new sideways-scrolling place inside one of the listed scrollers needs its own `overflow-x`.
- `Num` in `ui.jsx` is the − number + control. Prefs: `side`, `fill`, `width` (normal view), `fmSide`, `fmFill`, `fmWidth` (focus mode), `swipe`.
- Removed themes are mapped in `OLD_THEMES` (`store.js`). Night themes stay under 0.4 relative luminance with at least 4.5:1 contrast; `test/fixes8.mjs` checks it.
- The guide (`guide.jsx`) is plain data: small headings, steps, lists, tips, shortcuts and pictures, with `**bold**`. `node test/guideshots.mjs save` retakes every picture into `guideimgs.js`; build again afterwards.

## 2026.12.27d: notes inside a highlight

- `findMarks` returned a highlight whole and skipped notes within it (`==words%%note%%==`): the pencil was drawn, but nothing could open or list the note. They are now entries of their own, right after their highlight, with `within` (that highlight). `noteColour` recolours or removes that highlight. Entries are therefore not strictly in `noteFrom` order: sort where it matters.

## 2026.12.29: swiping back

- `swipePanels`: an open panel on the side being swiped towards always closes before the other one opens, on every screen size (it used to depend on where the swipe began on wide screens, so both ended up open). Swipes may start on an input, select or textarea unless it has the focus.

## 2026.12.29b: windows on a phone

- `test/phone.mjs` opens every window and inspector tab at 360 and 412 px and fails on a squashed box or a control past the edge. Add new windows to it. The release table is left out: it scrolls sideways on purpose.
- The phone rules sit together at the end of `styles.css`. The wiki bug came from an old phone rule being overridden by a later one for every size.

## 2026.12.29c: Story page and Wall

- `plan.jsx` is the Story page. A mark is an outline row (`p.rows`); a line belongs to a row through `line.at` (row id, or '' for not placed). Lines without `at` come from older versions: their first arc or chapter link is their place. There is no second order to keep in step: the page shows rows in outline order, and each row's lines in `plan.lines` order.
- `markStart` splits a group of lines at a line. It never moves written scenes out of their chapter, and a new project's single empty chapter is reused.
- If a row is deleted its lines go back to "Not placed yet"; nothing is lost.
- Strings are `p.plan.strings` (`{ id, a, b }`, ids of lines or rows). They sync and merge with the plan, and the outline's undo covers them.
- `wall.jsx` is the Wall. String ends are measured from the cards after each draw. `openWall(id)` opens it on one card.
- Board, Map and Sort are gone. `PlanBox` is "In the outline" in the side panel.
- `test/story.mjs` covers all of this. Other tests start on the typed rows (`lib.mjs`); pass `fresh: true` to `open` to get the real default.
- `storytext.js` turns the plan into text for a chat and reads it back. A code is the end of an id, lengthened until unique. `planChange` works out the result without touching anything; `applyStory` puts it in as one change. What the text leaves out is kept unless the box is ticked, and rows with a chapter or folder are never dropped.

## 2026.12.29d: user guide

- The guide covers the chat copy in full, with new pictures of the Story page and the Wall. `test/zz.mjs` checks that it does.

## 2026.12.29e: a second tap closes a drop-down

- On Android the tap that dismissed the native list of a `<select>` also reached the page and opened it again. `picker.js` stops the native list for every select (preventDefault on mousedown) and draws its own, which toggles on click. The `<select>` stays, holds the value and gets a normal `change` event, so nothing else had to change.
- A tap on a label does not open the list, a tap beside a window closes only the list, and Back and Esc close the list first.
- Ignore for misspelled words: `node.spellIgnore` holds the words (lower case, without 's) for one scene. The online checker leaves them out too.

## 2026.12.30: painted themes

- `scenery.jsx` draws a scene behind the whole app for Starfield, Koi pond, Sky lanterns and Stained glass. The still picture is drawn once per window size on a canvas (seeded, so it is always the same); only a few elements move, by CSS. `.main`, the bars and the side panels let it through; `--veil` is the dark strip under the text. On a narrow screen the side panels stay solid, since they lie over the page.
- `prefs.themeMove === false` puts `still` on `<html>`, which stops these and Campfire. "Reduce motion" on the device does too.
- Sakura and Neon rain were taken out on request earlier, so nothing like them was added.
- To add one: a scene in `SCENES`, a colour block in `styles.css` (and its name in the `:is()` list), a `.t-` chip, and a row in `THEMES`.

## 2026.12.30b: more live themes, and a pomodoro

- `paint.jsx` holds the shared tools (noise, glows, `Paint` canvas, kept picture tiles, `Rain`, `Snow`); `scenes.jsx` holds the seven new scenes and hands them to `scenery.jsx` as `MORE`. Everything that moves uses transform or opacity (the koi use offset-path), so the browser can do it off the main thread.
- The storm's lightning is one soft swell and fade many seconds apart. Keep it that way: fast flashing can harm people with photosensitive epilepsy.
- Theme groups: moving themes, Campfire included, are `Live themes`.
- `pomo.jsx` keeps the time a phase ends (`prefs.pomoRun.end`), not a count, so sleep, reloads and closing the app do not upset it. It is per device. The number shows whole minutes while running so nothing flickers while you write, which also suits e-ink.
- The day's goal (`dayGoal` in store.js) is met by words (`settings.dailyGoal`) or by minutes of editing (`settings.dailyEdit`, 60 when unset), whichever is further along. They are not added together. `prefs.statWeek` picks how the last 7 days are shown.
- `release.jsx` is the release tracker, reordered around what to do next. The data (`rel`, `sched`, `goals`, `launch`) is unchanged. Changes made by its buttons carry an Undo.
- Focus mode's corner (`.fm-corner`) holds the editing timer (`EditTimer` in app.jsx) and the pomodoro.
- Esc leaves focus mode in one press even when the editor has used the key to drop a selection (`escFocus` in app.jsx).

## 2026.12.30c: due dot, breaks rest the editing timer, Stats on a phone

- `dueCount` in release.jsx puts the dot on the binder's Release button. Patreon dates count only while Patreon is in use.
- `prefs.pomoRun.held` marks an editing session that a pomodoro break paused. Starting the next round resumes only that one, never a session the user paused.
- `BarChart` draws a narrower picture on phones instead of shrinking the wide one.

## 2027.01.01d: no side list in the manuscript view

- `.ms-nav` (a 220 px column) is gone. `jumpMenu` (manuscript.jsx) opens the same list as a menu from the top bar. `test/jump.mjs` covers it.

## 2027.01.01c: the find bar, and the binder's dots

- `src/find.jsx` replaces CodeMirror's search panel (Ctrl+F, F3, Ctrl+G and the toolbar button). It searches `S.texts` of the chapter (or folder, or page) or the whole book, and moves with `gotoDoc(id, from, to, focus)`, or `ed.side` for the right-hand half. `setFind` in editor.js only colours the matches.
- `findRx`, `matchesIn` and `swapIn` (util.js) are shared with “Find and replace everywhere”. They treat straight and curly quotes as the same, skip Blot's codes, and correct a note's `{N}` when words under it change length.
- Binder rows always show the status dot. `.r-prog` (a ring) and `.r-done` (a tick) are the edit pass. `passTouch` only counts the cursor while the text has the focus.
- `test/find.mjs` covers it.
- The doubled word (Aethur’Aethur's): `smartInput` changed the quote while the on-screen keyboard was still composing the word, so the keyboard put the whole word in again. It now does nothing while composing; `smartLater` remembers what was typed and changes it once composing is over. Chrome on Android uses EditContext, which sends the page no `compositionend`, so it also looks again every 250 ms while something waits. `test/apostrophe.mjs` covers both kinds.

## 2027.01.01b: the wiki card is a card again

- The wall’s cards and the card for a wiki name were both `.w-card`, so the wall’s later `position: relative; width: 100%` put the wiki card into the app’s grid. In focus mode it landed in the 0 px column and pushed the page off the screen. The wiki one is now `.wiki-tip`.
- `test/wikitip.mjs` checks its size and place, in and out of focus mode.

## 2027.01.01: a synopsis on the Story page

- `.st-syn` edits `row.sum`, the field the outline and the Wall already had, so undo, merge and the copied plan (`> …`) needed nothing new.
- `row.sum` and `node.synopsis` (inspector, corkboard, exports) are now one synopsis. `oneSynopsis` (story.js) runs on every change, load and sync, and copies whichever changed since they last agreed to the other. Two that differ on first load are joined, never dropped. Rows for arc folders count too.
- Changing a synopsis in the inspector is now a step the outline’s Undo can take back.
- `LiveInput` commits only what was typed (`typed`), not whatever it held when focused, so a change synced in meanwhile survives the blur.
- Enter goes to the first line (or leaves the box when folded); Ctrl+A in the box picks its own text, not the plan.
- `test/synopsis.mjs` covers it.

## 2026.12.31d: one-tap Unfold

- `FoldMenu` shows Unfold while something is folded; its message can put the folds back. `hasLines` tells it about marks folded over lines alone, which only the Story page shows.

## 2026.12.31c: folding the plan

- `row.collapsed` now folds on the Story page as well as in the outline (`src/fold.jsx`: the arrow, the Fold menu, the words under a folded heading). It is saved with the project and left out of undo.
- An arc and its sub-arcs are rows of the same level, so `subtreeEnd` stops at a sub-arc. Folding uses `foldEnd` and `rankOf` (story.js). `moveBlock` and `moveUpDown` use `foldEnd` for a folded arc, so its sub-arcs go with it. An open arc still moves without them, as before.
- `revealRow` opens whatever a row is folded inside. Setting `S.ui.focusRow` or `S.ui.focusLine` does this by itself, so nothing you are sent to stays hidden.
- Fixed on the way: with the manuscript following the outline, moving an arc row that is a binder folder moved its chapters one by one, out of the folder, and left it empty. `placeFolder` now moves the folder and the rows follow the binder. Undo and a pasted plan set `outlineMoved.sync`, so folders take the rows' order.
- Also fixed: `syncParts` put a folder's row just before its first written chapter, so chapters planned above that one fell to the arc before.
- `test/fold.mjs` covers all of it.

## 2026.12.31b: the wiki is a whole page on a phone too

- `WikiDialog` uses the same `page` prop as the Outline. The × shares the row of the new-name box (or of a page's own buttons).
- Gallery: `grid-auto-rows: max-content`. The tiles hide their overflow, so with many entries the rows shrank to fit the box instead of scrolling.
- `test/outpage.mjs` checks both.

## 2026.12.31: the Outline is a whole page on a phone

- `Dialog` has a `page` prop (class `as-page` on the overlay). On a phone (640 px wide or less, or a phone on its side) the window has no edges or title row, and the view tabs share the top row with the ×. The tabs stay put while the list scrolls. Tablets and PCs keep the window. Only the Outline uses it.
- `test/outpage.mjs` checks it at four sizes.

## 2026.12.30e: the editor pane crash when a scene opens mid-word

- Seen in a recording: "This part of Blot hit a problem. Cannot read properties of undefined (reading 'nodeType')", and it stayed when other scenes were picked.
- Cause: `view.setState` keeps CodeMirror's `inputState.composing` and the last cursor place it read (`observer.selectionRange`). With the keyboard mid-word, the next dispatch (scroll into view, `setInk`, `setLens`) looks for the word there (`findCompositionNode`), and the place no longer exists in the new scene, or is outside the editor. It only happens without EditContext, which includes a big Android tablet, because Chrome there asks for desktop pages.
- Fix: `checkComposing` in `editor.js`, run before every transaction and after `setState`. It uses CodeMirror internals, so look at it again when upgrading `@codemirror/view` (6.44.5 still has the same code).
- `Guard` has two new props: `restart` (called on a failure; the part then starts again by itself, unless it failed less than 10 s before) and `on` (a change clears the message). Only the editor uses them. `keepPlace` brings it back to the same place without opening the keyboard.
- `test/midword.mjs` covers both. A test that uses a touch tablet should also try the desktop user agent.

## 2026.12.30d: the pomodoro shows by default

- It was off until turned on inside the blot's box, and could not be found. `pomoSet().on` is now true unless `prefs.pomo.on` is false, and its name shows until the first start (`prefs.pomoRun` unset).
