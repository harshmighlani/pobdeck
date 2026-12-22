/** Calendar dates are strings such as 2026-12-22, so they never shift with a time zone. */
export type Unit = 'day' | 'week' | 'month' | 'year'
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

export interface Repeat {
  every: number
  unit: Unit
  /** Only for weeks. Empty means the same weekday as `from`. */
  weekdays: Weekday[]
  /** The first due date. Later ones count from here, so the 31st does not drift to the 28th. */
  from: string
}

const DAY_MS = 86_400_000

/** Days since 1 January 1970, for counting. */
export const toNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS
export const toDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10)

export const addDays = (date: string, days: number) => toDate(toNumber(date) + days)
export const daysBetween = (from: string, to: string) => toNumber(to) - toNumber(from)

/** 0 for Monday. 1 January 1970, day 0, was a Thursday. */
export const weekdayIndex = (day: number) => (((day + 3) % 7) + 7) % 7
export const weekdayOf = (date: string): Weekday => WEEKDAYS[weekdayIndex(toNumber(date))]!

/** The Monday on or before a date. */
export const startOfWeek = (date: string) => addDays(date, -weekdayIndex(toNumber(date)))

function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10)
}

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: name })
    return true
  } catch {
    return false
  }
}

/** The date it is for someone whose day starts at `dayStart` o'clock. */
export function todayIn(
  { timeZone, dayStart }: { timeZone: string; dayStart: number },
  now: Date,
): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  )
  const date = `${parts.year}-${parts.month}-${parts.day}`
  return Number(parts.hour) < dayStart ? addDays(date, -1) : date
}

/** The first date in the series that is later than `after`. */
export function nextDate({ every, unit, weekdays, from }: Repeat, after: string): string {
  if (unit === 'day') {
    const passed = Math.max(0, Math.floor(daysBetween(from, after) / every))
    return addDays(from, (passed + 1) * every)
  }
  if (unit === 'week') {
    const start = toNumber(from)
    const monday = start - weekdayIndex(start)
    const chosen = weekdays.length ? weekdays : [weekdayOf(from)]
    for (let day = Math.max(start, toNumber(after)) + 1; ; day++) {
      const week = Math.floor((day - monday) / 7)
      if (week % every === 0 && chosen.includes(WEEKDAYS[weekdayIndex(day)]!)) return toDate(day)
    }
  }
  const step = unit === 'year' ? every * 12 : every
  for (let months = step; ; months += step) {
    const date = addMonths(from, months)
    if (date > after) return date
  }
}
