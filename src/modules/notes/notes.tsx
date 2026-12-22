import type { Actor } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'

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
}
/** A note without its text. */
export interface Page {
  id: string
  version: number
  title: string
  icon: string
  parent: string | null
  updatedAt: string
}

export const usePages = () => useCommand<{ pages: Page[] }>('notes_list', { outline: true })
export const addressOf = (id: string) => `#/notes/${id}`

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
  while (at?.parent) {
    const { parent } = at
    at = pages.find((page) => page.id === parent)
    if (at) around.unshift(at)
  }
  return around
}
