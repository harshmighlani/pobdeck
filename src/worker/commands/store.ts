import { z } from 'zod'
import type { Actor } from './define.js'
import { CommandError } from './errors.js'

export const actorSchema = z.object({
  name: z.string(),
  via: z.enum(['ui', 'mcp']),
  client: z.string().nullable(),
})

/** The fields every record has. Commands add the record's own data. */
export const recordFields = {
  id: z.string(),
  version: z.number().int(),
  createdAt: z.string(),
  createdBy: actorSchema,
  updatedAt: z.string(),
  updatedBy: actorSchema,
}

/** Where a record's file is kept. The path of its address is the same, after `/files/`. */
export const fileKey = (type: { table: string }, id: string) => `${type.table}/${id}`

export interface RecordType<Data extends object = object> {
  name: string
  /** Written into SQL, so it must be a constant. */
  table: string
  schema: z.ZodType<Data>
  /** A short label for lists of activity and trash. */
  title(data: Data): string
  /** SQL that is false for live records the owner cannot see. Search leaves those out. */
  visible?: string
  /** Starts of the JSON paths of text that is not content, such as ids. Search ignores it. */
  notSearched?: string[]
  /** What it is part of, and SQL for that record's id. Deleting that for good deletes this too. */
  belongsTo?: { type: string; id: string; of(data: Data): string }
  /** True if each record has a file, saved with `attach`. Deleting it for good deletes the file. */
  hasFile?: boolean
  /** A table with more about each record, by `record_id`, that history must not keep. */
  companion?: string
  /** True if they can be inside one another, by the id in `data.parent`. */
  nested?: boolean
  /** True if it only supports other records, so nobody would look for it in the trash. */
  unlisted?: boolean
  /** True if agents cannot change it, even by undoing or restoring. */
  ownerOnly?: boolean
  /** Refuses to bring these back, all in one change, if they have nowhere to go. */
  checkRestore?(db: D1Database, back: StoredRecord<Data>[]): Promise<void>
  /** Refuses to move these live records to the trash, all in one change, if some must stay. */
  checkTrash?(db: D1Database, ids: string[]): Promise<void>
}

export interface StoredRecord<Data extends object = object> {
  id: string
  data: Data
  version: number
  createdAt: string
  createdBy: Actor
  updatedAt: string
  updatedBy: Actor
  deletedAt: string | null
}

export interface Snapshot {
  data: object
  deletedAt: string | null
}

interface Change {
  type: RecordType
  before: StoredRecord | null
  after: StoredRecord
}

interface Row {
  id: string
  data: string
  version: number
  created_at: string
  created_by: string
  updated_at: string
  updated_by: string
  deleted_at: string | null
}

function fromRow<Data extends object>(type: RecordType<Data>, row: Row): StoredRecord<Data> {
  return {
    id: row.id,
    data: type.schema.parse(JSON.parse(row.data)),
    version: row.version,
    createdAt: row.created_at,
    createdBy: JSON.parse(row.created_by),
    updatedAt: row.updated_at,
    updatedBy: JSON.parse(row.updated_by),
    deletedAt: row.deleted_at,
  }
}

export async function findRecord<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  id: string,
): Promise<StoredRecord<Data>> {
  const row = await db.prepare(`SELECT * FROM ${type.table} WHERE id = ?1`).bind(id).first<Row>()
  if (!row) throw new CommandError('not_found', `There is no ${type.name} with this id.`)
  return fromRow(type, row)
}

/** The records that exist, by id, found with one query because D1 limits how many a request makes. */
export async function findExisting<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  ids: string[],
): Promise<Map<string, StoredRecord<Data>>> {
  const { results } = await db
    .prepare(`SELECT * FROM ${type.table} WHERE id IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(ids))
    .all<Row>()
  return new Map(results.map((row) => [row.id, fromRow(type, row)]))
}

/** Like `findExisting`, but refuses if any is missing. */
export async function findRecords<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  ids: string[],
): Promise<StoredRecord<Data>[]> {
  const found = await findExisting(db, type, ids)
  return ids.map((id) => {
    const record = found.get(id)
    if (!record) throw new CommandError('not_found', `There is no ${type.name} with the id ${id}.`)
    return record
  })
}

/** Live records whose text contains every word, most recently changed first. */
export async function searchRecords<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  words: string[],
  limit: number,
): Promise<StoredRecord<Data>[]> {
  const tests = wordTests(type, words, 2)
  const { results } = await db
    .prepare(
      `SELECT * FROM ${type.table}
       WHERE deleted_at IS NULL ${type.visible ? `AND ${type.visible}` : ''}
         AND ${tests.sql}
       ORDER BY updated_at DESC LIMIT ?1`,
    )
    .bind(limit, ...tests.values)
    .all<Row>()
  return results.map((row) => fromRow(type, row))
}

/** The ids of live records whose text contains every word. */
export async function matching<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  words: string[],
): Promise<Set<string>> {
  const tests = wordTests(type, words, 1)
  const { results } = await db
    .prepare(`SELECT id FROM ${type.table} WHERE deleted_at IS NULL AND ${tests.sql}`)
    .bind(...tests.values)
    .all<{ id: string }>()
  return new Set(results.map(({ id }) => id))
}

/**
 * SQLite's `lower` leaves letters such as É as they are, so these also find a word that starts with
 * one, or is all capitals.
 */
const formsOf = (word: string) => {
  const lower = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
  const [first = '', ...rest] = word
  return [...new Set([word, lower(first.toUpperCase() + rest.join('')), lower(word.toUpperCase())])]
}

/** SQL that is true for records with every word, and the values it binds from `first`. */
function wordTests<Data extends object>(type: RecordType<Data>, words: string[], first: number) {
  // instr has no wildcards to escape, and D1 limits the length of LIKE patterns.
  const ignored = (type.notSearched ?? [])
    .map((path) => `AND part.fullkey NOT GLOB '${path}*'`)
    .join(' ')
  const values: string[] = []
  const tests = words.map((word) => {
    const found = formsOf(word).map(
      (form) => `instr(lower(part.value), ?${values.push(form) + first - 1}) > 0`,
    )
    return `EXISTS (
      SELECT 1 FROM json_tree(${type.table}.data) AS part
      WHERE part.type = 'text' ${ignored} AND (${found.join(' OR ')})
    )`
  })
  return { sql: tests.join(' AND '), values }
}

/**
 * `only` narrows live records and orders them. It is written into SQL, so it must be a constant,
 * with `bind` for its values from ?2.
 */
export async function listRecords<Data extends object>(
  db: D1Database,
  type: RecordType<Data>,
  from: 'live' | 'trash',
  limit: number,
  only: { where: string; orderBy: string; bind?: string[] } = {
    where: 'TRUE',
    orderBy: 'seq DESC',
  },
): Promise<StoredRecord<Data>[]> {
  const rest =
    from === 'live'
      ? `deleted_at IS NULL AND ${only.where} ORDER BY ${only.orderBy}`
      : 'deleted_at IS NOT NULL ORDER BY deleted_at DESC, seq DESC'
  const { results } = await db
    .prepare(`SELECT * FROM ${type.table} WHERE ${rest} LIMIT ?1`)
    .bind(limit, ...(from === 'live' ? (only.bind ?? []) : []))
    .all<Row>()
  return results.map((row) => fromRow(type, row))
}

const EXPORT_PAGE = 50

/**
 * A page of every record of one kind, oldest first. Data is as it was saved, because a backup
 * should not fail over a record that no longer fits its schema.
 */
export async function exportRecords(db: D1Database, type: RecordType, after: number) {
  const { results } = await db
    .prepare(`SELECT * FROM ${type.table} WHERE seq > ?1 ORDER BY seq LIMIT ?2`)
    .bind(after, EXPORT_PAGE)
    .all<Row & { seq: number }>()
  const by = (actor: string) => actorSchema.parse(JSON.parse(actor))
  return {
    records: results.map((row) => ({
      id: row.id,
      version: row.version,
      createdAt: row.created_at,
      createdBy: by(row.created_by),
      updatedAt: row.updated_at,
      updatedBy: by(row.updated_by),
      deletedAt: row.deleted_at,
      data: JSON.parse(row.data) as unknown,
    })),
    next: results.length < EXPORT_PAGE ? null : results.at(-1)!.seq,
  }
}

export async function countRecords(
  db: D1Database,
  type: { table: string },
  from: 'live' | 'trash',
): Promise<number> {
  const test = from === 'live' ? 'IS NULL' : 'IS NOT NULL'
  const total = await db
    .prepare(`SELECT COUNT(*) AS total FROM ${type.table} WHERE deleted_at ${test}`)
    .first<number>('total')
  return total ?? 0
}

/** Refuses to add more than there is room for. `where` is written into SQL. */
export async function checkRoom(
  db: D1Database,
  type: { table: string },
  { adding = 1, max, message, where = 'TRUE' }: Room & { adding?: number },
) {
  const total = await db
    .prepare(`SELECT COUNT(*) AS total FROM ${type.table} WHERE deleted_at IS NULL AND ${where}`)
    .first<number>('total')
  if ((total ?? 0) + adding > max) throw new CommandError('conflict', message)
}

export interface Room {
  max: number
  message: string
  where?: string
}

/** Refuses to put any of these inside itself, as undoing an old move could. */
export async function checkNesting(db: D1Database, type: RecordType, placed: StoredRecord[]) {
  const parentOf = ({ data }: StoredRecord) => (data as { parent?: string | null }).parent ?? null
  const { results } = await db
    .prepare(`SELECT id, data ->> 'parent' AS parent FROM ${type.table} WHERE deleted_at IS NULL`)
    .all<{ id: string; parent: string | null }>()
  const parents = new Map(results.map(({ id, parent }) => [id, parent]))
  for (const record of placed) parents.set(record.id, parentOf(record))
  for (const { id } of placed) {
    const seen = new Set<string>()
    for (let at: string | null | undefined = id; at; at = parents.get(at)) {
      if (seen.has(at)) {
        throw new CommandError(
          'conflict',
          `That would put a ${type.name} inside itself, because others have moved since.`,
        )
      }
      seen.add(at)
    }
  }
}

/** Refuses to delete these if no others would be left. `where` is written into SQL. */
export async function checkOthers(
  db: D1Database,
  type: { table: string },
  ids: string[],
  { message, where = 'TRUE' }: Omit<Room, 'max'>,
) {
  const other = await db
    .prepare(
      `SELECT id FROM ${type.table} WHERE deleted_at IS NULL AND ${where}
         AND id NOT IN (SELECT value FROM json_each(?1)) LIMIT 1`,
    )
    .bind(JSON.stringify(ids))
    .first()
  if (!other) throw new CommandError('conflict', message)
}

/** Logs something that changed no record, such as a message being sent. It cannot be undone. */
export async function logOnly(
  db: D1Database,
  actor: Actor,
  now: string,
  { command, summary }: { command: string; summary: string },
) {
  await db
    .prepare(
      'INSERT INTO activity (id, command, summary, actor, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    )
    .bind(crypto.randomUUID(), command, summary, JSON.stringify(actor), now)
    .run()
}

/**
 * Collects the changes a command wants to make. Nothing is saved until `commit`, which writes
 * the records, their history and the activity entry together or not at all.
 */
export class Draft {
  readonly #changes: Change[] = []
  readonly #files: { key: string; bytes: Uint8Array; contentType: string }[] = []

  constructor(
    private readonly actor: Actor,
    private readonly now: string,
  ) {}

  get isEmpty(): boolean {
    return this.#changes.length === 0
  }

  create<Data extends object>(
    type: RecordType<Data>,
    data: Data,
    id: string = crypto.randomUUID(),
  ): StoredRecord<Data> {
    const { actor, now } = this
    return this.#add(type, null, {
      id,
      data,
      version: 1,
      createdAt: now,
      createdBy: actor,
      updatedAt: now,
      updatedBy: actor,
      deletedAt: null,
    })
  }

  /** Changes a live record, if it is still at the version the caller last read. */
  update<Data extends object>(
    type: RecordType<Data>,
    before: StoredRecord<Data>,
    expectedVersion: number,
    data: Data,
  ): StoredRecord<Data> {
    this.check(type, before, expectedVersion)
    return this.set(type, before, { data, deletedAt: null })
  }

  /** Moves a live record to the trash, if it is still at the version the caller last read. */
  trash<Data extends object>(
    type: RecordType<Data>,
    before: StoredRecord<Data>,
    expectedVersion: number,
  ): StoredRecord<Data> {
    this.check(type, before, expectedVersion)
    return this.set(type, before, { data: before.data, deletedAt: this.now })
  }

  /** Sets a record's state without checking what the caller last read. */
  set<Data extends object>(
    type: RecordType<Data>,
    before: StoredRecord<Data>,
    state: { data: Data; deletedAt: string | null },
  ): StoredRecord<Data> {
    return this.#add(type, before, {
      ...before,
      ...state,
      version: before.version + 1,
      updatedAt: this.now,
      updatedBy: this.actor,
    })
  }

  /** Saves a file with a new record. */
  attach(type: { table: string }, id: string, bytes: Uint8Array, contentType: string) {
    this.#files.push({ key: fileKey(type, id), bytes, contentType })
  }

  async commit(
    db: D1Database,
    files: R2Bucket | null,
    activity: {
      command: string
      summary: string
      undoes?: string | undefined
      /** True if this was saved while someone types. See `findSitting`. */
      sitting?: boolean | undefined
    },
  ): Promise<string> {
    if (this.#changes.length === 0) throw new Error(`${activity.command} changed nothing`)
    const activityId = crypto.randomUUID()
    const actor = JSON.stringify(this.actor)
    // An entry that also changed something else must stay, because its history has nowhere to go.
    const sitting = activity.sitting && this.#changes.length === 1
    const joined = sitting ? await findSitting(db, this.#changes[0]!, actor, this.now) : null
    const statements = [
      db
        .prepare(
          `INSERT INTO activity (id, command, summary, actor, created_at, undoes, started_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
        )
        .bind(
          activityId,
          joined?.command ?? activity.command,
          joined?.summary ?? activity.summary,
          actor,
          this.now,
          activity.undoes ?? null,
          joined?.started_at ?? (sitting ? this.now : null),
        ),
      ...this.#changes.flatMap((change) => [
        writeHistory(
          db,
          activityId,
          change,
          joined ? joined.before : change.before && snapshot(change.before),
        ),
        writeRecord(db, change),
      ]),
      ...(joined
        ? [
            db.prepare('DELETE FROM changes WHERE activity_id = ?1').bind(joined.id),
            db.prepare('DELETE FROM activity WHERE id = ?1').bind(joined.id),
          ]
        : []),
    ]
    try {
      // Files go first, so that a record never points at a file that is not there.
      for (const { key, bytes, contentType } of this.#files) {
        if (!files) throw noFileStorage()
        await files.put(key, bytes, { httpMetadata: { contentType } })
      }
      await db.batch(statements)
    } catch (error) {
      if (files && this.#files.length > 0) {
        await files
          .delete(this.#files.map(({ key }) => key))
          .catch((failure) => console.error('Unused files were left behind', failure))
      }
      // Another write reached this version first, so its history row already exists, or has just
      // taken a name that must be unique.
      if (/UNIQUE constraint failed/.test(String(error))) throw changedSinceRead()
      // The entry being undone has just been replaced by a later save in the same sitting.
      if (activity.undoes && /FOREIGN KEY constraint failed/.test(String(error))) {
        throw changedSinceRead()
      }
      if (/NOT NULL constraint failed: changes\.after/.test(String(error))) {
        const found = await db.batch(
          this.#changes.flatMap(({ type, before }) =>
            before
              ? [db.prepare(`SELECT id FROM ${type.table} WHERE id = ?1`).bind(before.id)]
              : [],
          ),
        )
        if (found.every(({ results }) => results.length > 0)) throw changedSinceRead()
        throw new CommandError('not_found', 'This was permanently deleted, so nothing was saved.')
      }
      throw error
    }
    return activityId
  }

  #add<Data extends object>(
    type: RecordType<Data>,
    before: StoredRecord<Data> | null,
    after: StoredRecord<Data>,
  ): StoredRecord<Data> {
    if (type.ownerOnly && this.actor.via !== 'ui') {
      throw new CommandError('conflict', 'Only the owner can change this, on the page.')
    }
    this.#changes.push({ type: type as unknown as RecordType, before, after })
    return after
  }

  /** Refuses a record that is in the trash or has changed since the caller read it. */
  check(type: { name: string }, record: StoredRecord, expectedVersion: number) {
    if (record.deletedAt !== null) {
      throw new CommandError('conflict', `This ${type.name} is in the trash. Restore it first.`)
    }
    if (record.version !== expectedVersion) throw changedSinceRead(record.version)
  }
}

export const noFileStorage = () =>
  new CommandError(
    'conflict',
    'This deck has no file storage yet. The owner can turn it on: see “Pictures” in the README.',
  )

function changedSinceRead(version?: number): CommandError {
  const now = version === undefined ? '' : ` It is now at version ${version}.`
  return new CommandError(
    'conflict',
    `This has changed since you read it, so nothing was saved.${now} Read the latest version, then try again.`,
  )
}

const snapshot = ({ data, deletedAt }: StoredRecord): string =>
  JSON.stringify({ data, deletedAt } satisfies Snapshot)

const SITTING_GAP_MS = 10 * 60_000
const SITTING_MAX_MS = 60 * 60_000

interface Sitting {
  id: string
  command: string
  summary: string
  started_at: string
  before: string | null
}

/**
 * The entry that a save made while typing should replace: the last change to the same record, if it
 * was also made while typing, by the same person, a short time ago. The new entry keeps the older
 * one's `before`, so undoing it takes back the whole sitting.
 */
async function findSitting(
  db: D1Database,
  { type, before }: Change,
  actor: string,
  now: string,
): Promise<Sitting | null> {
  if (!before) return null
  const ago = (ms: number) => new Date(Date.parse(now) - ms).toISOString()
  return db
    .prepare(
      `SELECT a.id, a.command, a.summary, a.started_at, c.before
       FROM changes AS c JOIN activity AS a ON a.id = c.activity_id
       WHERE c.record_type = ?1 AND c.record_id = ?2 AND c.version = ?3
         AND a.actor = ?4 AND a.created_at > ?5 AND a.started_at > ?6`,
    )
    .bind(type.name, before.id, before.version, actor, ago(SITTING_GAP_MS), ago(SITTING_MAX_MS))
    .first<Sitting>()
}

function writeHistory(
  db: D1Database,
  activityId: string,
  { type, before, after }: Change,
  earlier: string | null,
): D1PreparedStatement {
  // A missing state fails, and so cancels the write, if the record has just been deleted for good or
  // changed. A clash of versions is not enough: a sitting removes the ones in between.
  const state = before
    ? `CASE WHEN EXISTS (SELECT 1 FROM ${type.table} WHERE id = ?2 AND version = ?3 - 1) THEN ?6 END`
    : '?6'
  return db
    .prepare(
      `INSERT INTO changes (record_type, record_id, version, activity_id, before, after)
       VALUES (?1, ?2, ?3, ?4, ?5, ${state})`,
    )
    .bind(type.name, after.id, after.version, activityId, earlier, snapshot(after))
}

function writeRecord(db: D1Database, { type, before, after }: Change): D1PreparedStatement {
  if (before) {
    return db
      .prepare(
        `UPDATE ${type.table}
         SET data = ?2, version = ?3, updated_at = ?4, updated_by = ?5, deleted_at = ?6
         WHERE id = ?1 AND version = ?7`,
      )
      .bind(
        after.id,
        JSON.stringify(after.data),
        after.version,
        after.updatedAt,
        JSON.stringify(after.updatedBy),
        after.deletedAt,
        before.version,
      )
  }
  return db
    .prepare(
      `INSERT INTO ${type.table}
         (id, data, version, created_at, created_by, updated_at, updated_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?4, ?5)`,
    )
    .bind(
      after.id,
      JSON.stringify(after.data),
      after.version,
      after.createdAt,
      JSON.stringify(after.createdBy),
    )
}
