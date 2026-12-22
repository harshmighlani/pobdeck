import { type Editor, Mark, markInputRule, Node, type Extensions } from '@tiptap/core'
import { Code } from '@tiptap/extension-code'
import { Heading } from '@tiptap/extension-heading'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TextSelection } from '@tiptap/pm/state'
import { StarterKit } from '@tiptap/starter-kit'
import { pictureId } from '../../shared/pictures.js'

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

/** Words marked ==like this==. */
const Highlight = Mark.create({
  name: 'highlight',
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: () => ['mark', 0],
  addInputRules() {
    return [markInputRule({ find: /(?:^|\s)(==(?!\s)([^=]+)==)$/, type: this.type })]
  },
  addKeyboardShortcuts() {
    return { 'Mod-Shift-h': () => this.editor.commands.toggleMark(this.name) }
  },
})

type Attributed = { getAttribute(name: string): string | null }

/** One of the deck's own pictures. It sits in a line of text, as Markdown has it. */
const Picture = Node.create({
  name: 'picture',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: {}, alt: { default: '' }, title: { default: null } }),
  parseHTML: () => [
    {
      tag: 'img[src]',
      // One copied from another site is left behind. See `pictureId`.
      getAttrs: (element) =>
        pictureId((element as unknown as Attributed).getAttribute('src') ?? '') ? null : false,
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
})

const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'calloutTitle block+',
  defining: true,
  isolating: false,
  addAttributes: () => ({
    kind: {
      default: 'note',
      parseHTML: (element: Attributed) => element.getAttribute('data-callout'),
      renderHTML: ({ kind }: Record<string, unknown>) => ({ 'data-callout': kind }),
    },
    fold: {
      default: '',
      parseHTML: (element: Attributed) => element.getAttribute('data-fold') ?? '',
      renderHTML: ({ fold }: Record<string, unknown>) => ({ 'data-fold': fold }),
    },
  }),
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes, 0],
})

const CalloutTitle = Node.create({
  name: 'calloutTitle',
  content: 'inline*',
  defining: true,
  parseHTML: () => [{ tag: 'p[data-callout-title]', priority: 60 }],
  renderHTML: () => ['p', { 'data-callout-title': '' }, 0],
  addKeyboardShortcuts() {
    const inTitle = () => this.editor.isActive(this.name)
    return {
      // The words after the cursor go to the start of the text.
      Enter: () => {
        if (!inTitle()) return false
        return this.editor.commands.command(({ tr, state }) => {
          const { $from, to } = state.selection
          const end = $from.end()
          const rest = state.doc.slice(Math.min(to, end), end).content
          tr.delete($from.pos, end)
          const start = tr.mapping.map($from.after())
          const next = tr.doc.nodeAt(start)
          if (rest.size > 0 || !next?.isTextblock) {
            tr.insert(start, state.schema.nodes.paragraph!.create(null, rest))
          }
          tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)))
          return true
        })
      },
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection
        if (!inTitle() || !empty || $from.parentOffset > 0) return false
        return unwrapCallout(this.editor, $from.before(-1))
      },
    }
  },
})

/** Turns a callout back into ordinary text. */
export function unwrapCallout(editor: Editor, at: number): boolean {
  return editor.commands.command(({ tr, state }) => {
    const node = state.doc.nodeAt(at)
    if (node?.type.name !== 'callout') return false
    const [title, ...body] = node.children
    const words = title!.content.size > 0
    const first = words ? [state.schema.nodes.paragraph!.create(null, title!.content)] : []
    tr.replaceWith(at, at + node.nodeSize, [...first, ...body])
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)))
    return true
  })
}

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
  Highlight,
  Picture,
  Callout,
  CalloutTitle,
  source('sourceBlock', false),
  source('sourceText', true),
]
