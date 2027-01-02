// The user guide, inside Settings. Pictures are small screenshots baked in at build time (test/guideshots.mjs makes them).
// Kinds of item: h (small heading), p, ul, ol, tip, keys ([key, what it does]), img (picture name, caption). **bold** works in all text.
import { useState } from 'preact/hooks';
import { GUIDE_IMGS } from './guideimgs.js';

export const SECTIONS = [
  ['start', 'Getting started', [
    ['p', 'Blot keeps your book as scenes inside folders. A folder that holds scenes is a chapter. Folders above chapters are arcs, sub-arcs or parts.'],
    ['img', 'binder', 'The binder on the left, your page in the middle, the inspector on the right.'],
    ['h', 'First steps'],
    ['ol', [
      'Open **Settings, Files and backups** and choose a folder for this project. Every scene is then saved there as a Markdown file.',
      'Below that, choose a **backup folder**, on an SD card if you have one.',
      'Tap a scene in the binder and write. **+ Scene** and **+ Folder** at the foot of the binder add more.',
    ]],
    ['h', 'The screen'],
    ['ul', [
      '**Binder** (left): your book, your notes and the trash. The row of small buttons under the project name opens Search, Stats, Outline, Wiki, Release, Compile and Settings.',
      '**Top bar**: how you see the page (write, handwrite, side by side), Writing or Editing, Read, focus mode, and the inspector button at the far right.',
      '**Formatting bar**: above the text. The arrow at its right end hides it; the small tab at the top of the page brings it back.',
      '**Inspector** (right): details, notes, marks, checks, wiki names and history for whatever is open.',
      '**Status bar** (bottom): word counts, the last backup and today’s goal.',
    ]],
    ['p', 'Tap the project name at the top of the binder to switch project, start a new one, or open one from its folder.'],
    ['tip', 'Looking for something? Type it in the search box at the top of this guide.'],
  ]],
  ['write', 'Writing', [
    ['h', 'Paragraphs and line breaks'],
    ['p', '**Enter** starts a new paragraph. **Shift+Enter** breaks the line but stays in the same paragraph, which suits status screens, letters and verse. Backspace at the start of that line joins it back.'],
    ['p', 'Empty lines you leave between paragraphs stay, and compile as empty lines. To change only the usual gap on screen, use **Space between paragraphs** under **Page**.'],
    ['p', 'A line starting with **#** is a heading and one starting with **>** is a quote. A line with only **---** is a scene break.'],
    ['h', 'The text menu'],
    ['p', 'It has cut, copy, paste, bold, italic, colours, notes, links, the wiki and spelling fixes. To open it:'],
    ['ul', [
      '**Mouse**: right-click.',
      '**S Pen**: press the pen’s button.',
      '**Finger**: select text, then tap the round **⋯** button that appears beside it. Tap a misspelled word and its fixes appear just under it, with **⋯** at the end.',
    ]],
    ['h', 'Start the next scene'],
    ['p', 'Press **Next scene** (Ctrl+Shift+Enter). Everything after the cursor moves into a new scene right after this one. **Undo** on the message joins the two again and keeps anything you typed since.'],
    ['h', 'Web links and pictures'],
    ['p', 'Select words and press **Link** to link them to a web page; Ctrl-click opens it. **Picture** puts an image where the cursor is. Both come out in Word, ePub and web page files.'],
    ['h', 'Tidy'],
    ['p', '**Tidy** removes empty lines between paragraphs, or fixes double spaces, in this scene, this chapter or the whole book. It says how many it will fix, keeps a copy in History, and has Undo on its message.'],
  ]],
  ['look', 'Page, margins and themes', [
    ['h', 'Use more of the screen'],
    ['ol', [
      'Tap **Page** in the formatting bar.',
      'Tick **Fill the screen**. The text now uses all the room between the side panels.',
      'Raise **Margins** until the lines are a comfortable length.',
    ]],
    ['img', 'page', 'The Page box.'],
    ['p', 'Tap **−** or **+**, hold it to keep going, or tap the number and type your own. Line spacing, paragraph gap and text size are there too. These settings stay on this device, so the tablet, phone and PC can each have their own. Focus mode has its own margins, line spacing and page width.'],
    ['h', 'Themes'],
    ['p', 'Pick one in **Settings, Look**. The **Late night** group is made for a dark OLED screen: Candlelight, Darkroom and Driftwood keep the text dim and warm on black or nearly black.'],
    ['img', 'night', 'Candlelight, one of the late night themes.'],
    ['ul', [
      '**Live themes** put a moving scene behind the whole app: a meadow in the rain, a storm at sea, Tokyo from a window, a lo-fi room and more. Focus mode shows the most of it.',
      '**Moving backgrounds**, lower down, holds them still.',
      '**☆** keeps a theme with your favourites at the top. Focus mode’s Theme button switches between those.',
      '**↓** tucks a theme into the Rarely used folder.',
      '**My own** lets you choose the page, text and accent colours.',
      '**E-ink** suits the e-ink reader.',
    ]],
  ]],
  ['panels', 'Side panels and the binder', [
    ['h', 'Open and close the panels'],
    ['ul', [
      '**Finger**: swipe right across the page for the binder, left for the inspector. Swipe back the other way, anywhere, to put it away. To have both open, use the buttons.',
      '**Buttons**: the two at the far ends of the top bar.',
      '**Keyboard**: Ctrl+\\ shows or hides the binder.',
    ]],
    ['tip', 'Start the swipe a little in from the edge: the very edge is Android’s own back swipe. Swiping does nothing in focus mode, while text is selected, or in a box you are typing in. Turn it off in Settings, Look.'],
    ['p', 'Drag a panel’s edge to make it wider or narrower; double-tap the edge to reset it. A narrow binder hides the captions under its buttons.'],
    ['h', 'Move things around'],
    ['p', 'Drag a scene or chapter to move it. Press and hold it (or right-click) for its menu: rename, status, label, **Move to…**, duplicate, copy and more. Every move has Undo on its message.'],
    ['h', 'Pick several at once'],
    ['ul', [
      '**Keyboard**: Shift-click picks a run; Ctrl- or Alt-click adds one more.',
      '**Tablet**: tap the tick at the foot of the binder for tick boxes.',
    ]],
    ['p', 'A bar then lets you move them, set a status or label, or trash them together.'],
    ['h', 'Statuses and labels'],
    ['p', 'A status says how finished a scene is; a label says what kind of scene it is. Change both lists in **Settings, Project**.'],
  ]],
  ['mark', 'Highlights, notes and links', [
    ['h', 'Highlight or colour text'],
    ['p', 'Select text and press **Highlight** (Ctrl+H). The coloured square beside it picks yellow, red, green, blue or purple. Use the same colour again to remove it. **Colour** changes the letters themselves.'],
    ['h', 'Notes'],
    ['p', 'Select some words and press **Note** (Ctrl+M). A small pencil mark appears after them. Rest the mouse on the mark to read the note, or click or tap it to open the note box. Your page stays where it is, in focus mode too.'],
    ['img', 'note', 'The note box. Drag it by its top.'],
    ['ul', [
      '**Move it**: drag the bar at the top. You can go on writing while it is open.',
      '**Colours**: highlight the words the note is about. The **×** beside them takes the highlight off.',
      '**Link to…**: ties the words to another scene, chapter or wiki page.',
      '**Delete note**: removes the note and keeps your words. Undo is on the message.',
      '**Save note**, or Enter, closes the box. Closing it with × keeps what you typed too.',
    ]],
    ['h', 'Link to another part of the book'],
    ['p', 'Use **Link to…** in the note box, or select words and choose **Link to another part of the book…** in the text menu. A linked mark shows an arrow, ↗. Open it and tap the link to go there. The other end lists it in the inspector’s Notes tab, under **Linked here from**.'],
    ['h', 'Find them again'],
    ['p', 'The inspector’s **Notes** tab lists the notes in this scene. **Marks** lists highlights and notes together, for this scene or all of them; the tick clears one once it is fixed. Notes never appear in compiled text.'],
    ['h', 'Handwriting'],
    ['p', 'The pen button in the top bar opens **Markup**: write on the page with the S Pen in red, blue or green, or use the highlighter. Tap a paragraph to go and edit it. The Marks tab can show your pen marks over the text while you type.'],
  ]],
  ['focus', 'Focus mode', [
    ['p', 'The four-corner button in the top bar leaves only your page on screen. **Esc**, the back swipe or the × at the top right ends it.'],
    ['img', 'focus', 'The focus settings, opened from the small blot at the top left.'],
    ['p', 'Tap the small blot at the top left to show or hide the settings:'],
    ['ul', [
      '**Typewriter** keeps your line in the middle of the screen and shades the top and bottom. Settings, Writing sets how dark.',
      '**Text size**, **Margins**, **Line spacing** and **Page width**: use the slider, tap or hold − and +, or tap the number and type.',
      '**Fill the screen** uses the whole width, less the margins.',
      '**Theme** switches between your favourite themes.',
      '**Editing timer** switches to Editing and starts the timer. Tap the timer at the top right to pause it or carry on.',
      '**Pomodoro** shows or hides the small timer at the top right. Set how long to write and how long to rest.',
      '**Reset** puts the page back as it was.',
    ]],
    ['p', 'Margins, line spacing and page width apply only to focus mode, and only on this device.'],
    ['h', 'The pomodoro'],
    ['p', 'It is at the top right of focus mode, beside the ×. Tap it to start, and again to pause. The number is the minutes left; pause to see the seconds. While it is paused you can start it over or skip ahead.'],
    ['p', 'When the time is up it chimes and the break starts by itself. After the break it waits until you tap. Every fourth break is three times as long. A break also pauses the editing timer, and starting the next round carries on with it. It keeps time if you leave focus mode, reload or close Blot.'],
  ]],
  ['check', 'Spelling, grammar and Prose lens', [
    ['p', 'All three are in the inspector’s **Check** tab.'],
    ['ul', [
      '**Spell check** works offline. Tap an underlined word for suggestions, **Ignore** (stops flagging that word in this scene only) or **Add to dictionary** (stops it everywhere). Ignored words are listed in the **Check** tab, where you can flag them again. Wiki names are never flagged.',
      '**Prose lens** points out filter words, close repeats, long sentences and slips. It never changes your text. To stop it flagging one word, open the text menu on it and choose **Keep it here**.',
      '**Grammar** runs when you press Check this scene. It needs the internet and sends that scene’s text to the LanguageTool server; Blot asks you first.',
    ]],
    ['p', 'Marks stay off the sentence you are typing until you pause or move on. **Settings, Writing, Wait before marking** sets how long.'],
  ]],
  ['find', 'Find, replace and go back', [
    ['ul', [
      '**Ctrl+F** (or the magnifying glass above the text) finds words in this chapter. **Whole book** searches every scene and lists them. Enter goes to the next one, Shift+Enter back, Esc closes.',
      'To change what you find, tap **Replace** in that bar. **Replace all** keeps to this chapter unless Whole book is on, and has an Undo.',
      '**Search** in the binder (Ctrl+P) jumps to a scene by name, or searches the text of every scene.',
      '**Find and replace everywhere…** is at the foot of that search box, and can include Notes and the wiki. Each scene is saved to its History first.',
    ]],
    ['h', 'Earlier versions'],
    ['p', 'The inspector’s **History** tab keeps versions of each scene. Blot saves one before you start changing a scene, and **Save a version now** adds your own. Open one to see what changed since, or restore it. Restoring keeps your present text in History too.'],
  ]],
  ['views', 'Read, split view and floating windows', [
    ['h', 'Read'],
    ['p', 'The book button at the top shows your book as pages, with no editing, and remembers your place.'],
    ['ul', [
      '**Turn the page**: tap the right or left side, swipe, or use the arrow keys, Page Up and Down, or Space. Volume keys work on devices that pass them to the browser.',
      '**Tap the middle** for the bar: text size, **E-ink** (plain black on white), **Chapters** and **Edit**.',
      '**Esc** or the back swipe closes it.',
    ]],
    ['h', 'Two things side by side'],
    ['p', 'The split button in the top bar shows two halves. Tap a half, then tap anything in the binder to open it there. The right half can also show the outline, a wiki page, the scratchpad or another version of a scene. Drag the line between them to resize; double-tap it to make them equal.'],
    ['img', 'split', 'Two scenes side by side.'],
    ['h', 'Floating windows'],
    ['p', 'Select a scene, chapter or arc in the binder and press **Space** (or choose **Open in a floating window** in its menu). Drag its title bar to move it and its bottom right corner to resize it. Its split button moves it to the right half. Esc or the back swipe closes it.'],
    ['p', '**Project scratchpad**, just above Trash in the binder, is one page of loose ideas for the whole project. It floats the same way.'],
    ['h', 'A whole chapter at once'],
    ['p', 'Tap a folder in the binder to see its scenes as **index cards**, or press the book button beside it for the **manuscript view**: all the scenes as one page. Tap any paragraph there to edit it. The list button in the top bar jumps to a scene or chapter.'],
  ]],
  ['plan', 'Plan a story: Story and Wall', [
    ['p', 'Open **Outline** from the binder. Its four pages are looks at one plan: **Story** (write it), **Wall** (see it), **Outline** (the list) and **Cast** (who is where). On a phone it fills the screen; the × or Android’s Back closes it.'],
    ['p', 'Under each arc, chapter and scene name is a spot for a **synopsis**, a sentence or two. It is one synopsis everywhere: change it here, in the side panel or on a corkboard card, and it changes in all of them. It stays in view when the heading is folded, and it goes along when you copy the plan into a chat.'],
    ['p', 'On Story and Outline, the arrow beside an arc, sub-arc, chapter or scene **folds** it to its heading. **Fold** at the top does the whole plan: arcs only, down to chapters, or everything. **Unfold**, beside it, opens it all again in one tap. Folding hides, it never deletes.'],
    ['h', '1. Pour it out'],
    ['p', 'On **Story**, write the whole thing as it comes to you, one line for each thing that happens. Enter starts a new line. You can also paste one in.'],
    ['h', '2. Mark where things start'],
    ['p', 'Tap the **+** between two lines and choose Arc, Sub-arc, Chapter or Scene, then name it. Everything under it belongs to it, until the next one. Mark the big things first and the small ones later; the order you do it in does not matter.'],
    ['img', 'story', 'The Story page with an arc and its chapters marked.'],
    ['ul', [
      '**A stray line**: tap the dot beside it (Shift-tap picks a run), press **Send to…** and choose where it goes.',
      '**A person**: select their name and press **Send to…** (Ctrl+L) to tie the words to them, or to add them to the wiki.',
      '**⋯** on a mark opens it on the wall, starts writing it, or takes the mark off. Its lines stay.',
      'Nothing goes into your manuscript until you choose **Start writing**. The one exception is a new book: its empty first chapter becomes the first chapter you mark.',
    ]],
    ['h', '3. See it on the Wall'],
    ['p', 'The Wall builds itself from your marks, left to right: arcs across the top, chapters under them, and each line as a card. A coloured line follows every person or thing in your wiki through the chapters they are in (dashed: only talked about). **+ Name** adds someone, and Blot offers names it sees you using: tap one to follow it.'],
    ['img', 'wall', 'The Wall, with one moment lit up and the red string to what it leads to.'],
    ['ul', [
      '**Tie a string**: press it, then tap two cards. Use it for a clue and its answer, or a promise and what comes of it.',
      'Tap a card, a chapter or a name to light up what it is tied to. Tap a tie in the box below to go to it, or its × to cut it.',
      '**Arcs**, **Chapters** and **Everything** choose how much to show.',
      'Drag a card to another chapter, or a chapter to another place. On a touch screen, press and hold first.',
      'Undo, at the top, covers all of it.',
    ]],
    ['h', 'Work on the plan with Claude'],
    ['p', 'On **Story**, press Ctrl+A then Ctrl+C, or choose **Claude**, then **Copy the whole plan**. Paste it into a chat and say what you want done. It starts with instructions, so a new chat, or another AI, can tell what each arc, chapter, line and string is.'],
    ['p', 'In the copy, each line has a short code in brackets, such as [k3f9]. That is how Blot knows a line again after it is moved or reworded. You never see the codes while you write. If you pick only some lines and copy those, you get just the words, which cannot be matched up again.'],
    ['p', 'Copy the whole reply and paste it back on the Story page, or use **Paste it back…**. Blot first shows what would change: new lines, moves, rewording and strings. Anything the reply left out stays where it is, unless you tick the box to remove it. If the reply was cut short, Blot tells you. Undo takes it all back, except new names, which stay in the wiki.'],
    ['h', 'From the scene you are writing'],
    ['p', 'The inspector’s **Details** tab has **In the outline**, under the synopsis: where the scene is, its lines, and what each is tied to. Tap a line to see it on the wall. **Use as synopsis** copies the lines into an empty synopsis.'],
  ]],
  ['outline', 'The outline list and scene versions', [
    ['p', '**Outline** shows the same arcs, chapters and scenes as a list you can type in.'],
    ['img', 'outline', 'The outline with arcs, chapters and scenes.'],
    ['ul', [
      'Each row has a title and a line for what happens. Rows can be linked to folders and scenes in the binder.',
      '**+ Scene** on a chapter adds a scene to it. **Start writing** makes its file and opens it.',
      'Tab and Shift+Tab move a row in or out; Alt+Up and Alt+Down move it up or down.',
      'Ctrl+Z undoes and Ctrl+Shift+Z redoes.',
    ]],
    ['h', 'Arcs and sub-arcs'],
    ['p', 'An arc’s **⋯** menu adds a sub-arc inside it, or puts chapters you have already written there: tick them and press Put here. You can also drag a chapter under any arc. When the manuscript follows the outline and the arc is a folder, the chapter moves into that folder too.'],
    ['p', 'To say what a folder is, press and hold it in the binder and use **This folder is**. **Label my folders as arcs and sub-arcs**, at the foot of the outline, does them all.'],
    ['h', 'Several versions of a scene'],
    ['p', 'A scene can have alternates, shown as “v1 of 2”. The active one is in your book; the others are tagged **Alt** in the binder and left out of word counts and compile. Choose the active one from the row’s menu.'],
  ]],
  ['cast', 'Wiki and cast', [
    ['h', 'The wiki'],
    ['p', 'A page for every character, place and thing: a picture, quick facts, an article, and every scene they appear in. Select a name and press **To wiki**, or type **[[** in a scene. Add nicknames under **Also known as** and Blot finds those as well. On a phone the wiki fills the screen; the × or Android’s Back closes it.'],
    ['p', 'Each character has a part in the story: main, side, recurring, background, or your own. Choose **Edit this list** in the dropdown to rename them or change their colours. Kinds of page work the same way, so you can add Technique or Sect.'],
    ['h', 'Who is in a scene'],
    ['p', 'The inspector’s **Wiki** tab lists the names in the open scene. Mark each one as **There** or **Mentioned only**.'],
    ['h', 'Cast'],
    ['p', '**Cast**, in the Outline, shows chapters across and characters down. Tall bars mean many scenes; dashed rings mean only mentioned.'],
    ['img', 'cast', 'The cast chart.'],
    ['p', 'The **Wall** draws a line for each of them through the story, left to right.'],
  ]],
  ['boards', 'Card stacks and whiteboards', [
    ['p', 'The stack button at the foot of the binder adds either one to your Notes.'],
    ['ul', [
      '**Card stacks** are index cards in named stacks. Press and hold a card to move it. They can be saved as a spreadsheet.',
      '**Grid** is a whiteboard. Double-tap empty space to add a card, and drag the dot on a card’s edge to another card to draw an arrow.',
    ]],
    ['p', 'A card on either can link to a scene, note or wiki page.'],
  ]],
  ['edit', 'Edit passes and the timer', [
    ['ol', [
      'Tap **Editing** at the top (or Ctrl+Shift+E). The timer starts.',
      'Work through your scenes. A scene counts up to the furthest point you reached.',
      'In the binder, a small ring shows how far you are in a scene, and a tick means you reached its end. The coloured dot is its **status**, which only you change.',
      'Tap **Done, choose next** when a scene is finished. The binder opens so you can choose the next one.',
      'Tap the **tick** beside the timer to finish the session and see its summary.',
    ]],
    ['p', 'You can start and pause the timer in focus mode too: tap the small blot at the top left, then **Editing timer**.'],
    ['p', 'Switching to **Writing** pauses the timer. Switching back carries on with the same session, even after Blot closes. A session left paused from an earlier day is filed under that day.'],
    ['h', 'On more than one device'],
    ['p', 'With a synced project folder, a session follows you. Pause on the tablet, wait for the folder to sync, and the PC shows the time so far, ready to carry on or finish. Each device needs an up-to-date Blot.'],
    ['p', '**Stats** shows how much of the draft this pass has covered. **Start a new pass** there begins again from zero.'],
  ]],
  ['stats', 'Stats and releases', [
    ['p', '**Stats** has your words per day, streak, goals and every session. Tap **Edit** on a session to change its minutes or words, or remove it. If a timer ran away, trim or discard it there.'],
    ['img', 'stats', 'Writing stats.'],
    ['p', 'The blot fills as you near your goal for the day. Words written and minutes edited each have a goal under **Goals**, and reaching either one is enough. The same blot is at the bottom right of the main screen.'],
    ['p', 'Under the last 7 days, choose **Words** or **Editing** to see the week either way.'],
    ['h', 'The release tracker'],
    ['ul', [
      '**The strip** at the top has one block for each chapter: on Royal Road, only on Patreon so far, finished, or still being written. Under it is your backlog and how long it lasts.',
      'A **red dot** on the Release button means a chapter’s day has come and it is not marked as posted.',
      '**Next on** Royal Road and Patreon show the chapter to post and its day. **Copy the text**, paste it into the site, then tap **Mark as posted**.',
      '**Goals**: tap **Edit** to choose what to count, such as a backlog to keep or a Patreon lead, and the status at which a chapter is finished.',
      '**Schedule**: tap **Edit** to set your launch day, posting days and how far ahead Patreon runs. **Fill in dates** then dates every chapter not posted yet. Ones already posted keep their dates.',
      '**To post** lists the rest. Tap a chapter to change its dates or tick it as posted. If you are catching up, one button there marks it and all before it as posted.',
    ]],
    ['img', 'release', 'The release tracker.'],
    ['p', 'The Patreon parts appear once the schedule has Patreon running ahead, or a chapter is ticked as posted there.'],
  ]],
  ['compile', 'Compile and post', [
    ['ol', [
      'Open **Compile** in the binder.',
      'Tick the chapters you want and choose a format: Word, ePub, Markdown, web page, plain text or a Scrivener project.',
      'Choose the headings and what goes between scenes.',
      'Press **Save file**, or **Copy** to paste it somewhere.',
    ]],
    ['p', '**Save as…** keeps the format and every option under a name, such as Patreon. Pick it from **Saved setups** next time.'],
    ['tip', 'For Royal Road, press and hold a chapter in the binder and choose **Copy for Royal Road**, then paste into their editor. Bold and italics come along.'],
    ['p', 'To leave one scene out, untick **Include when compiling** in the inspector’s Details tab.'],
  ]],
  ['sync', 'Several devices', [
    ['p', 'Blot saves your project to a folder. Syncthing keeps that folder the same on your devices (Syncthing-Fork on Android, Syncthing on the PC).'],
    ['ol', [
      'On the first device, choose the project folder in **Settings, Files and backups**.',
      'Share that folder with your other devices in Syncthing.',
      'On each of those, tap the project name in Blot, choose **Open a project folder** and pick its copy.',
    ]],
    ['p', 'While Blot is open it looks for changes about every 30 seconds, and again when you come back to it. Keep Blot up to date on every device.'],
    ['h', 'If you changed the same thing in two places'],
    ['ul', [
      '**A scene**: the newer copy stays, and the other goes to that scene’s History.',
      '**The binder, outline, Story page and strings**: both sets of changes are put together. If both changed the very same words, the other wording is added to your scratchpad.',
    ]],
    ['h', 'Send a copy once'],
    ['p', 'The share button at the foot of the binder sends the whole project as one zip through Quick Share or any app. On the other device, choose Blot in the share sheet. It arrives as a new project, so nothing there is overwritten. If Blot is not listed, reinstall it there from the browser menu.'],
  ]],
  ['backup', 'Backups and updates', [
    ['ul', [
      'Choose a backup folder in **Settings, Files and backups**. Blot saves a zip there about every 20 minutes while you work.',
      'The **shield button** at the foot of the binder backs up now.',
      'It keeps the newest 30 for each project; you can change the number.',
      'The status bar shows the last backup, in amber once it is more than two days old and there are changes since.',
    ]],
    ['p', 'To bring one back, tap the project name and choose **Restore from a backup**. It opens as a separate project marked “(restored)”, so nothing is overwritten.'],
    ['h', 'Updates'],
    ['p', 'When a new version is ready, Blot shows a message. Tap **Reload**. **Settings, Files and backups** shows your version at the bottom, with what’s new.'],
  ]],
  ['scriv', 'Moving from Scrivener', [
    ['ol', [
      'Zip the folder whose name ends in .scriv. On the tablet, press and hold it in My Files, then Compress.',
      'In Blot, open the menu on **Manuscript** and choose **Import files here…**.',
      'Pick the zip. The Draft becomes your book; everything else goes to Notes, in a folder called From Scrivener.',
    ]],
    ['p', '**What comes across**: bold, italics, highlights, coloured words, headings, quotes, lists, pictures, web links, synopses, document notes, labels, statuses and snapshots (in History). Footnotes, comments and annotations become notes. A POV field fills in Point of view; other custom fields and keywords go to the scene’s notes.'],
    ['p', '**What does not**: the Trash, PDFs and saved web pages.'],
    ['p', 'To go back, choose **Scrivener project** in Compile, unzip the file on the PC and open it in Scrivener 3. Check it there before you rely on it.'],
  ]],
  ['keys', 'Keyboard shortcuts', [
    ['h', 'In your text'],
    ['keys', [
      ['Ctrl+B, Ctrl+I', 'Bold, italic'], ['Ctrl+H', 'Highlight'], ['Ctrl+M', 'Add a note'],
      ['Shift+Enter', 'New line in the same paragraph'], ['Ctrl+Shift+Enter', 'Start the next scene here'],
      ['Ctrl+F', 'Find in this chapter or the whole book'], ['Ctrl+Z', 'Undo'], ['[[', 'Link a wiki name'],
    ]],
    ['h', 'Anywhere'],
    ['keys', [
      ['Ctrl+P', 'Search and jump'], ['Ctrl+\\', 'Show or hide the binder'], ['Ctrl+Alt+N', 'New scene'],
      ['Ctrl+Shift+E', 'Switch between Writing and Editing'], ['Space', 'Float what is selected in the binder'], ['Esc', 'Close what is on top, or leave focus mode'],
    ]],
    ['h', 'Outline and Story page'],
    ['keys', [
      ['Tab, Shift+Tab', 'Move an outline row in or out'], ['Alt+Up, Alt+Down', 'Move an outline row'], ['Ctrl+L', 'Send a story line somewhere'],
      ['Ctrl+A, then Ctrl+C', 'Copy the whole plan from the Story page'], ['Ctrl+V', 'Paste an edited plan back on the Story page'],
    ]],
  ]],
];

// every piece of text in an item, for the search
const textOf = ([k, a, b]) => (k === 'img' ? b : k === 'keys' ? a.map(x => x.join(' ')).join(' ') : Array.isArray(a) ? a.join(' ') : a).replace(/\*\*/g, '');
const norm = s => s.toLowerCase().replace(/[’‘]/g, "'");
// what matches: a whole section when its title does, a whole part when its small heading does, otherwise only the items that do
export function searchGuide(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = t => words.every(w => norm(t).includes(w));
  const out = [];
  for (const [id, title, items] of SECTIONS) {
    if (has(title)) { out.push([id, title, items]); continue; }
    const keep = [];
    let head = null, all = false;
    for (const it of items) {
      if (it[0] === 'h') { head = it; all = has(it[1]); if (all) { keep.push(it); head = null; } continue; }
      if (it[0] === 'img' && !all) continue;
      const list = Array.isArray(it[1]);
      if (!all && !has(textOf(it))) continue;
      if (head) { keep.push(head); head = null; }
      // steps stay whole; from a plain list or the shortcuts, only the lines that match
      const some = !all && list && it[0] !== 'ol' ? it[1].filter(x => has([].concat(x).join(' ').replace(/\*\*/g, ''))) : [];
      keep.push(some.length ? [it[0], some] : it);
    }
    if (keep.length) out.push([id, title, keep]);
  }
  return out;
}

function Rich({ t }) { return t.split('**').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x)); }
function Item({ it: [k, a, b] }) {
  if (k === 'h') return <h4>{a}</h4>;
  if (k === 'tip') return <p class="g-tip"><Rich t={a} /></p>;
  if (k === 'ul' || k === 'ol') { const L = k; return <L>{a.map((x, i) => <li key={i}><Rich t={x} /></li>)}</L>; }
  if (k === 'keys') return <dl>{a.map(([key, what]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{what}</dd></div>)}</dl>;
  if (k === 'img') return GUIDE_IMGS[a] ? <figure><img src={GUIDE_IMGS[a]} alt={b} loading="lazy" /><figcaption>{b}</figcaption></figure> : null;
  return <p><Rich t={a} /></p>;
}

export function Guide() {
  const [open, setOpen] = useState('start');
  const [q, setQ] = useState('');
  const found = q.trim() ? searchGuide(q) : null;
  return (
    <div class="form pad guide">
      <input class="field g-find" type="search" value={q} placeholder="Search the guide" aria-label="Search the guide" onInput={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } }} />
      {!found && <p class="muted small">Tap a heading to open it, or search.</p>}
      {found && !found.length && <p class="muted" role="status">Nothing in the guide matches “{q.trim()}”. Try a single word, such as “margins”.</p>}
      {(found || SECTIONS).map(([id, title, items]) => {
        const on = !!found || open === id;
        return (
          <section key={id} class={`gsec ${on ? 'on' : ''}`}>
            <button type="button" class="gh" aria-expanded={on} title={found ? 'Open the whole section' : undefined}
              onClick={e => {
                const sec = e.currentTarget.parentElement;
                setOpen(!found && on ? '' : id); setQ('');
                // the section above may have closed, or this one may open below the edge: bring it to the top
                requestAnimationFrame(() => requestAnimationFrame(() => {
                  const box = sec.closest('.d-body')?.getBoundingClientRect(), top = sec.getBoundingClientRect().top;
                  if (box && sec.classList.contains('on') && (top < box.top || top > box.top + box.height * .6)) sec.scrollIntoView({ block: 'start' });
                }));
              }}><span>{title}</span><i aria-hidden="true">{found ? '→' : on ? '−' : '+'}</i></button>
            {on && <div class="gb">{items.map((it, i) => <Item key={i} it={it} />)}</div>}
          </section>
        );
      })}
    </div>
  );
}
