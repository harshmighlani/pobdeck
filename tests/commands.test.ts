import { describe, expect, it, vi } from 'vitest'
import { commands, executeCommand } from '../src/worker/commands/index.js'
import { command, countSaved, testEnv } from './helpers.js'

describe('commands over the web API', () => {
  it('adds a note, shows it and logs who added it', async () => {
    const added = await command('notes_add', { text: '  Buy milk  ' })
    expect(added.status).toBe(200)
    const { note } = await added.json<{ note: { id: string } }>()
    const by = { name: 'owner@example.com', via: 'ui', client: null }

    const overview = await (await command('deck_overview', {})).json()
    expect(overview).toEqual({
      noteCount: 1,
      trashCount: 0,
      notes: [{ ...note, text: 'Buy milk', version: 1, createdBy: by, updatedBy: by }],
      settings: expect.objectContaining({ appearance: 'system', version: 1 }),
    })
    const log = await (await command('activity_list', {})).json()
    expect(log).toMatchObject({
      activity: [{ command: 'notes_add', summary: 'Added a note', by, changes: [{ id: note.id }] }],
    })
  })

  it('returns the newest first, up to the limit', async () => {
    for (const text of ['one', 'two', 'three']) await command('notes_add', { text })
    const overview = await (await command('deck_overview', { limit: 2 })).json()
    expect(overview).toMatchObject({ noteCount: 3, notes: [{ text: 'three' }, { text: 'two' }] })
  })

  it.each([
    ['blank text', { text: '   ' }, 400],
    ['long text', { text: 'x'.repeat(4001) }, 400],
    ['missing text', {}, 400],
    ['broken JSON', '{', 400],
    ['a huge body', { text: 'x'.repeat(70_000) }, 413],
  ])('refuses %s', async (_name, input, status) => {
    expect((await command('notes_add', input)).status).toBe(status)
    expect(await countSaved()).toBe(0)
  })

  it('refuses requests started by another site', async () => {
    const note = { text: 'Forged' }
    expect((await command('notes_add', note, { Origin: 'https://evil.example' })).status).toBe(403)
    expect((await command('notes_add', note, { 'Content-Type': 'text/plain' })).status).toBe(415)
    expect(await countSaved()).toBe(0)
  })

  it('returns 404 for an unknown command', async () => {
    expect((await command('no_such_command', {})).status).toBe(404)
  })

  it('hides internal errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const batch = vi.spyOn(testEnv.DB, 'batch').mockRejectedValue(new Error('secret detail'))
    const response = await command('notes_add', { text: 'x' })
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('secret detail')
    batch.mockRestore()
    log.mockRestore()
  })
})

it('saves nothing if any part of a write fails', async () => {
  const notesAdd = commands.find((candidate) => candidate.name === 'notes_add')!
  const actor = { subject: 's', name: 'n', via: 'ui' as const, client: null }
  await testEnv.DB.exec(
    `CREATE TRIGGER block_log BEFORE INSERT ON changes BEGIN SELECT RAISE(ABORT, 'blocked'); END`,
  )
  try {
    await expect(
      executeCommand(notesAdd, { text: 'x' }, { db: testEnv.DB, actor }),
    ).rejects.toThrow()
    expect(await countSaved()).toBe(0)
  } finally {
    await testEnv.DB.exec('DROP TRIGGER block_log')
  }
})
