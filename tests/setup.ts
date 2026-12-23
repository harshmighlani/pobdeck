import { applyD1Migrations } from 'cloudflare:test'
import { beforeEach } from 'vitest'
import { testEnv } from './helpers.js'

await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)

beforeEach(async () => {
  await testEnv.DB.exec(
    'DELETE FROM changes; DELETE FROM activity; DELETE FROM notes; DELETE FROM note_tags; DELETE FROM note_orders; DELETE FROM widgets; DELETE FROM themes; DELETE FROM tasks; DELETE FROM task_categories; DELETE FROM habits; DELETE FROM habit_check_ins; DELETE FROM tracked_items; DELETE FROM images; DELETE FROM calendar_events; DELETE FROM calendar_feeds; DELETE FROM calendar_sources;',
  )
  await testEnv.DB.exec(
    `UPDATE settings SET version = 1, data = '{"appearance":"system"}' WHERE id = 'deck'`,
  )
  await testEnv.DB.exec(
    `UPDATE agent_email SET version = 1, data = '{"name":"","to":"","from":""}'`,
  )
  await testEnv.DB.exec("DELETE FROM task_columns WHERE id NOT IN ('todo', 'doing', 'done')")
  await testEnv.DB.exec(
    `UPDATE task_columns SET version = 1, deleted_at = NULL, data = CASE id WHEN 'todo' THEN '{"name":"To do","order":0}' WHEN 'doing' THEN '{"name":"Doing","order":1}' ELSE '{"name":"Done","order":2}' END`,
  )
  await testEnv.DB.exec("DELETE FROM dashboards WHERE id <> 'home'")
  await testEnv.DB.exec(
    `UPDATE dashboards SET version = 1, data = '{"name":"Home"}', deleted_at = NULL`,
  )
})
