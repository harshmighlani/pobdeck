import { readExported } from '../../app/exported.js'
import { useRef, useSyncExternalStore, type ChangeEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck, type ExportedRecord } from '../../app/deck.js'
import { Menu } from '../../app/menu.js'
import { addPicture } from '../../app/modules.js'
import { saveFile } from '../../app/save-file.js'
import { unzip } from '../../shared/unzip.js'
import { zip, type ZipFile } from '../../shared/zip.js'
import { addOnce } from './add.js'
import { exportedNotes } from './export.js'
import { readFile } from './files.js'
import { MAX_NOTES, MAX_TAGS, MAX_TEXT } from './limits.js'
import { isHidden, isNote, isPicture, VaultReader, writeVault, type ImportedNote } from './vault.js'

type Say = (progress: string) => void

/** A file from a folder or a ZIP. */
interface Source {
  path: string
  read(): Promise<Blob>
}
/** What is left to add. It is kept if the connection fails, to carry on from there. */
interface Waiting {
  notes: ImportedNote[]
  total: number
  said: string
}

const fromFolder = (files: File[]): Source[] =>
  files.map((file) => ({ path: file.webkitRelativePath || file.name, read: async () => file }))

async function fromZip(file: Blob): Promise<Source[]> {
  const entries = unzip(new Uint8Array(await file.arrayBuffer()))
  const sources = entries.map(({ name, read }) => ({
    path: name,
    read: async () => new Blob([await read()]),
  }))
  // Notion puts a large export in ZIPs inside the ZIP.
  const inner = sources.filter(({ path }) => /\.zip$/i.test(path))
  if (inner.length === 0 || sources.some(({ path }) => isNote(path))) return sources
  return (await Promise.all(inner.map(async ({ read }) => fromZip(await read())))).flat()
}

/** Takes off the one folder that everything is in, and gives its name. */
function withoutRoot(sources: Source[]): { name: string; sources: Source[] } {
  const [first = ''] = sources[0]?.path.split('/') ?? []
  const isShared = sources.every(({ path }) => path.startsWith(`${first}/`))
  return isShared && first
    ? {
        name: first,
        sources: sources.map((source) => ({
          ...source,
          path: source.path.slice(first.length + 1),
        })),
      }
    : { name: '', sources }
}

/** Two files can have one path, if they come from ZIPs inside a ZIP. Both are wanted. */
function apart(sources: Source[]): Source[] {
  const seen = new Set<string>()
  return sources.map((source) => {
    const [, start = '', type = ''] = /^(.*?)(\.[^./]*)?$/s.exec(source.path)!
    let { path } = source
    for (let count = 2; seen.has(path.toLowerCase()); count++) path = `${start} ${count}${type}`
    seen.add(path.toLowerCase())
    return { ...source, path }
  })
}

/** Older apps on Windows save in other ways than UTF-8. */
async function readText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const decode = (encoding: string, fatal = false) =>
    new TextDecoder(encoding, { fatal }).decode(bytes)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode('utf-16le')
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode('utf-16be')
  try {
    return decode('utf-8', true)
  } catch {
    return decode('windows-1252')
  }
}

const readOutline = () =>
  runCommand<{ pages: { id: string }[]; tags: { path: string }[] }>('notes_list', {
    outline: true,
  })

function checkSpace(adding: number, there: number) {
  if (adding + there > MAX_NOTES) {
    throw new Error(
      `This would add ${adding} notes to the ${there} here, and a deck holds up to ${MAX_NOTES}. Nothing was added.`,
    )
  }
}

/** Takes tags off the notes once the deck would have no room for them, and gives their names. */
function limitTags(notes: ImportedNote[], existing: string[]): string[] {
  const known = new Set(existing.map((path) => path.toLowerCase()))
  const leftOut = new Set<string>()
  for (const note of notes) {
    note.tags = note.tags.filter((path) => {
      const names = path.toLowerCase().split('/')
      const wanted = names
        .map((_, index) => names.slice(0, index + 1).join('/'))
        .filter((name) => !known.has(name))
      if (known.size + wanted.length > MAX_TAGS) {
        leftOut.add(path)
        return false
      }
      for (const name of wanted) known.add(name)
      return true
    })
  }
  return [...leftOut]
}

/** Kept outside the page, so that leaving it does not lose track of an import part way. */
interface Progress {
  said: string
  waiting: Waiting | null
  adding: boolean
}
let progress: Progress = { said: '', waiting: null, adding: false }
const listeners = new Set<() => void>()
function report(changes: Partial<Progress>) {
  progress = { ...progress, ...changes }
  listeners.forEach((listener) => listener())
}
const useProgress = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => progress,
  )
window.addEventListener('beforeunload', (event) => {
  if (progress.adding || progress.waiting) event.preventDefault()
})
const setSaid = (said: string) => report({ said })

async function readSources(all: Source[], fallback: string, say: Say): Promise<Waiting> {
  const { name, sources } = withoutRoot(all.filter(({ path }) => !isHidden(path)))
  const texts = apart(sources.filter(({ path }) => isNote(path)))
  if (texts.length === 0) throw new Error('There are no Markdown files in this.')
  const { pages, tags } = await readOutline()
  checkSpace(texts.length, pages.length)
  say(`Reading ${texts.length} notes…`)
  const files = []
  for (const { path, read } of texts) files.push({ path, text: await readText(await read()) })
  const pictures = new Map(
    sources.filter(({ path }) => isPicture(path)).map((source) => [source.path, source]),
  )
  const reader = new VaultReader(files, [...pictures.keys()], name || fallback)

  // Some folders become notes too, so this is counted before any picture is added.
  const planned = reader.read()
  checkSpace(planned.notes.length, pages.length)
  const added = new Map<string, string>()
  const failed: string[] = []
  const used = addPicture ? planned.pictures : []
  for (const [index, path] of used.entries()) {
    say(`Adding picture ${index + 1} of ${used.length}…`)
    try {
      const picture = await pictures.get(path)!.read()
      const type = picture.type || TYPES[path.split('.').at(-1)!.toLowerCase()] || ''
      added.set(path, await addPicture!(new File([picture], path.split('/').at(-1)!, { type })))
    } catch (error) {
      console.error(`${path} could not be added`, error)
      failed.push(path)
    }
  }
  const { notes, tooLong } = reader.read((path) => added.get(path))
  const leftOut = limitTags(
    notes,
    tags.map(({ path }) => path),
  )
  return {
    notes,
    total: notes.length,
    said: [
      failed.length > 0 && `These pictures could not be added: ${list(failed)}.`,
      tooLong.length > 0 && `These notes are too long, so only their names were: ${list(tooLong)}.`,
      leftOut.length > 0 &&
        `A deck holds up to ${MAX_TAGS} tags, so these were left out: ${list(leftOut)}.`,
    ]
      .filter(Boolean)
      .join(' '),
  }
}

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
}
const LISTED = 10
const list = (paths: string[]) =>
  paths.length > LISTED
    ? `${paths.slice(0, LISTED).join(', ')} and ${paths.length - LISTED} more`
    : paths.join(', ')

/** Every note as a Markdown file, with its pictures, for Obsidian and other apps. */
async function collect(say: Say): Promise<ZipFile[]> {
  const read = (type: string) => readExported(type, (count) => say(`Read ${count}…`))
  const notes = exportedNotes({ note: await read('note'), 'note tag': await read('note tag') })
  const ids = new Set(
    notes.flatMap(({ text }) =>
      [...text.matchAll(/\/files\/images\/([\w-]+)/g)].map(([, id]) => id!),
    ),
  )
  const files: ZipFile[] = []
  const pictures = new Map<string, string>()
  for (const [index, id] of [...ids].entries()) {
    say(`Copying picture ${index + 1} of ${ids.size}…`)
    const response = await fetch(`/files/images/${id}`)
    // One that was deleted leaves its link as it is.
    if (response.status === 404) continue
    if (!response.ok)
      throw new Error('A picture could not be read, so nothing was saved. Try again.')
    const name = `pictures/${id}.${response.headers.get('Content-Type')?.split('/')[1] ?? 'bin'}`
    pictures.set(id, name)
    files.push({ name, bytes: new Uint8Array(await response.arrayBuffer()) })
  }
  const written = writeVault(notes, pictures)
  return [
    ...written.map(({ path, text }) => ({ name: path, bytes: new TextEncoder().encode(text) })),
    ...files,
  ]
}

/** Brings notes in from other apps, and takes them out again. */
export function Files() {
  const single = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const packed = useRef<HTMLInputElement>(null)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const { said, waiting, adding } = useProgress()

  async function add(all: Waiting) {
    let { notes } = all
    report({ adding: true, waiting: null })
    try {
      while (notes.length > 0) {
        setSaid(`Adding note ${all.total - notes.length + 1} of ${all.total}…`)
        await addOnce({ ...notes[0]! })
        notes = notes.slice(1)
      }
    } catch (failure) {
      setSaid(`Added ${all.total - notes.length} of ${all.total} notes.`)
      throw failure
    } finally {
      report({ adding: false, waiting: notes.length > 0 ? { ...all, notes } : null })
      if (notes.length < all.notes.length) await refresh()
    }
    const count = all.total === 1 ? '1 note' : `${all.total} notes`
    setSaid(`Added ${count}. ${all.said}`.trim())
  }

  const choose =
    (read: (files: File[]) => Promise<Waiting>) => (event: ChangeEvent<HTMLInputElement>) => {
      const files = [...(event.target.files ?? [])]
      // So that choosing the same file again counts as a change.
      event.target.value = ''
      if (files.length === 0) return
      report({ said: '', waiting: null })
      void run(async () => add(await read(files)))
    }

  async function readSingle(files: File[]): Promise<Waiting> {
    const notes = await Promise.all(
      files.map(async (file) => ({
        id: crypto.randomUUID(),
        parent: null,
        tags: [],
        ...readFile(file.name, await readText(file)),
      })),
    )
    const long = notes.findIndex(({ text }) => text.length > MAX_TEXT)
    if (long >= 0) {
      throw new Error(
        `${files[long]!.name} is too long. A note can be up to ${MAX_TEXT.toLocaleString()} characters, so nothing was added.`,
      )
    }
    return { notes, total: notes.length, said: '' }
  }

  const save = () =>
    run(async () => {
      const now = new Date()
      const parts = zip(await collect(setSaid), now)
      saveFile(
        `notes-${now.toISOString().slice(0, 10)}.zip`,
        new Blob(parts, { type: 'application/zip' }),
      )
      setSaid('Saved to your downloads.')
    })

  return (
    <div className="grid gap-2">
      <input
        ref={single}
        type="file"
        accept=".md,.markdown,.txt"
        multiple
        hidden
        onChange={choose(readSingle)}
      />
      <input
        ref={folder}
        type="file"
        webkitdirectory=""
        hidden
        onChange={choose((files) => readSources(fromFolder(files), 'Imported notes', setSaid))}
      />
      <input
        ref={packed}
        type="file"
        accept=".zip"
        hidden
        onChange={choose(async ([file]) =>
          readSources(await fromZip(file!), file!.name.replace(/\.zip$/i, ''), setSaid),
        )}
      />
      <div className="flex flex-wrap gap-2">
        {busy || adding ? (
          <button type="button" className="pds-button" disabled>
            Working…
          </button>
        ) : (
          <>
            <Menu
              label="Import notes"
              className="pds-button"
              items={[
                { label: 'Markdown files', run: () => single.current?.click() },
                { label: 'A folder, such as from Obsidian', run: () => folder.current?.click() },
                { label: 'A ZIP, such as from Notion', run: () => packed.current?.click() },
              ]}
            >
              Import notes
            </Menu>
            <button type="button" className="pds-button" onClick={() => void save()}>
              Save all as Markdown
            </button>
          </>
        )}
        {!busy && !adding && waiting && (
          <button
            type="button"
            className="pds-button pds-button-primary"
            onClick={() => void run(() => add(waiting))}
          >
            Carry on
          </button>
        )}
      </div>
      <p className="pds-hint" role="status">
        {said}
      </p>
      <ErrorMessage error={error} />
    </div>
  )
}
