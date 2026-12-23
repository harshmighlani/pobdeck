// Brings in the newest release of POBdeck as a commit on its own branch, keeping your own changes.
// Usage: npm run update. The Update workflow runs it each week and opens a pull request.
//
// A deck's repo is a copy that may share no history with the original. So this does not merge: it
// applies the difference between what the copy was made from and the newest release.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const SOURCE = 'https://github.com/paulobrien/pobdeck.git'
// GitHub does not let a workflow change workflows, so these need updating by hand.
const WORKFLOWS = '.github/workflows'
// Cloudflare writes your database's id here, so every deck's copy differs from the original.
const CONFIG = 'wrangler.jsonc'

const parse = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number)

/** Whether release `a` is newer than `b`. */
export function isNewer(a, b) {
  const [left, right] = [parse(a), parse(b)]
  const differs = left.findIndex((part, index) => part !== right[index])
  return differs >= 0 && left[differs] > right[differs]
}

export class UpdateError extends Error {}

/** Reads JSON that has comments and commas after the last item. */
export function parseJsonc(text) {
  const outsideStrings = (pattern, source) =>
    source.replace(new RegExp(`"(?:\\\\.|[^"\\\\])*"|${pattern}`, 'g'), (found) =>
      found.startsWith('"') ? found : '',
    )
  const plain = outsideStrings('//[^\\n]*|/\\*[^]*?\\*/', text)
  return JSON.parse(outsideStrings(',(?=\\s*[}\\]])', plain))
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
/** Lists of resources, such as databases, are matched by the name the code uses for each. */
const hasBindings = (value) =>
  Array.isArray(value) && value.every((item) => isObject(item) && typeof item.binding === 'string')
const byBinding = (list) => Object.fromEntries(list.map((item) => [item.binding, item]))

/** Combines the settings you changed with the ones the release changed. */
export function mergeConfig(base, mine, theirs, path = CONFIG) {
  if (same(mine, base) || same(mine, theirs)) return theirs
  if (same(theirs, base)) return mine
  if ([mine, theirs].every(hasBindings) && (base === undefined || hasBindings(base))) {
    const merged = mergeConfig(byBinding(base ?? []), byBinding(mine), byBinding(theirs), path)
    return Object.values(merged)
  }
  if (isObject(mine) && isObject(theirs)) {
    const from = isObject(base) ? base : {}
    return Object.fromEntries(
      [...new Set([...Object.keys(theirs), ...Object.keys(mine)])]
        .map((key) => [key, mergeConfig(from[key], mine[key], theirs[key], `${path}: ${key}`)])
        .filter(([, value]) => value !== undefined),
    )
  }
  throw new UpdateError(`You and the release both changed the same setting in ${path}.`)
}

/**
 * The deploy button copies the newest code, which can be later than the release it is numbered as.
 * This finds the published commit that shares the most files with the copy. Of several, the earliest
 * is safest, as a later one could leave out a change without saying so.
 */
function findStart(git, release, newest) {
  const files = (ref) => git('ls-tree', '-r', '-z', ref).split('\0').filter(Boolean)
  const mine = new Set(files('HEAD'))
  let best = { commit: release, shared: -1 }
  const later = git('rev-list', '--reverse', '--topo-order', `${release}..${newest}`)
  for (const commit of [release, ...later.split('\n').filter(Boolean)]) {
    const shared = files(commit).filter((file) => mine.has(file)).length
    if (shared > best.shared) best = { commit, shared }
  }
  return best.commit
}

/**
 * Returns null if there is nothing newer. Otherwise leaves the update committed on a new branch,
 * checked out. If your changes clash with it, puts everything back and throws.
 */
export function update(root, source = SOURCE) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const lines = (text) => text.split('\n').filter(Boolean)

  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  if (!parse(version)) throw new UpdateError(`package.json has no usable version: ${version}`)
  // Only plain versions count, so a test release is never picked up.
  const releases = lines(git('ls-remote', '--tags', '--refs', source))
    .map((line) => line.split('refs/tags/')[1])
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
  const newest = releases.reduce((best, tag) => (isNewer(tag, best) ? tag : best), `v${version}`)
  if (newest === `v${version}`) return null
  if (!releases.includes(`v${version}`)) {
    throw new UpdateError(`There is no release v${version} to compare with.`)
  }
  if (git('status', '--porcelain') !== '') {
    throw new UpdateError('Commit or set aside your own changes first.')
  }

  const release = `refs/pobdeck/v${version}`
  const to = `refs/pobdeck/${newest}`
  git(
    'fetch',
    '--no-tags',
    // Git's own number for all of the history, even where an earlier run fetched only the end of it.
    '--depth=2147483647',
    source,
    `+refs/tags/v${version}:${release}`,
    `+refs/tags/${newest}:${to}`,
  )
  const from = findStart(git, release, to)
  const changed = (...paths) => lines(git('diff', '--name-only', from, to, '--', ...paths))
  const patch = execFileSync(
    'git',
    [
      'diff',
      '--binary',
      '--full-index',
      from,
      to,
      '--',
      '.',
      `:(exclude)${WORKFLOWS}`,
      `:(exclude)${CONFIG}`,
    ],
    { cwd: root, maxBuffer: 512 * 1024 * 1024 },
  )

  const mine = readFileSync(join(root, CONFIG), 'utf8')
  const [base, theirs] = [from, to].map((ref) => git('show', `${ref}:${CONFIG}`))
  // Kept as it is written, comments and all, unless both have changed it.
  const config =
    mine === base
      ? theirs
      : theirs === base
        ? mine
        : `${JSON.stringify(mergeConfig(...[base, mine, theirs].map(parseJsonc)), null, 2)}\n`

  const start = git('rev-parse', 'HEAD').trim()
  const branch = `pobdeck-${newest}`
  const before = git('branch', '--show-current').trim() || start
  git('switch', '-c', branch)
  try {
    execFileSync('git', ['apply', '--3way', '--index', '--whitespace=nowarn', '-'], {
      cwd: root,
      input: patch,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    writeFileSync(join(root, CONFIG), config)
    git('add', CONFIG)
    git('commit', '-m', `Update POBdeck to ${newest}`)
  } catch (error) {
    const clashes = lines(git('diff', '--name-only', '--diff-filter=U'))
    // Safe, because nothing was uncommitted when this started.
    git('reset', '--hard', start)
    git('switch', ...(before === start ? ['--detach', start] : [before]))
    git('branch', '-D', branch)
    if (clashes.length === 0) throw error
    throw new UpdateError(
      `Your changes to these files clash with ${newest}, so nothing was changed: ${clashes.join(', ')}`,
    )
  }
  return {
    version: newest,
    branch,
    migrations: changed('migrations').length,
    workflows: changed(WORKFLOWS),
  }
}

/** What the pull request says. */
export function describeUpdate({ version, migrations, workflows }) {
  return [
    `This updates your deck to [POBdeck ${version}](https://github.com/paulobrien/pobdeck/releases/tag/${version}). Merging it deploys it, if your repo is connected to Cloudflare.`,
    'Your own changes to the code are kept.',
    migrations > 0
      ? `**It changes the database.** Before merging, open your deck and choose **Settings > Download my data**. Cloudflare can also take the database back to an earlier time.`
      : 'It does not change the database.',
    ...(workflows.length > 0
      ? [
          `GitHub does not let this workflow change workflows. Copy these from the release yourself: ${workflows.join(', ')}.`,
        ]
      : []),
  ].join('\n\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const done = update(process.cwd(), process.env.POBDECK_SOURCE || SOURCE)
    if (!done) console.log('This deck has the newest release.')
    else {
      console.log(`Updated to ${done.version} on the branch ${done.branch}.`)
      if (process.env.GITHUB_OUTPUT) {
        const end = `end-${crypto.randomUUID()}`
        appendFileSync(
          process.env.GITHUB_OUTPUT,
          `version=${done.version}\nbranch=${done.branch}\nbody<<${end}\n${describeUpdate(done)}\n${end}\n`,
        )
      }
    }
  } catch (error) {
    if (!(error instanceof UpdateError)) throw error
    console.error(error.message)
    process.exit(1)
  }
}
