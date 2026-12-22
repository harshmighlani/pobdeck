import { z } from 'zod'
import { withoutMarks } from '../../shared/markdown.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  findRecord,
  recordFields,
  type RecordType,
  type StoredRecord,
} from '../../worker/commands/store.js'

export const MAX_PAGES = 2000
/** Pages inside pages. Deep enough for anyone, and it bounds how far a check has to look. */
const MAX_DEPTH = 10

// Notes from before there were pages have only text.
const noteData = z.object({
  text: z.string(),
  title: z.string().default(''),
  parent: z.string().nullable().default(null),
  icon: z.string().default(''),
  cover: z.string().nullable().default(null),
})
export type NoteData = z.infer<typeof noteData>

const nameOf = ({ title, text }: Pick<NoteData, 'title' | 'text'>) =>
  title || withoutMarks(text).trim().split('\n')[0] || 'Untitled'

export const NOTE: RecordType<NoteData> = {
  name: 'note',
  table: 'notes',
  schema: noteData,
  title: ({ title, text }) => title || withoutMarks(text),
  notSearched: ['$.parent', '$.cover', '$.icon'],
}

export const noteSchema = noteData.extend({
  ...recordFields,
  cut: z.literal(true).optional().describe('Present if only the start of the text is here.'),
})
export type Note = z.infer<typeof noteSchema>
export const toNote = ({ data, ...record }: StoredRecord<NoteData>) =>
  noteSchema.parse({ ...record, ...data })

/** A page as a list of pages shows it. */
export const pageSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: z.string().describe('The title, or the first line of a note without one.'),
  icon: z.string(),
  parent: z.string().nullable(),
  updatedAt: z.string(),
})

/** Every page without its text, by title. */
export async function readPages(db: D1Database): Promise<z.infer<typeof pageSchema>[]> {
  const { results } = await db
    .prepare(
      `SELECT id, version, updated_at AS updatedAt, substr(data ->> 'text', 1, 300) AS text,
         coalesce(data ->> 'title', '') AS title, coalesce(data ->> 'icon', '') AS icon,
         data ->> 'parent' AS parent
       FROM notes WHERE deleted_at IS NULL ORDER BY seq DESC LIMIT ?1`,
    )
    .bind(MAX_PAGES)
    .all<z.infer<typeof pageSchema> & { text: string }>()
  const live = new Set(results.map(({ id }) => id))
  return results
    .map(({ text, ...page }) => ({
      ...page,
      title: nameOf({ title: page.title, text }).slice(0, 200),
      // If the page it was in has gone, it is shown at the top rather than nowhere.
      parent: page.parent !== null && live.has(page.parent) ? page.parent : null,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
}

/** Refuses to put a page in one that is missing, inside itself, or too deep. */
export async function checkParent(db: D1Database, parent: string, child?: string) {
  if ((await findRecord(db, NOTE, parent)).deletedAt !== null) {
    throw new CommandError('conflict', 'That page is in the trash. Restore it first.')
  }
  const pages = new Map((await readPages(db)).map((page) => [page.id, page.parent]))
  let depth = 1
  for (let at: string | null | undefined = parent; at; at = pages.get(at), depth++) {
    if (at === child) throw new CommandError('conflict', 'A page cannot go inside itself.')
    if (depth >= MAX_DEPTH) {
      throw new CommandError('conflict', `Pages can be up to ${MAX_DEPTH} deep.`)
    }
  }
}

/** The ids of every live page inside this one, at any depth. */
export async function pagesInside(db: D1Database, id: string): Promise<string[]> {
  const pages = await readPages(db)
  const inside = [id]
  // The list grows as it is read, which finds the pages inside those.
  for (const at of inside) {
    for (const page of pages) {
      if (page.parent === at && !inside.includes(page.id)) inside.push(page.id)
    }
  }
  return inside.slice(1)
}
