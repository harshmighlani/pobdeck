import { addDays, daysBetween, startOfWeek, weekdayOf, type Weekday } from '../../shared/dates.js'

export interface Schedule {
  every: 'day' | 'week'
  /** Only for daily habits. Empty means every day. */
  weekdays: Weekday[]
  /** How many times each day or week. */
  target: number
  /** Since `since`, it is checked now and then instead of each day or week. */
  established?: { since: string } | null
}
/** How many times a habit was done, by date. */
export type Counts = ReadonlyMap<string, number>

export const isScheduled = ({ every, weekdays }: Schedule, date: string) =>
  every === 'week' || weekdays.length === 0 || weekdays.includes(weekdayOf(date))

/** The first day of the day or week that a date is in. */
const periodOf = ({ every }: Schedule, date: string) =>
  every === 'week' ? startOfWeek(date) : date

const previous = ({ every }: Schedule, period: string) =>
  addDays(period, every === 'week' ? -7 : -1)

/** How many times it was done in the day or week that a date is in. */
export function countIn(schedule: Schedule, counts: Counts, date: string): number {
  if (schedule.every === 'day') return counts.get(date) ?? 0
  const monday = startOfWeek(date)
  return Array.from({ length: 7 }, (_, day) => counts.get(addDays(monday, day)) ?? 0).reduce(
    (total, count) => total + count,
    0,
  )
}

/**
 * Counts the days or weeks in a row that met the target. The current one only counts once it is
 * done, and does not break a streak before it is over. Days that are not scheduled are passed over.
 *
 * From the day a habit is established, days with nothing recorded are passed over too.
 *
 * `counts` starts at `from`, a Monday. `reachesStart` means the current streak may be longer.
 * `first` and `last` are the days or weeks at each end of the current streak.
 */
export function streaks(schedule: Schedule, counts: Counts, today: string, from: string) {
  const now = periodOf(schedule, today)
  let current: number | null = null
  let best = 0
  let run = 0
  let first: string | null = null
  let last: string | null = null
  const since = schedule.established ? periodOf(schedule, schedule.established.since) : null
  for (let period = now; period >= from; period = previous(schedule, period)) {
    if (!isScheduled(schedule, period)) continue
    if (countIn(schedule, counts, period) >= schedule.target) {
      run++
      best = Math.max(best, run)
      if (current === null) {
        first = period
        last ??= period
      }
    } else if (period !== now && (since === null || period < since)) {
      current ??= run
      run = 0
    }
  }
  const reachesStart = current === null && (run > 0 || (since !== null && since <= from))
  return { current: current ?? run, best, first, last, reachesStart }
}

/**
 * How many calendar days the current streak has lasted, up to the last day or week that was done.
 * Days before `notBefore` do not count.
 */
export function daysKept(
  schedule: Schedule,
  counts: Counts,
  today: string,
  from: string,
  notBefore: string | null,
): number {
  const { first, last } = streaks({ ...schedule, established: null }, counts, today, from)
  if (first === null || last === null) return 0
  const start = notBefore !== null && notBefore > first ? notBefore : first
  const end = schedule.every === 'week' ? addDays(last, 6) : last
  return Math.max(0, daysBetween(start, end < today ? end : today) + 1)
}
