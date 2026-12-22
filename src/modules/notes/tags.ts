import { z } from 'zod'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { MAX_TAG_LEVELS, MAX_TAG_NAME, MAX_TAGS } from './limits.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  listRecords,
  type Draft,
  type RecordType,
  type StoredRecord,
} from '../../worker/commands/store.js'

const tagData = z.object({
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  parent: z.string().nullable(),
})
type TagData = z.infer<typeof tagData>
type StoredTag = StoredRecord<TagData>

const full = () => new CommandError('conflict', `A deck can have up to ${MAX_TAGS} tags.`)

export const TAG: RecordType<TagData> = {
  name: 'note tag',
  table: 'note_tags',
  schema: tagData,
  nested: true,
  title: ({ name }) => name,
  notSearched: ['$'],
  async checkRestore(db, back) {
    const tags = new Tags([...(await readTags(db)).all, ...back])
    if (tags.all.length > MAX_TAGS) throw full()
    for (const { id, data } of back) {
      const beside = tags.all.filter((tag) => tags.live(tag.data.parent) === tags.live(data.parent))
      if (beside.some((tag) => tag.id !== id && sameName(tag.data.name, data.name))) {
        throw new CommandError('conflict', `There is another tag called ${data.name} now.`)
      }
    }
  },
}

/** Names from the top, such as work/clients. People and Obsidian often put a # first. */
export const tagPath = z
  .string()
  .transform((path) =>
    path
      .replace(/^\s*#/, '')
      .split('/')
      .map((name) => name.trim().replace(/\s+/g, ' '))
      .join('/'),
  )
  .pipe(
    z
      .string()
      .min(1)
      .max(MAX_TAG_LEVELS * (MAX_TAG_NAME + 1))
      .refine((path) => {
        const names = path.split('/')
        return (
          names.length <= MAX_TAG_LEVELS &&
          names.every((name) => name.length > 0 && name.length <= MAX_TAG_NAME)
        )
      }, `Use a tag such as work or work/clients, with up to ${MAX_TAG_LEVELS} names of up to ${MAX_TAG_NAME} characters.`),
  )

export const tagSchema = z.object({
  id: z.string(),
  path: z.string().describe('Its name after those of the tags it is inside, such as work/clients.'),
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  parent: z.string().nullable(),
  count: z.number().int().describe('Notes with this tag, or one inside it, outside the archive.'),
})

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

/** Every tag. Notes keep the ids of deleted ones, so that restoring a tag puts it back on them. */
export class Tags {
  readonly #byId: Map<string, StoredTag>

  constructor(tags: StoredTag[]) {
    this.#byId = new Map(tags.map((tag) => [tag.id, tag]))
  }

  get all(): StoredTag[] {
    return [...this.#byId.values()]
  }
  /** The same id, or null if there is no such tag now. */
  live = (id: string | null) => (id !== null && this.#byId.has(id) ? id : null)

  child = (parent: string | null, name: string) =>
    this.all.find((tag) => this.live(tag.data.parent) === parent && sameName(tag.data.name, name))

  pathOf(id: string): string {
    const names: string[] = []
    const seen = new Set<string>()
    for (let at = this.#byId.get(id); at && !seen.has(at.id);) {
      seen.add(at.id)
      names.unshift(at.data.name)
      at = at.data.parent === null ? undefined : this.#byId.get(at.data.parent)
    }
    return names.join('/')
  }

  /** What a note with these ids shows. */
  pathsOf = (ids: string[]) =>
    ids
      .filter((id) => this.#byId.has(id))
      .map((id) => this.pathOf(id))
      .sort((a, b) => a.localeCompare(b))

  find(path: string): StoredTag | undefined {
    let found: StoredTag | undefined
    for (const name of path.split('/')) {
      found = this.child(found?.id ?? null, name)
      if (!found) return undefined
    }
    return found
  }

  need(path: string): StoredTag {
    const tag = this.find(path)
    if (!tag) throw new CommandError('not_found', `There is no tag called ${path}.`)
    return tag
  }

  /** This tag and every one inside it. */
  within(id: string): Set<string> {
    const ids = new Set([id])
    for (const at of ids) {
      for (const tag of this.all) if (tag.data.parent === at) ids.add(tag.id)
    }
    return ids
  }

  checkRoom() {
    if (this.#byId.size >= MAX_TAGS) throw full()
  }

  /** Finds a tag, and adds it and those around it if they are new. */
  ensure(draft: Draft, path: string, colour?: TagData['colour']): StoredTag {
    let found: StoredTag | undefined
    const names = path.split('/')
    for (const [index, name] of names.entries()) {
      const parent: StoredTag | undefined = found
      found = this.child(parent?.id ?? null, name)
      if (found) continue
      this.checkRoom()
      const last = index === names.length - 1
      found = draft.create(TAG, {
        name,
        colour: (last ? colour : undefined) ?? parent?.data.colour ?? 'grey',
        parent: parent?.id ?? null,
      })
      this.#byId.set(found.id, found)
    }
    return found!
  }

  idsFor = (draft: Draft, paths: string[]) => [
    ...new Set(paths.map((path) => this.ensure(draft, path).id)),
  ]

  /** Renames, moves or recolours one. A move takes the tags inside it along. */
  edit(draft: Draft, path: string, newPath: string | undefined, colour?: TagData['colour']) {
    const tag = this.find(path)
    if (!tag) {
      if (newPath !== undefined) this.need(path)
      return this.ensure(draft, path, colour)
    }
    const data = { ...tag.data, colour: colour ?? tag.data.colour }
    if (newPath !== undefined) {
      const names = newPath.split('/')
      data.name = names.pop()!
      const around = names.length > 0 ? this.ensure(draft, names.join('/')) : null
      if (around && this.within(tag.id).has(around.id)) {
        throw new CommandError('conflict', 'A tag cannot go inside itself.')
      }
      data.parent = around?.id ?? null
      const other = this.child(data.parent, data.name)
      if (other && other.id !== tag.id) {
        throw new CommandError('conflict', `There is already a tag called ${newPath}.`)
      }
      const below = Math.max(
        ...[...this.within(tag.id)].map((id) => this.pathOf(id).split('/').length),
      )
      if (names.length + 1 + below - path.split('/').length > MAX_TAG_LEVELS) {
        throw new CommandError('conflict', `Tags can be up to ${MAX_TAG_LEVELS} deep.`)
      }
    }
    const after = draft.update(TAG, tag, tag.version, data)
    this.#byId.set(tag.id, after)
    return after
  }

  /** Deletes a tag and those inside it. The notes stay. */
  remove(draft: Draft, path: string): number {
    const ids = this.within(this.need(path).id)
    for (const id of ids) {
      const tag = this.#byId.get(id)!
      draft.trash(TAG, tag, tag.version)
      this.#byId.delete(id)
    }
    return ids.size
  }
}

export const readTags = async (db: D1Database) =>
  new Tags(await listRecords(db, TAG, 'live', MAX_TAGS))
