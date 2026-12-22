// Copies each module's migrations into the one folder that Wrangler reads, giving each the next
// number. A copied migration may already have run on someone's deck, so changing it is an error.
// With --check, nothing is copied and anything missing is an error too.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const sqlFiles = (folder) =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => name.endsWith('.sql'))
        .sort()
    : []
// Git may check files out with different line endings.
const read = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')

export function gatherMigrations(root, { check = false } = {}) {
  const target = join(root, 'migrations')
  const modules = join(root, 'src/modules')
  const existing = sqlFiles(target)
  const problems = []
  const added = []
  const expected = new Set()
  let next = Math.max(0, ...existing.map((name) => Number.parseInt(name, 10) || 0)) + 1

  for (const module of existsSync(modules) ? readdirSync(modules).sort() : []) {
    for (const file of sqlFiles(join(modules, module, 'migrations'))) {
      const suffix = `_${module}__${file}`
      expected.add(suffix)
      const source = read(join(modules, module, 'migrations', file))
      const copy = existing.find((name) => name.slice(name.indexOf('_')) === suffix)
      if (copy) {
        if (read(join(target, copy)) !== source) {
          problems.push(`${module}/${file} has changed since it was copied. Add a new one instead.`)
        }
      } else if (check) {
        problems.push(`${module}/${file} has not been copied. Run \`npm run db:gather\`.`)
      } else {
        const name = `${String(next++).padStart(4, '0')}${suffix}`
        writeFileSync(join(target, name), source)
        added.push(name)
      }
    }
  }
  for (const name of existing) {
    const suffix = name.slice(name.indexOf('_'))
    if (suffix.includes('__') && !expected.has(suffix)) {
      problems.push(`${name} came from a module, but the module no longer has it.`)
    }
  }
  return { added, problems }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { added, problems } = gatherMigrations('.', { check: process.argv.includes('--check') })
  for (const name of added) console.log(`Added migrations/${name}`)
  for (const problem of problems) console.error(problem)
  process.exit(problems.length ? 1 : 0)
}
