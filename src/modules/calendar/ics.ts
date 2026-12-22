import { toDate, toNumber } from '../../shared/dates.js'
import { CommandError } from '../../worker/commands/errors.js'
import { endOf, readRule, type Rule } from './rules.js'
import { clockAt, momentOf, zoneLike, zoneNamed } from './zones.js'

/** An event from a feed, with only what the deck shows. */
export interface FeedEvent {
  title: string
  place?: string
  note?: string
  /** A date for an all-day event, or a clock time in `zone`. */
  start: string
  /** Left out for all-day events, and for times that are the same wherever you are. */
  zone?: string
  /** Whole days for an all-day event, or minutes. */
  length: number
  rule?: Rule
  /** Starts that a rule gives but which were cancelled or moved. */
  except?: string[]
  /** More starts, beyond the rule's. */
  also?: string[]
}

const MAX_EVENTS = 1000
const MAX_TITLE = 200
const MAX_NOTE = 300
const MAX_LENGTH_DAYS = 3660
/** Dates that an event leaves out, or adds to its rule. */
const MAX_LISTED = 1000

interface Line {
  params: Record<string, string>
  value: string
}

/** Splits NAME;PARAM="a:b":value, where a quoted part can hold a colon. */
function readLine(line: string): [string, Line] {
  let quoted = false
  let at = 0
  for (; at < line.length; at++) {
    if (line[at] === '"') quoted = !quoted
    else if (line[at] === ':' && !quoted) break
  }
  const [name = '', ...params] = line.slice(0, at).split(';')
  return [
    name.toUpperCase(),
    {
      params: Object.fromEntries(
        params.map((param) => {
          const equals = param.indexOf('=')
          return [param.slice(0, equals).toUpperCase(), param.slice(equals + 1).replaceAll('"', '')]
        }),
      ),
      value: line.slice(at + 1).trim(),
    },
  ]
}

/** An event's lines by name, without those of the reminders inside it. */
function readBlock(block: string): Map<string, Line[]> {
  const lines = new Map<string, Line[]>()
  let inside = 0
  for (const line of block.split(/\r?\n/)) {
    if (/^BEGIN:/i.test(line)) inside++
    else if (/^END:/i.test(line)) inside--
    else if (inside === 0 && line) {
      const [name, parsed] = readLine(line)
      const found = lines.get(name)
      if (found) found.push(parsed)
      else lines.set(name, [parsed])
    }
  }
  return lines
}

const readText = (line: Line | undefined, limit: number) => {
  const text = (line?.value ?? '')
    .replace(/\\([\\;,nN])/g, (_, character: string) =>
      character.toLowerCase() === 'n' ? '\n' : character,
    )
    .trim()
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

const day = (value: string) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`

const isDate = (value: string) => {
  const time = Date.parse(value)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value)
}

/** A length such as P1DT2H30M, in minutes. */
function readLength(value: string): number {
  const match = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i.exec(value)
  if (!match) return 0
  const [weeks, days, hours, minutes] = match.slice(1).map((part) => Number(part ?? 0))
  return ((weeks! * 7 + days!) * 24 + hours!) * 60 + minutes!
}

const minutesOf = (offset: string) => {
  const match = /^([+-])(\d\d)(\d\d)/.exec(offset)
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0
}

/** Finds the zones a calendar describes for itself, for names that are not standard ones. */
function readZones(text: string) {
  const zones = new Map<string, string>()
  for (const [, block] of text.matchAll(/^BEGIN:VTIMEZONE\r?\n([^]*?)^END:VTIMEZONE/gim)) {
    const name = /^TZID[^:]*:(.*)$/im.exec(block!)?.[1]?.trim()
    if (!name || zones.has(name)) continue
    const named =
      zoneNamed(name) ?? zoneNamed(/^X-LIC-LOCATION:(.*)$/im.exec(block!)?.[1] ?? 'none')
    if (named) {
      zones.set(name, named)
      continue
    }
    // The last of each kind is the one in use now.
    const part = (kind: string) =>
      [...block!.matchAll(new RegExp(`^BEGIN:${kind}\\r?\\n([^]*?)^END:${kind}`, 'gim'))].at(
        -1,
      )?.[1]
    const offset = (of: string) => minutesOf(/^TZOFFSETTO:(.*)$/im.exec(of)?.[1] ?? '')
    const standard = part('STANDARD')
    const summer = part('DAYLIGHT')
    if (!standard) continue
    const usual = offset(standard)
    const other = summer ? offset(summer) : usual
    // South of the equator, summer time starts late in the year.
    const starts = Number(
      /BYMONTH=(\d+)/i.exec(summer ?? '')?.[1] ??
        /^DTSTART:\d{4}(\d\d)/im.exec(summer ?? '')?.[1] ??
        3,
    )
    const like = starts < 7 ? zoneLike(usual, other) : zoneLike(other, usual)
    if (like) zones.set(name, like)
  }
  return zones
}

/** Long lines are folded: a line that starts with a space continues the one before. */
const unfold = (text: string) => text.replace(/\r?\n[ \t]/g, '')

/** The date in a line, as 20261231, if it can be found without reading the event properly. */
function quickDate(block: string, name: string): string | null {
  const at = block.indexOf(`\n${name}`)
  if (at < 0) return null
  const line = block.slice(at, block.indexOf('\n', at + 1))
  const value = line.slice(line.lastIndexOf(':') + 1, line.lastIndexOf(':') + 9)
  return /^\d{8}$/.test(value) ? value : null
}

/**
 * Whether an event is clearly outside the days wanted. Most of a long-used calendar is in the past,
 * so this saves reading it. When it cannot tell, it says no.
 */
function isOutside(block: string, early: string, late: string): boolean {
  // A change to one time of a repeat counts wherever it was moved to.
  if (block.includes('\nRECURRENCE-ID')) return false
  const starts = quickDate(block, 'DTSTART')
  if (starts === null) return false
  if (starts > late) return true
  if (block.includes('\nRDATE')) return false
  if (block.includes('\nRRULE')) {
    const stops = /UNTIL=(\d{8})/.exec(block)?.[1]
    return stops !== undefined && stops < early
  }
  if (block.includes('\nDURATION')) return false
  return (quickDate(block, 'DTEND') ?? starts) < early
}

/**
 * Reads a calendar file. Events that ended before `from` or start after `to` are left out, because
 * calendars keep years of them. Everything in it was written by other people.
 */
export function readCalendar(file: string, from: string, to: string): FeedEvent[] {
  if (!/^\uFEFF?BEGIN:VCALENDAR/i.test(file.trimStart())) {
    throw new CommandError('invalid_input', 'That address does not give a calendar file.')
  }
  const zones = readZones(unfold(file.slice(0, file.indexOf('BEGIN:VEVENT'))))
  const zoneOf = (name: string | undefined) =>
    name === undefined ? undefined : (zones.get(name) ?? zoneNamed(name) ?? undefined)
  const events: { uid: string; event: FeedEvent }[] = []
  const moved = new Map<string, { value: string; zone: string | undefined }[]>()

  /** A date, or a clock time and its zone. */
  const readTime = ({ params, value }: Line) => {
    // Dates such as 31 February, or an hour of 25, would break everything that uses them later.
    if (!/^[1-8]\d{7}(T([01]\d|2[0-3])[0-5]\d[0-6]\dZ?)?$/i.test(value)) return null
    if (!isDate(day(value))) return null
    if (params.VALUE === 'DATE' || value.length === 8) return { value: day(value), zone: undefined }
    const clock = `${day(value)}T${value.slice(9, 11)}:${value.slice(11, 13)}`
    return { value: clock, zone: /z$/i.test(value) ? 'UTC' : zoneOf(params.TZID) }
  }
  /** The same moment on the clock of another zone. */
  const inZone = (time: { value: string; zone: string | undefined }, zone: string | undefined) =>
    time.zone === undefined || zone === undefined || time.zone === zone
      ? time.value
      : clockAt(zone, momentOf(time.zone, time.value))
  const times = (lines: Line[] | undefined, zone: string | undefined) =>
    (lines ?? [])
      .flatMap(({ params, value }) =>
        value.split(',').flatMap((one) => {
          const time = readTime({ params, value: one.split('/')[0]!.trim() })
          return time ? inZone(time, zone) : []
        }),
      )
      .slice(0, MAX_LISTED)

  const early = from.replaceAll('-', '')
  const late = to.replaceAll('-', '')
  let at = file.indexOf('BEGIN:VEVENT')
  while (at >= 0) {
    const end = file.indexOf('END:VEVENT', at)
    if (end < 0) break
    const block = file.slice(at + 'BEGIN:VEVENT'.length, end)
    at = file.indexOf('BEGIN:VEVENT', end)
    if (isOutside(block, early, late)) continue

    const lines = readBlock(unfold(block))
    const one = (name: string) => lines.get(name)?.[0]
    const uid = one('UID')?.value ?? ''
    const replaces = one('RECURRENCE-ID') && readTime(one('RECURRENCE-ID')!)
    if (replaces) moved.set(uid, [...(moved.get(uid) ?? []), replaces])
    if (one('STATUS')?.value.toUpperCase() === 'CANCELLED') continue
    const start = one('DTSTART') && readTime(one('DTSTART')!)
    if (!start) continue

    const allDay = start.value.length === 10
    const finish = one('DTEND') && readTime(one('DTEND')!)
    const lasts = readLength(one('DURATION')?.value ?? '')
    const whole = allDay
      ? Math.max(
          1,
          finish
            ? toNumber(finish.value.slice(0, 10)) - toNumber(start.value)
            : Math.round(lasts / 1440),
        )
      : Math.max(
          0,
          finish
            ? (momentOf(finish.zone ?? 'UTC', finish.value.padEnd(16, 'T00:00')) -
                momentOf(start.zone ?? 'UTC', start.value)) /
                60_000
            : lasts,
        )

    const length = Math.min(whole, MAX_LENGTH_DAYS * (allDay ? 1 : 1440))

    const repeats = one('RRULE')?.value
    const rule = repeats && !replaces ? readRule(repeats) : null
    if (rule) {
      const until = /UNTIL=(\d{8}(?:T\d{6}Z?)?)/i.exec(repeats!)?.[1]
      const limit = until && readTime({ params: {}, value: until })
      if (limit) rule.until = allDay ? limit.value.slice(0, 10) : inZone(limit, start.zone)
    }
    if (rule?.count !== undefined) {
      // Counting from the first one is slow, so it is done here and not each time it is shown.
      const last = endOf(rule, start.value.slice(0, 10), to)
      const ends = allDay ? last : `${last}T23:59`
      if (rule.until === undefined || ends < rule.until) rule.until = ends
      delete rule.count
    }
    const except = times(lines.get('EXDATE'), start.zone)
    const also = replaces ? [] : times(lines.get('RDATE'), start.zone)
    const place = readText(one('LOCATION'), MAX_TITLE)
    const note = readText(one('DESCRIPTION'), MAX_NOTE)
    events.push({
      uid: replaces ? '' : uid,
      event: {
        title: readText(one('SUMMARY'), MAX_TITLE) || 'No title',
        ...(place && { place }),
        ...(note && { note }),
        start: start.value,
        ...(start.zone && { zone: start.zone }),
        length,
        ...(rule && { rule }),
        ...(except.length > 0 && { except }),
        ...(also.length > 0 && { also }),
      },
    })
  }

  for (const { uid, event } of events) {
    const changes = uid ? moved.get(uid) : undefined
    if (!changes) continue
    event.except = [...(event.except ?? []), ...changes.map((change) => inZone(change, event.zone))]
  }
  const useful = events
    .map(({ event }) => event)
    .filter(({ start, length, rule, also }) => {
      if (rule || also) return true
      const days = start.length === 10 ? length : Math.ceil(length / 1440) + 1
      const last = toDate(toNumber(start.slice(0, 10)) + days)
      return start.slice(0, 10) <= to && last >= from
    })
  // Repeats first, then the soonest, so that a full calendar loses what is furthest away.
  const order = ({ rule, start }: FeedEvent) => (rule ? '' : start)
  return useful.sort((a, b) => order(a).localeCompare(order(b))).slice(0, MAX_EVENTS)
}
