import { applyD1Migrations } from 'cloudflare:test'
import { expect, it } from 'vitest'
import { command, testEnv } from './helpers.js'

it('keeps the notes and activity a Release 0 deck already has', async () => {
  const { DB: db, TEST_MIGRATIONS: migrations } = testEnv
  await db.exec(
    'DROP TABLE changes; DROP TABLE activity; DROP TABLE notes; DROP TABLE note_tags; DROP TABLE note_orders; DROP TABLE settings; DROP TABLE widgets; DROP TABLE dashboards; DROP TABLE themes; DROP TABLE tasks; DROP TABLE task_columns; DROP TABLE task_categories; DROP TABLE habits; DROP TABLE habit_check_ins; DROP TABLE tracked_items; DROP TABLE images; DROP TABLE calendar_events; DROP TABLE calendar_feeds; DROP TABLE calendar_sources; DROP TABLE agent_email; DROP TABLE d1_migrations;',
  )
  await applyD1Migrations(db, migrations.slice(0, 1))

  const actor = JSON.stringify({ subject: 's', name: 'owner', via: 'mcp', client: 'agent 1' })
  const add = (id: string, kind: string, data: object, at: string) =>
    db
      .prepare(
        'INSERT INTO records (id, kind, data, actor, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)',
      )
      .bind(id, kind, JSON.stringify(data), actor, at)
      .run()
  for (const n of [1, 2]) {
    const at = `2026-12-2${n}T10:00:00.000Z`
    await add(`note-${n}`, 'note', { text: `Note ${n}` }, at)
    const log = { command: 'notes_add', targetId: `note-${n}`, summary: 'Added a note' }
    await add(`log-${n}`, 'activity', log, at)
  }
  await applyD1Migrations(db, migrations)

  const by = { name: 'owner', via: 'mcp', client: 'agent 1' }
  expect(await (await command('notes_list', {})).json()).toMatchObject({
    noteCount: 2,
    notes: [
      {
        id: 'note-2',
        text: 'Note 2',
        version: 1,
        createdAt: '2026-12-22T10:00:00.000Z',
        createdBy: by,
      },
      { id: 'note-1', text: 'Note 1' },
    ],
  })
  expect(await (await command('activity_list', {})).json()).toMatchObject({
    activity: [
      { id: 'log-2', by, canUndo: true, changes: [{ id: 'note-2', title: 'Note 2' }] },
      { id: 'log-1', canUndo: true },
    ],
  })

  // Old notes can be undone like new ones.
  expect((await command('undo', { activityId: 'log-1' })).status).toBe(200)
  expect(await (await command('deck_overview', {})).json()).toMatchObject({
    dashboards: [
      { id: 'home', name: 'Home', widgets: [{ type: 'notes', settings: { count: 5 } }] },
    ],
    settings: { appearance: 'system', theme: 'fun' },
    modules: { notes: { noteCount: 1 } },
    trashCount: 1,
  })
})
