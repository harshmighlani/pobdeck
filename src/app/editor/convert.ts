import type {
  BlockContent,
  DefinitionContent,
  List,
  ListItem,
  Nodes,
  PhrasingContent,
  Root,
} from 'mdast'
import { gfmToMarkdown } from 'mdast-util-gfm'
import { defaultHandlers, toMarkdown, type Handle } from 'mdast-util-to-markdown'
import { readCallout } from '../../shared/callouts.js'
import { highlightToMarkdown } from '../../shared/highlight.js'
import { readMarkdown, splitBlocks } from '../../shared/markdown-tree.js'
import { pictureId } from '../../shared/pictures.js'

/** A document as the editor holds it: ProseMirror's JSON. */
export interface EditorNode {
  type?: string
  attrs?: Record<string, unknown>
  marks?: EditorMark[]
  text?: string
  content?: EditorNode[]
}
export interface EditorMark {
  type: string
  attrs?: Record<string, unknown>
}
type Block = BlockContent | DefinitionContent

const MARK_NAMES = {
  strong: 'bold',
  emphasis: 'italic',
  delete: 'strike',
  highlight: 'highlight',
} as const
const NODE_NAMES: Record<string, 'strong' | 'emphasis' | 'delete' | 'highlight'> = {
  bold: 'strong',
  italic: 'emphasis',
  strike: 'delete',
  highlight: 'highlight',
}
/** Which mark goes outside when two cover the same words. */
const MARK_ORDER = ['link', 'highlight', 'bold', 'italic', 'strike']

/** Opens Markdown in the editor. What the editor has no block for is kept as its own text. */
export function toEditor(markdown: string): EditorNode {
  const source = (node: Nodes) =>
    markdown.slice(node.position!.start.offset, node.position!.end.offset)
  /** Without the marks and spaces of the quote or list it is in, which are written again around it. */
  const ownSource = (node: Nodes) =>
    source(node).replace(new RegExp(`\\n[ >]{0,${node.position!.start.column - 1}}`, 'g'), '\n')

  const inline = (nodes: readonly PhrasingContent[], marks: EditorMark[] = []): EditorNode[] =>
    nodes.flatMap((node): EditorNode[] => {
      switch (node.type) {
        // The deck shows a new line in the text as one, so the editor does too.
        case 'text':
          return node.value
            .split('\n')
            .flatMap((text, index) => [
              ...(index > 0 ? [{ type: 'hardBreak', marks }] : []),
              ...(text ? [{ type: 'text', text, marks }] : []),
            ])
        case 'break':
          return [{ type: 'hardBreak', marks }]
        case 'inlineCode':
          return [{ type: 'text', text: node.value, marks: [...marks, { type: 'code' }] }]
        case 'strong':
        case 'emphasis':
        case 'delete':
        case 'highlight':
          return inline(node.children, [...marks, { type: MARK_NAMES[node.type] }])
        case 'link': {
          const attrs = { href: node.url, title: node.title ?? null }
          return inline(node.children, [...marks, { type: 'link', attrs }])
        }
        case 'image':
          if (pictureId(node.url)) {
            const attrs = { src: node.url, alt: node.alt ?? '', title: node.title ?? null }
            return [{ type: 'picture', attrs, marks }]
          }
          return [{ type: 'sourceText', attrs: { source: source(node) }, marks }]
        default:
          return [{ type: 'sourceText', attrs: { source: source(node) }, marks }]
      }
    })

  const all = (nodes: readonly Nodes[]) => nodes.flatMap(block)
  // List items and quotes need something to type in first.
  const startingWithText = (nodes: EditorNode[]) =>
    nodes[0]?.type === 'paragraph' ? nodes : [{ type: 'paragraph' }, ...nodes]

  function list(node: List): EditorNode[] {
    // The editor keeps ticks and bullets in lists of their own.
    const lists: EditorNode[] = []
    node.children.forEach((item, index) => {
      const ticked = typeof item.checked === 'boolean'
      const type = ticked ? 'taskList' : node.ordered ? 'orderedList' : 'bulletList'
      if (lists.at(-1)?.type !== type) {
        const attrs = type === 'orderedList' ? { start: (node.start ?? 1) + index } : {}
        lists.push({ type, attrs, content: [] })
      }
      lists.at(-1)!.content!.push({
        type: ticked ? 'taskItem' : 'listItem',
        attrs: ticked ? { checked: item.checked } : {},
        content: startingWithText(all(item.children)),
      })
    })
    return lists
  }

  function block(node: Nodes): EditorNode[] {
    switch (node.type) {
      case 'paragraph':
        return [{ type: 'paragraph', content: inline(node.children) }]
      case 'heading':
        return [{ type: 'heading', attrs: { level: node.depth }, content: inline(node.children) }]
      case 'blockquote': {
        const callout = readCallout(node)
        if (callout) {
          const { kind, fold, title } = callout
          const body = all(callout.body)
          return [
            {
              type: 'callout',
              attrs: { kind, fold },
              content: [
                { type: 'calloutTitle', content: inline(title) },
                ...(body.length ? body : [{ type: 'paragraph' }]),
              ],
            },
          ]
        }
        const content = all(node.children)
        return [{ type: 'blockquote', content: content.length ? content : [{ type: 'paragraph' }] }]
      }
      case 'thematicBreak':
        return [{ type: 'horizontalRule' }]
      case 'code': {
        const language = [node.lang, node.meta].filter(Boolean).join(' ') || null
        const content = node.value ? [{ type: 'text', text: node.value }] : []
        return [{ type: 'codeBlock', attrs: { language }, content }]
      }
      case 'list':
        return list(node)
      case 'table': {
        const columns = Math.max(...node.children.map((row) => row.children.length))
        return [
          {
            type: 'table',
            content: node.children.map((row, rowIndex) => ({
              type: 'tableRow',
              content: Array.from({ length: columns }, (_, column) => ({
                type: rowIndex === 0 ? 'tableHeader' : 'tableCell',
                attrs: { align: node.align?.[column] ?? null },
                content: [
                  { type: 'paragraph', content: inline(row.children[column]?.children ?? []) },
                ],
              })),
            })),
          },
        ]
      }
      default:
        return [{ type: 'sourceBlock', attrs: { source: ownSource(node) } }]
    }
  }

  const content = all(readMarkdown(markdown).children)
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

const isSame = (one: EditorMark, other: EditorMark) =>
  one.type === other.type &&
  one.attrs?.href === other.attrs?.href &&
  (one.attrs?.title ?? null) === (other.attrs?.title ?? null)

const isText = (node: PhrasingContent | undefined) => node?.type === 'text'

/** Text with marks on each piece, as marks that hold pieces. */
function nest(nodes: EditorNode[], newLine: string): PhrasingContent[] {
  const out: PhrasingContent[] = []
  const add = (node: PhrasingContent) => {
    const last = out.at(-1)
    if (last?.type === 'text' && node.type === 'text') last.value += node.value
    else out.push(node)
  }
  let at = 0
  while (at < nodes.length) {
    const node = nodes[at]!
    const marks = (node.marks ?? []).filter(({ type }) => MARK_ORDER.includes(type))
    if (marks.length === 0) {
      at++
      if (node.type === 'hardBreak') add({ type: 'text', value: newLine })
      else if (node.type === 'sourceText')
        add({ type: 'html', value: String(node.attrs?.source ?? '') })
      else if (node.type === 'picture') {
        const { src, alt, title } = node.attrs ?? {}
        add({
          type: 'image',
          url: String(src),
          alt: String(alt ?? ''),
          title: (title as string | null) ?? null,
        })
      } else if (node.marks?.some(({ type }) => type === 'code'))
        add({ type: 'inlineCode', value: node.text ?? '' })
      else add({ type: 'text', value: node.text ?? '' })
      continue
    }

    // The mark that goes on for longest holds the others.
    let outer = marks[0]!
    let end = at
    for (const mark of marks.sort(
      (a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type),
    )) {
      let next = at
      while (nodes[next]?.marks?.some((other) => isSame(mark, other))) next++
      if (next > end) [outer, end] = [mark, next]
    }
    const children = nest(
      nodes
        .slice(at, end)
        .map((piece) => ({ ...piece, marks: piece.marks!.filter((mark) => !isSame(mark, outer)) })),
      newLine,
    )
    at = end

    // Marks do not work beside a space, so spaces at the ends move outside.
    const [first, last] = [children[0], children.at(-1)]
    let before = ''
    let after = ''
    if (first?.type === 'text') {
      before = first.value.match(/^\s*/)![0]
      first.value = first.value.slice(before.length)
    }
    if (last?.type === 'text') {
      after = last.value.match(/\s*$/)![0]
      last.value = last.value.slice(0, last.value.length - after.length)
    }
    const words = children.filter((child) => child.type !== 'text' || child.value)
    if (before) add({ type: 'text', value: before })
    if (words.length > 0) {
      if (outer.type === 'link') {
        const url = String(outer.attrs?.href ?? '')
        const title = (outer.attrs?.title as string | null | undefined) ?? null
        add({ type: 'link', url, title, children: words as never })
      } else {
        add({ type: NODE_NAMES[outer.type]!, children: words })
      }
    }
    if (after) add({ type: 'text', value: after })
  }
  return out
}

/** Takes out spaces that Markdown would ignore, which would otherwise be written as codes. */
function tidy(nodes: PhrasingContent[]): PhrasingContent[] {
  nodes.forEach((node, index) => {
    if (node.type !== 'text') return
    node.value = node.value.replace(/[ \t]*\n[ \t]*/g, '\n')
    if (index === 0) node.value = node.value.trimStart()
    if (index === nodes.length - 1) node.value = node.value.trimEnd()
  })
  return nodes.filter((node) => node.type !== 'text' || node.value)
}

const asWritten = (value: string): Block => ({
  type: 'paragraph',
  children: [{ type: 'html', value }],
})

/**
 * Plain words are saved as they were typed when Markdown would read them the same way, so that
 * "2 * 3" does not become "2 \* 3". A bracket could be a tick box or point to something elsewhere.
 */
function plainly(children: PhrasingContent[]): Block {
  const [only] = children
  if (children.length === 1 && only?.type === 'text' && !only.value.includes('[')) {
    const read = readMarkdown(only.value).children
    const words = read.length === 1 && read[0]!.type === 'paragraph' ? read[0].children : []
    if (words.length === 1 && isText(words[0]) && (words[0] as typeof only).value === only.value)
      return asWritten(only.value)
  }
  return { type: 'paragraph', children }
}

function paragraphs(content: EditorNode[]): Block[] {
  // An empty line ends a paragraph in Markdown, so two line breaks together do the same.
  const parts: EditorNode[][] = [[]]
  content.forEach((node, index) => {
    if (node.type !== 'hardBreak' || content[index + 1]?.type !== 'hardBreak')
      parts.at(-1)!.push(node)
    else if (parts.at(-1)!.length > 0) parts.push([])
  })
  return parts
    .map((part) => tidy(nest(part, '\n')))
    .filter((children) => children.length > 0)
    .map(plainly)
}

/** Heading and table text has to stay on one line. */
const oneLine = (content: EditorNode[] = []) => tidy(nest(content, ' '))

function blocks(nodes: EditorNode[] = []): Block[] {
  return nodes.flatMap((node): Block[] => {
    const content = node.content ?? []
    switch (node.type) {
      case 'paragraph':
        return paragraphs(content)
      case 'heading': {
        const children = oneLine(content)
        const depth = Number(node.attrs?.level ?? 2) as 1 | 2 | 3 | 4 | 5 | 6
        return children.length > 0 ? [{ type: 'heading', depth, children }] : []
      }
      case 'blockquote': {
        const children = blocks(content)
        return children.length > 0 ? [{ type: 'blockquote', children }] : []
      }
      case 'callout': {
        const [heading, ...body] = content
        const title = oneLine(heading?.content)
        const kept = blocks(body)
        const mark = `[!${node.attrs?.kind}]${node.attrs?.fold ?? ''}`
        const line: PhrasingContent[] = [
          { type: 'html', value: title.length > 0 ? `${mark} ` : mark },
          ...title,
        ]
        // The text goes on the next line, as GitHub needs. A bar in the title could make a table.
        const [first] = kept
        const joins = first?.type === 'paragraph' && !JSON.stringify(title).includes('|')
        if (joins) {
          kept.shift()
          const [start, ...others] = first.children
          // A new line just before this kind of node would be written as a space.
          if (start?.type === 'html') line.push({ ...start, value: `\n${start.value}` }, ...others)
          else line.push({ type: 'text', value: '\n' }, ...first.children)
        }
        return [{ type: 'blockquote', children: [{ type: 'paragraph', children: line }, ...kept] }]
      }
      case 'horizontalRule':
        return [{ type: 'thematicBreak' }]
      case 'codeBlock': {
        const [lang, ...meta] = String(node.attrs?.language ?? '').split(' ')
        const value = content.map(({ text }) => text ?? '').join('')
        return [{ type: 'code', lang: lang || null, meta: meta.join(' ') || null, value }]
      }
      case 'bulletList':
      case 'taskList':
      case 'orderedList': {
        const children = content
          .map((item): ListItem => {
            const checked = item.type === 'taskItem' ? item.attrs?.checked === true : null
            return { type: 'listItem', spread: false, checked, children: blocks(item.content) }
          })
          .filter((item) => item.children.length > 0)
        const ordered = node.type === 'orderedList'
        const start = ordered ? Number(node.attrs?.start ?? 1) : null
        return children.length > 0
          ? [{ type: 'list', ordered, start, spread: false, children }]
          : []
      }
      case 'table':
        return [
          {
            type: 'table',
            align: (content[0]?.content ?? []).map(
              ({ attrs }) => (attrs?.align as 'left' | 'right' | 'center' | null) ?? null,
            ),
            children: content.map((row) => ({
              type: 'tableRow',
              children: (row.content ?? []).map((cell) => ({
                type: 'tableCell',
                children: oneLine(cell.content?.[0]?.content),
              })),
            })),
          },
        ]
      case 'sourceBlock':
        return [asWritten(String(node.attrs?.source ?? ''))]
      default:
        return []
    }
  })
}

/** An address that reads as a link by itself is left that way. */
const link: Handle & { peek?: () => string } = (node, parent, state, info) => {
  const [only] = node.children
  const bare =
    node.children.length === 1 &&
    only.type === 'text' &&
    only.value === node.url &&
    !node.title &&
    /^https?:\/\/[\w./-]*[\w/]$/.test(node.url) &&
    /(^|[\s(])$/.test(info.before) &&
    /^([\s.,)]|$)/.test(info.after)
  return bare ? node.url : defaultHandlers.link(node, parent, state, info)
}
link.peek = () => '['

/** Writes what is in the editor as Markdown. */
export function toMarkdownText(document: EditorNode): string {
  const root: Root = { type: 'root', children: blocks(document.content) }
  return toMarkdown(root, {
    bullet: '-',
    rule: '-',
    listItemIndent: 'one',
    extensions: [gfmToMarkdown({ tablePipeAlign: false }), highlightToMarkdown],
    handlers: { link },
  }).trimEnd()
}

/**
 * Writes the editor's Markdown over the text it came from, leaving every block that was not
 * changed exactly as it was. Otherwise typing one word would change how the whole note is laid
 * out, which history would show and which could clash with someone else's change.
 */
export function keepLayout(original: string): (markdown: string) => string {
  let known: Map<string, string> | undefined
  return (markdown) => {
    known ??= new Map(
      splitBlocks(original).map((block) => [toMarkdownText(toEditor(block)), block] as const),
    )
    return splitBlocks(markdown)
      .map((block) => known!.get(block) ?? block)
      .join('\n\n')
  }
}
