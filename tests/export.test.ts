import { afterEach, describe, expect, it, vi } from 'vitest'
import { zip } from '../src/shared/zip.js'
import { readAnswer } from '../src/worker/commands/connection.js'
import { ok, ORIGIN } from './helpers.js'

interface Page {
  types: { name: string; table: string; hasFile: boolean }[]
  records: { id: string; deletedAt: string | null; data: Record<string, unknown> }[]
  next: number | null
}
afterEach(() => vi.restoreAllMocks())

describe('the export', () => {
  it('reads every record once, with those in the trash', async () => {
    const items = Array.from({ length: 60 }, (_, index) => ({ title: `Task ${index}` }))
    await ok('tasks_add', { tasks: items.slice(0, 40) })
    const { tasks } = await ok<{ tasks: { id: string; version: number }[] }>('tasks_add', {
      tasks: items.slice(40),
    })
    const { id, version } = tasks[0]!
    await ok('tasks_delete', { tasks: [{ id, version }] })

    const first = await ok<Page>('export_read', { type: 'task' })
    const second = await ok<Page>('export_read', { type: 'task', after: first.next })
    expect([first.records.length, second.records.length, second.next]).toEqual([50, 10, null])
    const all = [...first.records, ...second.records]
    expect(new Set(all.map((record) => record.id)).size).toBe(60)
    expect(all.filter((record) => record.deletedAt).map((record) => record.id)).toEqual([id])
  })

  it('can read every kind of record, and never a calendar’s address', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR'),
    )
    const url = 'https://calendar.example.com/private-a1b2c3/basic.ics'
    await ok('calendar_feed_edit', { action: 'add', name: 'Work', url })
    const { types } = await ok<Page>('export_read', {})
    const pages = await Promise.all(
      types.map(({ name }) => ok<Page>('export_read', { type: name })),
    )
    expect(types.map(({ name }) => name)).toContain('settings')
    expect(JSON.stringify(pages)).toContain('"Work"')
    expect(JSON.stringify(pages)).not.toContain('a1b2c3')
  })
})

it('makes a ZIP with the right checksum, sizes and index', () => {
  const parts = zip(
    [{ name: 'notes/é.md', bytes: new TextEncoder().encode('hello') }],
    new Date(2026, 11, 22, 10, 30),
  )
  const bytes = new Uint8Array(parts.flatMap((part) => [...part]))
  const view = new DataView(bytes.buffer)
  expect(view.getUint32(14, true)).toBe(0x3610a686)
  expect(view.getUint32(18, true)).toBe(5)
  const end = bytes.length - 22
  expect(view.getUint16(end + 10, true)).toBe(1)
  expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50)
})

describe('the connection check', () => {
  const answer = (status: number, headers: Record<string, string> = {}) =>
    readAnswer(new Response(null, { status, headers }))

  it('tells a missing setting from a block', () => {
    const signIn = 'Bearer realm="OAuth", resource_metadata="https://deck.example.com/x"'
    expect(answer(401, { 'WWW-Authenticate': signIn })).toBe('ready')
    expect(answer(401)).toBe('no_access')
    expect(answer(302, { Location: 'https://team.cloudflareaccess.com/x' })).toBe('no_oauth')
    expect(answer(302, { Location: 'https://evil.com/.cloudflareaccess.com' })).toBe('unknown')
    expect(answer(403, { 'cf-mitigated': 'challenge' })).toBe('blocked')
    expect(answer(404)).toBe('unknown')
  })

  it('asks only for the deck’s own address, without a sign-in', async () => {
    const web = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const request = new Request(input as string, init)
      expect(request.url).toBe(`${ORIGIN}/mcp`)
      expect(request.headers.has('Cf-Access-Jwt-Assertion')).toBe(false)
      expect(request.headers.has('Cookie')).toBe(false)
      if (request.headers.get('User-Agent')?.startsWith('Claude')) throw new Error('offline')
      return new Response(null, { status: 403 })
    })
    const { agents } = await ok<{ agents: { name: string; answer: string }[] }>(
      'connection_check',
      {},
    )
    expect(web).toHaveBeenCalledTimes(4)
    expect(agents).toContainEqual({ name: 'Claude', answer: 'unknown' })
    expect(agents.filter((agent) => agent.answer === 'blocked')).toHaveLength(3)
  })
})
