import type { Blockquote, BlockContent, DefinitionContent, PhrasingContent } from 'mdast'
import type { LabelColour } from './colours.js'

/** The kinds to choose from. `fold` is a plain section that opens and closes. */
export const CALLOUTS = {
  note: { label: 'Note', colour: 'blue' },
  tip: { label: 'Tip', colour: 'green' },
  important: { label: 'Important', colour: 'violet' },
  warning: { label: 'Warning', colour: 'amber' },
  caution: { label: 'Caution', colour: 'red' },
  fold: { label: 'Section', colour: 'grey' },
} satisfies Record<string, { label: string; colour: LabelColour }>
export type CalloutKind = keyof typeof CALLOUTS

/** Obsidian's other names, which keep what they are called but share a colour. */
const COLOURS: Record<string, LabelColour> = {
  abstract: 'teal',
  summary: 'teal',
  info: 'blue',
  todo: 'blue',
  hint: 'green',
  success: 'green',
  check: 'green',
  done: 'green',
  question: 'amber',
  help: 'amber',
  attention: 'amber',
  failure: 'red',
  danger: 'red',
  error: 'red',
  bug: 'red',
  example: 'violet',
  quote: 'grey',
}

export function calloutLook(kind: string): { label: string; colour: LabelColour } {
  const name = kind.toLowerCase()
  return (
    (CALLOUTS as Record<string, { label: string; colour: LabelColour }>)[name] ?? {
      label: name.charAt(0).toUpperCase() + name.slice(1),
      colour: COLOURS[name] ?? 'grey',
    }
  )
}

/** Whether it opens and closes: `-` starts closed and `+` starts open. */
export type Fold = '' | '-' | '+'

export interface Callout {
  kind: string
  fold: Fold
  /** The rest of the first line. */
  title: PhrasingContent[]
  body: (BlockContent | DefinitionContent)[]
}

/** `> [!note] Title`, as GitHub and Obsidian write one. Elsewhere it is a readable quote. */
const MARK = /^\[!([\w-]{1,30})\]([+-]?)(?:[ \t]+|(?=\n)|$)/

export function readCallout(quote: Blockquote): Callout | null {
  const [first, ...rest] = quote.children
  if (first?.type !== 'paragraph') return null
  const [start, ...others] = first.children
  const mark = start?.type === 'text' ? start.value.match(MARK) : null
  if (!mark || start?.type !== 'text') return null

  const left: PhrasingContent[] = [
    { ...start, value: start.value.slice(mark[0].length) },
    ...others,
  ]
  const title: PhrasingContent[] = []
  let body: PhrasingContent[] = []
  for (const [index, node] of left.entries()) {
    const newLine = node.type === 'text' ? node.value.indexOf('\n') : -1
    if (newLine < 0 && node.type !== 'break') {
      title.push(node)
      continue
    }
    body = left.slice(index + 1)
    if (node.type === 'text') {
      title.push({ ...node, value: node.value.slice(0, newLine) })
      body.unshift({ ...node, value: node.value.slice(newLine + 1) })
    }
    break
  }
  const hasWords = (node: PhrasingContent) => node.type !== 'text' || node.value !== ''
  const text = body.filter(hasWords)
  return {
    kind: mark[1]!,
    fold: mark[2] as Fold,
    title: title.filter(hasWords),
    body: [...(text.length > 0 ? [{ type: 'paragraph' as const, children: text }] : []), ...rest],
  }
}
