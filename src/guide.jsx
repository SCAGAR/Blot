// The user guide, inside Settings. Pictures are small screenshots baked in at build time.
import { useState } from 'preact/hooks';
import { GUIDE_IMGS } from './guideimgs.js';

const SECTIONS = [
  ['start', 'Getting started', [
    ['p', 'Blot keeps your book as scenes inside folders. The folder that holds scenes is a chapter; folders above chapters are arcs or parts. The binder on the left is your table of contents. Tap a scene to write in it.'],
    ['img', 'binder', 'The binder, editor and inspector.'],
    ['p', 'Press Enter for a new paragraph. Shift+Enter breaks the line but stays in the same paragraph, which suits status screens, letters and verse; it compiles and copies to Royal Road as one paragraph with a line break. Backspace at the start of that line joins it back.'],
    ['p', 'Choose a project folder in Settings, Files and backups. Blot then saves every scene as a Markdown file there and never deletes your text: if a scene changed in two places, the other copy goes to History.'],
    ['p', 'The row of small buttons under the project name is the binder toolbar. Each has a caption when there is room. Drag the edge of the binder or the inspector to make it wider or narrower (double-tap the edge to reset); a narrow binder shows the buttons without captions. Turn captions off altogether in Settings, Look.'],
    ['p', 'The formatting toolbar above the text can be tucked away with the arrow at its right end. Bring it back with the small tab at the top of the page. Right-click selected text (or press the S Pen button) for a menu with cut, copy, paste, bold, italic, highlight and text colours, a note, the wiki, links, pictures and spelling fixes. With only your finger, select text or tap a misspelled word: a round ⋯ button appears beside it and opens the same menu.'],
    ['p', 'Tidy, in the formatting bar or the text menu, removes empty lines between paragraphs (and stray slashes left by the keyboard) or fixes double spaces, in this scene, this chapter or the whole book. It shows how many it will fix, keeps a copy in History, and has Undo on its message.'],
    ['p', 'Empty lines you leave between paragraphs stay, and compile as empty lines. Settings, Look, Space between paragraphs changes the usual gap.'],
    ['p', 'Links and pictures: select words and press Link to link them to a web page (Ctrl-click a link to open it). Picture puts an image where the cursor is. Both come out in Word, ePub and web page compiles.'],
    ['p', 'In the binder, Shift-click picks a run of chapters or scenes and Ctrl- or Alt-click adds one more. On the tablet, “Pick several” at the foot of the binder shows tick boxes. A bar then lets you move them, set a status or label, or trash them. Every move in the binder has an Undo on its message.'],
  ]],
  ['read', 'Reading the book', [
    ['p', 'The book button at the top opens Read: the book as pages, starting at the chapter you are in, with no editing. Tap the right third of the screen or swipe left for the next page; the left third or a swipe right goes back. The arrow keys, Page Up and Page Down, and Space work too, and so do volume keys on devices that pass them to the browser. Tap the middle to show or hide the bar: A− and A+ change the text size, E-ink makes it plain black on white, Chapters jumps to another chapter and Edit goes back to writing. Esc or the back swipe closes it, and it remembers your page.'],
  ]],
  ['mark', 'Highlights, colour and notes', [
    ['p', 'Select text, then use the marker button in the toolbar. The small arrow next to it picks red, yellow, green, blue or purple. Pick the same colour again to remove it. The colour-type button changes the letters themselves to red, yellow or green.'],
    ['img', 'markup', 'Highlights are filled; notes are small marks above the text.'],
    ['p', 'A note is a small mark just after the words it is about. Adding a note to selected text does not highlight it; highlight first if you want both, and the note then takes the highlight’s colour. Tap the mark to read or edit the note: the words it is about are washed in purple while it is open. The Notes tab lists every note in the scene with its words; tap one to go to it. Notes never appear in compiled text.'],
    ['p', 'Hotkeys: Ctrl+H highlight, Ctrl+M or Ctrl+N note, Ctrl+Shift+Enter start the next scene from the cursor. “To wiki” sends the selected text to a new wiki page.'],
  ]],
  ['scenes', 'Starting the next scene', [
    ['p', 'Press Ctrl+Shift+Enter, or the Next scene button, to split here. Everything after the cursor moves into a new scene right after this one and Blot opens it. Changed your mind? Tap Undo on the message that appears, and the two halves join again, keeping anything you typed since. You can also type your own break line and leave it in the text.'],
  ]],
  ['plan', 'The plan page', [
    ['p', 'The Page tab in the Outline is a blank page for the story as it comes to you: “and then… and then…”. Enter starts a new line, Backspace at the start of one joins it to the line above, and a line starting with # is a heading.'],
    ['p', 'To tie a line to an arc, sub-arc, chapter or character, click in it and press Tie to… (Ctrl+L, or right-click the line). To tie just a few words, select them first: they are highlighted in the colour of what they are tied to. To tie several lines at once, tap the dots on their left (Shift-tap for a run). “A new planned chapter from this line” adds a chapter to the outline and ties the line to it. Tap a tag to open what it points at, or untie it.'],
    ['p', 'Tied lines show with their chapter: on its outline row (“2 from the plan”), on its board card and in the inspector. Lines tied to a character show on their wiki card, so you can follow how they change.'],
    ['p', 'Sort lays out every line under the arcs, sub-arcs, chapters and characters. Press and hold a line and drag it to tie it somewhere else, or back to “Not tied yet”. Double-click a line to edit it on the page.'],
  ]],
  ['outline', 'Outline, versions and the board', [
    ['p', 'A sub-arc belongs to the arc above it. Use an arc’s ⋯ menu to add a sub-arc inside it, or to put chapters you have already written in it: tick them and press Put here. You can also drag a chapter row under any arc or sub-arc. When the manuscript follows the outline and the arc is a folder in the binder, the chapter moves into that folder too.'],
    ['p', 'Each outline row has a title and a separate line for what happens. Arc, sub-arc, chapter and scene rows can be linked to binder folders and scenes. Use + Scene on a chapter to add a scene to it, and Start writing on any scene row to make its file and open it.'],
    ['img', 'outline', 'The outline with arcs, chapters and scenes.'],
    ['p', 'A beat can have several versions. One is active and is the one in your manuscript; the others are kept as alternates, shown as “v1 of 2”. Make an alternate active from its menu. In a binder, alternates are tagged Alt and left out of word counts and compile.'],
    ['p', 'To label your folders as arcs, sub-arcs or chapters, press and hold a folder in the binder and use its “This folder is” dropdown, or use “Label my folders as arcs and sub-arcs” at the foot of the outline.'],
  ]],
  ['cast', 'Cast map and wiki', [
    ['p', 'In the wiki, each character has a part in the story: main, side, recurring or background, or your own (pick “Add a new part” in the dropdown; “Edit this list” renames them and changes their colours). The kind of a page works the same way: add your own kinds, such as Technique or Sect.'],
    ['p', 'The Map tab shows the story as a timeline from left to right, banded by arc, with planned chapters as dashed circles. Everyone in the cast has a string tied to each chapter they are in: characters above the line, places and other pages below. Tap anything to light up what it is tied to. Pinch or use the buttons to zoom.'],
    ['p', 'In the wiki, In a scene, mark each wiki name as There or Mentioned only. The Cast tab in Outline shows chapters across and characters down; tall bars mean they are in many scenes of that chapter, dashed rings mean only mentioned.'],
    ['img', 'cast', 'The cast map.'],
  ]],
  ['screen', 'Side panels, margins and notes', [
    ['p', 'With a finger, swipe right across the page to open the binder and left to open the inspector; swipe the other way to put one away. Start a little in from the edge of the screen, which belongs to Android’s back swipe. It does nothing while text is selected or in focus mode, and Settings, Look turns it off.'],
    ['p', 'Page, in the formatting bar, sets the page width, margins and spacing for normal writing on this device. Fill the screen uses all the room between the side panels, which is a good start on a tablet; then widen the margins until the lines are a comfortable length.'],
    ['p', 'Tap a pencil mark to open its note in a floating box, in any view. Drag the box by its top. The colours highlight the words the note is about, and × takes the highlight off. Link to… ties the words to another scene, chapter or wiki page: tap the link to go there, and that page’s Notes tab lists what links to it. Delete note removes only the note. You can go on typing in the text while the box is open. To start from the text, select some words, open the text menu and choose “Link to another part of the book…”.'],
  ]],
  ['split', 'Split view and floating windows', [
    ['p', 'Side by side shows two panes. Tap a pane to make it the active half, then tap anything in the binder: it opens in that half. The right-hand pane can also show the outline, a note or wiki page, or another version of a scene.'],
    ['p', 'With a scene, chapter or arc selected in the binder, press Space to open it in a floating window. Drag its title bar to move it and its bottom right corner to resize it, with a finger, the S Pen or a mouse. The split button at the top of a floating window moves it to the right-hand side of the screen, beside whatever you have open (index cards included). The back swipe or Esc closes it. The Project scratchpad row, just above Trash in the binder, is a project-wide notepad and floats or docks the same way.'],
    ['p', 'Drag the line between the two halves to give one more room; double-tap it to make them equal again.'],
    ['img', 'split', 'Two scenes side by side.'],
  ]],
  ['edit', 'Edit pass', [
    ['p', 'Switching from Editing to Writing pauses the editing timer; switching back carries on with the same session, even after Blot closes. Tap the tick next to the timer to finish the session and see its summary. A session left paused from an earlier day is filed under that day. With a synced project folder, the session is shared: pause on the tablet, and the PC shows the time so far and lets you carry on or finish it there.'],
    ['p', 'In an edit pass, Done opens the binder so you choose where to go next, instead of jumping to the next scene. Focus mode is switched off while you are viewing markup so you can see your notes.'],
    ['p', 'In focus mode, only a small blot sits at the top left. Tap it to show or hide the focus settings: Typewriter, text size, typeface, Theme (which switches between the themes you starred in Settings, Look), and Margins, Line spacing and Page width. Use the slider, tap or hold − and +, or type the number. Those three apply only to focus mode and only on the device you set them on, so a phone can use more of its screen. Reset puts them back.'],
    ['p', 'Spelling, slips and Prose lens marks stay off the sentence you are typing in until you pause for a moment or move to another sentence. Settings, Writing, Wait before marking sets how long, or 0 to mark at once.'],
    ['p', 'Typewriter mode keeps your line in the middle and darkens only the top and bottom of the page. How dark is a slider in Settings, Writing.'],
  ]],
  ['stats', 'Stats and releases', [
    ['p', 'Stats keeps every writing session. Tap one to change its minutes or words, or remove it. If a timer ran away, use “Trim the time” on the live session, or discard it.'],
    ['p', 'The release tracker shows your backlog (written but not posted), what is on Royal Road, what is on Patreon and how far ahead Patreon is. Its goals are yours to set: chapters ready before launch, a backlog to keep, a Patreon lead, or chapters posted. Once you launch, switch the launch goal to a backlog goal, or add as many goals as you like. Fill in dates never changes the dates of chapters already posted: the rest are scheduled from your next posting day.'],
    ['img', 'stats', 'Stats and the release tracker.'],
  ]],
  ['scriv', 'Moving from Scrivener', [
    ['p', 'Zip your project in Scrivener’s folder (on the tablet: press and hold the folder ending in .scriv in My Files, then Compress), then open the menu on Manuscript and choose Import files here. The Draft becomes your book; Research and every other top folder go to Notes, in a folder called From Scrivener. The Trash stays behind.'],
    ['p', 'The text keeps its bold, italics, highlights and coloured words, Scrivener’s headings and block quotes, list bullets and numbers. Footnotes, comments and inline annotations become notes (a footnote’s note starts with “Footnote:”). Synopses, document notes, labels, statuses, “Include in compile”, snapshots (in History) and a POV custom field come across; other custom fields and keywords are added to the scene’s notes. Pictures, in the text or as their own documents, come in as pictures; web links stay links. PDFs and web pages are left out.'],
    ['p', 'Compile and export, Scrivener project, makes a zip you can unzip on the PC and open in Scrivener 3. Notes become comments, footnotes stay footnotes, headings and quotes use Scrivener’s styles, [[wiki links]] become links between documents, and the versions you saved in History become snapshots. Bringing that project back into Blot gives you the same book.'],
  ]],
  ['share', 'Sharing, other devices and backups', [
    ['p', 'To use the same project on the tablet, the PC and an e-reader, keep its project folder in sync with Syncthing (Syncthing-Fork on Android, Syncthing on the PC). On the first device, choose the project folder in Settings, Files and backups. Share that folder with your other devices in Syncthing. On each of them, use Open a project folder and pick their copy. Blot picks up the other device’s changes when you come back to it, and if the same scene changed in both places the other version goes to History. Changes to the binder, outline and plan page made on both devices are put together; if both changed the very same words, the other wording is added to your scratchpad.'],
    ['p', 'The share button at the foot of the binder sends the whole project, with pictures, as one zip through Quick Share or any app. On the other device, choose Blot in the share sheet and it asks before adding the project. If Blot is not listed there, reinstall it from the browser menu on that device once.'],
    ['p', 'Backups save a zip about every twenty minutes into a backup folder you choose, with every scene, your pen marks, wiki pictures and the versions you kept. Blot keeps the newest 30 of each project (change the number in Settings, Files and backups) and never removes another project’s zips.'],
    ['p', 'The status bar shows when the project was last backed up; it turns amber when the last backup is more than two days old and there are changes since. Tap it to back up now. Once a day, Blot reminds you if it has been more than three days.'],
    ['p', 'In Compile and export, “Save as…” keeps the format and every option under a name, such as Royal Road or Patreon. Pick it from Saved setups next time.'],
  ]],
];

export function Guide() {
  const [open, setOpen] = useState('start');
  return (
    <div class="form pad guide">
      <p class="muted small">Tap a heading to open it.</p>
      {SECTIONS.map(([id, title, items]) => (
        <section key={id} class={`gsec ${open === id ? 'on' : ''}`}>
          <button type="button" class="gh" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}><span>{title}</span><i>{open === id ? '−' : '+'}</i></button>
          {open === id && <div class="gb">{items.map((it, i) => it[0] === 'p'
            ? <p key={i}>{it[1]}</p>
            : (GUIDE_IMGS[it[1]] ? <figure key={i}><img src={GUIDE_IMGS[it[1]]} alt={it[2]} loading="lazy" /><figcaption>{it[2]}</figcaption></figure> : null))}</div>}
        </section>
      ))}
    </div>
  );
}
