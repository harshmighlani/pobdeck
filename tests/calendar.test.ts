import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runScheduled } from '../src/worker/scheduled.js'
import { commands, executeCommand } from '../src/worker/commands/index.js'
import worker from '../src/worker/index.js'
import { command, configuredEnv, ok, refused, testEnv } from './helpers.js'

const SECRET = 'https://calendar.example.com/private-a1b2c3/basic.ics'
const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']
const file = (...lines: string[]) => ['BEGIN:VCALENDAR', ...lines, 'END:VCALENDAR'].join('\r\n')
const MEETING = file(
  ...event('UID:1', 'SUMMARY:Meeting', 'DTSTART:20260710T080000Z', 'DTEND:20260710T090000Z'),
)

const list = (from: string, to: string, more = {}) =>
  ok<Record<string, any>>('calendar_list', { from, to, ...more })
const edit = async (...changes: object[]) =>
  (await ok<{ events: any[]; activityId: string }>('events_edit', { changes })).events
const feed = async (input: object = {}) =>
  (
    await ok<{ id: string }>('calendar_feed_edit', {
      action: 'add',
      name: 'Work',
      url: SECRET,
      ...input,
    })
  ).id

/** Answers the deck's own requests to other sites. */
const site = (answer: (request: Request) => Response | Promise<Response>) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => answer(new Request(input as string, init)))

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-07-01T09:00:00Z'), toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the owner’s events', () => {
  it('are added, changed, moved, deleted and undone together', async () => {
    const [dentist, trip] = await edit(
      { action: 'add', title: 'Dentist', date: '2026-07-03', time: '09:30', endTime: '10:00' },
      { action: 'add', title: 'Trip', date: '2026-07-04', endDate: '2026-07-06', colour: 'pink' },
    )
    expect((await list('2026-07-05', '2026-07-05')).events).toMatchObject([
      { id: trip.id, title: 'Trip', date: '2026-07-04', endDate: '2026-07-06', calendar: null },
    ])
    const change = await ok<{ events: any[]; activityId: string }>('events_edit', {
      changes: [
        { action: 'update', id: trip.id, version: 1, date: '2026-07-14' },
        { action: 'delete', id: dentist.id, version: 1 },
      ],
    })
    // It lasts as long as before.
    expect(change.events[0]).toMatchObject({ date: '2026-07-14', endDate: '2026-07-16' })
    expect((await list('2026-07-01', '2026-07-31')).events).toHaveLength(1)
    await ok('undo', { activityId: change.activityId })
    expect((await list('2026-07-01', '2026-07-07')).events).toHaveLength(2)
  })

  it('repeat, and one time can be skipped', async () => {
    const [bins] = await edit({
      action: 'add',
      title: 'Bins',
      date: '2026-07-02',
      repeat: { unit: 'week', until: 'null' },
    })
    const change = { action: 'update', id: bins.id, version: 1, skip: ['2026-07-09'] }
    await edit(change)
    const { events } = await list('2026-07-01', '2026-07-20')
    expect(events.map(({ date }: any) => date)).toEqual(['2026-07-02', '2026-07-16'])
  })

  it('are refused if they make no sense', async () => {
    const add = (fields: object) => ({
      changes: [{ action: 'add', title: 'x', date: '2026-07-02', ...fields }],
    })
    await refused('events_edit', add({ endDate: '2026-07-01' }), 400, /before it starts/)
    await refused('events_edit', add({ endTime: '10:00' }), 400, /start time/)
    await refused('events_edit', add({ time: '10:00', endTime: '09:00' }), 400, /end date/)
    await refused('events_edit', add({ time: '25:00' }), 400, /24-hour/)
    await refused('events_edit', { changes: [{ action: 'add', title: 'x' }] }, 400, /a date/)
    await refused('calendar_list', { from: '2026-01-01', to: '2026-12-31' }, 400, /100 days/)
  })

  it('are found by their words', async () => {
    await edit({ action: 'add', title: 'Dentist', place: 'High Street', date: '2026-07-03' })
    await edit({ action: 'add', title: 'Gym', date: '2026-07-03' })
    const found = await list('2026-07-01', '2026-07-05', { query: 'high st' })
    expect(found.events).toHaveLength(1)
    expect((await ok<any>('search', { query: 'dentist' })).results).toHaveLength(1)
  })
})

describe('calendar feeds', () => {
  it('show with the owner’s events, on their clock', async () => {
    site(() => new Response(MEETING))
    const id = await feed({ url: SECRET.replace('https', 'webcal') })
    await edit({ action: 'add', title: 'Lunch', date: '2026-07-10', time: '12:00' })
    const { events, calendars } = await list('2026-07-10', '2026-07-10')
    expect(events).toMatchObject([
      { title: 'Meeting', time: '09:00', endTime: '10:00', calendar: id, id: null, colour: 'teal' },
      { title: 'Lunch', time: '12:00', calendar: null },
    ])
    expect(calendars).toMatchObject([{ id, name: 'Work', error: null }])
  })

  it('never give their address to the page, agents, history or errors', async () => {
    site(() => new Response(MEETING))
    const id = await feed()
    site(() => new Response('No', { status: 403 }))
    await ok('calendar_feed_edit', { action: 'refresh', id })
    const { activity } = await ok<{ activity: { id: string }[] }>('activity_list', {})
    const seen = [
      await list('2026-07-10', '2026-07-10'),
      await ok('deck_overview', {}),
      await ok('record_read', { type: 'calendar_feed', id }),
      await ok('search', { query: 'work' }),
      await ok('activity_get', { id: activity[0]!.id }),
    ]
    expect(JSON.stringify(seen)).toContain('403')
    expect(JSON.stringify(seen)).not.toContain('a1b2c3')
    expect(await (await command('search', { query: 'a1b2c3' })).json()).toEqual({ results: [] })
  })

  it('save nothing if the address is wrong', async () => {
    const add = (url: string) => ({ action: 'add', name: 'Work', url })
    const web = site(() => new Response('<html>'))
    await refused('calendar_feed_edit', add(SECRET), 400, /calendar file/)
    web.mockRejectedValue(new Error(`Failed to fetch ${SECRET}`))
    const response = await command('calendar_feed_edit', add(SECRET))
    expect(await response.text()).not.toContain('a1b2c3')
    web.mockClear()
    for (const url of [
      'http://example.com/a.ics',
      'https://10.0.0.1/a.ics',
      'https://nas.local/a',
    ]) {
      await refused('calendar_feed_edit', add(url), 400, /https:\/\//)
    }
    expect(web).not.toHaveBeenCalled()
  })

  it('refresh on a schedule, one at a time, and keep events when that fails', async () => {
    site(() => new Response(MEETING, { headers: { ETag: '"1"' } }))
    await feed()
    await feed({ name: 'Home', url: `${SECRET}?home` })
    const asked: string[] = []
    site((request) => {
      asked.push(`${new URL(request.url).search} ${request.headers.get('If-None-Match')}`)
      return new Response(null, { status: 304 })
    })
    await runScheduled(configuredEnv)
    expect(asked).toEqual([])

    vi.setSystemTime(new Date('2026-07-01T09:30:00Z'))
    await runScheduled(configuredEnv)
    await runScheduled(configuredEnv)
    await runScheduled(configuredEnv)
    expect(asked.sort()).toEqual([' "1"', '?home "1"'])

    vi.setSystemTime(new Date('2026-07-01T10:00:00Z'))
    site(() => new Response('No', { status: 500 }))
    await runScheduled(configuredEnv)
    const { events, calendars } = await list('2026-07-10', '2026-07-10')
    expect(events).toHaveLength(2)
    expect(calendars.filter(({ error }: any) => error)).toHaveLength(1)

    // Days later, it asks for everything again, because the days it keeps have moved on.
    vi.setSystemTime(new Date('2026-07-05T10:00:00Z'))
    asked.length = 0
    site((request) => {
      asked.push(`${request.headers.get('If-None-Match')}`)
      return new Response(file())
    })
    await runScheduled(configuredEnv)
    expect(asked).toEqual(['null'])
    expect((await list('2026-07-10', '2026-07-10')).events).toHaveLength(1)
  })

  it('do nothing on a schedule until Access is set up', async () => {
    site(() => new Response(MEETING))
    await feed()
    vi.setSystemTime(new Date('2026-07-02T09:00:00Z'))
    const web = site(() => new Response(MEETING))
    web.mockClear()
    const { ACCESS_AUD: _, ...open } = configuredEnv
    await worker.scheduled({} as ScheduledController, open)
    expect(web).not.toHaveBeenCalled()
    await worker.scheduled({} as ScheduledController, configuredEnv)
    expect(web).toHaveBeenCalledOnce()
  })

  it('cannot be broken or slowed down by a hostile event', async () => {
    const bad = [
      ['DTSTART:20260710T100000Z', 'RDATE:20261399T100000Z'],
      ['DTSTART:20260230T100000Z', 'RRULE:FREQ=DAILY'],
      ['DTSTART:20260710T990000Z'],
      ['DTSTART:20260710T100000Z', 'DURATION:P999999999999D', 'RRULE:FREQ=DAILY'],
    ]
    const slow = Array.from({ length: 900 }, (_, index) =>
      event(`UID:s${index}`, 'DTSTART:20250101T100000Z', 'RRULE:FREQ=DAILY;COUNT=99999999'),
    )
    const text = file(
      ...event('UID:1', 'SUMMARY:Good', 'DTSTART:20260710', 'DTEND:20260711'),
      ...bad.flatMap((lines, index) => event(`UID:b${index}`, ...lines)),
      ...slow.flat(),
    )
    site(() => new Response(text))
    await feed()
    const { events, more } = await list('2026-07-10', '2026-07-10', { query: 'good' })
    expect(events).toHaveLength(1)
    expect(more).toBe(false)
    expect((await list('2026-07-01', '2026-07-31')).more).toBe(true)
  })

  it('cannot be restored by an agent once the owner has stopped them', async () => {
    site(() => new Response(MEETING))
    const id = await feed()
    await ok('calendar_feed_edit', { action: 'delete', id, version: 1 })
    const actor = { subject: 'a', name: 'owner', via: 'mcp', client: 'agent' } as const
    const restore = commands.find(({ name }) => name === 'trash_restore')!
    await expect(
      executeCommand(restore, { type: 'calendar_feed', id }, { db: testEnv.DB, actor }),
    ).rejects.toThrow(/Only the owner/)
  })

  it('stop and start again, and lose their address when deleted for good', async () => {
    site(() => new Response(MEETING))
    const id = await feed()
    const count = () =>
      testEnv.DB.prepare('SELECT COUNT(*) AS n FROM calendar_sources').first<number>('n')
    await ok('calendar_feed_edit', { action: 'update', id, version: 1, name: 'Office' })
    await ok('calendar_feed_edit', { action: 'delete', id, version: 2 })
    expect((await list('2026-07-10', '2026-07-10')).events).toEqual([])
    await ok('trash_restore', { type: 'calendar_feed', id })
    expect((await list('2026-07-10', '2026-07-10')).events).toHaveLength(1)
    await ok('calendar_feed_edit', { action: 'delete', id, version: 4 })
    await ok('trash_erase', { items: [{ type: 'calendar_feed', id }] })
    expect(await count()).toBe(0)
  })
})
