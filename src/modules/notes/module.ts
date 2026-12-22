import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { cutShort, noteCommands, readNotes } from './commands.js'
import { NOTE, ORDER } from './records.js'
import { readTags, TAG } from './tags.js'

const count = z.number().int().min(1).max(50).default(5).meta({ title: 'How many to show' })

export default defineModule({
  name: 'notes',
  title: 'Notes',
  recordTypes: [anyRecord(NOTE), anyRecord(TAG), anyRecord(ORDER)],
  commands: noteCommands,
  widgets: [
    {
      type: 'notes',
      title: 'Notes',
      description:
        'The most recent notes, with a box to add one. Change notes with the notes tools.',
      size: { w: 6, h: 8 },
      settings: z.strictObject({ count }),
    },
    {
      type: 'note_pinned',
      title: 'Pinned note',
      description:
        'One note, shown in full and kept up to date. Use it for a page the owner looks at often. The note setting is an id from notes_list.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        note: z.string().min(1).max(100).meta({ title: 'Note', editor: 'note' }),
      }),
    },
    {
      type: 'notes_recent',
      title: 'Recent notes',
      description: 'Links to the notes changed most recently, by title. Can show only one tag.',
      size: { w: 4, h: 4 },
      settings: z.strictObject({
        count,
        tag: z
          .string()
          .max(100)
          .default('')
          .describe('A tag id from notes_list with outline, or empty for all.')
          .meta({ title: 'Tag', editor: 'note_tag' }),
      }),
    },
    {
      type: 'note_capture',
      title: 'Quick note',
      description: 'Only a box to write a note in, for catching a thought.',
      size: { w: 4, h: 3 },
      settings: z.strictObject({}),
    },
  ],
  // The start of each is enough to choose from, and notes can be long.
  async overview({ db }) {
    const tags = await readTags(db)
    const { noteCount, notes } = await readNotes(db, { limit: 5 }, tags)
    return {
      noteCount,
      notes: notes.map((note) => cutShort(note, 500)),
      tags: tags.pathsOf(tags.all.map(({ id }) => id)),
    }
  },
})
