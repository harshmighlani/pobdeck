import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { describeUpdate, isNewer, mergeConfig, parseJsonc, update, UpdateError } from './update.mjs'

let root
let source
let copy
const git = (folder, ...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' })
const write = (folder, path, text) => {
  mkdirSync(join(folder, path, '..'), { recursive: true })
  writeFileSync(join(folder, path), text)
}
const read = (path) => readFileSync(join(copy, path), 'utf8')
const start = (name) => {
  const folder = join(root, name)
  mkdirSync(folder)
  git(folder, 'init', '-q', '-b', 'main')
  for (const [key, value] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.com'],
    ['core.autocrlf', 'false'],
    ['commit.gpgsign', 'false'],
  ]) {
    git(folder, 'config', key, value)
  }
  return folder
}
const commit = (folder) => {
  git(folder, 'add', '-A')
  git(folder, 'commit', '-qm', 'Change')
}
const release = (version, files) => {
  write(source, 'package.json', `{ "version": "${version}" }\n`)
  for (const [path, text] of Object.entries(files)) write(source, path, text)
  commit(source)
  git(source, 'tag', `v${version}`)
}
const FIRST = {
  'wrangler.jsonc': '{ "d1": [{ "binding": "DB", "name": "deck" }] } // Mine\n',
  'src/app.ts': 'first\n',
  '.github/workflows/update.yml': 'first\n',
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pobdeck-update-'))
  source = start('source')
  release('1.9.0', FIRST)
  // Like the deploy button, a copy of the files with a history of its own.
  copy = start('copy')
  for (const [path, text] of Object.entries(FIRST)) write(copy, path, text)
  write(copy, 'package.json', '{ "version": "1.9.0" }\n')
  // Cloudflare adds the id, on a line of its own.
  write(copy, 'wrangler.jsonc', '{\n"d1": [{ "binding": "DB", "name": "deck", "id": "mine" }]\n}\n')
  commit(copy)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('compares versions by number', () => {
  assert.equal(isNewer('v1.10.0', 'v1.9.0'), true)
  assert.equal(isNewer('v1.9.0', 'v1.9.0'), false)
  assert.equal(isNewer('v1.9.9', 'v2.0.0'), false)
})

test('does nothing when there is no newer release', () => {
  git(source, 'tag', 'v3.0.0-beta.1')
  assert.equal(update(copy, source), null)
  assert.equal(git(copy, 'branch', '--show-current').trim(), 'main')
})

test('brings in the newest release and keeps the owner’s changes', () => {
  release('1.10.0', {
    'wrangler.jsonc':
      '{ "d1": [{ "binding": "DB", "name": "deck", "dir": "new" }], "crons": ["* * * * *"] }\n',
    'migrations/0002.sql': 'new',
    '.github/workflows/update.yml': 'second\n',
  })
  const done = update(copy, source)
  assert.deepEqual(done, {
    version: 'v1.10.0',
    branch: 'pobdeck-v1.10.0',
    migrations: 1,
    workflows: ['.github/workflows/update.yml'],
  })
  assert.deepEqual(JSON.parse(read('wrangler.jsonc')), {
    d1: [{ binding: 'DB', name: 'deck', dir: 'new', id: 'mine' }],
    crons: ['* * * * *'],
  })
  assert.equal(read('migrations/0002.sql'), 'new')
  assert.equal(read('.github/workflows/update.yml'), 'first\n')
  assert.equal(git(copy, 'status', '--porcelain'), '')
  assert.match(describeUpdate(done), /changes the database/)
  git(copy, 'switch', '-q', 'main')
  assert.match(read('package.json'), /1\.9\.0/)
})

test('reads settings with comments, and refuses a real clash', () => {
  assert.deepEqual(parseJsonc('{ // no\n "a": "http://x, }", /* no */ "b": [1, 2,], }'), {
    a: 'http://x, }',
    b: [1, 2],
  })
  assert.deepEqual(mergeConfig({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, c: 3 }), { a: 2, c: 3 })
  assert.throws(
    () => mergeConfig({ a: 1 }, { a: 2 }, { a: 3 }),
    /same setting in wrangler.jsonc: a/,
  )
})

test('puts everything back when the owner’s changes clash', () => {
  write(copy, 'src/app.ts', 'mine\n')
  commit(copy)
  release('1.10.0', { 'src/app.ts': 'second\n' })
  assert.throws(
    () => update(copy, source),
    (error) => error instanceof UpdateError && /src\/app\.ts/.test(error.message),
  )
  assert.equal(read('src/app.ts'), 'mine\n')
  assert.equal(git(copy, 'status', '--porcelain'), '')
  assert.equal(git(copy, 'branch', '--format=%(refname:short)').trim(), 'main')
})

test('updates a copy that was made between two releases', () => {
  const lines = (...text) => `${text.join('\n')}\n`
  const later = {
    'src/app.ts': 'later\n',
    'src/new.ts': 'new\n',
    'docs/a.md': lines(1, 2, 3, 4, 5),
  }
  for (const folder of [source, copy]) {
    for (const [path, text] of Object.entries(later)) write(folder, path, text)
    write(folder, 'migrations/0002.sql', 'has this')
    commit(folder)
  }
  write(copy, 'docs/a.md', lines('mine', 2, 3, 4, 5))
  commit(copy)
  release('1.10.0', {
    'src/app.ts': 'newest\n',
    'src/new.ts': 'newest\n',
    'docs/a.md': lines(1, 2, 3, 4, 'newest'),
  })
  assert.equal(update(copy, source).migrations, 0)
  assert.equal(read('src/app.ts'), 'newest\n')
  assert.equal(read('src/new.ts'), 'newest\n')
  assert.equal(read('docs/a.md'), lines('mine', 2, 3, 4, 'newest'))
})

test('still finds a clash in a copy that was made between two releases', () => {
  for (const folder of [source, copy]) {
    write(folder, 'src/app.ts', 'later\n')
    write(folder, 'src/other.ts', 'later\n')
    commit(folder)
  }
  write(copy, 'src/app.ts', 'mine\n')
  commit(copy)
  release('1.10.0', { 'src/app.ts': 'newest\n' })
  assert.throws(() => update(copy, source), /clash with v1\.10\.0.*src\/app\.ts/)
  assert.equal(read('src/app.ts'), 'mine\n')
})

test('refuses to run over work that is not committed', () => {
  release('1.10.0', {})
  write(copy, 'src/app.ts', 'not committed\n')
  assert.throws(() => update(copy, source), /Commit or set aside/)
  assert.equal(read('src/app.ts'), 'not committed\n')
})
