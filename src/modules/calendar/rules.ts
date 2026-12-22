import { toDate, toNumber, WEEKDAYS, weekdayIndex } from '../../shared/dates.js'

/** The part of an iCalendar RRULE that chooses dates. */
export interface Rule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  count?: number
  /** The last start allowed, as a date or a clock time in the event's own zone. */
  until?: string
  /** Weekdays from 0 for Monday. `nth` is 2 for the second in the month or year, -1 for the last. */
  days?: { day: number; nth: number }[]
  monthDays?: number[]
  months?: number[]
  /** Which of the dates found in each period to keep. */
  positions?: number[]
  /** The day a week starts on. */
  weekStart: number
}

const MAX_INTERVAL = 1000
/** Enough for a daily event that began 40 years ago. */
const MAX_PERIODS = 15_000

const CODES = WEEKDAYS.map((day) => day.slice(0, 2).toUpperCase())
const numbers = (value: string | undefined) => value?.split(',').map(Number)

/** Null for a rule this cannot follow, such as one that repeats every hour. */
export function readRule(text: string): Rule | null {
  const parts = Object.fromEntries(
    text
      .toUpperCase()
      .split(';')
      .map((part) => part.split('=') as [string, string]),
  )
  const freq = parts.FREQ
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') return null
  if (['BYYEARDAY', 'BYWEEKNO', 'BYHOUR', 'BYMINUTE'].some((name) => parts[name]?.includes(','))) {
    return null
  }
  if (parts.BYYEARDAY || parts.BYWEEKNO) return null
  const days = parts.BYDAY?.split(',').map((code) => ({
    day: CODES.indexOf(code.slice(-2)),
    nth: Number(code.slice(0, -2) || 0),
  }))
  const rule: Rule = {
    freq,
    interval: Math.max(1, Number(parts.INTERVAL ?? 1)),
    weekStart: parts.WKST ? CODES.indexOf(parts.WKST) : 0,
    ...(parts.COUNT && { count: Number(parts.COUNT) }),
    ...(days && { days }),
    ...(parts.BYMONTHDAY && { monthDays: numbers(parts.BYMONTHDAY)! }),
    ...(parts.BYMONTH && { months: numbers(parts.BYMONTH)! }),
    ...(parts.BYSETPOS && { positions: numbers(parts.BYSETPOS)! }),
  }
  const all = [
    rule.interval,
    rule.count ?? 0,
    ...(rule.monthDays ?? []),
    ...(rule.months ?? []),
    ...(rule.positions ?? []),
    ...(days ?? []).map(({ nth }) => nth),
  ]
  const valid =
    all.every(Number.isInteger) &&
    rule.interval <= MAX_INTERVAL &&
    (days ?? []).every(({ day }) => day >= 0)
  return valid && rule.weekStart >= 0 ? rule : null
}

const firstOf = (year: number, month: number) => Date.UTC(year, month, 1) / 86_400_000
const inOrder = (a: number, b: number) => a - b

/** The days from `first` up to `next` that fall on the weekdays, counting from either end. */
function weekdaysIn(first: number, next: number, days: NonNullable<Rule['days']>): number[] {
  return days.flatMap(({ day, nth }) => {
    const all: number[] = []
    for (let at = first + ((day - weekdayIndex(first) + 7) % 7); at < next; at += 7) all.push(at)
    if (nth === 0) return all
    return all.at(nth > 0 ? nth - 1 : nth) ?? []
  })
}

function daysOfMonth(rule: Rule, year: number, month: number, usual: number): number[] {
  const first = firstOf(year, month)
  const next = firstOf(year, month + 1)
  const { days, monthDays } = rule
  const numbered = (monthDays ?? (days ? null : [usual]))
    ?.map((day) => (day > 0 ? first + day - 1 : next + day))
    .filter((day) => day >= first && day < next)
  if (!days) return numbered!
  const named = weekdaysIn(first, next, days)
  return numbered ? named.filter((day) => numbered.includes(day)) : named
}

function choose(rule: Rule, days: number[]): number[] {
  const sorted = [...new Set(days)].sort(inOrder)
  if (!rule.positions) return sorted
  return rule.positions
    .flatMap((position) => sorted.at(position > 0 ? position - 1 : position) ?? [])
    .sort(inOrder)
}

/** The dates a rule gives between two others, counting from the first one. */
export function* datesOf(
  rule: Rule,
  start: string,
  from: string,
  to: string,
): Generator<string, void> {
  const first = toNumber(start)
  const low = Math.max(toNumber(from), first)
  const high = toNumber(to)
  const { interval, months, count = Infinity } = rule
  const begun = new Date(first * 86_400_000)
  const year = begun.getUTCFullYear()
  const month = begun.getUTCMonth()
  const usual = begun.getUTCDate()
  const allowed = (day: number) =>
    !months || months.includes(new Date(day * 86_400_000).getUTCMonth() + 1)
  const weekOf = (day: number) => day - ((weekdayIndex(day) - rule.weekStart + 7) % 7)
  const target = new Date(low * 86_400_000)

  /** Where each period begins, how far to skip, and the days it holds. */
  const kinds = {
    DAILY: {
      skip: low - first,
      begins: (step: number) => first + step,
      days: (step: number) =>
        [first + step].filter(
          (day) =>
            allowed(day) &&
            (!rule.days || rule.days.some((one) => one.day === weekdayIndex(day))) &&
            (!rule.monthDays || daysOfMonthOnly(rule.monthDays, day)),
        ),
    },
    WEEKLY: {
      skip: Math.floor((weekOf(low) - weekOf(first)) / 7),
      begins: (step: number) => weekOf(first) + step * 7,
      days: (step: number) => {
        const begins = weekOf(first) + step * 7
        const days = rule.days ?? [{ day: weekdayIndex(first), nth: 0 }]
        return days.map(({ day }) => begins + ((day - rule.weekStart + 7) % 7)).filter(allowed)
      },
    },
    MONTHLY: {
      skip: (target.getUTCFullYear() - year) * 12 + target.getUTCMonth() - month,
      begins: (step: number) => firstOf(year, month + step),
      days: (step: number) => {
        const at = new Date(Date.UTC(year, month + step, 1))
        if (months && !months.includes(at.getUTCMonth() + 1)) return []
        return daysOfMonth(rule, at.getUTCFullYear(), at.getUTCMonth(), usual)
      },
    },
    YEARLY: {
      skip: target.getUTCFullYear() - year,
      begins: (step: number) => firstOf(year + step, 0),
      days: (step: number) => {
        const at = year + step
        if (rule.days && !months && !rule.monthDays) {
          return weekdaysIn(firstOf(at, 0), firstOf(at + 1, 0), rule.days)
        }
        const chosen =
          months ?? (rule.monthDays ? Array.from({ length: 12 }, (_, i) => i + 1) : [month + 1])
        return chosen.flatMap((one) => daysOfMonth(rule, at, one - 1, usual))
      },
    },
  }
  const { skip, begins, days } = kinds[rule.freq]
  // A rule with a count has to be followed from its start.
  const begin = count === Infinity ? Math.max(0, Math.floor(skip / interval)) : 0

  let found = 0
  for (let index = begin; index < begin + MAX_PERIODS; index++) {
    const step = index * interval
    if (begins(step) > high) return
    for (const day of choose(rule, days(step))) {
      if (day < first) continue
      if (day > high || ++found > count) return
      if (day >= low) yield toDate(day)
    }
  }
}

/** The last date of a rule with a count, or `to` if it goes on past that. */
export function endOf(rule: Rule, start: string, to: string): string {
  let last = start
  let left = rule.count ?? Infinity
  for (const date of datesOf(rule, start, start, to)) {
    last = date
    if (--left <= 0) return last
  }
  return to
}

function daysOfMonthOnly(monthDays: number[], day: number): boolean {
  const date = new Date(day * 86_400_000)
  const length =
    firstOf(date.getUTCFullYear(), date.getUTCMonth() + 1) -
    firstOf(date.getUTCFullYear(), date.getUTCMonth())
  const at = date.getUTCDate()
  return monthDays.some((one) => (one > 0 ? one : length + one + 1) === at)
}
