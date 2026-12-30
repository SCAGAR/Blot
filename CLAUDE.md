# Blot — context for Claude

Blot is a personal Scrivener replacement: an offline-first writing PWA for long-form fiction. It's used on a Windows PC (main), Android phone and tablet, and an Android e-ink reader. It has one user, who wants things that just work across devices.

## Stack and layout
- Preact + CodeMirror 6, bundled by esbuild (`build.mjs`) into a **single file** `dist/index.html` (plus `sw.js`, `manifest.webmanifest`, icons from `public/`).
- `src/` is the app. Key files: `app.jsx` (main UI, toolbar, menus, Notes/Marks tabs, focus bar, error Guards), `editor.js` (CodeMirror setup, notes, highlights, tooltips), `edref.js` (note popups, spell/lens marks with `holdBack` delay), `sync.js` (folder mirror + Syncthing helpers), `store.js` (state, prefs → CSS vars), `panels.jsx` (Settings, Stats, Compile), `release.jsx` (release tracker), `outline.jsx` (typed outline, Cast, undo), `plan.jsx` (Story page), `wall.jsx` (Wall), `storytext.js` (the plan as text for a chat, and back), `reader.jsx` (Read mode), `picker.js` (the list under every `<select>`), `scenery.jsx` and `scenes.jsx` (live themes behind the app, drawn with `paint.jsx`), `pomo.jsx` (focus mode's pomodoro), `tidy.js`, `guide.jsx` (in-app guide), `version.js` (VERSION + NEWS), `util.js`, `styles.css`.
- Debug handle in the browser: `window.__blot = { S, store, sync, ed, io, convert, story, db }`.

## Text model
- One line = one paragraph; trailing backslash = soft line break.
- `==text==` highlight. `%%note%%` inline note. Note on a selection is `%%{N}note%%` where N = characters before the note it refers to (see `noteParts` in util.js). Links to other parts of the book follow it: `%%{N}{>id,id}note%%`.

## Sync model
- A project lives in a real folder (File System Access API; Android uses SAF and is slow to read many files).
- An external tool (Syncthing) syncs that folder between devices. Blot doesn't do cloud sync itself, by design.
- Device notes in `_blot/devices/<deviceId>.json` let the background check skip a full read when nothing changed; full pass when notes change, structure is dirty, or 10 min passed.
- The editing timer is shared through `_blot/timers/<deviceId>.json`, one part per device (`takeShares` in store.js).
- `*.sync-conflict-*` files are merged automatically (newer kept, older saved as a snapshot).
- `project.json` changed on two devices is merged change by change (`src/merge.js`), using the last common copy.
- Every sync job runs under a stall guard (90 s with no progress → error, not endless "Saving…").

## Build, test, deploy
- `npm install`, then `node build.mjs` → `dist/`.
- Tests are Playwright scripts in `test/*.mjs` using `test/lib.mjs`. Serve with `node test/serve.mjs` (port 8123), then `node test/<name>.mjs`. Most print `ALL PASSED`; dialogs, guideshots, mapshot, hero, reload, smoke, shots2 just need 0 fails. `linkpic.mjs` needs a small PNG at `/tmp/red.png`.
- Add or update a test for every change, and run the whole suite before shipping.
- **Deploy = GitHub Pages from the repo root of `main`.** After building, copy `dist/*` to the repo root (index.html, sw.js, manifest.webmanifest, icons) and commit them with the source. `dist/` and `node_modules/` are gitignored.
- For each release: bump `VERSION` in `src/version.js` (date format `2026.MM.DD`, add a suffix if two ship on one day), add a NEWS entry in plain words, add a section to `NOTES.md`, and update `guide.jsx` when a feature changes how something is used (`node test/guideshots.mjs save` retakes its pictures; build again after).

## Working style
- Explain changes in plain, short language. After a deploy, remind the user to tap **Reload** in Blot.
- For bug reports, reproduce first; if you can't, add guards and logging rather than guessing.
- Never lose writing: changes that touch text must keep an undo path (snapshots / Undo toast).
