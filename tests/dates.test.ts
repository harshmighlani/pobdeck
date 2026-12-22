import { describe, expect, it } from 'vitest'
import { isTimeZone, nextDate, todayIn, type Repeat } from '../src/shared/dates.js'

const today = (timeZone: string, dayStart: number, now: string) =>
  todayIn({ timeZone, dayStart }, new Date(now))

describe('today', () => {
  it('follows the time zone, including summer time', () => {
    expect(today('Europe/London', 0, '2026-12-22T23:30:00Z')).toBe('2026-12-22')
    expect(today('Europe/London', 0, '2026-06-22T23:30:00Z')).toBe('2026-06-23')
    expect(today('America/New_York', 0, '2026-12-22T02:00:00Z')).toBe('2026-12-21')
    expect(today('Asia/Tokyo', 0, '2026-12-31T16:00:00Z')).toBe('2027-01-01')
  })

  it('starts at the chosen hour', () => {
    expect(today('Europe/London', 4, '2027-01-01T03:59:00Z')).toBe('2026-12-31')
    expect(today('Europe/London', 4, '2027-01-01T04:00:00Z')).toBe('2027-01-01')
    expect(today('Europe/London', 0, '2027-01-01T00:00:00Z')).toBe('2027-01-01')
  })

  it('knows which time zones exist', () => {
    expect(isTimeZone('Europe/London')).toBe(true)
    expect(isTimeZone('Europe/Nowhere')).toBe(false)
  })
})

describe('the next date', () => {
  const next = (repeat: Partial<Repeat>, after: string) =>
    nextDate({ every: 1, unit: 'day', weekdays: [], from: '2026-12-22', ...repeat }, after)

  it('counts days', () => {
    expect(next({}, '2026-12-22')).toBe('2026-12-23')
    expect(next({ every: 3 }, '2026-12-22')).toBe('2026-12-25')
    expect(next({ every: 3 }, '2026-12-25')).toBe('2026-12-28')
    expect(next({ every: 3 }, '2026-12-26')).toBe('2026-12-28')
  })

  it('counts weeks from Monday and uses the chosen days', () => {
    // 22 December 2026 is a Tuesday.
    expect(next({ unit: 'week' }, '2026-12-22')).toBe('2026-12-29')
    expect(next({ unit: 'week', every: 2 }, '2026-12-22')).toBe('2027-01-05')
    const days = { unit: 'week', weekdays: ['mon', 'fri'] } as const
    expect(next({ ...days, weekdays: [...days.weekdays] }, '2026-12-22')).toBe('2026-12-25')
    expect(next({ ...days, weekdays: [...days.weekdays], every: 2 }, '2026-12-25')).toBe(
      '2027-01-04',
    )
  })

  it('keeps the day of the month where the month has one', () => {
    const month = { unit: 'month', from: '2027-01-31' } as const
    expect(next(month, '2027-01-31')).toBe('2027-02-28')
    expect(next(month, '2027-02-28')).toBe('2027-03-31')
    expect(next({ unit: 'year', from: '2028-02-29' }, '2028-02-29')).toBe('2029-02-28')
    expect(next({ unit: 'year', from: '2028-02-29' }, '2031-03-01')).toBe('2032-02-29')
  })
})
