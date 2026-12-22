import { z } from 'zod'
import { defineWrite } from './define.js'
import { findRecord, recordFields, type RecordType, type StoredRecord } from './store.js'

const text = z.string().trim().min(1).max(4000).describe('The note, as plain text.')
const target = {
  id: z.string().min(1).max(100).describe('The id of the note.'),
  version: z
    .number()
    .int()
    .min(1)
    .describe('The version you last read. The change is refused if the note has moved on.'),
}

interface NoteData {
  text: string
}

export const noteType: RecordType<NoteData> = {
  name: 'note',
  table: 'notes',
  schema: z.object({ text: z.string() }),
  title: (note) => note.text,
}

export const noteSchema = z.object({ ...recordFields, text: z.string() })

export const toNote = ({ data, ...record }: StoredRecord<NoteData>) =>
  noteSchema.parse({ ...record, ...data })

const output = z.object({ note: noteSchema })

export const notesAdd = defineWrite({
  name: 'notes_add',
  title: 'Add a note',
  description:
    'Add one plain-text note to the deck. It appears on the dashboard within a few seconds and is recorded in the activity log.',
  input: z.object({ text }),
  output,
  destructive: false,
  async prepare(input, _context, draft) {
    return {
      summary: 'Added a note',
      result: { note: toNote(draft.create(noteType, { text: input.text })) },
    }
  },
})

export const notesUpdate = defineWrite({
  name: 'notes_update',
  title: 'Edit a note',
  description:
    'Replace the whole text of one note. Read the note first and pass its version. The change can be undone.',
  input: z.object({ ...target, text }),
  output,
  destructive: true,
  async prepare({ id, version, text }, { db }, draft) {
    const before = await findRecord(db, noteType, id)
    return {
      summary: 'Edited a note',
      result: { note: toNote(draft.update(noteType, before, version, { text })) },
    }
  },
})

export const notesDelete = defineWrite({
  name: 'notes_delete',
  title: 'Delete a note',
  description:
    'Move one note to the trash. Read the note first and pass its version. It can be restored with undo or trash_restore.',
  input: z.object(target),
  output,
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    const before = await findRecord(db, noteType, id)
    return {
      summary: 'Deleted a note',
      result: { note: toNote(draft.trash(noteType, before, version)) },
    }
  },
})
