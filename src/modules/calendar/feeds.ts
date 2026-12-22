import { z } from 'zod'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { addDays } from '../../shared/dates.js'
import { definePageOnly } from '../../worker/commands/define.js'
import { editTarget, needTarget } from '../../worker/commands/edit.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  checkRoom,
  Draft,
  findRecord,
  listRecords,
  type RecordType,
} from '../../worker/commands/store.js'
import { fetchPublic } from '../../worker/fetch.js'
import { anyRecord } from '../../worker/modules.js'
import { readCalendar, type FeedEvent } from './ics.js'

const MAX_FEEDS = 10
const MAX_BYTES = 5 * 1024 * 1024
/** How much of a feed is kept, in days. Pages say so. */
export const KEPT_BEFORE = 60
export const KEPT_AFTER = 400
const CHECK_EVERY_MS = 25 * 60_000
const TOO_LARGE = 'The calendar was too large to read in the time allowed.'
/** Even if the site says nothing has changed, because the days that are kept have. */
const READ_EVERY_MS = 3 * 86_400_000

const feedData = z.object({ name: z.string(), colour: z.enum(LABEL_COLOURS) })
type FeedData = z.infer<typeof feedData>

const ROOM = { max: MAX_FEEDS, message: `A deck can follow up to ${MAX_FEEDS} calendars.` }

export const FEED: RecordType<FeedData> = {
  name: 'calendar_feed',
  table: 'calendar_feeds',
  schema: feedData,
  title: ({ name }) => name,
  companion: 'calendar_sources',
  ownerOnly: true,
  checkRestore: (db, back) => checkRoom(db, FEED, { ...ROOM, adding: back.length }),
}

interface Source {
  record_id: string
  url: string
  etag: string | null
  modified: string | null
  read_at: string
}

/** What is known about each live feed. It never includes the address. */
export const feedSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  checkedAt: z.string().describe('When the deck last looked for changes.'),
  error: z.string().nullable().describe('Why the last look failed. Older events are kept.'),
})

export async function readFeeds(db: D1Database, withEvents = true) {
  const [feeds, { results }] = await Promise.all([
    listRecords(db, FEED, 'live', MAX_FEEDS),
    db
      .prepare(
        `SELECT record_id, checked_at, changed_at, error, ${withEvents ? 'events' : "'[]' AS events"}
         FROM calendar_sources`,
      )
      .all<{
        record_id: string
        checked_at: string
        changed_at: string
        error: string | null
        events: string
      }>(),
  ])
  return feeds.reverse().flatMap(({ id, version, data }) => {
    const source = results.find(({ record_id }) => record_id === id)
    if (!source) return []
    return {
      feed: { id, version, ...data, checkedAt: source.checked_at, error: source.error },
      changedAt: source.changed_at,
      events: JSON.parse(source.events) as FeedEvent[],
    }
  })
}

/** Apple and others give webcal:// addresses, which are https:// ones by another name. */
const toHttps = (url: string) => url.trim().replace(/^webcals?:\/\//i, 'https://')

async function download(url: string, now: string, known?: Source) {
  const fresh = known && Date.parse(now) - Date.parse(known.read_at) < READ_EVERY_MS
  const { bytes, headers } = await fetchPublic(url, {
    what: 'calendar',
    accept: 'text/calendar, */*;q=0.1',
    maxBytes: MAX_BYTES,
    onRefused: 'Check that the calendar is still shared at that address.',
    headers: {
      ...(fresh && known.etag && { 'If-None-Match': known.etag }),
      ...(fresh && known.modified && { 'If-Modified-Since': known.modified }),
    },
  })
  if (bytes === null) return null
  const today = now.slice(0, 10)
  const events = readCalendar(
    new TextDecoder().decode(bytes),
    addDays(today, -KEPT_BEFORE),
    addDays(today, KEPT_AFTER),
  )
  return {
    events: JSON.stringify(events),
    etag: headers.get('ETag'),
    modified: headers.get('Last-Modified'),
  }
}

/** Looks for changes. A failure is kept with the feed, and the events from before stay. */
async function refresh(db: D1Database, source: Source, now: string): Promise<void> {
  const fail = (message: string) =>
    db
      .prepare('UPDATE calendar_sources SET checked_at = ?2, error = ?3 WHERE record_id = ?1')
      .bind(source.record_id, now, message)
      .run()
  // Saved first, because Cloudflare stops a run that takes too long. Without this, a calendar that
  // is too large would be tried every time, and the others never.
  await fail(TOO_LARGE)
  try {
    const found = await download(source.url, now, source)
    if (found === null) {
      await db
        .prepare('UPDATE calendar_sources SET checked_at = ?2, error = NULL WHERE record_id = ?1')
        .bind(source.record_id, now)
        .run()
      return
    }
    await db
      .prepare(
        `UPDATE calendar_sources SET checked_at = ?2, read_at = ?2, error = NULL, etag = ?3,
           modified = ?4, changed_at = CASE WHEN events = ?5 THEN changed_at ELSE ?2 END,
           events = ?5
         WHERE record_id = ?1 AND url = ?6`,
      )
      .bind(source.record_id, now, found.etag, found.modified, found.events, source.url)
      .run()
  } catch (error) {
    // Only messages written by the deck are kept, because others could contain the address.
    const message =
      error instanceof CommandError ? error.message : 'The calendar could not be read.'
    await fail(message)
  }
}

const LIVE = `SELECT record_id, url, etag, modified, read_at FROM calendar_sources
  WHERE record_id IN (SELECT id FROM calendar_feeds WHERE deleted_at IS NULL)`

/** Checking a calendar is not a change to the deck, so nothing is logged when it brings something new. */
export const feedMarker = async (db: D1Database) =>
  (await db
    .prepare(
      `SELECT group_concat(record_id || ' ' || checked_at || ' ' || coalesce(error, ''), ';') AS marker
       FROM calendar_sources
       WHERE record_id IN (SELECT id FROM calendar_feeds WHERE deleted_at IS NULL)`,
    )
    .first<string | null>('marker')) ?? ''

/** Refreshes the feed that has waited longest. One at a time keeps each run within its limits. */
export async function refreshNext(db: D1Database, now: string): Promise<void> {
  const due = new Date(Date.parse(now) - CHECK_EVERY_MS).toISOString()
  const source = await db
    .prepare(`${LIVE} AND checked_at < ?1 ORDER BY checked_at LIMIT 1`)
    .bind(due)
    .first<Source>()
  if (source) await refresh(db, source, now)
}

/**
 * Agents are not offered this. Anyone with a feed's address can read the calendar, so only the
 * owner gives it, and nothing returns it.
 */
export const feedEdit = definePageOnly({
  name: 'calendar_feed_edit',
  title: 'Follow, change, refresh or stop following a calendar',
  description: 'Follow a calendar from another service by the address of its iCalendar file.',
  input: z.object({
    ...editTarget('calendar_list'),
    action: z.enum(['add', 'update', 'delete', 'refresh']),
    name: z.string().trim().min(1).max(50).optional(),
    colour: z.enum(LABEL_COLOURS).optional(),
    url: z
      .string()
      .max(2000)
      .transform(toHttps)
      .pipe(z.url({ protocol: /^https$/, error: 'Use an address that starts with https://.' }))
      .optional(),
  }),
  output: z.object({ id: z.string() }),
  async run({ action, name, colour, url, ...rest }, { db, files, now, actor }) {
    const draft = new Draft(actor, now)
    const save = (summary: string) =>
      draft.commit(db, files, { command: 'calendar_feed_edit', summary })
    const insert = async (id: string, address: string) => {
      const { events, etag, modified } = (await download(address, now))!
      return db
        .prepare(
          `INSERT OR REPLACE INTO calendar_sources
             (record_id, url, etag, modified, events, read_at, checked_at, changed_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?6)`,
        )
        .bind(id, address, etag, modified, events, now)
    }

    if (action === 'add') {
      if (!name || !url) {
        throw new CommandError('invalid_input', 'Give the calendar a name and its address.')
      }
      await checkRoom(db, FEED, ROOM)
      const { id } = draft.create(FEED, { name, colour: colour ?? 'teal' })
      // Reading it first shows a wrong address at once, before anything is saved.
      await (await insert(id, url)).run()
      try {
        await save('Followed a calendar')
      } catch (error) {
        await db.prepare('DELETE FROM calendar_sources WHERE record_id = ?1').bind(id).run()
        throw error
      }
      return { id }
    }
    if (action === 'refresh') {
      const source = await db
        .prepare(`${LIVE} AND record_id = ?1`)
        .bind(rest.id ?? '')
        .first<Source>()
      if (!source) throw new CommandError('not_found', 'There is no calendar with this id.')
      // Asks for all of it, in case the site is wrong about nothing having changed.
      await refresh(db, { ...source, etag: null, modified: null }, now)
      return { id: source.record_id }
    }
    const { id, version } = needTarget(rest)
    const before = await findRecord(db, FEED, id)
    if (action === 'delete') {
      draft.trash(FEED, before, version)
      await save('Stopped following a calendar')
      return { id }
    }
    draft.update(FEED, before, version, {
      name: name ?? before.data.name,
      colour: colour ?? before.data.colour,
    })
    const source = url && (await insert(id, url))
    await save('Changed a calendar')
    if (source) await source.run()
    return { id }
  },
})
