// Fails if the local-development identity has reached the build.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
const containing = (text) => files.filter((file) => readFileSync(file, 'utf8').includes(text))

// Prove the Worker bundle was really scanned before trusting a clean result.
if (containing('Cf-Access-Jwt-Assertion').length === 0) {
  console.error('No Worker with an Access check was found in dist. Run `npm run build` first.')
  process.exit(1)
}
const leaked = [...containing('pobdeck-local-dev'), ...containing('worker/dev.ts')]
if (leaked.length > 0) {
  console.error(`The local-development identity is in the build:\n${leaked.join('\n')}`)
  process.exit(1)
}
console.log(`Checked ${files.length} built files: no local-development identity.`)
