import { z } from 'zod'
import { dayOf } from './daily.js'
import { MAX_DEPTH, MAX_NOTES } from './limits.js'
import { readTags, type Tags } from './tags.js'
import { withoutMarks } from '../../shared/markdown.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  checkRoom,
  findRecord,
  listRecords,
  recordFields,
  type RecordType,
  type StoredRecord,
} from '../../worker/commands/store.js'

export const MAX_PAGES = MAX_NOTES

export const TEMPLATES = ['none', 'template', 'daily'] as const

// Notes from before there were pages have only text.
const noteData = z.object({
  text: z.string(),
  title: z.string().default(''),
  parent: z.string().nullable().default(null),
  icon: z.string().default(''),
  cover: z.string().nullable().default(null),
  /** Ids of tags. */
  tags: z.array(z.string()).default([]),
  favourite: z.boolean().default(false),
  archived: z.boolean().default(false),
  /** Whether new notes can start from it, or every daily note does. */
  template: z.enum(TEMPLATES).default('none'),
})
export type NoteData = z.infer<typeof noteData>

const nameOf = ({ title, text }: Pick<NoteData, 'title' | 'text'>) =>
  title || withoutMarks(text).trim().split('\n')[0] || 'Untitled'

export const NOTE_ROOM = { max: MAX_PAGES, message: `A deck holds up to ${MAX_PAGES} notes.` }

export const NOTE: RecordType<NoteData> = {
  name: 'note',
  table: 'notes',
  schema: noteData,
  nested: true,
  // Only the start is needed, and taking the marks off a long note is slow.
  title: ({ title, text }) => title || withoutMarks(text.slice(0, 300)),
  notSearched: ['$.parent', '$.cover', '$.icon', '$.tags', '$.template'],
  checkRestore: (db, back) => checkRoom(db, NOTE, { ...NOTE_ROOM, adding: back.length }),
}

/** The order that notes were put in by hand, for those inside one note, by its id, or at the top. */
const orderData = z.object({ notes: z.array(z.string()) })
export const ORDER: RecordType<z.infer<typeof orderData>> = {
  name: 'note order',
  table: 'note_orders',
  schema: orderData,
  title: () => 'Order of notes',
  notSearched: ['$'],
  unlisted: true,
}
export const orderId = (parent: string | null) => parent ?? 'top'

export const noteSchema = noteData.extend({
  ...recordFields,
  tags: z.array(z.string()).describe('Such as work or work/clients.'),
  match: z.string().optional().describe('The words around what was searched for.'),
  cut: z.literal(true).optional().describe('Present if only the start of the text is here.'),
})
export type Note = z.infer<typeof noteSchema>
export const toNote = ({ data, ...record }: StoredRecord<NoteData>, tags: Tags) =>
  noteSchema.parse({ ...record, ...data, tags: tags.pathsOf(data.tags) })

/** A page as a list of pages shows it. */
export const pageSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: z.string().describe('The title, or the first line of a note without one.'),
  icon: z.string(),
  parent: z.string().nullable(),
  tags: z.array(z.string()),
  favourite: z.boolean(),
  archived: z.boolean().describe('True if it, or a note it is inside, is in the archive.'),
  template: z.enum(TEMPLATES),
  day: z.string().nullable().describe('The date, if it is a daily note.'),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Page = z.infer<typeof pageSchema>

interface PageRow extends Omit<Page, 'tags' | 'favourite' | 'archived' | 'day'> {
  text: string
  tags: string
  favourite: number
  archived: number
}

/** Every page without its text, in the owner's order, then by title. */
export async function readPages(db: D1Database, tags: Tags): Promise<Page[]> {
  const [{ results }, orders] = await Promise.all([
    readRows(db),
    listRecords(db, ORDER, 'live', MAX_PAGES),
  ])
  const live = new Map(results.map((row) => [row.id, row]))
  const places = new Map(
    orders.flatMap(({ id, data }) => data.notes.map((note, index) => [`${id} ${note}`, index])),
  )
  const isArchived = (row: PageRow) => {
    let at: PageRow | undefined = row
    for (let depth = 0; at && depth <= MAX_DEPTH; depth++) {
      if (at.archived) return true
      at = at.parent === null ? undefined : live.get(at.parent)
    }
    return false
  }
  /** Two moves at the same moment can put notes inside each other. They are shown at the top. */
  const isLooped = (row: PageRow) => {
    const seen = new Set<string>()
    for (let at: PageRow | undefined = row; at;) {
      if (seen.has(at.id)) return true
      seen.add(at.id)
      at = at.parent === null ? undefined : live.get(at.parent)
    }
    return false
  }
  return results
    .map((row) => {
      const { text, ...page } = row
      // If the page it was in has gone, it is shown at the top rather than nowhere.
      const parent =
        page.parent !== null && live.has(page.parent) && !isLooped(row) ? page.parent : null
      return {
        place: places.get(`${orderId(parent)} ${page.id}`) ?? Infinity,
        page: {
          ...page,
          title: nameOf({ title: page.title, text }).slice(0, 200),
          parent,
          tags: tags.pathsOf(JSON.parse(page.tags) as string[]),
          favourite: page.favourite === 1,
          archived: isArchived(row),
          day: dayOf(page.id),
        },
      }
    })
    .sort(
      (a, b) =>
        (a.place === b.place ? 0 : a.place - b.place) ||
        a.page.title.localeCompare(b.page.title, undefined, { numeric: true }),
    )
    .map(({ page }) => page)
}

const readRows = (db: D1Database) =>
  db
    .prepare(
      `SELECT id, version, created_at AS createdAt, updated_at AS updatedAt, substr(data ->> 'text', 1, 300) AS text,
         coalesce(data ->> 'title', '') AS title, coalesce(data ->> 'icon', '') AS icon,
         data ->> 'parent' AS parent, coalesce(data ->> 'tags', '[]') AS tags,
         coalesce(data ->> 'favourite', 0) AS favourite,
         coalesce(data ->> 'archived', 0) AS archived,
         coalesce(data ->> 'template', 'none') AS template
       FROM notes WHERE deleted_at IS NULL ORDER BY seq DESC LIMIT ?1`,
    )
    .bind(MAX_PAGES)
    .all<PageRow>()

/** Refuses to put a page in one that is missing, inside itself, or too deep. */
export async function checkParent(db: D1Database, parent: string, child?: string) {
  const [pages, { deletedAt }] = await Promise.all([
    readTags(db).then((tags) => readPages(db, tags)),
    findRecord(db, NOTE, parent),
  ])
  if (deletedAt !== null) throw parentInTrash()
  checkPlace(pages, parent, child === undefined ? [] : [child])
}

const parentInTrash = () =>
  new CommandError('conflict', 'That page is in the trash. Restore it first.')

/** Like `checkParent`, for pages that have been read. */
export function checkPlace(pages: Page[], parent: string, children: string[]) {
  const around = new Map(pages.map((page) => [page.id, page.parent]))
  let depth = 1
  for (let at: string | null | undefined = parent; at; at = around.get(at), depth++) {
    if (children.includes(at)) {
      throw new CommandError('conflict', 'A page cannot go inside itself.')
    }
    if (depth >= MAX_DEPTH) {
      throw new CommandError('conflict', `Pages can be up to ${MAX_DEPTH} deep.`)
    }
  }
}

/** These pages and every live one inside them, at any depth. */
export function withInside(pages: Page[], ids: string[]): string[] {
  const children = Map.groupBy(pages, ({ parent }) => parent)
  const all = new Set(ids)
  // The set grows as it is read, which finds the pages inside those.
  for (const at of all) for (const page of children.get(at) ?? []) all.add(page.id)
  return [...all]
}
