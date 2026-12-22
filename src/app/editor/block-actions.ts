import type { Editor } from '@tiptap/core'
import type { Node, ResolvedPos } from '@tiptap/pm/model'
import { Selection, TextSelection } from '@tiptap/pm/state'
import type { CalloutKind } from '../../shared/callouts.js'
import { unwrapCallout } from './schema.js'

const ITEMS = ['listItem', 'taskItem']

/** Whether something at this depth moves as one: a list item, or a block of the page or a callout. */
function isBlock(at: ResolvedPos, depth: number): boolean {
  if (depth === 1 || ITEMS.includes(at.node(depth).type.name)) return true
  return at.node(depth - 1).type.name === 'callout' && at.index(depth - 1) > 0
}

/** The position before the smallest block around this one. */
export function blockAround(doc: Node, position: number): number | null {
  const at = doc.resolve(Math.max(0, Math.min(position, doc.content.size)))
  for (let depth = at.depth; depth > 0; depth--) if (isBlock(at, depth)) return at.before(depth)
  return at.nodeAfter ? at.pos : at.nodeBefore ? at.pos - at.nodeBefore.nodeSize : null
}

/** What is just before or after a block, if they can change places. */
function neighbour(doc: Node, from: number, by: -1 | 1): Node | null {
  const at = doc.resolve(from)
  // The first part of a callout is its title, which stays first.
  const first = at.parent.type.name === 'callout' ? 1 : 0
  const index = at.index() + by
  return index < first ? null : at.parent.maybeChild(index)
}
export const canMove = (doc: Node, from: number, by: -1 | 1) => neighbour(doc, from, by) !== null

export function moveBlock(editor: Editor, from: number, by: -1 | 1): boolean {
  return editor.commands.command(({ tr, state }) => {
    const node = state.doc.nodeAt(from)
    const other = node && neighbour(state.doc, from, by)
    if (!node || !other) return false
    const to = from + by * other.nodeSize
    const inside = state.selection.from - from
    tr.delete(from, from + node.nodeSize).insert(to, node)
    const cursor = inside > 0 && inside < node.nodeSize ? inside : 1
    tr.setSelection(TextSelection.near(tr.doc.resolve(to + cursor))).scrollIntoView()
    return true
  })
}

/** An empty tick box that has words and is not a task already. */
export function canBeTask(doc: Node, from: number): boolean {
  const item = doc.nodeAt(from)
  const words = item?.firstChild
  if (item?.type.name !== 'taskItem' || item.attrs.checked || !words?.textContent.trim()) {
    return false
  }
  return !words.children.some(({ marks }) =>
    marks.some(({ attrs }) => String(attrs.href ?? '').startsWith('#/tasks/')),
  )
}

/** Makes the words of a tick box into a link, or adds one if there is a link in them already. */
export const linkTick = (editor: Editor, from: number, address: string) =>
  editor.commands.command(({ tr, state }) => {
    const words = state.doc.nodeAt(from)?.firstChild
    if (!words) return false
    const start = from + 2
    const end = start + words.content.size
    const link = state.schema.marks.link!.create({ href: address })
    const hasLink = words.children.some(({ marks }) => marks.some(({ type }) => type === link.type))
    if (hasLink) tr.insert(end, [state.schema.text(' '), state.schema.text('Task', [link])])
    else tr.addMark(start, end, link)
    return true
  })

export const duplicateBlock = (editor: Editor, from: number) =>
  editor.commands.command(({ tr, state }) => {
    const node = state.doc.nodeAt(from)
    if (!node) return false
    const to = from + node.nodeSize
    tr.insert(to, node).setSelection(TextSelection.near(tr.doc.resolve(to + 1)))
    return true
  })

export const deleteBlock = (editor: Editor, from: number) =>
  editor.commands.command(({ tr, state }) => {
    const node = state.doc.nodeAt(from)
    if (!node) return false
    tr.deleteRange(from, from + node.nodeSize)
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))))
    return true
  })

/** Puts the selected blocks in a callout, or a section that folds, ready for a title. */
export const wrapInCallout = (editor: Editor, kind: CalloutKind) =>
  editor.commands.command(({ tr, state }) => {
    const range = tr.selection.$from.blockRange(tr.selection.$to)
    const { callout, calloutTitle } = state.schema.nodes
    if (!range || !callout || !calloutTitle) return false
    const content = []
    for (let index = range.startIndex; index < range.endIndex; index++) {
      content.push(range.parent.child(index))
    }
    const attrs = { kind, fold: kind === 'fold' ? '-' : '' }
    const made = callout.createChecked(attrs, [calloutTitle.create(), ...content])
    tr.replaceWith(range.start, range.end, made)
    tr.setSelection(TextSelection.create(tr.doc, range.start + 2))
    return true
  })

export const KINDS = {
  text: 'Text',
  heading1: 'Large heading',
  heading2: 'Heading',
  heading3: 'Small heading',
  bullets: 'List',
  numbers: 'Numbered list',
  ticks: 'Tick list',
  quote: 'Quote',
  callout: 'Callout',
  fold: 'Folding section',
  code: 'Code',
}
export type Kind = keyof typeof KINDS

/** Makes the selected blocks into another kind. */
export function setKind(editor: Editor, kind: Kind) {
  editor.chain().focus().clearNodes().run()
  switch (kind) {
    case 'text':
      return
    case 'heading1':
      return editor.commands.setHeading({ level: 1 })
    case 'heading2':
      return editor.commands.setHeading({ level: 2 })
    case 'heading3':
      return editor.commands.setHeading({ level: 3 })
    case 'bullets':
      return editor.commands.toggleBulletList()
    case 'numbers':
      return editor.commands.toggleOrderedList()
    case 'ticks':
      return editor.commands.toggleTaskList()
    case 'quote':
      return editor.commands.setBlockquote()
    case 'code':
      return editor.commands.setCodeBlock()
    case 'callout':
      return wrapInCallout(editor, 'note')
    case 'fold':
      return wrapInCallout(editor, 'fold')
  }
}

export function turnInto(editor: Editor, from: number, kind: Kind) {
  const node = editor.state.doc.nodeAt(from)
  if (!node) return
  let to = from + node.nodeSize
  if (node.type.name === 'callout') {
    const before = editor.state.doc.content.size
    unwrapCallout(editor, from)
    to += editor.state.doc.content.size - before
  }
  const { doc } = editor.state
  const selection = TextSelection.between(
    doc.resolve(Math.min(from + 1, doc.content.size)),
    doc.resolve(Math.max(from + 1, Math.min(to - 1, doc.content.size))),
  )
  editor.view.dispatch(editor.state.tr.setSelection(selection))
  setKind(editor, kind)
}

/** Whether the block can become another kind. A table or picture has nothing to turn into. */
export function canTurn(doc: Node, from: number): boolean {
  const node = doc.nodeAt(from)
  return !!node && !['table', 'horizontalRule', 'sourceBlock'].includes(node.type.name)
}
