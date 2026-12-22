import { describe, expect, it } from 'vitest'
import { countIn, daysKept, streaks, type Schedule } from '../src/modules/habits/streaks.js'
import { addDays, startOfWeek } from '../src/shared/dates.js'
import { ok, refused, testEnv } from './helpers.js'

// A Tuesday.
const TODAY = '2026-12-22'
const FROM = '2026-01-05'
const daily: Schedule = { every: 'day', weekdays: [], target: 1 }
const counts = (...dates: (string | [string, number])[]) =>
  new Map(dates.map((date) => (typeof date === 'string' ? [date, 1] : date)))
const daysAgo = (...days: number[]) => counts(...days.map((day) => addDays(TODAY, -day)))
const measure = (schedule: Partial<Schedule>, done: Map<string, number>) => {
  const { current, best } = streaks({ ...daily, ...schedule }, done, TODAY, FROM)
  return [current, best]
}

describe('streaks', () => {
  it('count days in a row, and wait for today', () => {
    expect(measure({}, daysAgo())).toEqual([0, 0])
    expect(measure({}, daysAgo(0))).toEqual([1, 1])
    expect(measure({}, daysAgo(1, 2, 3))).toEqual([3, 3])
    expect(measure({}, daysAgo(0, 1, 2))).toEqual([3, 3])
    expect(measure({}, daysAgo(2, 3, 4))).toEqual([0, 3])
    expect(measure({}, daysAgo(0, 1, 3, 4, 5))).toEqual([2, 3])
  })

  it('pass over days that are not scheduled', () => {
    // Monday 21, Friday 18, Monday 14, then nothing on Friday 11.
    const weekdays: Schedule['weekdays'] = ['mon', 'fri']
    expect(measure({ weekdays }, daysAgo(1, 4, 8, 15))).toEqual([3, 3])
    expect(measure({ weekdays }, daysAgo(0, 4, 8))).toEqual([0, 2])
  })

  it('need the whole target', () => {
    const cups = counts([TODAY, 7], ['2026-12-21', 8], ['2026-12-20', 9], ['2026-12-19', 7])
    expect(measure({ target: 8 }, cups)).toEqual([2, 2])
  })

  it('count weeks from Monday, and wait for this one', () => {
    const week = { every: 'week', target: 3 } as const
    const last = ['2026-12-14', '2026-12-16', '2026-12-20']
    const before: [string, number] = ['2026-12-09', 3]
    expect(measure(week, counts(...last, before))).toEqual([2, 2])
    expect(measure(week, counts(...last, before, ['2026-12-21', 3]))).toEqual([3, 3])
    expect(measure(week, counts(before))).toEqual([0, 1])
    expect(countIn({ ...daily, ...week }, counts(...last), TODAY)).toBe(0)
  })

  it('say when they reach the start of what was read', () => {
    const all = counts('2026-12-21', '2026-12-22')
    expect(streaks(daily, all, TODAY, '2026-12-21').reachesStart).toBe(true)
    expect(streaks(daily, all, TODAY, '2026-12-14').reachesStart).toBe(false)
  })
})

interface Habit {
  id: string
  version: number
  name: string
  weekdays: string[]
  dueToday: boolean
  today: number
  progress: number
  done: boolean
  streak: number
  bestStreak: number
  checkIns: { date: string; count: number }[]
}
const list = (input: object = {}) => ok<{ today: string; habits: Habit[] }>('habits_list', input)
const add = async (name: string, more: object = {}) =>
  (await ok<{ habit: Habit }>('habits_add', { name, ...more })).habit
const checkIn = (...checkIns: object[]) =>
  ok<{ habits: Habit[]; activityId: string }>('habits_check_in', { checkIns })
const only = async (input: object = {}) => (await list(input)).habits[0]!

describe('habits', () => {
  it('are added, edited, moved and undone', async () => {
    const read = await add('Read')
    await add('Run', { every: 'week', target: 3, weekdays: ['mon'] })
    const names = async () => (await list()).habits.map(({ name }) => name)
    expect((await list()).habits).toMatchObject([
      { name: 'Read', every: 'day', target: 1, streak: 0, done: false, dueToday: true },
      { name: 'Run', every: 'week', target: 3, weekdays: [] },
    ])
    const change = { id: read.id, version: 1, name: 'Read a book', position: 1 }
    const { activityId } = await ok<{ activityId: string }>('habits_update', change)
    expect(await names()).toEqual(['Run', 'Read a book'])
    await ok('undo', { activityId })
    expect(await names()).toEqual(['Read', 'Run'])
    await refused('habits_update', { id: read.id, version: 1, name: 'x' }, 409, /version 3/)
    await refused('habits_update', { id: read.id, version: 3, name: 'Read' }, 409, /already/)
  })

  it('are only due on their days', async () => {
    const { today } = await list()
    const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
    const day = names[new Date(`${today}T00:00:00Z`).getUTCDay()]!
    await add('Today', { weekdays: [day] })
    await add('Other days', { weekdays: names.filter((name) => name !== day) })
    expect((await list()).habits.map(({ dueToday }) => dueToday)).toEqual([true, false])
    const overview = await ok<{ modules: { habits: { dueToday: Habit[] } } }>('deck_overview', {})
    expect(overview.modules.habits.dueToday.map(({ name }) => name)).toEqual(['Today'])
  })

  it('keep their check-ins when deleted and restored', async () => {
    const { id } = await add('Read')
    await checkIn({ habit: id })
    await ok('habits_delete', { id, version: 1 })
    expect((await list()).habits).toEqual([])
    await refused('habits_check_in', { checkIns: [{ habit: id }] }, 409, /trash/)
    await ok('trash_restore', { type: 'habit', id })
    expect(await only()).toMatchObject({ streak: 1 })
  })

  it('take their check-ins with them when deleted for good', async () => {
    const { id } = await add('Read')
    await checkIn({ habit: id })
    await ok('habits_delete', { id, version: 1 })
    await ok('trash_erase', { items: [{ type: 'habit', id }] })
    const left = await testEnv.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM habit_check_ins) + (SELECT COUNT(*) FROM changes) AS total`,
    ).first('total')
    expect(left).toBe(0)
  })
})

describe('checking in', () => {
  it('records today, and is safe to repeat', async () => {
    const { id } = await add('Water', { target: 8 })
    const { habits } = await checkIn({ habit: id, count: 3 })
    expect(habits[0]).toMatchObject({ today: 3, progress: 3, done: false, streak: 0 })
    await refused('habits_check_in', { checkIns: [{ habit: id, count: 3 }] }, 409, /already/)
    expect((await checkIn({ habit: id })).habits[0]).toMatchObject({ today: 8, streak: 1 })
    expect((await only()).checkIns).toEqual([{ date: (await list()).today, count: 8 }])
  })

  it('fills in several days as one change', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    const days = Array.from({ length: 13 }, (_, day) => addDays(today, -1 - day))
    const { habits, activityId } = await checkIn(...days.map((date) => ({ habit: id, date })))
    expect(habits[0]).toMatchObject({ streak: 13, bestStreak: 13, done: false })
    expect(await only()).toMatchObject({ streak: 13 })
    expect((await only()).checkIns).toHaveLength(6)
    expect((await only({ days: 371 })).checkIns).toHaveLength(13)
    await ok('undo', { activityId })
    expect(await only()).toMatchObject({ streak: 0 })
    // Undoing put these in the trash, and checking in again brings them back.
    await checkIn({ habit: id, date: days[0] })
    expect(await only()).toMatchObject({ streak: 1 })
  })

  it('clears a day', async () => {
    const { id } = await add('Read')
    await checkIn({ habit: id })
    expect((await checkIn({ habit: id, count: 0 })).habits[0]).toMatchObject({ streak: 0 })
    expect((await only()).checkIns).toEqual([])
    expect(await ok('trash_list', {})).toEqual({ items: [] })
  })

  it('adds up a week', async () => {
    const { today } = await list()
    const { id } = await add('Run', { every: 'week', target: 2 })
    await checkIn({ habit: id })
    expect(await only()).toMatchObject({ today: 1, progress: 1, done: false, streak: 0 })
    await checkIn({ habit: id, date: startOfWeek(today), count: 2 })
    expect(await only()).toMatchObject({ done: true, streak: 1 })
  })

  it('counts a streak longer than a year', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    const days = Array.from({ length: 500 }, (_, day) => addDays(today, -day))
    for (let start = 0; start < days.length; start += 100) {
      await checkIn(...days.slice(start, start + 100).map((date) => ({ habit: id, date })))
    }
    expect(await only({ days: 371 })).toMatchObject({ streak: 500, bestStreak: 500 })
  })

  it('refuses the future, repeats and unknown habits', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    const send = (...checkIns: object[]) => ({ checkIns })
    const tomorrow = { habit: id, date: addDays(today, 1) }
    await refused('habits_check_in', send(tomorrow), 400, /not happened/)
    await refused('habits_check_in', send({ habit: id }, { habit: id, date: today }), 400, /once/)
    await refused('habits_check_in', send({ habit: 'nope' }), 404, /no habit/)
  })
})

describe('established habits', () => {
  const back = (today: string, id: string, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, day) => ({
      habit: id,
      date: addDays(today, -from - day),
    }))
  type Established = Habit & {
    checkDue: boolean
    established: { since: string; lastCheck: string; nextCheck: string } | null
  }
  const one = async () => (await only()) as Established
  /** Makes it look as if the last check was some days ago. */
  const age = (id: string, date: string) =>
    testEnv.DB.prepare(
      `UPDATE habits SET data = json_set(data, '$.established.since', ?2, '$.established.checked', ?2) WHERE id = ?1`,
    )
      .bind(id, date)
      .run()

  it('begin when a check-in completes 30 days, and end if it is cleared', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    await checkIn(...back(today, id, 1, 29))
    expect(await one()).toMatchObject({ established: null, streak: 29, checkDue: false })
    const { habits, activityId } = await checkIn({ habit: id })
    const established = { since: today, lastCheck: today, nextCheck: addDays(today, 14) }
    expect(habits[0]).toMatchObject({ established, streak: 30, dueToday: true, done: true })
    expect(await one()).toMatchObject({ established, checkDue: false })
    await checkIn({ habit: id, count: 0 })
    expect(await one()).toMatchObject({ established: null, streak: 29 })
    await checkIn({ habit: id })
    await refused('undo', { activityId }, 409, /changed/)
  })

  it('undo with the check-in that began them', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    const { activityId } = await checkIn(...back(today, id, 0, 29))
    expect((await one()).established).not.toBeNull()
    await ok('undo', { activityId })
    expect(await one()).toMatchObject({ established: null, streak: 0 })
  })

  it('are asked about every two weeks, and pass over the days between', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    await checkIn(...back(today, id, 13, 45))
    await ok('habits_update', { id, version: 1, established: true })
    await age(id, addDays(today, -13))
    expect(await one()).toMatchObject({ checkDue: false, dueToday: false, done: true, streak: 33 })
    await age(id, addDays(today, -14))
    expect(await one()).toMatchObject({ checkDue: true, dueToday: true, done: false })
    const overview = await ok<{ modules: { habits: { dueToday: object[] } } }>('deck_overview', {})
    expect(overview.modules.habits.dueToday).toMatchObject([{ id, checkDue: true }])

    const { habits } = await checkIn({ habit: id, onTrack: true })
    expect(habits[0]).toMatchObject({
      checkDue: false,
      streak: 33,
      established: { since: addDays(today, -14), lastCheck: today, nextCheck: addDays(today, 14) },
    })
    await refused('habits_check_in', { checkIns: [{ habit: id, onTrack: true }] }, 409, /already/)
  })

  it('go back to every day when not on track, and need 30 new days', async () => {
    const { today } = await list()
    const { id } = await add('Read')
    await checkIn(...back(today, id, 1, 40))
    expect((await one()).established).not.toBeNull()
    const { habits } = await checkIn({ habit: id, onTrack: false })
    expect(habits[0]).toMatchObject({ established: null, checkDue: false, dueToday: true })
    await checkIn({ habit: id })
    expect(await one()).toMatchObject({ established: null, streak: 41 })
    await refused(
      'habits_check_in',
      { checkIns: [{ habit: id, onTrack: true }] },
      409,
      /not established/,
    )
  })

  it('last longer than a year with nothing recorded', async () => {
    const { today } = await list()
    const { id } = await add('Read', { established: true })
    await age(id, addDays(today, -600))
    expect(await one()).toMatchObject({ streak: 0, checkDue: true })
    await checkIn(...back(today, id, 601, 640))
    expect(await one()).toMatchObject({ streak: 40, checkDue: true })
  })

  it('count calendar days for habits on some days or each week', () => {
    const mondays = ['2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30', '2026-11-23']
    const monday: Schedule = { ...daily, weekdays: ['mon'] }
    expect(daysKept(monday, counts(...mondays), TODAY, FROM, null)).toBe(29)
    expect(daysKept(monday, counts(...mondays, '2026-11-16'), TODAY, FROM, null)).toBe(36)
    const weekly: Schedule = { ...daily, every: 'week' }
    expect(daysKept(weekly, counts(...mondays), TODAY, FROM, null)).toBe(30)
    expect(daysKept(weekly, counts(...mondays), TODAY, FROM, '2026-12-01')).toBe(22)
    expect(daysKept(weekly, counts(), TODAY, FROM, null)).toBe(0)
  })

  it('refuse a check with a date, or two for one habit', async () => {
    const { today } = await list()
    const { id } = await add('Read', { established: true })
    const check = { habit: id, onTrack: false }
    await refused(
      'habits_check_in',
      { checkIns: [{ ...check, date: today }] },
      400,
      /without a date/,
    )
    await refused('habits_check_in', { checkIns: [check, check] }, 400, /once/)
  })
})
