import { Extension, type Editor, type Range } from '@tiptap/core'
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import {
  Code,
  Heading2,
  Heading3,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Table,
  TextQuote,
  type LucideIcon,
} from 'lucide-react'

export interface SlashItem {
  label: string
  /** Other words that find it. */
  also: string
  icon: LucideIcon
  run(editor: Editor, range: Range, listener: SlashListener): void
}

const on = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range)

export const SLASH_ITEMS: SlashItem[] = [
  {
    label: 'Heading',
    also: 'title h2',
    icon: Heading2,
    run: (e, r) => on(e, r).setHeading({ level: 2 }).run(),
  },
  {
    label: 'Small heading',
    also: 'title h3',
    icon: Heading3,
    run: (e, r) => on(e, r).setHeading({ level: 3 }).run(),
  },
  {
    label: 'List',
    also: 'bullet points',
    icon: List,
    run: (e, r) => on(e, r).toggleBulletList().run(),
  },
  {
    label: 'Numbered list',
    also: 'ordered',
    icon: ListOrdered,
    run: (e, r) => on(e, r).toggleOrderedList().run(),
  },
  {
    label: 'Tick list',
    also: 'checklist todo task',
    icon: ListChecks,
    run: (e, r) => on(e, r).toggleTaskList().run(),
  },
  {
    label: 'Quote',
    also: 'blockquote',
    icon: TextQuote,
    run: (e, r) => on(e, r).setBlockquote().run(),
  },
  { label: 'Code', also: 'block pre', icon: Code, run: (e, r) => on(e, r).setCodeBlock().run() },
  {
    label: 'Table',
    also: 'grid rows columns',
    icon: Table,
    run: (e, r) => on(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    label: 'Line',
    also: 'divider rule separator',
    icon: Minus,
    run: (e, r) => on(e, r).setHorizontalRule().run(),
  },
  {
    label: 'Link',
    also: 'note page address url',
    icon: Link,
    run: (e, r, listener) => {
      on(e, r).run()
      listener.openLink()
    },
  },
  {
    label: 'Plain text',
    also: 'paragraph normal',
    icon: Pilcrow,
    run: (e, r) => on(e, r).setParagraph().run(),
  },
]

const matching = (query: string) => {
  const wanted = query.toLowerCase()
  return SLASH_ITEMS.filter(({ label, also }) =>
    `${label} ${also}`
      .toLowerCase()
      .split(' ')
      .some((word) => word.startsWith(wanted)),
  )
}

export type SlashMenu = SuggestionProps<SlashItem, SlashItem>

/** Tells the page when to show the menu, and passes on the keys pressed while it is open. */
export interface SlashListener {
  show(menu: SlashMenu | null): void
  handleKey(event: KeyboardEvent): boolean
  openLink(): void
}

/** Typing / at the start of a word offers the kinds of block. */
export const slashMenu = (listener: () => SlashListener) =>
  Extension.create({
    name: 'slashMenu',
    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem, SlashItem>({
          editor: this.editor,
          char: '/',
          // Table cells hold only words, and in code a slash is a slash.
          allow: ({ state, range }) => {
            const at = state.doc.resolve(range.from)
            for (let depth = at.depth; depth > 0; depth--) {
              if (['table', 'codeBlock'].includes(at.node(depth).type.name)) return false
            }
            return true
          },
          items: ({ query }) => matching(query),
          command: ({ editor, range, props: item }) => item.run(editor, range, listener()),
          render: () => ({
            onStart: (menu) => listener().show(menu),
            onUpdate: (menu) => listener().show(menu),
            onExit: () => listener().show(null),
            onKeyDown: ({ event }) => listener().handleKey(event),
          }),
        }),
      ]
    },
  })
