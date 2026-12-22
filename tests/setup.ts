import { applyD1Migrations } from 'cloudflare:test'
import { beforeEach } from 'vitest'
import { testEnv } from './helpers.js'

await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)

beforeEach(async () => {
  await testEnv.DB.exec(
    'DELETE FROM changes; DELETE FROM activity; DELETE FROM notes; DELETE FROM widgets; DELETE FROM themes;',
  )
  await testEnv.DB.exec(
    `UPDATE settings SET version = 1, data = '{"appearance":"system"}' WHERE id = 'deck'`,
  )
  await testEnv.DB.exec("DELETE FROM dashboards WHERE id <> 'home'")
  await testEnv.DB.exec(
    `UPDATE dashboards SET version = 1, data = '{"name":"Home"}', deleted_at = NULL`,
  )
})
