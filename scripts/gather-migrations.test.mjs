import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { gatherMigrations } from './gather-migrations.mjs'

let root
const write = (path, text) => writeFileSync(join(root, path), text)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pobdeck-migrations-'))
  for (const folder of ['migrations', 'src/modules/a/migrations', 'src/modules/b/migrations']) {
    mkdirSync(join(root, folder), { recursive: true })
  }
  write('migrations/0001_core.sql', 'core')
  write('src/modules/a/migrations/0001_first.sql', 'a1')
  write('src/modules/b/migrations/0001_first.sql', 'b1')
})
afterEach(() => rmSync(root, { recursive: true }))

test('numbers module migrations after the existing ones and never renumbers them', () => {
  assert.deepEqual(gatherMigrations(root).problems, [])
  write('src/modules/a/migrations/0002_second.sql', 'a2')
  assert.deepEqual(gatherMigrations(root), { added: ['0004_a__0002_second.sql'], problems: [] })
  assert.deepEqual(readdirSync(join(root, 'migrations')).sort(), [
    '0001_core.sql',
    '0002_a__0001_first.sql',
    '0003_b__0001_first.sql',
    '0004_a__0002_second.sql',
  ])
  assert.equal(readFileSync(join(root, 'migrations/0004_a__0002_second.sql'), 'utf8'), 'a2')
  assert.deepEqual(gatherMigrations(root, { check: true }), { added: [], problems: [] })
})

test('refuses a copied migration that has changed or gone', () => {
  gatherMigrations(root)
  write('src/modules/a/migrations/0001_first.sql', 'a1\r\n')
  rmSync(join(root, 'src/modules/b/migrations/0001_first.sql'))
  const { problems } = gatherMigrations(root)
  assert.match(problems[0], /a\/0001_first\.sql has changed/)
  assert.match(problems[1], /0003_b__0001_first\.sql came from a module/)
})

test('reports a missing copy in check mode without writing it', () => {
  const { problems } = gatherMigrations(root, { check: true })
  assert.equal(problems.length, 2)
  assert.deepEqual(readdirSync(join(root, 'migrations')), ['0001_core.sql'])
})
