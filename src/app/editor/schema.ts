import { Node, type Extensions } from '@tiptap/core'
import { Code } from '@tiptap/extension-code'
import { Heading } from '@tiptap/extension-heading'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { StarterKit } from '@tiptap/starter-kit'

/** Something the editor cannot change, such as a footnote. It can be moved or deleted. */
const source = (name: string, inline: boolean) =>
  Node.create({
    name,
    group: inline ? 'inline' : 'block',
    inline,
    atom: true,
    addAttributes: () => ({ source: { default: '', rendered: false } }),
    renderHTML: ({ node }) => ['code', { 'data-source': '' }, String(node.attrs.source)],
  })

/** Drawn as the deck draws headings, with the real level kept for copying and pasting. */
const DeckHeading = Heading.extend({
  parseHTML() {
    const kept = [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `[data-level="${level}"]`,
      attrs: { level },
      priority: 60,
    }))
    return [...kept, ...(this.parent?.() ?? [])]
  },
  renderHTML({ node }) {
    const level = Number(node.attrs.level)
    return [level <= 2 ? 'h3' : 'h4', { 'data-level': level }, 0]
  },
})

// The deck's content policy blocks style attributes, so alignment is a data attribute.
const align = {
  align: {
    default: null,
    parseHTML: (element: { getAttribute(name: string): string | null }) =>
      element.getAttribute('data-align'),
    renderHTML: ({ align }: Record<string, unknown>) => (align ? { 'data-align': align } : {}),
  },
}
// Markdown cells hold one line each and cannot be joined.
const cell = { content: 'paragraph', addAttributes: () => align }

export const extensions: Extensions = [
  StarterKit.configure({
    code: false,
    heading: false,
    underline: false,
    link: {
      openOnClick: false,
      defaultProtocol: 'https',
      // Otherwise names such as notes.md become links.
      shouldAutoLink: (url) => /^https?:\/\//i.test(url),
    },
  }),
  Code.extend({ excludes: '' }),
  DeckHeading,
  TaskList,
  TaskItem.configure({ nested: true }),
  Table.extend({
    renderHTML: () => ['div', { class: 'deck-prose-table' }, ['table', ['tbody', 0]]],
  }),
  TableRow,
  TableHeader.extend(cell),
  TableCell.extend(cell),
  source('sourceBlock', false),
  source('sourceText', true),
]
