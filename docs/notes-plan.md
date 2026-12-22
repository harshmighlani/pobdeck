# Notes plan

Drafted on 22 December 2026. Nothing here is built yet.

**Goal:** Notes is good enough to be the owner's main notes tool in the browser, and stays the best one for working with agents.

## What is wrong today

- **Writing is a form.** You open a note, press Edit, write in a box, then press Save. Other tools let you click and type.
- **There is little to organise with.** Notes can go inside each other, but only through a menu in the form. There are no tags, favourites or archive, and the list is always by title.
- **The first page is empty.** It has two buttons and no notes.
- **Finding is weak.** The Notes page has no search of its own, no recent notes and no filters.
- **The page wastes space.** Lines run the full width, and the deck's header and tabs take the top of a phone screen.
- **The editor is missing basics.** No pictures, callouts, folding sections or moving of blocks.
- **Old versions cannot be seen.** Every version is stored, but the page can only undo.

## What others do

| | Notion | Obsidian | Apple Notes | POBdeck now | POBdeck planned |
| --- | --- | --- | --- | --- | --- |
| Organise | Nested pages, favourites | Folders, nested tags, bookmarks | Folders, tags, smart folders, pins | Nested notes | Nested notes, tags, favourites, archive |
| Blocks | Many, with callouts and toggles | Markdown with callouts | Basic, with folding headings | Basic | Adds pictures, callouts, folding sections |
| Start from | Templates | Templates, daily notes | Quick notes | Quick notes | Templates, daily notes, quick notes |
| Agents | Not compared | Not compared | Not compared | Read and edit single blocks | Also organise, and show what they changed |

This comes from their help pages and, for some Obsidian and Apple features, from other people's guides.

POBdeck cannot match every feature, and should not try. It can win in three places: agents working in the same notes with every change visible and reversible, notes tied to tasks, dates and dashboards, and plain Markdown that the owner keeps.

## How it will feel

**On a computer**, Notes fills the window, in up to three columns:

1. **Sidebar:** search, New note, Today, Favourites, Recent, Tags, then the tree of notes. Sections and branches fold, and notes can be dragged. The sidebar can be hidden.
2. **The note:** a column of comfortable width, about 70 characters. Title, icon and tags sit at the top and are edited in place. Click anywhere and type.
3. **Details,** closed until wanted: headings, notes that link here, history.

**With no note open**, the page shows recent notes with their first lines, so it is useful at once.

**On a phone**, it is one thing at a time: the list, then the note at full size with a back button. Formatting buttons sit above the keyboard.

Everything can be done from the keyboard, and dragging always has a menu that does the same.

## Stages

Each stage can be deployed on its own.

### Stage 1: writing

1. The new layout, on a computer and a phone.
2. No Edit or Save button. A note saves shortly after you stop typing, and says so. What you typed also stays in the browser until it is saved, so closing the page or losing the connection does not lose it.
3. If an agent changes the note while it is open, the change appears. If you both changed the same block, nothing is overwritten: you see both and choose.
4. **History for each note:** who changed it and when, what changed, and a button to bring a version back.
5. A longer limit, from 20,000 to 100,000 characters.

**Done when:** a note can be written, left, reopened and restored without a Save button, with an agent editing it at the same time and nothing lost.

### Stage 2: organising

1. **Tags,** several to a note, with colours. A tag can sit inside another.
2. **Favourites** at the top of the sidebar, and an **archive** for notes that are finished but worth keeping.
3. Drag notes to move them, and put them in your own order.
4. A list of notes with first lines, sorted by changed, created or title, and filtered by tag. Select several to tag, move, archive or delete together.
5. **Search** within Notes, by words and tag, with the match shown.
6. A choice of tag for the Recent notes widget.

**Done when:** the owner and an agent can each sort 50 mixed notes into tags, and any one is found in a few seconds.

### Stage 3: a richer editor

1. **Pictures:** paste, drop or choose one. They are stored with the deck's other images.
2. **Callouts** and **folding sections.**
3. A handle beside each block to drag it, copy it, turn it into something else or delete it.
4. Type `[[` to link to a note, or to create one that does not exist yet.
5. Formatting buttons that appear by selected text, highlighting, and colours in code.
6. More in the `/` menu, grouped, with keyboard shortcuts shown.

**Done when:** the test notes, now with every new block, go from Markdown to the editor and back with nothing lost.

### Stage 4: every day

1. **Daily note:** one for each date, opened with Today and from the calendar.
2. **Templates:** any note can be one. The daily note can use one.
3. **Turn a tick box into a task,** linked both ways.
4. **Import** a folder of Markdown from Obsidian or a Notion export, with its folders, tags and pictures. **Export** as Markdown files as well as the deck's own format.
5. On Android, share text or a link from another app into a note.

**Done when:** a made-up Obsidian vault can be imported, used for a week of daily notes and exported again.

## Decisions

These are recommendations until the first stage starts.

- **Keep Markdown.** It is what agents read and what the owner can take away. A callout is saved as `> [!note]`, which GitHub and Obsidian also use, and a folding section in the same style. In an app that does not know them, they are readable quotes.
- **Tags, not folders.** Notes inside notes already work as folders. Two kinds of nesting would be confusing.
- **A tag is a record,** like a task category. Renaming or recolouring one is then a single change that can be undone, not an edit to every note.
- **One history entry for each sitting.** Saving every few seconds would fill History and the database. Saves by the same person to the same note, close together, become one entry, and undoing it returns to how the note was before. This keeps the rule that every write is logged and reversible, but changes shared code, so it is built and tested first.
- **No new MCP tools.** `notes_organise` replaces `notes_delete`, and also tags, moves, archives and edits tags, for several notes at once. The total stays at 39. An agent told to use `notes_delete` will need new instructions.
- **Lists give agents the start of each note.** With longer notes, returning 20 in full would be too much. Reading one by id still gives all of it.
- **Only the deck's own pictures** are shown. A picture from another site would tell that site when a note is read.

## Risks

- **Losing words** is the worst thing a notes tool can do. Autosave gets tests for lost connections, two tabs, expired sign-in and an agent writing at the same time.
- **Free plan limits.** D1 allows 100,000 rows written a day and 500 MB. Each save writes several rows, so the wait between saves is set by measuring.
- **Search speed.** Search reads every note. It will be measured with 2,000 long notes. D1 has a full-text index, but it makes a database harder to export, so it is used only if needed.
- **Download size.** The editor is 161 KB, compressed. Tiptap's block handle asks for its collaboration packages too, so its size is checked against writing a small one.
- **Phones.** A real iPhone and Android keyboard have to be tried. A desktop browser cannot show their problems.

## Not planned

- **Databases,** as in Notion. Tags and filtered lists cover the common need. Look again after stage 2.
- **Several people in one note.** A deck has one owner.
- **Working offline.** Unsaved words are kept, but opening notes needs a connection.
- **Drawing, audio and locked notes.**
