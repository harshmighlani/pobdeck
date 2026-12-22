import { z } from 'zod'
import { MAX_TAGS_EACH } from './limits.js'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { defineWrite } from '../../worker/commands/define.js'
import { CommandError } from '../../worker/commands/errors.js'
import { orNull } from '../../worker/commands/nullable.js'
import { findExisting, findRecords, type Draft } from '../../worker/commands/store.js'
import {
  checkPlace,
  NOTE,
  ORDER,
  orderId,
  readPages,
  TEMPLATES,
  withInside,
  type NoteData,
  type Page,
} from './records.js'
import { readTags, tagPath } from './tags.js'

const MAX_NOTES = 100
/** With those inside them. Keeps one delete well inside what D1 does in one go. */
const MAX_TRASHED = 500

const several = (count: number) => (count === 1 ? 'a note' : `${count} notes`)

export const notesOrganise = defineWrite({
  name: 'notes_organise',
  title: 'Tag, move, archive or delete notes',
  description:
    'Organise several notes at once without changing their words. change adds and removes tags, moves, reorders, archives or favourites them, or makes one a template. delete moves them to the trash, with any pages inside them. edit_tag renames, moves or recolours a tag on every note that has it, or adds one. delete_tag deletes a tag and those inside it, and keeps the notes. One undo reverses it all.',
  input: z.object({
    action: z.enum(['change', 'delete', 'edit_tag', 'delete_tag']),
    notes: z
      .array(z.string().min(1).max(100))
      .min(1)
      .max(MAX_NOTES)
      .optional()
      .describe('Ids of the notes, for change and delete.'),
    addTags: z
      .array(tagPath)
      .max(MAX_TAGS_EACH)
      .optional()
      .describe('Such as work or work/clients. New ones are created.'),
    removeTags: z.array(tagPath).max(MAX_TAGS_EACH).optional(),
    parent: orNull(z.string().max(100))
      .optional()
      .describe('Moves them inside this note, or to the top with null.'),
    before: orNull(z.string().max(100))
      .optional()
      .describe('Puts them just before this note, among those beside it, or last with null.'),
    favourite: z.boolean().optional(),
    archived: z
      .boolean()
      .optional()
      .describe('Archived notes, and those inside them, are left out of lists.'),
    template: z
      .enum(TEMPLATES)
      .optional()
      .describe(
        'template lets new notes start from it, and daily makes every daily note start from it. In its text, {{date}} and {{title}} are filled in.',
      ),
    tag: tagPath.optional().describe('The tag, for edit_tag and delete_tag.'),
    newPath: tagPath
      .optional()
      .describe('For edit_tag: its new name, with the tags it goes inside, such as work/clients.'),
    colour: z.enum(LABEL_COLOURS).optional().describe('For edit_tag.'),
  }),
  output: z.object({
    changed: z.number().int().describe('How many notes changed, with those inside if deleted.'),
    notes: z
      .array(z.object({ id: z.string(), version: z.number().int() }))
      .optional()
      .describe('Their versions now.'),
    tag: z.string().optional().describe('The tag as it is now.'),
  }),
  destructive: true,
  async prepare({ action, notes: given, tag, newPath, colour, ...changes }, { db }, draft) {
    const tags = await readTags(db)
    if (action === 'edit_tag' || action === 'delete_tag') {
      if (tag === undefined) throw new CommandError('invalid_input', 'Say which tag.')
      if (action === 'delete_tag') {
        const count = tags.remove(draft, tag)
        return {
          summary: count === 1 ? 'Deleted a tag' : `Deleted a tag and ${count - 1} inside it`,
          result: { changed: 0 },
        }
      }
      const isNew = !tags.find(tag)
      const { id } = tags.edit(draft, tag, newPath, colour)
      if (draft.isEmpty) throw new CommandError('conflict', 'The tag is already there.')
      return {
        summary: isNew ? 'Added a tag' : 'Changed a tag',
        result: { changed: 0, tag: tags.pathOf(id) },
      }
    }

    if (!given) throw new CommandError('invalid_input', 'Say which notes.')
    const ids = [...new Set(given)]
    const [records, pages] = await Promise.all([findRecords(db, NOTE, ids), readPages(db, tags)])
    for (const record of records) draft.check(NOTE, record, record.version)

    if (action === 'delete') {
      const all = withInside(pages, ids)
      if (all.length > MAX_TRASHED) {
        throw new CommandError(
          'conflict',
          `That is ${all.length} notes with those inside. Delete up to ${MAX_TRASHED} at a time.`,
        )
      }
      const inside = await findRecords(
        db,
        NOTE,
        all.filter((id) => !ids.includes(id)),
      )
      for (const record of [...records, ...inside]) draft.trash(NOTE, record, record.version)
      return {
        summary:
          inside.length === 0
            ? `Deleted ${several(ids.length)}`
            : `Deleted ${several(ids.length)} and ${inside.length} inside`,
        result: { changed: all.length },
      }
    }

    const { addTags = [], removeTags = [], parent, before, favourite, archived, template } = changes
    if (template === 'daily') {
      if (ids.length > 1) {
        throw new CommandError('invalid_input', 'Daily notes start from one template.')
      }
      const others = pages.filter((page) => page.template === 'daily' && page.id !== ids[0])
      for (const other of await findRecords(
        db,
        NOTE,
        others.map(({ id }) => id),
      )) {
        draft.update(NOTE, other, other.version, { ...other.data, template: 'template' })
      }
    }
    if (parent) {
      if (!pages.some(({ id }) => id === parent)) {
        throw new CommandError('not_found', 'The note to move them into is not on the deck.')
      }
      checkPlace(pages, parent, ids)
    }
    const added = tags.idsFor(draft, addTags)
    const removed = new Set(
      removeTags.flatMap((path) => {
        const found = tags.find(path)
        return found ? [found.id] : []
      }),
    )
    const after = records.map((record) => {
      const data: NoteData = {
        ...record.data,
        tags: [...new Set([...record.data.tags, ...added])].filter((id) => !removed.has(id)),
        ...(parent !== undefined && { parent }),
        ...(favourite !== undefined && { favourite }),
        ...(archived !== undefined && { archived }),
        ...(template !== undefined && { template }),
      }
      if (data.tags.filter(tags.live).length > MAX_TAGS_EACH) {
        throw new CommandError('conflict', `A note can have up to ${MAX_TAGS_EACH} tags.`)
      }
      const isSame = JSON.stringify(data) === JSON.stringify(record.data)
      return isSame ? record : draft.update(NOTE, record, record.version, data)
    })
    if (before !== undefined) await order(db, draft, pages, ids, parent, before)
    if (draft.isEmpty) throw new CommandError('conflict', 'The notes are already like that.')

    const parts = [
      (addTags.length > 0 || removeTags.length > 0) && 'Tagged',
      (parent !== undefined || before !== undefined) && 'Moved',
      archived !== undefined && (archived ? 'Archived' : 'Took from the archive'),
      favourite !== undefined && (favourite ? 'Made favourites of' : 'Took from favourites'),
      template !== undefined &&
        (template === 'none' ? 'Stopped using as a template' : 'Made a template of'),
    ].filter((part) => part !== false)
    return {
      summary: `${parts.length === 1 ? parts[0] : 'Organised'} ${several(ids.length)}`,
      result: {
        changed: after.filter((record, index) => record !== records[index]).length,
        notes: after.map(({ id, version }) => ({ id, version })),
      },
    }
  },
})

/** Puts notes in a place among those beside them, as one change however many there are. */
async function order(
  db: D1Database,
  draft: Draft,
  pages: Page[],
  ids: string[],
  parent: string | null | undefined,
  before: string | null,
) {
  const parents = new Set(
    parent !== undefined
      ? [parent]
      : pages.filter(({ id }) => ids.includes(id)).map((page) => page.parent),
  )
  if (parents.size > 1) {
    throw new CommandError('invalid_input', 'These are in different places. Send parent as well.')
  }
  const [around = null] = parents
  const beside = pages
    .filter((page) => page.parent === around && !ids.includes(page.id))
    .map(({ id }) => id)
  const at = before === null ? beside.length : beside.indexOf(before)
  if (at < 0) {
    throw new CommandError('conflict', 'The note to put them before is not in the same place.')
  }
  const data = { notes: beside.toSpliced(at, 0, ...ids) }
  const id = orderId(around)
  const existing = (await findExisting(db, ORDER, [id])).get(id)
  if (!existing) draft.create(ORDER, data, id)
  else if (existing.deletedAt !== null || data.notes.join() !== existing.data.notes.join()) {
    draft.set(ORDER, existing, { data, deletedAt: null })
  }
}
