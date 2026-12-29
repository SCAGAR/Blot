# Blot

A writing studio for novels that runs offline on an Android tablet and a PC, and keeps your work as plain Markdown files.

## Put it online once (GitHub Pages)

Blot has to be loaded from a web address one time so the tablet can install it. After that it works with no connection. Only the app is online. Your writing never leaves your devices.

1. Sign in at github.com (a free account is fine).
2. Click **+** at the top right, then **New repository**. Name it `blot`, leave it **Public**, and click **Create repository**.
3. On the next page click **uploading an existing file**. Drag in the six files from the `blot-app` folder: `index.html`, `sw.js`, `manifest.webmanifest` and the three `icon` images. Click **Commit changes**.
4. Open the repository's **Settings**, then **Pages** in the left menu. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose the **main** branch and the **/ (root)** folder, and click **Save**.
5. Wait a few minutes (GitHub says it can take up to 10), then open `https://YOUR-USERNAME.github.io/blot/`.

## Install it

- **Tablet:** open that address in **Chrome** (not Samsung Internet), tap the three-dot menu, then **Add to Home screen** and **Install**.
- **PC:** open it in Chrome or Edge and click the install icon at the right end of the address bar.

Open Blot once on each device while online. From then on it starts without a connection.

## Keep your work as files (recommended on day one)

1. On the PC, in Blot open **Settings > Files and backups > Choose a folder for this project**. Pick or create an empty folder inside a folder Syncthing already shares, for example inside your Obsidian vault.
2. Blot writes one folder per chapter and one `.md` file per scene, plus a `_blot` folder with the project details and a dated backup zip for each day you write.
3. On the tablet, once Syncthing has copied the folder across, open Blot, tap the project name, then **Open a project folder** and pick the same folder.

On Android, Chrome will not let you pick the top of internal storage or the Download folder itself. Use a subfolder such as `Documents/Blot/My Novel`. Chrome may ask you to allow access again the first time you tap after opening the app.

If the same scene is changed on both devices before they sync, Blot opens the newer version and keeps the other in that scene's History tab. Nothing is discarded.

## Backups when the tablet is your only device

In **Settings > Files and backups**, choose a **backup folder** on the tablet, ideally on a microSD card so the copy sits on separate storage. Blot then saves a zip there about every 20 minutes while you work, keeps the newest 30 of this project (change the number on the same screen; other projects' zips are never touched), and saves one on demand when you tap the shield button under the binder. Each zip holds every scene, your pen marks, wiki pictures and the versions you kept. Any of those zips restores the whole project from **Projects > Restore from a backup**.

The same screen shows whether the browser has protected Blot's storage. If it says "Not protected yet", install Blot to the home screen and check again.

## Outline, manuscript and story wiki

- **Outline** (the bars icon above the binder): type your plan in three levels: acts, then chapters, then scenes or beats. Enter adds a row; Tab and Shift+Tab (or the Indent and Outdent buttons) change its level; Alt+Up and Alt+Down (or the arrow buttons) move it; Backspace on an empty row removes it. Each row can carry notes and a colour. "Start writing" on a chapter you have only planned creates it in the binder, in its place.
- **The manuscript follows the outline** (the tick box at the top right of the Outline, on by default): every chapter has a row in the outline and the binder keeps the outline's order. Acts show in the binder as dividers, and planned chapters wait in place in grey. Drag a chapter in the binder and its outline row moves with it. Turn the box off to keep the outline as a plan only.
- **Manuscript view:** select Manuscript (or any folder) and choose the book button at the top right. The whole thing reads as one document with act and chapter headings, each chapter's plan under its title, and planned chapters shown as "Not written yet" with their beats and a Start writing button. Tap any paragraph to edit it right there.
- **Story wiki** (the book icon): every character, place or thing gets a page with a picture, quick facts (Role, Age, Home and so on, which you can change per kind), other names, an article, every scene it appears in, and every page that links to it. Browse the wiki as a list, a gallery of pictures, or a table you can edit. Type `[[` in any scene to link a name, or to create its page on the spot; tap a link (or rest the mouse on a name) to see its card. Export the wiki to Word, Markdown or text from the download button. Links print as plain names when you compile.

## Newer additions

- **Themes:** Settings > Look has OLED black, Terminal, Synthwave, Forest and Ember, plus "My own", where you pick the page, text and accent colours.
- **Pause:** in Editing mode a pause button sits beside the timer.
- **Focus mode:** the controls in the top left switch typewriter mode, change the text size and typeface. Typewriter mode keeps your line in the middle of the screen and softens the edges of the page; it only applies in focus mode. The controls fade back while you write.
- **Day and night:** pick any theme in Settings > Look. The top-bar toggle is gone because it forgot which theme you were using.
- **Renaming a project:** tap the project name at the top of the binder, then the rename button beside it (also in Settings > Project).
- **Pen marks:** when a scene has handwriting on it, a "Show pen marks" button appears above the text. It draws your ink over the text you are editing, on the paragraphs you marked. While the marks show, the text is set like the markup page so the lines fall in the same places; tap the button again to go back to your usual look.
- **Two scenes side by side:** the third button in the top bar (beside Write and Markup) opens a second scene or note on the right, both editable. Pick it from the list at the top of the right side; the arrows swap the two sides.
- **Card stacks and grids:** the stack button under the binder adds either one to Notes. Card stacks are index cards sorted into named stacks, as a board or in rows, with colours, links to scenes or wiki pages, and export to a spreadsheet. A grid is a whiteboard: double-tap empty space for a card, drag a card by its top strip, resize it from the corner, and drag the dot on its edge to another card to draw an arrow. Pinch or use the buttons to zoom.
- **Moving things by touch:** press and hold a binder row until it lifts, then drag. Holding and letting go without moving opens the row's menu instead.
- **Pop-out:** press and hold a scene or note in the binder and choose "Open in a pop-out window" to keep it floating beside what you are writing.

## Bringing in your other work

Press and hold any folder in the binder (or right-click it on the PC) and choose an import. Imports land in that folder.

- **Import files:** Markdown, text, RTF and Word files, or a zip of any of those.
- **Import a whole folder:** subfolders become folders and every file becomes a scene, in name order. This is the one for Scrivener's File > Export > Files (choose Markdown or plain text). If the folder has a Draft or Manuscript folder at the top, that becomes the book and everything else goes into Notes.
- **A Scrivener project:** pick the folder whose name ends in `.scriv` with "Import a whole folder", or zip that folder and use "Import files". Chapters, scenes, synopses, document notes, labels, statuses and comments come across. Images and PDFs are skipped.

**Export to Scrivener** (Compile > Scrivener project) is experimental: it follows Scrivener's published file layout but was never opened in Scrivener during testing. Unzip the result on your computer and open the .scrivx file inside. If Scrivener will not open it, compile to Word instead and use File > Import in Scrivener.

## Chapters and parts

Blot treats the folder that holds your scenes as the chapter. Folders above it (an arc, or a section of an arc) are parts. So in Manuscript > Arc 1 > Opening Scene > 1 > The pub, the chapter is "1" (shown as Chapter 1), and Arc 1 and Opening Scene are parts.

- The status bar counts the chapter you are in, not the whole arc.
- Compile numbers chapters through the whole book; tick "Include part titles" for a heading before each arc or section.
- The release tracker lists every chapter, wherever it sits.
- The outline has a row for every chapter. Moving a chapter row moves the chapter in the binder, into the part of the chapter it now follows. "Add acts from my folders" makes an act for each section.
- In a book with parts, the binder keeps your folders, and chapters you have planned but not written wait after the chapter they follow.

## Outline: Story, Wall, Outline and Cast
One plan, four looks at it:

- **Story:** write the story as it comes, one line for each thing that happens. Tap a + where an arc, sub-arc, chapter or scene starts; everything under it belongs to it until the next one. "Send to…" moves stray lines.
- **Wall:** the same from left to right. Arcs across the top, chapters in order, each line a card, a coloured line for every wiki entry through the chapters it is in, and red strings you tie between any two cards.
- **Outline:** the arcs, chapters and scenes as typed rows. With "The manuscript follows the outline" on, the binder keeps the same chapter order.
- **Cast:** who is in each chapter, and how much of it.

Planned chapters are not in the manuscript until you choose "Start writing".

## Bring in existing chapters

**Settings > Files and backups > Import Markdown files.** Files named like `ch001-s01-the-gate.md` are sorted into chapters. One long file is split at its `#` and `##` headings. You can also paste text straight into a new scene.

## What the marks in your files mean

- `==text==` is a highlight and `%%text%%` is a note. Obsidian shows the highlight and hides the note.
- The lines between `---` at the top of each file hold the scene's title, status, label, point of view and synopsis.

## Updating Blot

Upload a newer set of the six files to the same repository (GitHub replaces the old ones). The next time Blot is opened online it offers to reload into the new version. Your projects are not touched.

## Good to know

- Grammar checking is the only feature that uses the internet, so it will not run offline. The prose lens and Blot's spell check work with no connection. It sends the open scene to the LanguageTool server named in Settings, and only when you press the button. Its spelling results leave out names, wiki names and the words in your dictionary; "+ Add to dictionary" on a result adds the word for both checkers.
- Without a project folder, your writing lives only inside the browser's storage on that device. Download a backup from Settings now and then, and do not clear Chrome's site data for the Blot address.
- If typing ever misbehaves with a particular keyboard, turn on **Settings > Writing > Plain text editor**.
