import { withoutMarks } from '../../shared/markdown.js'
import { pictureId } from '../../shared/pictures.js'
import { cut, fileName, readFile, writeFile } from './files.js'
import {
  MAX_DEPTH,
  MAX_TAG_LEVELS,
  MAX_TAG_NAME,
  MAX_TAGS_EACH,
  MAX_TEXT,
  MAX_TITLE,
} from './limits.js'

/** A folder of Markdown, as Obsidian keeps one and Notion exports one. */
export interface VaultFile {
  path: string
  text: string
}
export interface ImportedNote {
  id: string
  title: string
  text: string
  /** Null only for the note that holds all the rest. */
  parent: string | null
  tags: string[]
}
export interface Vault {
  notes: ImportedNote[]
  /** Paths of the pictures that the notes show. */
  pictures: string[]
  /** Paths of notes that were too long, and so are only named. */
  tooLong: string[]
}

export const isNote = (path: string) => /\.(md|markdown)$/i.test(path)
export const isPicture = (path: string) => /\.(png|jpe?g|gif|webp|avif)$/i.test(path)
/** Settings and rubbish that apps keep beside the notes. */
export const isHidden = (path: string) =>
  path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX')

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')
const withoutType = (path: string) => path.replace(/\.[^./]*$/, '')
/** Notion ends every name with an id. */
const cleanName = (path: string) =>
  withoutType(path.split('/').at(-1)!).replace(/ [0-9a-f]{32}$/i, '')
const keyOf = (path: string) => path.normalize('NFC').toLowerCase()

/** Follows `..` and `.`, from a folder. */
function join(folder: string, path: string): string {
  const parts = path.startsWith('/') || folder === '' ? [] : folder.split('/')
  for (const part of path.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.' && part !== '') parts.push(part)
  }
  return parts.join('/')
}

const CODE = /(^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\2[^\n]*$|(`+)(?!`)[^\n]*?[^`\n]\3(?!`))/m
/** Changes text but leaves code in it alone. */
function outsideCode(text: string, change: (part: string) => string): string {
  let rest = text
  let done = ''
  for (let found = CODE.exec(rest); found; found = CODE.exec(rest)) {
    done += change(rest.slice(0, found.index)) + found[0]
    rest = rest.slice(found.index + found[0].length)
  }
  return done + change(rest)
}

/** Finds files by the ways that notes name them: a path from the note, from the top, or a name. */
class Index {
  readonly #paths = new Map<string, string>()
  readonly #names = new Map<string, string>()
  constructor(paths: string[]) {
    // Of several with one name, the nearest to the top is meant.
    for (const path of paths.toSorted((a, b) => b.split('/').length - a.split('/').length)) {
      const name = path.split('/').at(-1)!
      for (const [map, key] of [
        [this.#paths, path],
        [this.#names, name],
      ] as const) {
        map.set(keyOf(key), path)
        if (isNote(path)) map.set(keyOf(withoutType(key)), path)
      }
    }
  }
  find(target: string, folder: string): string | undefined {
    return (
      this.#paths.get(keyOf(join(folder, target))) ??
      this.#paths.get(keyOf(join('', target))) ??
      this.#names.get(keyOf(target))
    )
  }
}

/** Properties at the top of a file. Tags and the title are used, and the rest is kept as code. */
function readProperties(content: string) {
  const text = content.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')
  const found = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text)
  if (!found) return { text, tags: [], title: '', rest: '' }
  const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, '$2')
  const values = new Map<string, string[]>()
  const kept: string[] = []
  // Each property is a line, and any lines after it that are set in or start a list.
  for (const block of found[1]!.split(/\n(?![\s-])/)) {
    const [line = '', ...items] = block.split('\n')
    const [, name = '', value = ''] = /^([^:]+):\s*(.*)$/.exec(line) ?? []
    const key = name.trim().toLowerCase()
    if (key !== 'tags' && key !== 'tag' && key !== 'title') {
      if (block.trim()) kept.push(block)
      continue
    }
    const listed = items.map((item) => item.replace(/^\s*-\s*/, ''))
    const here = key === 'title' ? [value] : value.replace(/^\[|\]$/g, '').split(',')
    values.set(key, [...here, ...listed].map(unquote).filter(Boolean))
  }
  const [title = ''] = values.get('title') ?? []
  // Too long for a title, so it is kept with the rest.
  if (title.length > MAX_TITLE) kept.push(`title: ${title}`)
  return {
    text: text.slice(found[0].length),
    tags: [...(values.get('tags') ?? []), ...(values.get('tag') ?? [])],
    title: cut(title, MAX_TITLE),
    rest: kept.join('\n'),
  }
}

const INLINE_TAG = /(?<=^|\s)#([\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gmu
function tidyTags(tags: string[]): string[] {
  const seen = new Map<string, string>()
  for (const tag of tags) {
    const path = tag
      .replace(/^#/, '')
      .split('/')
      .map((name) => name.trim().replace(/\s+/g, ' '))
      .map((name) => cut(name, MAX_TAG_NAME).trim())
      .filter(Boolean)
      .slice(0, MAX_TAG_LEVELS)
      .join('/')
    if (path && !seen.has(path.toLowerCase())) seen.set(path.toLowerCase(), path)
  }
  return [...seen.values()].slice(0, MAX_TAGS_EACH)
}

const decode = (address: string) => {
  try {
    return decodeURIComponent(address)
  } catch {
    return address
  }
}
const inLabel = (text: string) => text.replace(/[\\[\]]/g, '\\$&')
const LINK = /(!?)\[((?:\\.|[^\]\\])*)\]\((<[^>\n]+>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"\n]*")?\)/g
const WIKI_LINK = /(!?)\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g

/**
 * Turns the files into notes, with the same ids each time it is asked. `addressOf` gives where a
 * picture is once it has been added. One without an address keeps the words that named it.
 */
export class VaultReader {
  readonly #files: VaultFile[]
  readonly #index: Index
  readonly #notes = new Map<string, { id: string; title: string; parent: string | null }>()
  /** Folders without a note of their own. */
  readonly #folders: ImportedNote[] = []
  readonly #root: ImportedNote
  readonly #read: Map<string, ReturnType<typeof readProperties>>

  constructor(files: VaultFile[], pictures: string[], name: string) {
    this.#files = files
    this.#index = new Index([...files.map(({ path }) => path), ...pictures])
    this.#read = new Map(files.map(({ path, text }) => [path, readProperties(text)]))
    const title = cut(name, MAX_TITLE) || 'Imported notes'
    this.#root = { id: crypto.randomUUID(), title, text: '', parent: null, tags: [] }
    this.#place()
  }

  /** Gives every note an id, and the note for its folder as the one around it. */
  #place() {
    const byFolder = new Map<string, { id: string; depth: number }>([
      ['', { id: this.#root.id, depth: 1 }],
    ])
    const paths = new Map(this.#files.map(({ path }) => [keyOf(path), path]))
    const ids = new Map(this.#files.map(({ path }) => [path, crypto.randomUUID() as string]))
    /** The note that a folder is, beside it as in Notion, or in it with its name. */
    const noteOf = (folder: string) => {
      const name = folder.split('/').at(-1)!
      const named = this.#files.find(
        ({ path }) =>
          folderOf(path) === folderOf(folder) && cleanName(path) === cleanName(`${folder}.x`),
      )?.path
      // One file can suit two folders, as in a/a.md beside a/a/, but it is the note for only one.
      return [
        paths.get(keyOf(`${folder}.md`)),
        paths.get(keyOf(`${folder}/${name}.md`)),
        named,
      ].find((path) => path !== undefined && !this.#notes.has(path))
    }
    const around = (folder: string): { id: string; depth: number } => {
      const known = byFolder.get(folder)
      if (known) return known
      const outside = around(folderOf(folder))
      // Past what the deck allows, notes go in the deepest one that can hold them.
      if (outside.depth >= MAX_DEPTH - 1) {
        byFolder.set(folder, outside)
        return outside
      }
      const own = noteOf(folder)
      const id = own ? ids.get(own)! : crypto.randomUUID()
      const place = { id, depth: outside.depth + 1 }
      byFolder.set(folder, place)
      if (own) this.#notes.set(own, { id, title: '', parent: outside.id })
      else {
        const title = cut(cleanName(`${folder}.x`), MAX_TITLE)
        this.#folders.push({ id, title, text: '', parent: outside.id, tags: [] })
      }
      return place
    }
    for (const { path } of this.#files) {
      const { id } = around(folderOf(path))
      if (!this.#notes.has(path))
        this.#notes.set(path, { id: ids.get(path)!, title: '', parent: id })
    }
    for (const { path } of this.#files) {
      const { text, title } = this.#read.get(path)!
      this.#notes.get(path)!.title = title || readFile(`${cleanName(path)}.md`, text).title
    }
  }

  read(addressOf: (picture: string) => string | undefined = () => undefined): Vault {
    const used = new Set<string>()
    const tooLong: string[] = []
    const notes = this.#files.map(({ path }): ImportedNote => {
      const { id, title, parent } = this.#notes.get(path)!
      const { tags, rest, ...file } = this.#read.get(path)!
      const heading = readFile('', file.text)
      const body = heading.title === title ? heading.text : file.text.trim()
      const found = [...tags]
      let text = outsideCode(body, (part) => {
        for (const [, tag] of part.matchAll(INLINE_TAG)) found.push(tag!)
        return this.#link(part, folderOf(path), used, addressOf)
      })
      if (rest) text = `${text}\n\n\`\`\`yaml\n${rest}\n\`\`\``.trim()
      if (text.length > MAX_TEXT) {
        tooLong.push(path)
        text = `This note was too long to import. It is in the file \`${path.replaceAll('`', '')}\`.`
      }
      return { id, title, text, parent, tags: tidyTags(found) }
    })
    const all = [this.#root, ...this.#folders, ...notes]
    const ordered = this.#inOrder(all)
    // This should never happen, and if it did then notes would be missing without a word.
    if (ordered.length < all.length) throw new Error('These folders could not be read.')
    return {
      notes: ordered,
      pictures: [...used],
      tooLong,
    }
  }

  /** Each after the one it is inside, so that they can be added one at a time. */
  #inOrder(notes: ImportedNote[]): ImportedNote[] {
    const inside = Map.groupBy(notes, ({ parent }) => parent)
    const list = (parent: string | null): ImportedNote[] =>
      (inside.get(parent) ?? []).flatMap((note) => [note, ...list(note.id)])
    return list(null)
  }

  #link(
    text: string,
    folder: string,
    used: Set<string>,
    addressOf: (picture: string) => string | undefined,
  ): string {
    const point = (target: string, label: string, whole: string, coded = false) => {
      // An address can have a # of its own, written %23, so it is split before it is decoded.
      const [place = ''] = target.split('#')
      const path = place && this.#index.find((coded ? decode(place) : place).trim(), folder)
      if (!path) return whole
      if (isPicture(path)) {
        used.add(path)
        const address = addressOf(path)
        // Obsidian gives a width where other apps give a description.
        const alt = /^\d+(x\d+)?$/.test(label) || label === target ? '' : label
        return address ? `![${alt}](${address})` : whole
      }
      const { id, title } = this.#notes.get(path)!
      return `[${label === target ? inLabel(title) : label}](#/notes/${id})`
    }
    return text
      .replace(WIKI_LINK, (whole, _embed, target: string, label?: string) =>
        point(target.replace(/\\$/, ''), label === undefined ? target : inLabel(label), whole),
      )
      .replace(LINK, (whole, _embed, label: string, address: string) => {
        const target = address.replace(/^<|>$/g, '')
        return /^([a-z][\w+.-]*:|#|\/files\/|\/\/)/i.test(target)
          ? whole
          : point(target, label || target, whole, true)
      })
  }
}

export interface ExportedNote {
  id: string
  title: string
  text: string
  parent: string | null
  tags: string[]
}

const encodePath = (path: string) =>
  path
    .split('/')
    .map((part) =>
      encodeURIComponent(part.toWellFormed()).replace(
        /[()]/g,
        (mark) => `%${mark.charCodeAt(0).toString(16)}`,
      ),
    )
    .join('/')

/**
 * The files for some notes, with those inside a note in a folder of its name. `pictures` gives the
 * path of each picture from the same place, so that links to it can be written.
 */
export function writeVault(notes: ExportedNote[], pictures: Map<string, string>): VaultFile[] {
  const byId = new Map(notes.map((note) => [note.id, note]))
  const inside = Map.groupBy(notes, ({ parent }) => (parent && byId.has(parent) ? parent : null))
  const paths = new Map<string, string>()
  const place = (parent: string | null, folder: string) => {
    const used = new Set<string>()
    for (const note of inside.get(parent) ?? []) {
      if (paths.has(note.id)) continue
      const words = note.title || withoutMarks(note.text).trim().split('\n')[0]!
      const name = withoutType(fileName(words))
      // Windows treats names that differ only in case as the same.
      let own = name
      for (let count = 2; used.has(own.toLowerCase()); count++) own = `${name} ${count}`
      used.add(own.toLowerCase())
      paths.set(note.id, `${folder}${own}`)
      place(note.id, `${folder}${own}/`)
    }
  }
  place(null, '')
  // Two notes that are inside each other are not inside anything that was placed.
  for (const { id, parent } of notes) {
    if (paths.has(id)) continue
    const at = inside.get(parent)!.findIndex((note) => note.id === id)
    inside.set(null, [...(inside.get(null) ?? []), ...inside.get(parent)!.splice(at, 1)])
    paths.clear()
    place(null, '')
  }

  return notes.flatMap((note) => {
    const path = paths.get(note.id)
    if (path === undefined) return []
    const up = '../'.repeat(path.split('/').length - 1)
    const text = outsideCode(note.text, (part) =>
      part.replace(/\]\((#\/notes\/([\w-]+)|\/files\/images\/[\w-]+)\)/g, (whole, address, id) => {
        const target = id
          ? paths.has(id) && `${paths.get(id)}.md`
          : pictures.get(pictureId(address) ?? '')
        return target ? `](${encodePath(up + target).replaceAll('%2E', '.')})` : whole
      }),
    )
    const tags = note.tags.map((tag) => `  - ${JSON.stringify(tag)}\n`).join('')
    const properties = tags && `---\ntags:\n${tags}---\n\n`
    return [{ path: `${path}.md`, text: properties + writeFile({ title: note.title, text }) }]
  })
}
