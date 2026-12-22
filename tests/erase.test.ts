import { describe, expect, it } from 'vitest'
import { commands, executeCommand } from '../src/worker/commands/index.js'
import { Draft, findRecord } from '../src/worker/commands/store.js'
import { recordType } from '../src/worker/commands/types.js'
import { countSaved, ok, refused, testEnv } from './helpers.js'

const actor = { subject: 's', name: 'owner', via: 'mcp', client: 'agent 1' } as const
const addNote = async (text: string) =>
  (await ok<{ note: { id: string } }>('notes_add', { text })).note.id
const trashNote = async (text: string) => {
  const id = await addNote(text)
  await ok('notes_organise', { action: 'delete', notes: [id] })
  return { type: 'note', id }
}
const trashItems = async () => (await ok<{ items: { id: string }[] }>('trash_list', {})).items
const newest = async () =>
  (await ok<{ activity: Record<string, any>[] }>('activity_list', { limit: 1 })).activity[0]!

/** Everything in every table, as text. */
async function everything(): Promise<string> {
  const { results: tables } = await testEnv.DB.prepare(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\'`,
  ).all<{ name: string }>()
  const rows = await Promise.all(
    tables.map(({ name }) => testEnv.DB.prepare(`SELECT * FROM ${name}`).all()),
  )
  return JSON.stringify(rows.map(({ results }) => results))
}

describe('deleting for good', () => {
  it('leaves none of the text anywhere, but logs that it happened', async () => {
    const id = await addNote('zebra one')
    await ok('notes_update', { id, version: 1, text: 'zebra two' })
    await ok('notes_organise', { action: 'delete', notes: [id] })
    const kept = await trashNote('giraffe')
    expect(await everything()).toContain('zebra one')

    expect(await ok('trash_erase', { items: [{ type: 'note', id }] })).toEqual({ erased: 1 })
    const left = await everything()
    expect(left).not.toContain('zebra')
    expect(left).toContain('giraffe')
    expect(await newest()).toMatchObject({
      command: 'trash_erase',
      summary: 'Permanently deleted a note',
      canUndo: false,
      changes: [],
    })
    expect((await trashItems()).map((item) => item.id)).toEqual([kept.id])
    await refused('undo', { activityId: (await newest()).id }, 409, /no saved history/)
    await refused('trash_restore', { type: 'note', id }, 404, /no note/)
  })

  it('takes a dashboard’s widgets, live or in the trash, and no others', async () => {
    const { dashboard } = await ok<{ dashboard: { id: string } }>('dashboard_edit', {
      action: 'add',
      name: 'Old',
    })
    const add = async (text: string, on?: string) =>
      (
        await ok<{ widgets: { id: string }[] }>('widgets_add', {
          dashboard: on,
          widgets: [{ type: 'text', settings: { text } }],
        })
      ).widgets[0]!.id
    await add('zebra live', dashboard.id)
    await ok('widget_delete', { id: await add('zebra trashed', dashboard.id), version: 1 })
    const moved = await add('giraffe', dashboard.id)
    const move = await ok<{ activityId: string }>('widget_update', {
      id: moved,
      version: 1,
      dashboard: 'home',
    })
    await ok('dashboard_edit', { action: 'delete', id: dashboard.id, version: 1 })
    // Undoing the move would put the widget where nobody can see it.
    await refused('undo', { activityId: move.activityId }, 409, /in the trash/)

    await ok('trash_erase', { items: [{ type: 'dashboard', id: dashboard.id }] })
    const left = await everything()
    expect(left).not.toContain('zebra')
    expect(left).toContain('giraffe')
    expect(await trashItems()).toEqual([])
    await refused('undo', { activityId: move.activityId }, 404, /no dashboard/)
  })

  it('deletes several at once, or none if one is not in the trash', async () => {
    const items = [await trashNote('a'), await trashNote('b'), await trashNote('c')]
    const live = { type: 'note', id: await addNote('d') }
    await refused('trash_erase', { items: [...items, live] }, 409, /not in the trash/)
    await refused('trash_erase', { items: [{ type: 'nope', id: 'x' }] }, 404, /no longer/)
    expect(await ok('trash_erase', { items: [...items, items[0]] })).toEqual({ erased: 3 })
    expect((await newest()).summary).toBe('Permanently deleted 3 items')
    expect(await trashItems()).toEqual([])
  })

  it('cannot be done by an agent', async () => {
    const items = [await trashNote('a')]
    const erase = commands.find(({ name }) => name === 'trash_erase')!
    const saved = await countSaved()
    await expect(executeCommand(erase, { items }, { db: testEnv.DB, actor })).rejects.toThrow(
      /only be done on the page/,
    )
    expect(await countSaved()).toBe(saved)
  })

  it('stops a restore that was already under way from saving the text again', async () => {
    const { id } = await trashNote('zebra')
    const type = recordType('note')
    const before = await findRecord(testEnv.DB, type, id)
    await ok('trash_erase', { items: [{ type: 'note', id }] })
    const draft = new Draft(actor, new Date().toISOString())
    draft.set(type, before, { data: before.data, deletedAt: null })
    await expect(
      draft.commit(testEnv.DB, null, { command: 'trash_restore', summary: 'Restored a note' }),
    ).rejects.toThrow(/permanently deleted/)
    expect(await everything()).not.toContain('zebra')
  })

  it('cancels if an item is restored at the last moment', async () => {
    const { id } = await trashNote('zebra')
    const erase = commands.find(({ name }) => name === 'trash_erase')!
    // Restores the note just before the deletion is saved.
    const db = new Proxy(testEnv.DB, {
      get(target, key) {
        if (key === 'batch') {
          return async (statements: D1PreparedStatement[]) => {
            await target.exec(`UPDATE notes SET deleted_at = NULL WHERE id = '${id}'`)
            return target.batch(statements)
          }
        }
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const run = executeCommand(
      erase,
      { items: [{ type: 'note', id }] },
      { db, actor: { ...actor, via: 'ui' } },
    )
    await expect(run).rejects.toThrow(/trash has changed/)
    expect(await everything()).toContain('zebra')
  })
})
