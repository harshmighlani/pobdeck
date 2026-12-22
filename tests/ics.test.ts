import ICAL from 'ical.js'
import { describe, expect, it } from 'vitest'
import { readCalendar } from '../src/modules/calendar/ics.js'
import { inOrder, whenFeed, whenOwn, type OwnEvent } from '../src/modules/calendar/occurrences.js'
import { datesOf, readRule } from '../src/modules/calendar/rules.js'
import { clockAt, momentOf, zoneNamed } from '../src/modules/calendar/zones.js'

const file = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n')
const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']
const LONDON = 'Europe/London'

/** Each time the events in a file happen, as short text. */
function when(text: string, from: string, to: string, zone = LONDON) {
  return readCalendar(text, from, to)
    .flatMap((one) => whenFeed(one, from, to, zone))
    .sort(inOrder)
    .map(({ title, date, time, endDate, endTime }) =>
      [title, date, time, endDate === date ? '' : endDate, endTime].filter(Boolean).join(' '),
    )
}

describe('repeat rules', () => {
  // A small repeatable source of random numbers.
  let seed = 7
  const random = (below: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((seed / 2_147_483_648) * below)
  }
  const pick = <T>(list: readonly T[]) => list[random(list.length)]!
  const CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

  function randomRule() {
    const freq = pick(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const)
    const parts = [`FREQ=${freq}`]
    if (random(2)) parts.push(`INTERVAL=${1 + random(4)}`)
    const kind = random(4)
    if (freq === 'WEEKLY' && kind) {
      const days = CODES.filter(() => random(3) === 0)
      if (days.length > 0) parts.push(`BYDAY=${days}`)
      if (random(3) === 0) parts.push(`WKST=${pick(['SU', 'MO'])}`)
    }
    if (freq === 'MONTHLY' && kind === 1)
      parts.push(`BYDAY=${pick([1, 2, 3, 4, -1])}${pick(CODES)}`)
    if (freq === 'MONTHLY' && kind === 2) parts.push(`BYMONTHDAY=${pick([1, 15, 28, 31, -1])}`)
    if (freq === 'MONTHLY' && kind === 3) {
      parts.push(`BYDAY=MO,TU,WE,TH,FR`, `BYSETPOS=${pick([1, -1])}`)
    }
    if (freq === 'YEARLY' && kind === 1) {
      parts.push(`BYMONTH=${1 + random(12)}`, `BYDAY=${pick([1, 2, -1])}${pick(CODES)}`)
    }
    if (random(4) === 0) parts.push(`COUNT=${1 + random(30)}`)
    return parts.join(';')
  }

  it('agree with another library on 600 random ones', () => {
    const different: string[] = []
    for (let round = 0; round < 600; round++) {
      const text = randomRule()
      const guess = new Date(Date.UTC(2020 + random(6), random(12), 1 + random(28)))
      const rule = readRule(text)!
      // Libraries differ on a first date that its own rule would not give, so begin on one that is.
      const start = datesOf(
        { ...rule, count: Infinity },
        guess.toISOString().slice(0, 10),
        '1970-01-01',
        '2035-01-01',
      ).next().value
      if (!start) continue
      const iterator = ICAL.Recur.fromString(text).iterator(ICAL.Time.fromDateString(start))
      const expected: string[] = []
      for (let next = iterator.next(); next; next = iterator.next()) {
        const date = next.toString().slice(0, 10)
        if (date > '2028-12-31') break
        if (date >= '2025-06-01') expected.push(date)
      }
      const actual = [...datesOf(rule, start, '2025-06-01', '2028-12-31')]
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        different.push(`${text} from ${start}: ${actual.slice(0, 4)} not ${expected.slice(0, 4)}`)
      }
    }
    expect(different).toEqual([])
  })

  it('leave out months without the day', () => {
    const rule = readRule('FREQ=MONTHLY')!
    expect([...datesOf(rule, '2026-01-31', '2026-01-01', '2026-06-01')]).toEqual([
      '2026-01-31',
      '2026-03-31',
      '2026-05-31',
    ])
  })

  it('are refused if they are not about days', () => {
    for (const text of [
      'FREQ=HOURLY',
      'FREQ=YEARLY;BYWEEKNO=3',
      'nonsense',
      'FREQ=DAILY;COUNT=x',
    ]) {
      expect(readRule(text)).toBeNull()
    }
  })
})

describe('time zones', () => {
  it('handle both clock changes', () => {
    const utc = (clock: string) => new Date(momentOf(LONDON, clock)).toISOString().slice(11, 16)
    expect(utc('2026-01-10T09:00')).toBe('09:00')
    expect(utc('2026-07-10T09:00')).toBe('08:00')
    // 01:30 did not happen on 29 March, and happened twice on 25 October.
    expect(utc('2026-03-29T01:30')).toBe('01:30')
    expect(utc('2026-10-25T01:30')).toBe('00:30')
    expect(clockAt('America/New_York', momentOf('Asia/Tokyo', '2026-07-01T09:00'))).toBe(
      '2026-06-30T20:00',
    )
  })

  it('are found by the names calendars use', () => {
    expect(zoneNamed('GMT Standard Time')).toBe(LONDON)
    expect(zoneNamed('/example.org/20260101_1/Europe/Paris')).toBe('Europe/Paris')
    expect(zoneNamed('Customized Time Zone')).toBeNull()
  })
})

describe('calendar files', () => {
  it('show timed, all-day and long events on the owner’s clock', () => {
    const text = file(
      ...event('UID:1', 'SUMMARY:Call', 'DTSTART:20260710T080000Z', 'DTEND:20260710T083000Z'),
      ...event(
        'UID:2',
        'SUMMARY:Holiday',
        'DTSTART;VALUE=DATE:20260708',
        'DTEND;VALUE=DATE:20260711',
      ),
      ...event('UID:3', 'SUMMARY:Bank holiday', 'DTSTART;VALUE=DATE:20260709'),
      ...event(
        'UID:4',
        'SUMMARY:Party',
        'DTSTART;TZID=Europe/London:20260709T200000',
        'DURATION:PT4H',
      ),
      ...event(
        'UID:5',
        'SUMMARY:Flight',
        'DTSTART;TZID=Asia/Tokyo:20260710T090000',
        'DTEND;TZID=Europe/London:20260710T150000',
      ),
    )
    expect(when(text, '2026-07-01', '2026-07-31')).toEqual([
      'Holiday 2026-07-08 2026-07-10',
      'Bank holiday 2026-07-09',
      'Party 2026-07-09 20:00 00:00',
      'Flight 2026-07-10 01:00 15:00',
      'Call 2026-07-10 09:00 09:30',
    ])
    // Something that is still going on counts as happening.
    expect(when(text, '2026-07-10', '2026-07-10')).toHaveLength(3)
  })

  it('keep a weekly meeting at the same time when the clocks change', () => {
    const text = file(
      ...event(
        'UID:1',
        'SUMMARY:Stand-up',
        'DTSTART;TZID=Europe/London:20260112T093000',
        'DTEND;TZID=Europe/London:20260112T094500',
        'RRULE:FREQ=WEEKLY;UNTIL=20260406T083000Z',
      ),
      ...event(
        'UID:2',
        'SUMMARY:New York',
        'DTSTART;TZID=America/New_York:20260119T090000',
        'RRULE:FREQ=WEEKLY',
      ),
    )
    expect(when(text, '2026-03-22', '2026-04-14')).toEqual(
      [
        // The United States changes three weeks before.
        'New York 2026-03-23 13:00',
        'Stand-up 2026-03-23 09:30 09:45',
        'Stand-up 2026-03-30 09:30 09:45',
        'New York 2026-03-30 14:00',
        'Stand-up 2026-04-06 09:30 09:45',
        'New York 2026-04-06 14:00',
        'New York 2026-04-13 14:00',
      ].sort((a, b) => a.match(/2026.*/)![0].localeCompare(b.match(/2026.*/)![0])),
    )
  })

  it('follow cancelled, moved and extra dates of a repeat', () => {
    const text = file(
      ...event(
        'UID:1',
        'SUMMARY:Gym',
        'DTSTART;TZID=Europe/London:20260601T180000',
        'DURATION:PT1H',
        'RRULE:FREQ=DAILY;COUNT=7',
        'EXDATE;TZID=Europe/London:20260602T180000,20260603T180000',
        'EXDATE:20260604T170000Z',
        'RDATE;TZID=Europe/London:20260620T100000',
      ),
      ...event(
        'UID:1',
        'SUMMARY:Gym later',
        'RECURRENCE-ID;TZID=Europe/London:20260605T180000',
        'DTSTART;TZID=Europe/London:20260605T200000',
        'DURATION:PT1H',
      ),
      ...event(
        'UID:1',
        'SUMMARY:Gym',
        'STATUS:CANCELLED',
        'RECURRENCE-ID:20260606T170000Z',
        'DTSTART;TZID=Europe/London:20260606T180000',
      ),
      // Moved out of the days being read, so it is not in either place.
      ...event(
        'UID:1',
        'SUMMARY:Gym',
        'RECURRENCE-ID;TZID=Europe/London:20260607T180000',
        'DTSTART;TZID=Europe/London:20290101T180000',
      ),
    )
    expect(when(text, '2026-06-01', '2026-06-30')).toEqual([
      'Gym 2026-06-01 18:00 19:00',
      'Gym later 2026-06-05 20:00 21:00',
      'Gym 2026-06-20 10:00 11:00',
    ])
  })

  it('work out a zone that Outlook made up from its offsets', () => {
    const zone = (name: string, standard: string, summer: string, month: number) => [
      'BEGIN:VTIMEZONE',
      `TZID:${name}`,
      'BEGIN:STANDARD',
      'DTSTART:16010101T020000',
      `TZOFFSETFROM:${summer}`,
      `TZOFFSETTO:${standard}`,
      'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10',
      'END:STANDARD',
      'BEGIN:DAYLIGHT',
      'DTSTART:16010101T010000',
      `TZOFFSETFROM:${standard}`,
      `TZOFFSETTO:${summer}`,
      `RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=${month}`,
      'END:DAYLIGHT',
      'END:VTIMEZONE',
    ]
    const text = file(
      ...zone('Customized Time Zone', '+0100', '+0200', 3),
      ...event('UID:1', 'SUMMARY:Berlin', 'DTSTART;TZID=Customized Time Zone:20260710T100000'),
      ...event('UID:2', 'SUMMARY:Winter', 'DTSTART;TZID=Customized Time Zone:20260110T100000'),
    )
    expect(when(text, '2026-01-01', '2026-12-31')).toEqual([
      'Winter 2026-01-10 09:00',
      'Berlin 2026-07-10 09:00',
    ])
  })

  it('read folded lines, escapes, quoted parts and reminders', () => {
    const [found] = readCalendar(
      file(
        ...event(
          'UID:1',
          'DTSTART;X-NOTE="a:b;c";VALUE=DATE:20260710',
          'SUMMARY;LANGUAGE=en:Lunch\\, then',
          '  a walk\\; maybe',
          'LOCATION:The Fox\\nHigh Street',
          'DESCRIPTION:Mine',
          'BEGIN:VALARM',
          'DESCRIPTION:Reminder',
          'TRIGGER:-PT15M',
          'END:VALARM',
        ),
      ),
      '2026-07-01',
      '2026-07-31',
    )
    expect(found).toEqual({
      title: 'Lunch, then a walk; maybe',
      place: 'The Fox\nHigh Street',
      note: 'Mine',
      start: '2026-07-10',
      length: 1,
    })
  })

  it('pass over the past, and refuse anything else', () => {
    const text = file(
      ...event('UID:1', 'SUMMARY:Old', 'DTSTART:20200101T090000Z', 'DTEND:20200101T100000Z'),
      ...event(
        'UID:2',
        'SUMMARY:Ended',
        'DTSTART:20200101T090000Z',
        'RRULE:FREQ=DAILY;UNTIL=20200301T000000Z',
      ),
      ...event('UID:3', 'SUMMARY:Broken', 'DTSTART:soon'),
    )
    expect(readCalendar(text, '2026-01-01', '2026-12-31')).toEqual([])
    expect(() => readCalendar('<html>Sign in</html>', '2026-01-01', '2026-12-31')).toThrow(
      /calendar file/,
    )
  })

  it('read a large one quickly', () => {
    const old = Array.from({ length: 10_000 }, (_, index) =>
      event(
        `UID:${index}`,
        'SUMMARY:Meeting',
        'DTSTART:20200101T090000Z',
        'DTEND:20200101T100000Z',
        `DESCRIPTION:${'x'.repeat(200)}`,
      ),
    ).flat()
    const started = performance.now()
    readCalendar(file(...old), '2026-01-01', '2026-12-31')
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

describe('the owner’s events', () => {
  const own = (changes: Partial<OwnEvent>): OwnEvent => ({
    title: 'x',
    date: '2026-01-31',
    endDate: '2026-01-31',
    time: '',
    endTime: '',
    place: '',
    note: '',
    colour: 'blue',
    repeat: null,
    skip: [],
    ...changes,
  })
  const dates = (changes: Partial<OwnEvent>, from: string, to: string) =>
    whenOwn(own(changes), from, to).map(({ date }) => date)

  it('repeat until a date, without the ones skipped', () => {
    const monthly = { every: 1, unit: 'month' as const, weekdays: [], until: '2026-05-31' }
    expect(dates({ repeat: monthly, skip: ['2026-03-31'] }, '2026-02-01', '2026-12-31')).toEqual([
      '2026-02-28',
      '2026-04-30',
      '2026-05-31',
    ])
    const weekly = { every: 2, unit: 'week' as const, weekdays: ['mon' as const], until: null }
    // The first day is a Saturday, so it is not one of them.
    expect(dates({ repeat: weekly }, '2026-01-01', '2026-02-28')).toEqual([
      '2026-02-09',
      '2026-02-23',
    ])
  })

  it('count while they are going on', () => {
    expect(dates({ endDate: '2026-02-03' }, '2026-02-02', '2026-02-02')).toEqual(['2026-01-31'])
    const yearly = { every: 1, unit: 'year' as const, weekdays: [], until: null }
    expect(dates({ endDate: '2026-02-03', repeat: yearly }, '2028-02-02', '2028-02-02')).toEqual([
      '2028-01-31',
    ])
  })
})
