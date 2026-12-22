import type { Actor } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import type { LabelColour } from '../../shared/colours.js'

export type Template = 'none' | 'template' | 'daily'
export interface NoteFields {
  text: string
  title: string
  parent: string | null
  icon: string
  cover: string | null
}
export interface Note extends NoteFields {
  id: string
  version: number
  updatedAt: string
  updatedBy: Actor
  tags: string[]
  favourite: boolean
  archived: boolean
  template: Template
  /** The words around what was searched for. */
  match?: string
}
/** A note without its text. */
export interface Page {
  id: string
  version: number
  title: string
  icon: string
  parent: string | null
  tags: string[]
  favourite: boolean
  /** Also true if a note it is inside is in the archive. */
  archived: boolean
  template: Template
  /** Its date, if it is a daily note. */
  day: string | null
  createdAt: string
  updatedAt: string
}
export interface Tag {
  id: string
  /** With the tags it is inside, such as work/clients. */
  path: string
  name: string
  colour: LabelColour
  parent: string | null
  count: number
}

export const usePages = () =>
  useCommand<{ pages: Page[]; tags: Tag[] }>('notes_list', { outline: true })
export const addressOf = (id: string) => `#/notes/${id}`

/** A list of notes in place of one note: all of them, some, or those with a tag. */
export const viewOf = (view: 'favourites' | 'daily' | 'templates' | 'archive' | `tag:${string}`) =>
  `#/notes/${view}`
export const isView = (path: string) =>
  ['', 'favourites', 'daily', 'templates', 'archive'].includes(path) || path.startsWith('tag:')

export interface TreePage extends Page {
  depth: number
}

/** The pages with each one's own pages after it. */
export function inTree(pages: Page[]): TreePage[] {
  const inside = Map.groupBy(pages, ({ parent }) => parent)
  const list = (parent: string | null, depth: number): TreePage[] =>
    (inside.get(parent) ?? []).flatMap((page) => [{ ...page, depth }, ...list(page.id, depth + 1)])
  return list(null, 0)
}

/** The pages around one, from the top. */
export function pagesAround(pages: Page[], id: string): Page[] {
  const around: Page[] = []
  let at = pages.find((page) => page.id === id)
  while (at?.parent && around.length < pages.length) {
    const { parent } = at
    at = pages.find((page) => page.id === parent)
    if (at) around.unshift(at)
  }
  return around
}
