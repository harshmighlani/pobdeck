import { describe, expect, it, vi } from 'vitest'
import { command, countSaved, ok, testEnv } from './helpers.js'

interface Written {
  activityId: string
  note: { id: string; version: number; text: string }
}
interface Overview {
  noteCount: number
  trashCount: number
  notes: { id: string; text: string; version: number }[]
}
interface Log {
  activity: { id: string; summary: string; canUndo: boolean; undoes: string | null }[]
}

const add = (text: string) => ok<Written>('notes_add', { text })
const edit = ({ note }: Written, text: string) =>
  ok<Written>('notes_update', { id: note.id, version: note.version, text })
const remove = ({ note }: Written) =>
  ok<Written>('notes_delete', { id: note.id, version: note.version })
const undo = ({ activityId }: { activityId: string }) =>
  ok<{ activityId: string }>('undo', { activityId })
const overview = async () => {
  const [notes, deck] = await Promise.all([
    ok<Omit<Overview, 'trashCount'>>('notes_list', {}),
    ok<Pick<Overview, 'trashCount'>>('deck_overview', {}),
  ])
  return { ...notes, trashCount: deck.trashCount }
}
const log = (input = {}) => ok<Log>('activity_list', input)

async function refused(name: string, input: object, status: number, message: RegExp) {
  const saved = await countSaved()
  const response = await command(name, input)
  expect(response.status).toBe(status)
  const { error } = await response.json<{ error: { message: string } }>()
  expect(error.message).toMatch(message)
  expect(await countSaved()).toBe(saved)
}

describe('editing', () => {
  it('saves the new text as a new version', async () => {
    const added = await add('First')
    const edited = await edit(added, '  Second ')
    expect(edited.note).toMatchObject({ id: added.note.id, version: 2, text: 'Second' })
    expect(await overview()).toMatchObject({
      noteCount: 1,
      notes: [{ text: 'Second', version: 2 }],
    })
  })

  it('refuses a version that is out of date', async () => {
    const added = await add('First')
    await edit(added, 'Second')
    const stale = { id: added.note.id, version: 1 }
    await refused('notes_update', { ...stale, text: 'Lost' }, 409, /version 2/)
    await refused('notes_delete', stale, 409, /changed since/)
    await refused('notes_update', { ...stale, version: 3, text: 'Lost' }, 409, /changed since/)
  })

  it('lets only one of two simultaneous edits through', async () => {
    const added = await add('First')
    // Hold both back until each has read version 1.
    const batch = testEnv.DB.batch.bind(testEnv.DB)
    let waiting = 0
    let release = () => {}
    const bothRead = new Promise<void>((resolve) => (release = resolve))
    const spy = vi.spyOn(testEnv.DB, 'batch').mockImplementation(async (statements) => {
      if (++waiting === 2) release()
      await bothRead
      return batch(statements) as never
    })
    const input = { id: added.note.id, version: 1 }
    const responses = await Promise.all([
      command('notes_update', { ...input, text: 'A' }),
      command('notes_update', { ...input, text: 'B' }),
    ])
    spy.mockRestore()

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    const winner = await responses.find((response) => response.ok)!.json<Written>()
    expect(await overview()).toMatchObject({ notes: [{ text: winner.note.text, version: 2 }] })
    expect((await log()).activity).toHaveLength(2)
  })

  it('refuses a note that does not exist', async () => {
    await refused('notes_update', { id: 'nope', version: 1, text: 'x' }, 404, /no note/)
  })
})

describe('the trash', () => {
  it('holds deleted notes until they are restored', async () => {
    const kept = await add('Kept')
    const deleted = await remove(await add('Deleted\n  note'))
    expect(await overview()).toMatchObject({
      noteCount: 1,
      trashCount: 1,
      notes: [{ id: kept.note.id }],
    })
    expect(await ok('trash_list', {})).toMatchObject({
      items: [{ type: 'note', id: deleted.note.id, title: 'Deleted note' }],
    })

    const { id } = deleted.note
    await refused('notes_update', { id, version: 2, text: 'x' }, 409, /in the trash/)
    await refused('notes_delete', { id, version: 2 }, 409, /in the trash/)

    await ok('trash_restore', { type: 'note', id })
    expect(await overview()).toMatchObject({ noteCount: 2, trashCount: 0 })
    expect(await ok('trash_list', {})).toEqual({ items: [] })
    await refused('trash_restore', { type: 'note', id }, 409, /not in the trash/)
  })

  it('refuses unknown kinds and ids', async () => {
    await refused('trash_restore', { type: 'activity', id: 'x' }, 400, /./)
    await refused('trash_restore', { type: 'note', id: 'x' }, 404, /no note/)
  })
})

describe('undo', () => {
  it('reverses adding, editing, deleting and restoring', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    await undo(edited)
    expect(await overview()).toMatchObject({ notes: [{ text: 'First', version: 3 }] })

    const current = (await overview()).notes[0]!
    const deleted = await ok<Written>('notes_delete', { id: current.id, version: current.version })
    await undo(deleted)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 0 })

    const other = await add('Other')
    await undo(other)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 1 })

    const restored = await ok<Written>('trash_restore', { type: 'note', id: other.note.id })
    await undo(restored)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 1 })
  })

  it('can itself be undone, again and again', async () => {
    const edited = await edit(await add('First'), 'Second')
    const undone = await undo(edited)
    const redone = await undo(undone)
    expect((await overview()).notes[0]!.text).toBe('Second')
    await undo(redone)
    expect((await overview()).notes[0]!.text).toBe('First')
    expect((await log()).activity.slice(0, 3)).toMatchObject([
      { summary: 'Undid: Edited a note', undoes: redone.activityId, canUndo: true },
      { summary: 'Redid: Edited a note', undoes: undone.activityId, canUndo: false },
      { summary: 'Undid: Edited a note', undoes: edited.activityId, canUndo: false },
    ])
  })

  it('is refused once the item has changed again', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    expect((await log()).activity.map((entry) => entry.canUndo)).toEqual([true, false])
    await refused('undo', { activityId: added.activityId }, 409, /changed again/)
    await undo(edited)
    await refused('undo', { activityId: edited.activityId }, 409, /changed again/)
  })

  it('is refused for an unknown entry', async () => {
    await refused('undo', { activityId: 'nope' }, 404, /no activity/)
  })
})

describe('history', () => {
  it('lists the changes to one note', async () => {
    const edited = await edit(await add('First'), 'Second')
    await add('Unrelated')
    const { activity } = await log({ recordId: edited.note.id })
    expect(activity.map((entry) => entry.summary)).toEqual(['Edited a note', 'Added a note'])
  })

  it('shows what a change replaced', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    expect(await ok('activity_get', { id: edited.activityId })).toMatchObject({
      activity: {
        changes: [
          {
            version: 2,
            title: 'Second',
            before: { data: { text: 'First' }, inTrash: false },
            after: { data: { text: 'Second' }, inTrash: false },
          },
        ],
      },
    })
    expect(await ok('activity_get', { id: added.activityId })).toMatchObject({
      activity: { changes: [{ before: null }] },
    })
  })
})
