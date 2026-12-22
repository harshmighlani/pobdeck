import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { noteCommands, readNotes } from './commands.js'
import { NOTE } from './records.js'

const count = z.number().int().min(1).max(50).default(5).meta({ title: 'How many to show' })

export default defineModule({
  name: 'notes',
  title: 'Notes',
  recordTypes: [anyRecord(NOTE)],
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
      description: 'Links to the notes changed most recently, by title.',
      size: { w: 4, h: 4 },
      settings: z.strictObject({ count }),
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
    const { noteCount, notes } = await readNotes(db, 5)
    return {
      noteCount,
      notes: notes.map(({ text, ...note }) => ({
        ...note,
        text: text.length > 500 ? `${text.slice(0, 500)}…` : text,
      })),
    }
  },
})
