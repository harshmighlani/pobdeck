import type { Definition, Nodes, Root, RootContent } from 'mdast'
import { Fragment, memo, useMemo, type ReactNode } from 'react'
import { calloutLook, readCallout, type Callout } from '../shared/callouts.js'
import { readMarkdown, TOO_NESTED } from '../shared/markdown-tree.js'
import { pictureId } from '../shared/pictures.js'

/** Deeper than anyone writes. Beyond it only the words are shown. */
const MAX_DEPTH = 16
/** A page of the deck, such as a note. */
const IN_DECK = /^#[\w/-]+$/
/** The address, if it is one that is safe to open. */
function safeAddress(url: string): string | null {
  const parsed = URL.parse(url)
  return parsed && ['https:', 'http:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null
}

function wordsOf(node: Nodes): string {
  // Not recursive, as it is for what is nested too deeply.
  const words: string[] = []
  const queue: Nodes[] = [node]
  while (queue.length > 0) {
    const next = queue.pop()!
    if ('value' in next) words.push(next.value)
    else if ('children' in next) queue.push(...[...next.children].reverse())
  }
  return words.join(' ')
}

function definitionsIn(root: Root) {
  const found = new Map<string, Definition>()
  for (const node of root.children) {
    if (node.type === 'definition' && !found.has(node.identifier)) found.set(node.identifier, node)
  }
  return found
}

function draw(root: Root): ReactNode {
  const definitions = definitionsIn(root)

  const all = (nodes: readonly RootContent[], depth: number): ReactNode[] =>
    nodes.map((node, index) => <Fragment key={index}>{one(node, depth + 1)}</Fragment>)

  const link = (url: string | undefined, children: ReactNode) => {
    if (url !== undefined && IN_DECK.test(url)) return <a href={url}>{children}</a>
    const href = url === undefined ? null : safeAddress(url)
    if (href === null) return children
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }

  const drawCallout = ({ kind, fold, title, body }: Callout, depth: number) => {
    const { label, colour } = calloutLook(kind)
    const heading = title.length > 0 ? all(title, depth) : label
    // The colour says what kind it is, so say it in words too, unless it is a plain section.
    const named = (
      <>
        {title.length > 0 && kind.toLowerCase() !== 'fold' && (
          <span className="sr-only">{label}: </span>
        )}
        {heading}
      </>
    )
    return fold ? (
      <details className="deck-callout" data-colour={colour} open={fold === '+'}>
        <summary>{named}</summary>
        {all(body, depth)}
      </details>
    ) : (
      <div className="deck-callout" data-colour={colour}>
        <p className="deck-callout-title">{named}</p>
        {all(body, depth)}
      </div>
    )
  }

  const one = (node: RootContent, depth: number): ReactNode => {
    if (depth > MAX_DEPTH) return wordsOf(node)
    const inside = () => ('children' in node ? all(node.children, depth) : null)
    switch (node.type) {
      case 'text':
        return node.value
      case 'paragraph':
        return <p>{inside()}</p>
      // A widget's own title is the second level.
      case 'heading':
        return node.depth <= 2 ? <h3>{inside()}</h3> : <h4>{inside()}</h4>
      case 'strong':
        return <strong>{inside()}</strong>
      case 'emphasis':
        return <em>{inside()}</em>
      case 'delete':
        return <del>{inside()}</del>
      case 'inlineCode':
        return <code>{node.value}</code>
      case 'code':
        return (
          <pre tabIndex={0}>
            <code>{node.value}</code>
          </pre>
        )
      case 'break':
        return <br />
      case 'thematicBreak':
        return <hr />
      case 'highlight':
        return <mark>{inside()}</mark>
      case 'blockquote': {
        const callout = readCallout(node)
        return callout ? drawCallout(callout, depth) : <blockquote>{inside()}</blockquote>
      }
      case 'list':
        return node.ordered ? <ol start={node.start ?? 1}>{inside()}</ol> : <ul>{inside()}</ul>
      case 'listItem': {
        const children = node.children.map((child, index) => (
          <Fragment key={index}>
            {child.type === 'paragraph' && !node.spread
              ? all(child.children, depth)
              : one(child, depth + 1)}
          </Fragment>
        ))
        if (typeof node.checked !== 'boolean') return <li>{children}</li>
        return (
          <li data-tick>
            <input
              type="checkbox"
              className="deck-checkbox"
              checked={node.checked}
              disabled
              readOnly
              aria-label={node.checked ? 'Done' : 'Not done'}
            />
            <div>{children}</div>
          </li>
        )
      }
      case 'link':
        return link(node.url, inside())
      case 'linkReference':
        return link(definitions.get(node.identifier)?.url, inside())
      case 'image':
        return pictureId(node.url) ? (
          <img src={node.url} alt={node.alt ?? ''} loading="lazy" />
        ) : (
          link(node.url, node.alt || node.url)
        )
      case 'imageReference':
        return link(definitions.get(node.identifier)?.url, node.alt || node.identifier)
      case 'table': {
        const [head, ...rows] = node.children
        const cells = (row: typeof head, Cell: 'th' | 'td') =>
          row?.children.map((cell, index) => (
            <Cell key={index} data-align={node.align?.[index] ?? undefined}>
              {all(cell.children, depth)}
            </Cell>
          ))
        return (
          <div className="deck-prose-table" tabIndex={0} role="region" aria-label="Table">
            <table>
              <thead>
                <tr>{cells(head, 'th')}</tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>{cells(row, 'td')}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      case 'definition':
        return null
      default:
        return 'value' in node ? node.value : inside()
    }
  }
  return all(root.children, 0)
}

/**
 * Text with its Markdown shown as formatting. It makes elements and never HTML, so what an agent
 * wrote cannot add anything else to the page.
 */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const content = useMemo(
    () => (TOO_NESTED.test(text) ? <p>{text}</p> : draw(readMarkdown(text))),
    [text],
  )
  return <div className="deck-prose">{content}</div>
})

/** One line of text, where only formatting inside the line works. */
export const MarkdownLine = memo(function MarkdownLine({ text }: { text: string }) {
  return useMemo(() => {
    const root = readMarkdown(text, true)
    return root.children.map((node, index) => (
      <span key={index} className="deck-prose-line">
        {draw({ type: 'root', children: node.type === 'paragraph' ? node.children : [node] })}
      </span>
    ))
  }, [text])
})
