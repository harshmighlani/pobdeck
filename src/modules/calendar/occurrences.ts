import { LABEL_COLOURS, type LabelColour } from '../../shared/colours.js'
import { addDays, nextDate, weekdayOf, type Repeat } from '../../shared/dates.js'
import type { FeedEvent } from './ics.js'
import { datesOf } from './rules.js'
import { clockAt, momentOf } from './zones.js'

/** One time that an event happens, on the owner's clock. */
export interface Occurrence {
  title: string
  date: string
  /** The last day it touches. */
  endDate: string
  /** 24-hour, or empty for all day. */
  time: string
  endTime: string
  place: string
  note: string
  repeats: boolean
}

export interface OwnEvent {
  title: string
  date: string
  endDate: string
  time: string
  endTime: string
  place: string
  note: string
  colour: LabelColour
  repeat: (Omit<Repeat, 'from'> & { until: string | null }) | null
  /** Dates of a repeat to leave out. */
  skip: string[]
}
export { LABEL_COLOURS }

const MAX_EACH = 400

/** When one of the owner's events happens between two dates. */
export function whenOwn(event: OwnEvent, from: string, to: string): Occurrence[] {
  const { title, date, endDate, time, endTime, place, note, repeat, skip } = event
  const days = Math.round((Date.parse(endDate) - Date.parse(date)) / 86_400_000)
  const at = (start: string): Occurrence => ({
    title,
    date: start,
    endDate: addDays(start, days),
    time,
    endTime,
    place,
    note,
    repeats: repeat !== null,
  })
  if (!repeat) return date <= to && endDate >= from ? [at(date)] : []

  const series: Repeat = { ...repeat, from: date }
  const last = repeat.until !== null && repeat.until < to ? repeat.until : to
  const found: Occurrence[] = []
  const usual =
    repeat.unit !== 'week' ||
    repeat.weekdays.length === 0 ||
    repeat.weekdays.includes(weekdayOf(date))
  // An event that began before the first day can still be going on.
  const early = addDays(from, -days)
  let next =
    date >= early && usual ? date : nextDate(series, early > date ? addDays(early, -1) : date)
  while (next <= last && found.length < MAX_EACH) {
    if (!skip.includes(next)) found.push(at(next))
    next = nextDate(series, next)
  }
  return found
}

/** When an event from a feed happens between two dates on the owner's clock. */
export function whenFeed(event: FeedEvent, from: string, to: string, zone: string): Occurrence[] {
  const { title, place = '', note = '', start, length, rule, except = [], also = [] } = event
  const allDay = start.length === 10
  const clock = allDay ? '' : start.slice(10)
  const days = allDay ? length - 1 : Math.ceil(length / 1440)
  // A day more on each side, because the date can differ between zones.
  const early = addDays(from, -days - 1)
  const late = addDays(to, 1)

  if (!rule && also.length === 0) {
    const date = start.slice(0, 10)
    if (date > late || date < early) return []
  }
  const starts = new Set(also)
  if (rule) {
    let found = 0
    for (const date of datesOf(rule, start.slice(0, 10), early, late)) {
      const one = date + clock
      if (rule.until !== undefined && one > rule.until) break
      starts.add(one)
      if (++found >= MAX_EACH) break
    }
  } else starts.add(start)

  return [...starts].flatMap((one) => {
    if (except.includes(one)) return []
    let when: Pick<Occurrence, 'date' | 'endDate' | 'time' | 'endTime'>
    if (allDay) {
      when = { date: one, endDate: addDays(one, length - 1), time: '', endTime: '' }
    } else {
      const moment = momentOf(event.zone ?? zone, one)
      const begins = clockAt(zone, moment)
      const ends = clockAt(zone, moment + length * 60_000)
      // One that ends at midnight does not touch the next day.
      const last = length > 0 ? clockAt(zone, moment + length * 60_000 - 1) : begins
      when = {
        date: begins.slice(0, 10),
        endDate: last.slice(0, 10),
        time: begins.slice(11),
        endTime: length > 0 ? ends.slice(11) : '',
      }
    }
    if (when.date > to || when.endDate < from) return []
    return { title, place, note, repeats: rule !== undefined, ...when }
  })
}

/** By day, with all-day events first. */
export const inOrder = (a: Occurrence, b: Occurrence) =>
  a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title)
