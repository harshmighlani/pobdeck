import { applyD1Migrations } from 'cloudflare:test'
import { beforeEach } from 'vitest'
import { testEnv } from './helpers.js'

await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)

beforeEach(async () => {
  await testEnv.DB.exec('DELETE FROM records')
})
