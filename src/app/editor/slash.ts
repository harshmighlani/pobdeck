import { Extension, type Editor, type Range } from '@tiptap/core'
import { PluginKey, type EditorState } from '@tiptap/pm/state'
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import {
  ChevronRight,
  Code,
  FilePlus,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Info,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Table,
  TextQuote,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { setKind, wrapInCallout, type Kind } from './block-actions.js'

export interface MenuChoice {
  label: string
  /** Choices with the same one are listed under it. */
  group?: string
  /** What can be typed in place of choosing it. */
  hint?: string
  icon: LucideIcon
  run(editor: Editor, range: Range, listener: MenuListener): void
}
interface SlashItem extends MenuChoice {
  /** Other words that find it. */
  also: string
}

const on = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range)
const kind =
  (kind: Kind): MenuChoice['run'] =>
  (editor, range) => {
    on(editor, range).run()
    setKind(editor, kind)
  }

const SLASH_ITEMS: SlashItem[] = [
  {
    group: 'Text',
    label: 'Heading',
    hint: '##',
    also: 'title h2',
    icon: Heading2,
    run: kind('heading2'),
  },
  {
    group: 'Text',
    label: 'Large heading',
    hint: '#',
    also: 'title h1',
    icon: Heading1,
    run: kind('heading1'),
  },
  {
    group: 'Text',
    label: 'Small heading',
    hint: '###',
    also: 'title h3',
    icon: Heading3,
    run: kind('heading3'),
  },
  {
    group: 'Text',
    label: 'Plain text',
    also: 'paragraph normal',
    icon: Pilcrow,
    run: kind('text'),
  },
  {
    group: 'Lists',
    label: 'List',
    hint: '-',
    also: 'bullet points',
    icon: List,
    run: kind('bullets'),
  },
  {
    group: 'Lists',
    label: 'Numbered list',
    hint: '1.',
    also: 'ordered',
    icon: ListOrdered,
    run: kind('numbers'),
  },
  {
    group: 'Lists',
    label: 'Tick list',
    hint: '[ ]',
    also: 'checklist todo task',
    icon: ListChecks,
    run: kind('ticks'),
  },
  { group: 'Blocks', label: 'Callout', also: 'note info box', icon: Info, run: kind('callout') },
  {
    group: 'Blocks',
    label: 'Warning',
    also: 'callout caution alert',
    icon: TriangleAlert,
    run: (editor, range) => {
      on(editor, range).clearNodes().run()
      wrapInCallout(editor, 'warning')
    },
  },
  {
    group: 'Blocks',
    label: 'Folding section',
    also: 'toggle details collapse',
    icon: ChevronRight,
    run: kind('fold'),
  },
  {
    group: 'Blocks',
    label: 'Quote',
    hint: '>',
    also: 'blockquote',
    icon: TextQuote,
    run: kind('quote'),
  },
  { group: 'Blocks', label: 'Code', hint: '```', also: 'block pre', icon: Code, run: kind('code') },
  {
    group: 'Blocks',
    label: 'Table',
    also: 'grid rows columns',
    icon: Table,
    run: (e, r) => on(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    group: 'Blocks',
    label: 'Line',
    hint: '---',
    also: 'divider rule separator',
    icon: Minus,
    run: (e, r) => on(e, r).setHorizontalRule().run(),
  },
  {
    group: 'Add',
    label: 'Picture',
    also: 'image photo upload',
    icon: Image,
    run: (e, r, listener) => {
      on(e, r).run()
      listener.openPicture()
    },
  },
  {
    group: 'Add',
    label: 'Link',
    hint: '[[',
    also: 'note page address url',
    icon: Link,
    run: (e, r, listener) => {
      on(e, r).run()
      listener.openLink()
    },
  },
]

const matching = (query: string, hasPictures: boolean) => {
  const wanted = query.toLowerCase()
  return SLASH_ITEMS.filter(
    ({ label, also }) =>
      (hasPictures || label !== 'Picture') &&
      `${label} ${also}`
        .toLowerCase()
        .split(' ')
        .some((word) => word.startsWith(wanted)),
  )
}

export type OpenMenu = SuggestionProps<MenuChoice, MenuChoice>

export interface LinkTarget {
  title: string
  address: string
}

/** Tells the page when to show a menu, and passes on the keys pressed while it is open. */
export interface MenuListener {
  show(menu: OpenMenu | null): void
  handleKey(event: KeyboardEvent): boolean
  openLink(): void
  openPicture(): void
  hasPictures: boolean
  linkTargets(): Promise<LinkTarget[]>
  /** Adds something to link to, if the deck can. */
  createTarget?: ((title: string) => LinkTarget) | undefined
}

const isInside = (state: EditorState, range: Range, names: string[]) => {
  const at = state.doc.resolve(range.from)
  for (let depth = at.depth; depth > 0; depth--) {
    if (names.includes(at.node(depth).type.name)) return true
  }
  return false
}

const insertLink = (editor: Editor, range: Range, { title, address }: LinkTarget) =>
  on(editor, range)
    .insertContent([
      { type: 'text', text: title, marks: [{ type: 'link', attrs: { href: address } }] },
      { type: 'text', text: ' ' },
    ])
    .run()

const MOST_LINKS = 8
/** Longer than this, it is text that happens to have two brackets before it. */
const MAX_LINK_WORDS = 60

async function linksFor(query: string, listener: MenuListener): Promise<MenuChoice[]> {
  // Someone used to [[Name]] may type the closing brackets too.
  const wanted = query.replace(/\]{1,2}$/, '').trim()
  if (wanted.length > MAX_LINK_WORDS || wanted.includes(']')) return []
  const targets = await listener.linkTargets()
  const words = wanted.toLowerCase().split(/\s+/)
  const rank = ({ title }: LinkTarget) =>
    title.toLowerCase() === wanted.toLowerCase()
      ? 0
      : title.toLowerCase().startsWith(wanted.toLowerCase())
        ? 1
        : 2
  const found = targets
    .filter(({ title }) => words.every((word) => title.toLowerCase().includes(word)))
    .sort((a, b) => rank(a) - rank(b))
  const choices = found.slice(0, MOST_LINKS).map((target): MenuChoice => ({
    label: target.title,
    icon: FileText,
    run: (editor, range) => insertLink(editor, range, target),
  }))
  const { createTarget } = listener
  if (createTarget && wanted && !(found[0] && rank(found[0]) === 0)) {
    choices.push({
      label: `New note: ${wanted}`,
      icon: FilePlus,
      run: (editor, range) => insertLink(editor, range, createTarget(wanted)),
    })
  }
  return choices
}

/** Typing / offers the kinds of block, and [[ offers notes to link to. */
export const typingMenus = (listener: () => MenuListener) =>
  Extension.create({
    name: 'typingMenus',
    addProseMirrorPlugins() {
      const common = {
        editor: this.editor,
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: MenuChoice }) =>
          props.run(editor, range, listener()),
        render: () => ({
          onStart: (menu: OpenMenu) => listener().show(menu),
          onUpdate: (menu: OpenMenu) => listener().show(menu),
          onExit: () => listener().show(null),
          onKeyDown: ({ event }: { event: KeyboardEvent }) => listener().handleKey(event),
        }),
      }
      return [
        Suggestion<MenuChoice, MenuChoice>({
          ...common,
          pluginKey: new PluginKey('slashMenu'),
          char: '/',
          // Table cells hold only words, and in code a slash is a slash.
          allow: ({ state, range }) =>
            !isInside(state, range, ['table', 'codeBlock', 'calloutTitle']),
          items: ({ query }) => matching(query, listener().hasPictures),
        }),
        Suggestion<MenuChoice, MenuChoice>({
          ...common,
          pluginKey: new PluginKey('linkMenu'),
          char: '[[',
          allowSpaces: true,
          allowedPrefixes: null,
          allow: ({ state, range }) => !isInside(state, range, ['codeBlock']),
          items: ({ query }) => linksFor(query, listener()),
        }),
      ]
    },
  })
