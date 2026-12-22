# Editor trial

Which editor should notes use? Tried on 22 December 2026, in Chromium. This covers item 1 of Release 3 in the [plan](plan.md).

**Recommendation:** Tiptap for editing, with POBdeck's own Markdown conversion in place of Tiptap's.

Notes stay stored as Markdown, because that is what agents read and write. So the editor has to open a note and save it with nothing lost.

## What was tried

1. **BlockNote** 0.59.0, with its own Markdown conversion.
2. **Tiptap** 3.35.3, with its own Markdown conversion, which is in beta.
3. **Tiptap with our conversion**: a prototype of about 150 lines, built on the `mdast` library that already draws Markdown in the deck.

Each one opened and saved 48 short made-up notes, then 400 random ones. The Markdown before and after was parsed and compared. The comparison is strict: it counts some differences that look the same on the page.

## Results

| | BlockNote | Tiptap | Tiptap, our conversion |
| --- | --- | --- | --- |
| Test notes unchanged | 30 of 48 | 39 of 48 | 45 of 48 |
| Random notes unchanged | 80 of 400 | 298 of 400 | 397 of 400 |
| Typed symbols kept as typed | 12 of 12 | 9 of 12 | 12 of 12 |
| Added download, compressed | about 360 KB | about 180 KB | about 170 KB |
| Works under the deck's content policy | two styles blocked | one style blocked, can be turned off | yes |
| Slash menu | included | to build | to build |
| Look | its own | none, so it can use the design tokens | same as Tiptap |
| Licence | MPL-2.0, and GPL-3.0 or paid for `xl` packages | MIT | MIT |

The deck's own download is about 135 KB today. Any editor would load only when a note is opened for editing.

## What each one loses

- **BlockNote:** a second paragraph, quote or code block inside a list item moves out of the list. A list inside a quote becomes plain lines. Column alignment and link titles go. Its documentation calls the conversion lossy and suggests storing its own format instead.
- **Tiptap:** text that starts like Markdown changes meaning. A paragraph starting "2026. A good year" becomes a numbered list. A code block that contains a code fence breaks. HTML and footnotes change.
- **Tiptap with our conversion:** nothing was lost. A list that mixes ticks and plain bullets is split into two lists. Bold and italic together may swap order, which looks the same. An empty tick box is saved as text, because Markdown has no empty tick box. Anything the editor does not know, such as a footnote or HTML, is kept as its original text.

All three tidy spacing, so a note's Markdown can change in small ways the first time it is edited by hand. With our conversion, every one of the 400 random notes then stayed exactly the same on the next save.

## Not tested

Safari, Firefox, a real phone keyboard, screen readers, pasting from other apps, very long notes, and the slash menu, which is still to be built.
