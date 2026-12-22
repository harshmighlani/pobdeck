import { readMarkdown, TOO_NESTED } from '../../shared/markdown-tree.js'
import { CommandError } from '../../worker/commands/errors.js'

export interface Block {
  id: string
  text: string
}
export type BlockEdit =
  | { action: 'replace'; block: string; text: string }
  | { action: 'delete'; block: string }
  | { action: 'insert'; after?: string | undefined; text: string }

/** A short name for some text. It only has to tell the blocks of one note apart. */
function nameOf(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  }
  return `b${(hash >>> 0).toString(36)}`
}

/**
 * A note's paragraphs, headings, lists and so on. Markdown has nowhere to keep ids, so each is made
 * from the block's own words. It stays the same until those words change, wherever the block moves.
 */
export function blocksOf(markdown: string): Block[] {
  const nodes = TOO_NESTED.test(markdown) ? [] : readMarkdown(markdown).children
  const starts = nodes.map((node) => node.position!.start.offset!)
  const texts = nodes.length
    ? starts.map((start, index) => markdown.slice(index === 0 ? 0 : start, starts[index + 1]))
    : [markdown]
  const seen = new Map<string, number>()
  return texts
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => {
      const name = nameOf(text)
      const count = (seen.get(name) ?? 0) + 1
      seen.set(name, count)
      return { id: count === 1 ? name : `${name}-${count}`, text }
    })
}

/** Makes the edits in order. Every id is one the note had before any of them. */
export function editBlocks(markdown: string, edits: BlockEdit[]): string {
  const blocks = blocksOf(markdown)
  const find = (id: string) => {
    const index = blocks.findIndex((block) => block.id === id)
    if (index >= 0) return index
    throw new CommandError(
      'not_found',
      `The note has no block ${id}. Read it again with notes_list and its id.`,
    )
  }
  for (const edit of edits) {
    if (edit.action === 'insert') {
      const at =
        edit.after === undefined ? blocks.length : edit.after === 'start' ? 0 : find(edit.after) + 1
      // Several inserted after one block stay in the order they were sent.
      let next = at
      while (edit.after !== undefined && blocks[next]?.id === '') next++
      blocks.splice(next, 0, { id: '', text: edit.text.trim() })
    } else {
      const index = find(edit.block)
      const text = edit.action === 'delete' ? '' : edit.text.trim()
      // It stays in the list, so that a later edit can still be placed after it.
      blocks[index] = { id: edit.block, text }
    }
  }
  return blocks
    .map(({ text }) => text)
    .filter(Boolean)
    .join('\n\n')
}
